// Everything round the boats, built from a course: sea, land, plants, markers, ramps, and each theme's own sights.
// createWorld() returns a group to put in the scene, and update(run, clock) to call every frame.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as tex from './textures.js';

const { rand, canvasTexture } = tex;
const sunAt = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
// Each map's light, water, ground and plants. shelf: how far the land runs back before it drops into the open sea.
const THEMES = {
  cay: { sun: sunAt(-0.42, 0.36, 0.83), haze: '#b9b3a0', fog: [60, 470], sunlight: 0xffcf90, power: 3, hemi: [0xb8c8d4, 0x5c4e38, 1.55], rock: 0xffffff,
    shallow: '0.07, 0.34, 0.29', deep: '0.008, 0.055, 0.085', glint: '1.0, 0.86, 0.6', low: [1, 1, 1], high: [1, 1, 1], shelf: 70, palms: 620, bushes: 700, boulders: 230, drums: 90,
    sky: { low: [226, 206, 172], mid: [140, 164, 174], top: [48, 78, 112], shade: [70, 78, 90], light: [238, 222, 196], glow: [255, 214, 150], far: [96, 108, 112], cloud: 0.75 } },
  isles: { sun: sunAt(0.5, 0.62, 0.6), haze: '#b4c8c6', fog: [90, 560], sunlight: 0xffeccc, power: 3.3, hemi: [0xc0dcec, 0x6a5c40, 1.7], rock: 0xfff4e4,
    shallow: '0.06, 0.46, 0.42', deep: '0.006, 0.10, 0.17', glint: '1.0, 0.95, 0.8', low: [1.12, 1.08, 1], high: [0.95, 1.12, 0.9], shelf: 24, palms: 560, bushes: 620, boulders: 260, drums: 24,
    sky: { low: [206, 220, 214], mid: [112, 168, 196], top: [34, 88, 146], shade: [120, 134, 150], light: [250, 248, 238], glow: [255, 240, 204], far: [84, 116, 116], cloud: 0.5 } },
  yard: { sun: sunAt(-0.6, 0.2, 0.75), haze: '#a08468', fog: [45, 400], sunlight: 0xffa860, power: 2.9, hemi: [0xb0a498, 0x4a3828, 1.45], rock: 0xc8a890,
    shallow: '0.16, 0.20, 0.10', deep: '0.030, 0.050, 0.045', glint: '1.0, 0.66, 0.34', low: [0.72, 0.62, 0.52], high: [0.74, 0.56, 0.44], shelf: 1e9, palms: 0, bushes: 160, boulders: 170, drums: 330, containers: 230, deadTrees: 0,
    sky: { low: [226, 160, 100], mid: [160, 122, 102], top: [62, 58, 72], shade: [66, 52, 52], light: [240, 178, 120], glow: [255, 176, 90], far: [84, 66, 62], cloud: 0.9 } },
  dino: { sun: sunAt(0.62, 0.42, -0.5), haze: '#93a284', fog: [35, 340], sunlight: 0xffe2a0, power: 2.7, hemi: [0xb4ccb0, 0x3c4426, 1.5], rock: 0xc8d0a8,
    shallow: '0.12, 0.27, 0.14', deep: '0.020, 0.075, 0.050', glint: '1.0, 0.9, 0.6', low: [0.7, 0.7, 0.52], high: [0.72, 1.02, 0.62], shelf: 1e9, palms: 700, bushes: 1500, boulders: 200, drums: 0, tall: 1.55,
    sky: { low: [206, 206, 160], mid: [142, 168, 150], top: [66, 96, 104], shade: [88, 98, 92], light: [234, 232, 202], glow: [255, 232, 160], far: [70, 94, 74], cloud: 0.8 } },
  ice: { sun: sunAt(0.45, 0.17, 0.85), haze: '#a9bccb', fog: [50, 430], sunlight: 0xffe0c4, power: 2.3, hemi: [0xb8d0ea, 0x54687e, 1.9], rock: 0xc4e4ff, ice: true,
    shallow: '0.08, 0.30, 0.36', deep: '0.006, 0.030, 0.062', glint: '1.0, 0.86, 0.74', low: [1, 1, 1], high: [1, 1, 1], shelf: 60, palms: 0, bushes: 0, boulders: 340, drums: 30,
    sky: { low: [214, 206, 206], mid: [140, 164, 190], top: [52, 76, 116], shade: [96, 112, 134], light: [236, 232, 234], glow: [255, 214, 180], far: [150, 172, 194], cloud: 0.7 } },
};
// Painted once, used by every map.
const made = {};
const T = (name, ...a) => made[name] ??= tex[name](...a);
const skies = {};

export function createWorld(course) {
  const theme = THEMES[course.id], group = new THREE.Group(), live = []; // live: functions run every frame
  const skyTex = skies[course.id] ??= tex.sky(theme.sun, theme.sky);
  tex.reseed(); // the same scenery every visit
  const lev = s => levelAtS(course, s), at = (x, z) => levelAt(course, x, z), piped = s => course.pipe && s > course.pipe.from - 30 && s < course.pipe.to + 20;
  const matte = (color, map = null, more) => new THREE.MeshLambertMaterial({ color, map, ...more });
  const shiny = (color, map = null, reflectivity = 0.28, more) => new THREE.MeshPhongMaterial({ color, map, envMap: skyTex, reflectivity: reflectivity * 0.45, combine: THREE.MixOperation, specular: 0xfff4d8, shininess: 70, ...more });
  const mesh = (geo, material, x = 0, y = 0, z = 0, parent = group) => {
    const m = new THREE.Mesh(geo, material.isMaterial ? material : matte(material));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  // Changes a material so its texture is laid on by world position; code sets diffuseColor from wp (place) and wn (facing).
  const byPlace = (material, uniforms, code) => {
    material.onBeforeCompile = sh => {
      for (const [k, value] of Object.entries(uniforms)) sh.uniforms[k] = { value };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp; varying vec3 wn;').replace('#include <project_vertex>', `#include <project_vertex>
        vec4 w4 = vec4(transformed, 1.0); vec3 n3 = objectNormal;
        #ifdef USE_INSTANCING
          w4 = instanceMatrix * w4; n3 = mat3(instanceMatrix) * n3;
        #endif
        wp = (modelMatrix * w4).xyz; wn = mat3(modelMatrix) * n3;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 wp; varying vec3 wn;\n${Object.keys(uniforms).map(k => `uniform sampler2D ${k};`).join('\n')}`).replace('#include <map_fragment>', code);
    };
    material.customProgramCacheKey = () => code;
    return material;
  };
  const rockTex = T('rock'), plankTex = T('planks'), blobTex = T('blob'), rustTex = T('rustyMetal'), steel = shiny(0xa8a49c, rustTex, 0.3), wet = course.levels ? '1000.0 * -1.0' : '0.0';
  const rockMat = byPlace(matte(theme.rock, null, { emissive: theme.ice ? 0x1c3040 : 0x0d0b09 }), { uRock: rockTex }, `
    vec3 b = pow(abs(normalize(wn)), vec3(4.0)); b /= b.x + b.y + b.z;
    diffuseColor.rgb *= (texture2D(uRock, wp.zy * 0.11) * b.x + texture2D(uRock, wp.xz * 0.11) * b.y + texture2D(uRock, wp.xy * 0.11) * b.z).rgb * 1.7;
    diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(-0.2, 1.6, wp.y - ${wet}));`); // dark and wet at the waterline

  const iceMat = new THREE.MeshPhongMaterial({ color: 0xc8e6f6, map: T('snow'), emissive: 0x16384c, specular: 0xffffff, shininess: 60, envMap: skyTex, reflectivity: 0.12, combine: THREE.MixOperation });

  // --- Distance to the shore on a grid: shapes the land and tints the shallows. The water's level is on the same grid. ---
  const step = 5, xs = course.main.map(p => p.x).concat(course.cuts.flatMap(c => c.path.map(p => p.x))), zs = course.main.map(p => p.z).concat(course.cuts.flatMap(c => c.path.map(p => p.z)));
  const x0 = Math.floor(Math.min(...xs) / 5) * 5 - 190, z0 = Math.floor(Math.min(...zs) / 5) * 5 - 190;
  const nx = Math.ceil((Math.max(...xs) + 190 - x0) / step) + 1, nz = Math.ceil((Math.max(...zs) + 190 - z0) / step) + 1, x1 = x0 + (nx - 1) * step, z1 = z0 + (nz - 1) * step;
  const dist = new Float32Array(nx * nz), levels = new Float32Array(nx * nz);
  const bar = course.def.sandbar && course.ramps.find(r => r.on === 'bar');
  const onBar = (x, z) => {
    if (!bar) return false;
    const along = (x - bar.x) * bar.tx + (z - bar.z) * bar.tz, across = Math.abs((x - bar.x) * -bar.tz + (z - bar.z) * bar.tx);
    return across < 14 && along > course.def.sandbar.from && along < course.def.sandbar.to;
  };
  const land = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx - 1, nz - 1);
  land.rotateX(-Math.PI / 2);
  land.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const pos = land.attributes.position, colors = [], depth = new Uint8Array(nx * nz * 4); // vertex i is row z, column x
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), n = locate(course, x, z), d = dist[i] = n.inside, l = levels[i] = levelAt(course, x, z, n);
    const hill = 5 + 6 * Math.sin(x * 0.031) * Math.cos(z * 0.027) + 3 * Math.sin((x - z) * 0.071);
    let h = d < 0 ? -0.8 + d * 0.6 : d < 9 ? -0.8 + d * 0.33 : 2.2 + Math.max(0, hill) * Math.min(1, (d - 9) / 35);
    if (d > theme.shelf) h -= (d - theme.shelf) * 0.25; // out to sea again
    h = Math.max(-7, h);
    const shoal = d < 0 && onBar(x, z);
    if (shoal) h = 0.1;
    pos.setY(i, h + l);
    const tone = 0.82 + 0.36 * tex.fbm((x - x0) / 1000, (z - z0) / 1000, 40) - (h > 3 ? 0.08 : 0); // baked light and shade
    colors.push(tone, tone, tone * 0.97, h);
    depth[i * 4] = shoal ? 0 : h < -5 ? 255 : Math.min(255, Math.max(0, -d / 20 * 255)); // 0 at the shore, 1 from 20 m out
  }
  const inland = (x, z) => dist[Math.round((z - z0) / step) * nx + Math.round((x - x0) / step)];
  // Height above the local water goes along as the colour's fourth number, so beaches follow the levels.
  land.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  land.computeVertexNormals();
  const vec = a => `vec3(${a.map(k => k.toFixed(2)).join(', ')})`;
  group.add(new THREE.Mesh(land, byPlace(matte(0xffffff, null, { vertexColors: true }), { uSand: T(theme.ice ? 'snow' : 'sand'), uGrass: T(theme.ice ? 'snow' : 'grass'), uRock: rockTex }, `
    float up = vColor.a;
    vec3 sandC = texture2D(uSand, wp.xz * 0.09).rgb * ${vec(theme.low)}, grassC = texture2D(uGrass, wp.xz * 0.13).rgb * ${vec(theme.high)};
    float broad = texture2D(uSand, wp.xz * 0.011).g;
    grassC *= 0.7 + broad * 0.9;
    float edge = smoothstep(1.2, 2.7, up + (broad - 0.6) * 3.5);
    vec3 ground = mix(sandC, grassC * ${theme.ice ? '1.0' : '1.25'}, edge);
    float steep = smoothstep(0.90, 0.78, normalize(wn).y) * smoothstep(1.5, 3.0, up);
    ground = mix(ground, texture2D(uRock, vec2(wp.x + wp.z, wp.y * 1.6) * 0.1).rgb * ${vec(theme.ice ? [0.8, 1.0, 1.2] : theme.low)}, steep);
    ground *= mix(0.55, 1.0, smoothstep(-0.5, 0.7, up)); // wet sand
    diffuseColor.rgb *= ground;
    diffuseColor.a = 1.0;`)));
  const dataMap = (data, type) => { const t = new THREE.DataTexture(data, nx, nz, type ? THREE.RedFormat : THREE.RGBAFormat, type); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const depthMap = dataMap(depth), levelMap = dataMap(Uint16Array.from(levels, k => THREE.DataUtils.toHalfFloat(k)), THREE.HalfFloatType);

  // --- The sea: the same waves as the physics, shallow turquoise, foam at the shore, sun glitter. ---
  const seaSky = canvasTexture(256, 128, g => g.drawImage(skyTex.image, 0, 0, 256, 128)); // a small blurry sky to reflect
  seaSky.generateMipmaps = false;
  seaSky.minFilter = THREE.LinearFilter;
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: { value: 0 }, uDepth: { value: depthMap }, uBounds: { value: new THREE.Vector4(x0 - step / 2, z0 - step / 2, nx * step, nz * step) },
    uWater: { value: T('water') }, uFoam: { value: T('foam') }, uSky: { value: seaSky }, uSun: { value: theme.sun }, uLevel: { value: levelMap },
  };
  const f = n => n.toFixed(4);
  const waves = WAVES.map(([kx, kz, w, a]) => `${f(a)}*sin(p.x*${f(kx)}+p.z*${f(kz)}+uTime*${f(w)})`).join('+');
  const slope = k => WAVES.filter(w => w[k]).map(w => `${f(w[3] * w[k])}*cos(vPos.x*${f(w[0])}+vPos.z*${f(w[1])}+uTime*${f(w[2])})`).join('+');
  const SEA_STEP = 5;
  const seaGeo = new THREE.PlaneGeometry(1100, 1100, 1100 / SEA_STEP, 1100 / SEA_STEP);
  seaGeo.rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(seaGeo, new THREE.ShaderMaterial({
    uniforms, fog: true, transparent: true,
    vertexShader: `uniform float uTime; uniform sampler2D uLevel; uniform vec4 uBounds; varying vec3 vPos;
      #include <fog_pars_vertex>
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.0);
        p.y = ${waves} + ${course.levels ? 'texture2D(uLevel, clamp((p.xz - uBounds.xy) / uBounds.zw, 0.0, 1.0)).r' : '0.0'};
        vPos = p.xyz;
        vec4 mvPosition = viewMatrix * p;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; uniform sampler2D uDepth, uWater, uFoam, uSky; uniform vec4 uBounds; uniform vec3 uSun; varying vec3 vPos;
      #include <fog_pars_fragment>
      void main() {
        vec2 p = vPos.xz, uv = (p - uBounds.xy) / uBounds.zw;
        float d = (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) ? 1.0 : texture2D(uDepth, uv).r;
        // Two scrolling layers of the same painted tile, the classic trick, plus a big slow one to hide the repeats.
        vec3 a = texture2D(uWater, p * 0.050 + uTime * vec2(0.020, 0.028)).rgb, b = texture2D(uWater, p.yx * 0.083 - uTime * vec2(0.034, 0.018)).rgb, c = texture2D(uWater, p * 0.011 + uTime * 0.004).rgb;
        vec2 lean = (a.xy + b.xy + c.xy * 0.8 - 1.4) * 0.42;
        vec3 n = normalize(vec3(-(${slope(0)}) + lean.x, 1.0, -(${slope(1)}) + lean.y));
        vec3 view = normalize(cameraPosition - vPos), r = reflect(-view, n);
        r.y = abs(r.y);
        vec3 skyC = texture2D(uSky, vec2(atan(r.z, r.x) / 6.28318 + 0.5, asin(clamp(r.y, 0.0, 1.0)) / 3.14159 + 0.5)).rgb;
        float fres = 0.05 + 0.75 * pow(1.0 - max(dot(view, n), 0.0), 3.0);
        vec3 col = mix(vec3(${theme.shallow}), vec3(${theme.deep}), smoothstep(0.0, 0.9, d));
        col += a.b * b.b * vec3(0.40, 0.52, 0.42) * (1.0 - smoothstep(0.1, 0.8, d)) * 0.9; // light webbing on the shallows
        col *= 0.8 + (a.b + b.b) * 0.35;
        col = mix(col, skyC, fres);
        float glint = max(dot(r, uSun), 0.0);
        col += vec3(${theme.glint}) * (pow(glint, 220.0) * 3.0 + pow(glint, 18.0) * 0.22);
        float foamT = texture2D(uFoam, p * 0.12 + uTime * vec2(0.03, -0.02)).a, foamS = texture2D(uFoam, p * 0.05 - uTime * 0.01).a;
        float wash = 0.10 + 0.05 * sin(uTime * 1.3 + p.x * 0.05 + p.y * 0.04); // waves running up the beach
        float foam = smoothstep(wash, 0.0, d) * (0.35 + foamT) + smoothstep(0.05, 0.0, abs(d - wash - 0.07)) * foamT * 0.8;
        foam += foamT * foamS * smoothstep(0.55, 0.9, a.b + c.b) * 0.35;
        col = mix(col, vec3(0.74, 0.76, 0.70), clamp(foam, 0.0, 0.95));
        gl_FragColor = vec4(col, mix(0.62, 0.98, smoothstep(0.0, 0.45, d)));
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sea.material.depthWrite = false; // drawn before the wake and spray, and never slices through them
  sea.renderOrder = -1;
  sea.frustumCulled = false;
  group.add(sea);

  // --- Palms, bushes and rocks on the land. ---
  const spot = new THREE.Object3D(), tint = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), slopeN = new THREE.Vector3();
  const landN = land.attributes.normal;
  // Puts copies of some parts (all sharing one place each) on land between `near` and `far` metres from the shore.
  const scatter = (parts, count, near, far, big = 1, sink = 0.4, paint = null) => {
    if (!count) return;
    const insts = parts.map(([geo, material]) => new THREE.InstancedMesh(geo, material, count));
    const shade = new THREE.InstancedMesh(shadeGeo, shadeMat, count);
    let n = 0;
    for (let tries = 0; n < count && tries < count * 60; tries++) {
      const i = Math.floor(rand() * pos.count);
      if (dist[i] < near || dist[i] > far || pos.getY(i) - levels[i] < 0.2) continue;
      const size = big * (0.7 + rand() * 0.65);
      spot.position.set(pos.getX(i), pos.getY(i) + 0.12, pos.getZ(i));
      spot.quaternion.setFromUnitVectors(up, slopeN.fromBufferAttribute(landN, i));
      spot.scale.setScalar(size);
      spot.updateMatrix();
      shade.setMatrixAt(n, spot.matrix);
      spot.position.y -= sink;
      spot.rotation.set(rand() * 0.2 - 0.1, rand() * 7, rand() * 0.2 - 0.1);
      spot.updateMatrix();
      tint.setHSL(0.13 + rand() * 0.08, 0.25, 0.78 + rand() * 0.2);
      paint?.();
      for (const inst of insts) { inst.setMatrixAt(n, spot.matrix); inst.setColorAt(n, tint); }
      n++;
    }
    for (const inst of [...insts, shade]) { inst.count = n; group.add(inst); }
  };
  const shadeGeo = new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2); // soft blob shadows, as consoles did them
  const shadeMat = new THREE.MeshBasicMaterial({ map: blobTex, color: 0x0c1a10, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  const cutout = map => matte(0xffffff, map, { side: THREE.DoubleSide, alphaTest: 0.4 });
  const faceUp = geo => { const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return geo; }; // leaves lit evenly from above
  const bend = 1.5, trunk = new THREE.CylinderGeometry(0.2, 0.36, 7.6, 7, 6).translate(0, 3.8, 0), tp = trunk.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + bend * (tp.getY(i) / 7.6) ** 2);
  trunk.computeVertexNormals();
  const fronds = Array.from({ length: 10 }, (_, k) => {
    const g = new THREE.PlaneGeometry(4.4, 2, 5, 2).rotateX(-Math.PI / 2).translate(2.2, 0, 0), p = g.attributes.position, lift = k % 2 ? 0.75 : 0.3;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setXYZ(i, x * 0.92, x * lift - x * x * 0.21 - Math.abs(p.getZ(i)) * 0.45, p.getZ(i)); }
    return faceUp(g.rotateY(k * Math.PI / 5 + (k % 2) * 0.2)).translate(bend, 7.55, 0);
  });
  const barkTex = T('bark');
  barkTex.repeat.y = 2;
  scatter([[trunk, matte(0xffffff, barkTex)], [mergeGeometries(fronds), cutout(T('frond'))]], theme.palms, 7, 62, theme.tall ?? 1);
  const card = r => faceUp(new THREE.PlaneGeometry(3.2, 2.4).translate(0, 1.1, 0).rotateY(r));
  scatter([[mergeGeometries([card(0), card(1.05), card(2.1)]), cutout(T('bush'))]], theme.bushes, theme.tall ? 6 : 9, 50, (theme.tall ?? 1) * 0.9, 0.3);
  // One lumpy, smooth-shaded boulder, reused at every size.
  const rock = (() => {
    let g = new THREE.IcosahedronGeometry(1, 3);
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    g = mergeVertices(g);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.86 + 0.16 * Math.sin(x * 3.1 + y * 2.3) * Math.cos(z * 3.7 - y) + 0.07 * Math.sin(x * 9 + z * 7) * Math.sin(y * 8);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals();
    return g;
  })();
  scatter([[mergeGeometries([[0, 0], [1.1, 0.5], [0.3, 1.2]].map(([x, z]) => new THREE.CylinderGeometry(0.5, 0.5, 1.5, 12).translate(x, 1, z))), matte(0xe0b090, rustTex)]], theme.drums, 3, 9, 1, 0.2); // rusting oil drums on the beach
  scatter([[rock.clone().scale(2.3, 1.7, 2), theme.ice ? iceMat : rockMat]], theme.boulders, 4, 28);
  if (theme.containers) scatter([[new THREE.BoxGeometry(3, 3, 9).translate(0, 1.6, 0), matte(0xffffff, rustTex)]], theme.containers, 9, 60, 1, 0.2, () => tint.setHSL([0.03, 0.55, 0.1, 0.33, 0.6][Math.floor(rand() * 5)], 0.4, 0.42));

  // --- Course markers: buoys (red left, yellow right), turn arrows, the start gate. ---
  const m = course.main;
  const inCut = (x, z) => course.cuts.some(c => { const n = nearest(c.path, x, z); return n.d < n.p.w; });
  const buoy = new THREE.LatheGeometry([[0, -0.5], [0.95, -0.35], [1.05, 0.1], [0.8, 0.5], [0.45, 1.3], [0.3, 2.1], [0.32, 2.3], [0, 2.5]].map(p => new THREE.Vector2(...p)), 12);
  const bands = canvasTexture(4, 64, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 4, 64); g.fillStyle = '#888'; g.fillRect(0, 50, 4, 14); g.fillStyle = '#fff'; g.fillRect(0, 24, 4, 10); });
  for (const [dir, color] of [[-1, 0xb82a24], [1, 0xc98a18]]) {
    const inst = new THREE.InstancedMesh(buoy, shiny(color, bands, 0.18), Math.ceil(m.length / 9));
    let n = 0;
    for (let i = 4; i < m.length; i += 9) {
      const p = m[i], off = (p.w - 1) * dir, x = p.x - p.tz * off, z = p.z + p.tx * off;
      if (inCut(x, z) || piped(p.s)) continue; // a gap in the buoys is the only hint a shortcut gives
      spot.position.set(x, lev(p.s), z);
      spot.rotation.set(0, 0, 0);
      spot.scale.setScalar(1);
      spot.updateMatrix();
      inst.setMatrixAt(n++, spot.matrix);
    }
    inst.count = n;
    group.add(inst);
  }

  const arrowTex = dir => canvasTexture(128, 64, g => {
    g.fillStyle = '#16203c'; g.fillRect(0, 0, 128, 64);
    g.strokeStyle = '#ffc21a'; g.lineWidth = 12;
    if (dir < 0) { g.translate(128, 0); g.scale(-1, 1); }
    for (let x = 16; x < 100; x += 34) { g.beginPath(); g.moveTo(x, 6); g.lineTo(x + 24, 32); g.lineTo(x, 58); g.stroke(); }
  });
  const signMats = [-1, 1].map(d => shiny(0xffffff, arrowTex(d), 0.1, { emissive: 0xffffff, emissiveMap: arrowTex(d), emissiveIntensity: 0.35 }));
  const postGeo = new THREE.CylinderGeometry(0.13, 0.13, 6, 8);
  for (let i = 0, last = -30; i < m.length; i++) {
    const a = m[i], b = m[(i + 10) % m.length];
    const bend = Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz); // > 0 turns right
    if (Math.abs(bend) < 0.4 || i - last < 7) continue;
    last = i;
    const out = (b.w + 4) * (bend > 0 ? -1 : 1); // the outside of the turn
    const x = b.x - b.tz * out, z = b.z + b.tx * out;
    if (inCut(x, z) || piped(b.s)) continue;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), signMats[bend > 0 ? 1 : 0]);
    sign.position.set(x, lev(b.s) + 3.4, z);
    sign.lookAt(a.x, lev(b.s) + 3.4, a.z);
    group.add(sign);
    for (const px of [-2.6, 2.6]) mesh(postGeo, steel, px, -3, -0.12, sign);
  }

  const start = m[0], gate = new THREE.Group();
  gate.position.set(start.x, lev(0), start.z);
  gate.rotation.y = Math.atan2(start.tx, start.tz);
  for (const x of [-1, 1]) mesh(new THREE.CylinderGeometry(0.7, 0.9, 20, 14), steel, x * (start.w + 1), 8, 0, gate);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(start.w * 2 + 2, 3.5), new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide,
    map: canvasTexture(1024, 80, g => {
      const grad = g.createLinearGradient(0, 0, 0, 80);
      grad.addColorStop(0, '#c8434f'); grad.addColorStop(0.5, '#a01c2c'); grad.addColorStop(1, '#8c0a32');
      g.fillStyle = grad; g.fillRect(0, 0, 1024, 80);
      g.fillStyle = '#fff'; g.font = 'italic 900 56px system-ui, sans-serif'; g.textAlign = 'center';
      g.translate(1024, 0); g.scale(-1, 1); // boats see the back of this plane
      g.fillText(`★  ${course.def.name.toUpperCase()}  ★`, 512, 60);
    }),
  }));
  banner.position.y = 17; // above a phone's view of the start
  gate.add(banner);
  group.add(gate);


  // --- Things in the water. ---
  const dirt = matte(0x9a8a78, rustTex, { side: THREE.DoubleSide });
  for (const o of course.blocks) {
    if (o.kind === 'leg') continue; // the long-necks stand on these
    const m = theme.ice ? berg(o.r, rand) : new THREE.Mesh(rock, rockMat);
    if (!theme.ice) { m.scale.set(o.r * 1.15, o.r * 1.5, o.r * 1.15); m.rotation.y = rand() * 6; }
    m.position.set(o.x, o.level, o.z);
    group.add(m);
    if (o.sway) live.push(run => { const [x, z] = blockAt(o, run.t); m.position.set(x, o.level + Math.sin(run.t + o.at * 30) * 0.2, z); m.rotation.z = Math.sin(run.t * 0.7 + o.at * 20) * 0.05; });
  }

  // --- Sights. ---
  const landAt = (x, z) => pos.getY(Math.round((z - z0) / step) * nx + Math.round((x - x0) / step));
  // A place beside the loop: `at` round it, on the side (-1 left, 1 right), `off` metres in from the water's edge.
  const beside = (f, side, off) => { const p = m[Math.round(f * (m.length - 1))], k = (p.w + off) * side; return { x: p.x - p.tz * k, z: p.z + p.tx * k, y: lev(p.s), turn: Math.atan2(p.tx, p.tz), p }; };
  // A tapering limb through some points: necks, tails, legs, ribs, tusks. radii are spread evenly along it.
  const limb = (points, radii, sides = 10) => {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), N = points.length * 5, g = new THREE.TubeGeometry(curve, N, 1, sides), q = g.attributes.position, c = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      curve.getPointAt(i / N, c);
      const f = i / N * (radii.length - 1), a = Math.min(radii.length - 2, Math.floor(f)), r = radii[a] + (radii[a + 1] - radii[a]) * (f - a);
      for (let k = 0; k <= sides; k++) { const j = i * (sides + 1) + k; q.setXYZ(j, c.x + (q.getX(j) - c.x) * r, c.y + (q.getY(j) - c.y) * r, c.z + (q.getZ(j) - c.z) * r); }
    }
    g.computeVertexNormals();
    return g;
  };
  const waterfall = (x, y, z, turn, w, h) => {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, opacity: 0.96, side: THREE.DoubleSide, depthWrite: false }));
    f.position.set(x, y, z);
    f.rotation.y = turn;
    f.renderOrder = 2;
    group.add(f);
    const dx = Math.cos(turn), dz = -Math.sin(turn);
    for (let i = 0; i < 9; i++) {
      const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: T('puff'), transparent: true, opacity: 0.5, depthWrite: false })), off = (i - 4) * w * 0.12;
      p.position.set(x + dx * off, 0, z + dz * off);
      p.renderOrder = 3;
      group.add(p);
      live.push((run, clock) => { const k = (clock * 0.7 + i * 0.37) % 1; p.scale.setScalar(3 + k * 4); p.position.y = y - h / 2 + 0.6 + k * 1.6; p.material.opacity = 0.55 * (1 - k); });
    }
    return f;
  };
  const fallTex = T('fall');
  live.push((run, clock) => { fallTex.offset.y = clock * 1.1; });
  const wood = matte(0xb08a62, plankTex, { side: THREE.DoubleSide });
  const wallTex = T('hutWall'), thatchTex = T('thatch');
  thatchTex.repeat.set(4, 1);
  const roof = matte(0xb0a288, thatchTex, { side: THREE.DoubleSide }), tin = matte(0xa88c78, rustTex, { side: THREE.DoubleSide });
  const hut = (x, z, color, tinRoof, turn = Math.round(rand() * 4) * Math.PI / 2 + 0.2) => {
    const hut = new THREE.Group(), y = landAt(x, z);
    mesh(new THREE.BoxGeometry(6.4, 4.6, 6.4), matte(color, wallTex), 0, 2.6, 0, hut);
    mesh(new THREE.BoxGeometry(8.4, 0.4, 8.4), wood, 0, 0.3, 0, hut);
    mesh(new THREE.ConeGeometry(6.6, 3.4, 4, 3).rotateY(Math.PI / 4), tinRoof ? tin : roof, 0, 6.5, 0, hut);
    for (const px of [-3.9, 3.9]) for (const pz of [-3.9, 3.9]) mesh(new THREE.CylinderGeometry(0.16, 0.16, 5, 6), wood, px, 2.4, pz, hut);
    hut.position.set(x, y, z);
    hut.rotation.y = turn;
    group.add(hut);
  };
  // An old cargo ship: hull ribs from stern to bow, a bridge, a funnel, masts. Rusted, and usually leaning.
  const ship = (len, color, x, y, z, turn, lean = 0, hollow = false) => {
    const s = new THREE.Group(), B = len * 0.085, H = len * 0.12, v = [], uv = [], idx = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, w = B * Math.min(1, 0.72 + t * 1.6) * (1 - Math.max(0, (t - 0.7) / 0.3) ** 2) + 0.05, top = H * (1 + 0.35 * Math.max(0, (t - 0.75) / 0.25) ** 2), keel = -H * 0.45;
      [[-w, top], [-w * 0.97, H * 0.3], [-w * 0.7, keel], [w * 0.7, keel], [w * 0.97, H * 0.3], [w, top]].forEach(([px, py], k) => { v.push(px, py, (t - 0.5) * len); uv.push(t * len / 9, k * 0.8); });
      if (i) for (let k = 0; k < 5; k++) { const a = i * 6 + k, b = a - 6; idx.push(b, a, b + 1, b + 1, a, a + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const skin = matte(color, rustTex, { side: THREE.DoubleSide }), pale = matte(0xc8bca8, rustTex);
    mesh(g, skin, 0, 0, 0, s);
    if (!hollow) {
      mesh(new THREE.PlaneGeometry(B * 1.9, len * 0.82).rotateX(-Math.PI / 2), dirt, 0, H * 0.92, -len * 0.04, s);
      for (const [w, h, d, py] of [[1.7, 0.5, 0.13, 1.2], [1.4, 0.45, 0.1, 1.68], [1.6, 0.25, 0.07, 2.02]]) mesh(new THREE.BoxGeometry(B * w, H * h, len * d), pale, 0, H * py, -len * 0.33, s);
      mesh(new THREE.BoxGeometry(B * 1.62, H * 0.14, len * 0.072), 0x14181c, 0, H * 2.03, -len * 0.33, s);
      mesh(new THREE.CylinderGeometry(B * 0.26, B * 0.3, H * 0.9, 12), matte(0x8a3a28, rustTex), 0, H * 2.1, -len * 0.42, s);
      for (const f of [0, 0.22]) { mesh(new THREE.CylinderGeometry(0.2, 0.32, H * 1.7, 7), steel, 0, H * 1.7, len * f, s); mesh(new THREE.CylinderGeometry(0.12, 0.12, len * 0.14, 6).rotateX(1.1), steel, 0, H * 1.9, len * (f + 0.05), s); }
    }
    s.position.set(x, y, z);
    s.rotation.set(0, turn, lean);
    group.add(s);
    return s;
  };
  const SIGHTS = {
    cay() {
      lighthouse(200, 440);
      const wreck = new THREE.Group();
  mesh(new THREE.CylinderGeometry(4, 2.4, 18, 14).scale(1, 1, 0.7).rotateX(Math.PI / 2), wood, 0, 0, 0, wreck);
  mesh(new THREE.CylinderGeometry(0.3, 0.4, 14, 8), wood, 0, 8, 2, wreck);
  mesh(new THREE.CylinderGeometry(0.15, 0.15, 7, 6).rotateZ(Math.PI / 2), wood, 0, 13, 2, wreck);
  const sail = mesh(new THREE.PlaneGeometry(6, 5, 6, 6), matte(0xa89a7c, null, { side: THREE.DoubleSide }), 0, 10.4, 2, wreck), sp0 = sail.geometry.attributes.position;
  for (let i = 0; i < sp0.count; i++) sp0.setZ(i, Math.cos(sp0.getX(i) * 0.5) * Math.cos(sp0.getY(i) * 0.5) * 1.3);
  sail.geometry.computeVertexNormals();
  wreck.position.set(384, 0.5, -215);
  wreck.rotation.set(0.1, -0.8, 0.28);
  group.add(wreck);
      [[-45, 90, 0xb87a66], [-50, 115, 0x7fa09a], [42, 40, 0xb8a064], [455, -200, 0x968aa0], [80, -372, 0xb87a66], [-34, -120, 0x7fa09a], [-60, -180, 0xb8a064], [558, -90, 0xb87a66]].forEach(([x, z, color], i) => hut(x, z, color, i % 2));
      // The cave: a rock roof, and a waterfall hiding its mouth.
      const path = course.cuts[0].path, mouth = Math.floor(path.length * 0.2), fp = path[mouth - 1];
      tunnel(path, mouth, path.length * 0.76, rockMat);
      waterfall(fp.x, 6, fp.z, Math.atan2(fp.tx, fp.tz), fp.w * 2 + 4, 13);
    },
    isles() {
      for (const [f, side, off] of [[0.03, 1, 16], [0.32, -1, 15], [0.63, -1, 16]]) { const b = beside(f, side, off); hut(b.x, b.z, [0xb87a66, 0x7fa09a, 0xb8a064][Math.floor(f * 9) % 3], false, b.turn); }
      const l = beside(0.235, -1, 17); lighthouse(l.x, l.z);
      // A signpost island at each fork: tall arches of rock where the ways part.
      for (const c of course.cuts) { const a = c.path[12], arch = limb([[-c.path[12].w - 3, -3, 0], [-c.path[12].w, 9, 0], [0, 14, 1], [a.w, 9, 0], [a.w + 3, -3, 0]], [4, 2.8, 2, 2.8, 4], 9), o = mesh(arch, rockMat, a.x, 0, a.z); o.rotation.y = Math.atan2(a.tx, a.tz); }
      ship(46, 0x9a5a40, ...(b => [b.x, 0.5, b.z, b.turn + 0.7, 0.3])(beside(0.71, -1, 20)));
    },
    yard() {
      const colors = [0xa04a30, 0x6a7a80, 0x8a6038, 0x54606a, 0xb06038];
      [[0.03, -1, 90, 14], [0.09, 1, 70, 12], [0.17, -1, 105, 17], [0.26, 1, 80, 14], [0.3, -1, 95, 16], [0.38, 1, 76, 13], [0.43, -1, 110, 18], [0.52, -1, 84, 14], [0.58, 1, 92, 16], [0.66, 1, 100, 17], [0.75, -1, 80, 14], [0.8, 1, 90, 15], [0.98, 1, 86, 14]].forEach(([f, side, len, off], i) => {
        const b = beside(f, side, off);
        ship(len, colors[i % 5], b.x, b.y + 1, b.z, b.turn + (i % 3 - 1) * 0.12 + (i % 2) * Math.PI, side * (0.08 + (i % 4) * 0.06));
      });
      for (const [f, side] of [[0.06, 1], [0.21, 1], [0.35, 1], [0.6, -1], [0.72, 1]]) crane(beside(f, side, 26));
      // The two drops: a sheet of water off each lip.
      for (let i = 1; i < course.levels.length; i++) {
        const a = course.levels[i - 1], b = course.levels[i], h = a.y - b.y;
        if (h < 5) continue;
        const p = m.reduce((k, q) => Math.abs(q.s - b.s) < Math.abs(k.s - b.s) ? q : k);
        waterfall(p.x + p.tx * 2.5, (a.y + b.y) / 2 - 0.3, p.z + p.tz * 2.5, Math.atan2(p.tx, p.tz), p.w * 2 + 2, h + 0.6);
        const beam = new THREE.Group(); // a striped gantry warns you
        for (const x of [-1, 1]) mesh(new THREE.CylinderGeometry(0.6, 0.8, 22, 10), steel, x * (p.w + 2), 4, 0, beam);
        mesh(new THREE.BoxGeometry(p.w * 2 + 6, 1.8, 0.8), new THREE.MeshBasicMaterial({ map: hazard }), 0, 13, 0, beam);
        beam.position.set(p.x - p.tx * 14, a.y, p.z - p.tz * 14);
        beam.rotation.y = Math.atan2(p.tx, p.tz);
        group.add(beam);
      }
      // The pipe: a rusted tube with lights racing up it.
      const inside = m.filter(p => p.s > course.pipe.from && p.s < course.pipe.to + 1.5), curve = new THREE.CatmullRomCurve3(inside.map(p => new THREE.Vector3(p.x, lev(p.s) + 3.5, p.z))), R = 11;
      mesh(new THREE.TubeGeometry(curve, 60, R, 22), matte(0xb08468, rustTex, { side: THREE.DoubleSide, emissive: 0x1c120c }));
      rustTex.wrapS = rustTex.wrapT = THREE.RepeatWrapping;
      for (let i = 0; i <= 12; i++) {
        const p = curve.getPointAt(i / 12), q = curve.getTangentAt(i / 12), end = i % 12 === 0, ring = mesh(new THREE.TorusGeometry(end ? R + 0.3 : R - 0.35, end ? 0.9 : 0.22, 8, 30), end ? steel : new THREE.MeshBasicMaterial({ color: 0xffa030 }), p.x, p.y, p.z);
        ring.lookAt(p.x + q.x, p.y + q.y, p.z + q.z);
        if (!end) live.push((run, clock) => ring.material.color.setHSL(0.09, 1, 0.18 + 0.5 * Math.max(0, Math.cos(clock * 9 - i * 0.9)) ** 3));
      }
      // The way through a hollow hull, light coming in between the plates.
      const path = course.cuts[0].path, a = Math.floor(path.length * 0.3), b = Math.floor(path.length * 0.72);
      for (let i = a; i < b; i += 3) {
        const p = path[i], g = mesh(limb([[-p.w - 1.5, -4, 0], [-p.w - 2.5, 5, 0], [-p.w * 0.6, 12, 0], [0, 14, 0], [p.w * 0.6, 12, 0], [p.w + 2.5, 5, 0], [p.w + 1.5, -4, 0]], [0.7, 0.6, 0.5, 0.5, 0.5, 0.6, 0.7], 6), steel, p.x, 0, p.z);
        g.rotation.y = Math.atan2(p.tx, p.tz);
        if (i % 2 === 0) for (const side of [-1, 1]) { const plate = mesh(new THREE.PlaneGeometry(17, 13), dirt, p.x - p.tz * (p.w + 2) * side, 4, p.z + p.tx * (p.w + 2) * side); plate.rotation.y = Math.atan2(p.tx, p.tz) + Math.PI / 2; }
        if (i % 2) { const roof = mesh(new THREE.PlaneGeometry(p.w * 1.7, 7).rotateX(Math.PI / 2), dirt, p.x, 13.2, p.z); roof.rotation.y = Math.atan2(p.tx, p.tz); }
      }
    },
    dino() {
      const hide = T('hide'), skin = c => matte(c, hide, { emissive: 0x0a0c08 }), bone = matte(0xe6dcc0, T('snow'), { emissive: 0x1c1810 }), eyes = new THREE.MeshBasicMaterial({ color: 0xffc020 });
      hide.repeat.set(2, 3);
      const ball = (r, sx, sy, sz, mat, x, y, z, parent) => mesh(new THREE.SphereGeometry(r, 18, 12).scale(sx, sy, sz), mat, x, y, z, parent);
      // Long-necks, standing in the channel with their feet where the rules say.
      course.herd.forEach((h, n) => {
        const d = new THREE.Group(), s = skin([0x7c8a6a, 0x8a7c5e, 0x6c8084][n % 3]), neck = new THREE.Group();
        for (const x of [-6, 6]) for (const z of [-5, 5]) mesh(limb([[x * 0.62, 17, z * 0.9], [x * 0.95, 11, z], [x, 5, z], [x, -4, z]], [2.4, 1.9, 1.25, 1.6]), s, 0, 0, 0, d);
        ball(1, 6, 5.4, 10.5, s, 0, 18, 0, d);
        mesh(limb([[0, 19, -8], [0, 17, -16], [2, 13, -24], [5, 11, -32]], [3.4, 2.2, 1.1, 0.2]), s, 0, 0, 0, d);
        neck.position.set(0, 20, 8);
        mesh(limb([[0, -1, -2], [0, 5, 5], [0, 14, 9], [0, 20, 13]], [3.4, 2.2, 1.4, 1.2]), s, 0, 0, 0, neck);
        ball(1, 1.5, 1.3, 2.6, s, 0, 20.4, 15, neck);
        for (const x of [-1.3, 1.3]) ball(0.28, 1, 1, 1, eyes, x, 21, 15.6, neck);
        d.add(neck);
        d.position.set(h.x, h.level, h.z);
        d.rotation.y = Math.atan2(h.tx, h.tz) + (n % 2) * Math.PI;
        group.add(d);
        live.push((run, clock) => { neck.rotation.y = Math.sin(clock * 0.4 + n) * 0.35; neck.rotation.x = Math.sin(clock * 0.3 + n * 2) * 0.12; });
      });
      // Hunters on the banks: they lunge and snap as you pass.
      [[0.1, -1, 0x5c6a3c], [0.33, 1, 0x7a5236], [0.54, 1, 0x5c6a3c], [0.68, -1, 0x6a4a44], [0.92, 1, 0x7a5236]].forEach(([f, side, color]) => {
        const b = beside(f, side, 7), d = new THREE.Group(), s = skin(color), head = new THREE.Group(), jaw = new THREE.Group();
        for (const x of [-1.7, 1.7]) mesh(limb([[x, 7.5, -0.5], [x * 1.1, 4.5, 1.2], [x, 2, -0.8], [x, 0, 0.8]], [1.7, 1.2, 0.6, 0.9]), s, 0, 0, 0, d);
        mesh(limb([[0, 7, -11], [0, 7.4, -6], [0, 8, -1], [0, 9.5, 3], [0, 12, 5.2]], [0.2, 1.3, 2.7, 2.3, 1.5]), s, 0, 0, 0, d);
        for (const x of [-1.4, 1.4]) mesh(limb([[x, 8.6, 3.4], [x * 1.2, 7.6, 4.6], [x, 7.2, 5.3]], [0.4, 0.28, 0.12]), s, 0, 0, 0, d);
        head.position.set(0, 12.6, 5.4);
        mesh(new THREE.BoxGeometry(2.3, 1.7, 4.6, 3, 2, 3), s, 0, 0.5, 1.8, head);
        ball(1, 1.35, 1.2, 1.6, s, 0, 0.7, 0, head);
        mesh(new THREE.BoxGeometry(1.9, 0.7, 4), s, 0, -0.35, 1.9, jaw);
        for (const x of [-0.95, 0.95]) for (let i = 0; i < 6; i++) { mesh(new THREE.ConeGeometry(0.16, 0.6, 5).rotateX(Math.PI), bone, x, -0.55, 0.9 + i * 0.55, head); mesh(new THREE.ConeGeometry(0.13, 0.45, 5), bone, x * 0.85, 0.15, 1.1 + i * 0.5, jaw); }
        for (const x of [-1.2, 1.2]) ball(0.26, 1, 1, 1, eyes, x, 1.15, 1, head);
        jaw.position.y = -0.5;
        head.add(jaw);
        d.add(head);
        d.position.set(b.x, landAt(b.x, b.z) - 0.2, b.z);
        d.rotation.y = Math.atan2(-(b.x - b.p.x), -(b.z - b.p.z));
        group.add(d);
        const bx = b.x, bz = b.z, dx = Math.sin(d.rotation.y), dz = Math.cos(d.rotation.y);
        let near = 0;
        live.push((run, clock) => { near += ((Math.hypot(run.x - bx, run.z - bz) < 75 ? 1 : 0) - near) * 0.08; jaw.rotation.x = 0.1 + near * (0.45 + 0.3 * Math.sin(clock * 11)); head.rotation.x = -near * 0.25 + Math.sin(clock) * 0.06; d.position.x = bx + dx * near * 3; d.position.z = bz + dz * near * 3; });
      });
      // Flyers, circling.
      const wing = matte(0x8a6a50, hide, { side: THREE.DoubleSide });
      for (let i = 0; i < 6; i++) {
        const b = beside(i / 6 + 0.05, 1, 0), f = new THREE.Group(), wings = [-1, 1].map(s => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 1.4, s * 5.5, 0, 0.4, 0, 0, -1.6, s * 5.5, 0, 0.4, s * 2.6, 0, -1.6, 0, 0, -1.6], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1], 2)); g.computeVertexNormals(); return mesh(g, wing, 0, 0, 0, f); });
        mesh(limb([[0, 0, -2], [0, 0.1, 0], [0, 0.4, 2], [0, 0.3, 4.4]], [0.2, 0.6, 0.45, 0.05], 7), wing, 0, 0, 0, f);
        group.add(f);
        live.push((run, clock) => { const a = clock * 0.35 + i; f.position.set(b.x + Math.cos(a) * 38, 24 + i * 2 + Math.sin(a * 2) * 3, b.z + Math.sin(a) * 38); f.rotation.set(0, -a, 0.3); wings.forEach((w, k) => { w.rotation.z = (k ? 1 : -1) * Math.sin(clock * 5 + i) * 0.5; }); });
      }
      // The volcano, smoking behind it all.
      const vy = 0, cone = mesh(new THREE.CylinderGeometry(14, 130, 130, 26, 6, true), rockMat, 300, vy + 60, 60), cp = cone.geometry.attributes.position;
      for (let i = 0; i < cp.count; i++) { const k = 1 + 0.16 * Math.sin(Math.atan2(cp.getZ(i), cp.getX(i)) * 7); cp.setX(i, cp.getX(i) * k * 0.62); cp.setZ(i, cp.getZ(i) * k * 0.62); }
      cone.geometry.computeVertexNormals();
      mesh(new THREE.CircleGeometry(9, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a20 }), 300, 122, 60);
      for (let i = 0; i < 6; i++) { const lava = mesh(limb([[Math.cos(i) * 8, 124, Math.sin(i) * 8], [Math.cos(i) * 22, 95, Math.sin(i) * 22], [Math.cos(i + 0.15) * 40, 60, Math.sin(i + 0.15) * 40]], [1.6, 1.3, 0.3], 6), new THREE.MeshBasicMaterial({ color: 0xff5a18 }), 300, 0, 60); lava.scale.y = i % 2 ? 1 : 1.01; }
      for (let i = 0; i < 10; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T('puff'), color: 0x5a5450, transparent: true, depthWrite: false, fog: false })); group.add(s); live.push((run, clock) => { const k = (clock * 0.05 + i / 10) % 1; s.position.set(300 + k * 60, 126 + k * 90, 60 + Math.sin(i * 9) * 9); s.scale.setScalar(22 + k * 60); s.material.opacity = 0.75 * (1 - k); }); }
      // The rib cage over the hidden way, and the park's broken fence and gate.
      const path = course.cuts[0].path;
      for (let i = Math.floor(path.length * 0.28); i < path.length * 0.74; i += 3) {
        const p = path[i], k = p.w + 1.5;
        for (const s of [-1, 1]) { const r = mesh(limb([[s * k * 0.7, -3, 0], [s * (k + 1.5), 4, 0], [s * k * 0.8, 11, 0], [s * 0.6, 14.5, 0]], [0.35, 0.8, 0.8, 0.6], 7), bone, p.x, 0, p.z); r.rotation.y = Math.atan2(p.tx, p.tz); }
        ball(1.3, 1, 0.9, 1.7, bone, p.x, 15, p.z).rotation.y = Math.atan2(p.tx, p.tz);
      }
      for (const x of [-1, 1]) { const g = beside(0, x, 2.5); mesh(new THREE.BoxGeometry(5, 26, 5), matte(0x8a7a5e, plankTex), g.x, 11, g.z); mesh(new THREE.ConeGeometry(1.2, 3.4, 9), new THREE.MeshBasicMaterial({ color: 0xffa030 }), g.x, 25.6, g.z); }
      for (let i = 0; i < 60; i++) { const b = beside((i * 0.0043 + 0.02) % 1, i % 2 ? 1 : -1, 9); if (inland(b.x, b.z) < 5) continue; const post = mesh(postGeo, steel, b.x, landAt(b.x, b.z) + 1.5, b.z); post.rotation.z = i % 7 === 0 ? 0.7 : 0; }
    },
    ice() {
      // Great bergs standing off the course, a ship the ice caught, penguins.
      for (let i = 0; i < 26; i++) { const f = i / 26 + 0.02, b = beside(f, i % 2 ? 1 : -1, 26 + rand() * 30); if (inland(b.x, b.z) < 16) continue; const g = berg(12 + rand() * 13, rand); g.position.set(b.x, 1, b.z); group.add(g); }
      ship(80, 0x7a4a40, ...(b => [b.x, 2, b.z, b.turn + 0.4, 0.22])(beside(0.4, 1, 20)));
      const l = beside(0.62, 1, 18); lighthouse(l.x, l.z);
      const path = course.cuts[0].path;
      tunnel(path, Math.floor(path.length * 0.25), path.length * 0.75, iceMat);
      const birds = [];
      for (let i = 0; i < 90; i++) { const b = beside(Math.floor(i / 6) / 15 + (i % 6) * 0.002 + 0.01, i % 12 < 6 ? 1 : -1, 4.5 + rand() * 4); if (inland(b.x, b.z) > 3) birds.push([b.x, landAt(b.x, b.z), b.z, rand() * 7]); }
      for (const [geo, color] of [[new THREE.CapsuleGeometry(0.42, 0.75, 4, 9).translate(0, 0.8, 0), 0x15181e], [new THREE.CapsuleGeometry(0.33, 0.6, 4, 9).translate(0, 0.72, 0.16), 0xf2f2ec], [new THREE.ConeGeometry(0.11, 0.4, 6).rotateX(Math.PI / 2).translate(0, 1.32, 0.52), 0xf09a28]]) {
        const inst = new THREE.InstancedMesh(geo, matte(color), birds.length);
        birds.forEach(([x, y, z, r], i) => { spot.position.set(x, y, z); spot.rotation.set(0, r, 0); spot.scale.setScalar(1.25); spot.updateMatrix(); inst.setMatrixAt(i, spot.matrix); });
        group.add(inst);
      }
      // Snow, blowing past the camera.
      const N = 500, sp = new Float32Array(N * 3).map(() => rand() * 60), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(sp, 3));
      const flakes = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.32, map: blobTex, transparent: true, opacity: 0.85, depthWrite: false }));
      flakes.frustumCulled = false;
      group.add(flakes);
      live.push((run, clock) => { for (let i = 0; i < N; i++) { const w = (v, o) => ((v - o) % 60 + 60) % 60 - 30; flakes.geometry.attributes.position.setXYZ(i, run.x + w(sp0[i * 3] + clock * 5, run.x), 2 + ((sp0[i * 3 + 1] - clock * 7) % 28 + 28) % 28, run.z + w(sp0[i * 3 + 2], run.z)); } flakes.geometry.attributes.position.needsUpdate = true; });
      const sp0 = sp.slice();
    },
  };
  const hazard = canvasTexture(512, 32, g => { g.fillStyle = '#e0a020'; g.fillRect(0, 0, 512, 32); g.fillStyle = '#17191c'; for (let x = -32; x < 512; x += 48) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 32, 0); g.lineTo(x + 56, 0); g.lineTo(x + 24, 32); g.fill(); } });
  function lighthouse(x, z) {
  const lightY = landAt(x, z);
  const towerTex = canvasTexture(8, 128, g => { for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#c81e2e' : '#f4f0e6'; g.fillRect(0, i * 21.4, 8, 22); } });
  mesh(new THREE.CylinderGeometry(1.9, 3.4, 26, 18), matte(0xffffff, towerTex), x, lightY + 12, z);
  mesh(new THREE.CylinderGeometry(2.9, 2.9, 0.5, 18), steel, x, lightY + 25, z);
  mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.6, 12), new THREE.MeshBasicMaterial({ color: 0xfff2b8 }), x, lightY + 26.5, z);
  mesh(new THREE.ConeGeometry(2.1, 1.8, 14), shiny(0xc81e2e), x, lightY + 28.7, z);
  }
  function crane(b) {
    const c = new THREE.Group(), paint = matte(0xc89030, rustTex), y = landAt(b.x, b.z);
    for (const x of [-3, 3]) for (const z of [-3, 3]) mesh(new THREE.BoxGeometry(0.7, 30, 0.7), paint, x, 14, z, c);
    for (let k = 0; k < 5; k++) for (const z of [-3, 3]) mesh(new THREE.BoxGeometry(8.4, 0.4, 0.4), paint, 0, 3 + k * 6, z, c).rotation.z = k % 2 ? 0.7 : -0.7;
    mesh(new THREE.BoxGeometry(4, 3.4, 5), paint, 0, 31, 0, c);
    mesh(new THREE.BoxGeometry(1.4, 1.6, 46), paint, 0, 33.5, 14, c);
    mesh(new THREE.CylinderGeometry(0.08, 0.08, 16, 5), steel, 0, 25, 30, c);
    mesh(new THREE.BoxGeometry(5, 2.6, 2.6), matte(0x5a7078, rustTex), 0, 16, 30, c);
    c.position.set(b.x, y, b.z);
    c.rotation.y = Math.atan2(b.p.x - b.x, b.p.z - b.z);
    group.add(c);
  }
  // Boulders heaped over a cut from point a to point b: a tunnel.
  function tunnel(path, a, b, material) {
    const rocks = [];
    const heap = (p, off, y, sx, sy) => rocks.push([p.x - p.tz * off, y, p.z + p.tx * off, sx, sy]);
    for (let i = a; i < b; i += 2) { const p = path[i]; heap(p, p.w + 4, 4, 4.5, 8); heap(p, -p.w - 4, 4, 4.5, 8); heap(p, rand() * 6 - 3, 14.5, p.w * 1.1, 4); }
    const inst = new THREE.InstancedMesh(rock, material, rocks.length);
    rocks.forEach(([x, y, z, sx, sy], i) => { spot.position.set(x, y, z); spot.rotation.set(0, rand() * 6, 0); spot.scale.set(sx * 1.12, sy * 1.12, sx * 1.12); spot.updateMatrix(); inst.setMatrixAt(i, spot.matrix); });
    group.add(inst);
  }
  // A berg: a chunk of ice with flat broken faces, wider at the water.
  function berg(r, rnd) {
    const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, seen = {};
    for (let i = 0; i < p.count; i++) { const key = [p.getX(i), p.getY(i), p.getZ(i)].map(k => k.toFixed(2)).join(), k = seen[key] ??= 0.78 + rnd() * 0.5, y = p.getY(i); p.setXYZ(i, p.getX(i) * k * (y > 0.3 ? 0.75 : 1.12), y * k * 1.25, p.getZ(i) * k * (y > 0.3 ? 0.75 : 1.12)); }
    g.computeVertexNormals(); // not joined up, so every face stays flat
    const b = new THREE.Mesh(g, iceMat), out = new THREE.Group();
    b.scale.setScalar(r);
    b.rotation.y = rnd() * 6;
    out.add(b);
    return out;
  }
  SIGHTS[course.id]();

  // --- Ramps and boost cans. ---
  const stripes = canvasTexture(128, 128, g => { // painted boards
    g.drawImage(plankTex.image, 0, 0);
    g.fillStyle = 'rgb(170 28 40 / .8)'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgb(255 255 255 / .92)'; g.beginPath(); g.moveTo(0, 88); g.lineTo(64, 32); g.lineTo(128, 88); g.lineTo(128, 120); g.lineTo(64, 64); g.lineTo(0, 120); g.fill();
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgb(${60 + rand() * 50} ${46 + rand() * 30} ${32 + rand() * 20} / .6)`; g.fillRect(rand() * 128, rand() * 128, 2 + rand() * 12, 1 + rand() * 3); } // paint worn through
    g.fillStyle = 'rgb(20 12 10 / .6)'; for (let y = 0; y < 128; y += 21.3) g.fillRect(0, y, 128, 2);
  }, true);
  stripes.repeat.set(3, 2);
  for (const r of course.ramps) {
    // A wedge 9 m long rising to 2.2 m, its top edge where the sim launches the boat.
    const hw = r.w * 0.75, g = new THREE.BufferGeometry();
    const v = [[-hw, -0.4, -9], [hw, -0.4, -9], [-hw, 2.2, 0], [hw, 2.2, 0], [-hw, -0.4, 0], [hw, -0.4, 0]];
    const tris = [[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5], [0, 4, 2], [1, 3, 5]].flat();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flatMap(i => v[i]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(tris.flatMap(i => [(v[i][0] + hw) / (2 * hw), 1 + v[i][2] / 9]), 2));
    g.computeVertexNormals();
    const ramp = new THREE.Mesh(g, matte(0xffffff, stripes, { side: THREE.DoubleSide }));
    ramp.position.set(r.x, r.level, r.z);
    ramp.rotation.y = Math.atan2(r.tx, r.tz);
    group.add(ramp);
  }
  const cans = course.cans.map(c => {
    const g = new THREE.Group(), color = c.big ? 0xff2a1c : 0x1cc8f0, k = c.big ? 1.4 : 1;
    mesh(new THREE.CapsuleGeometry(0.62 * k, 1.1 * k, 6, 16), shiny(color, null, 0.35, { emissive: color, emissiveIntensity: 0.35 }), 0, 0, 0, g);
    mesh(new THREE.CylinderGeometry(0.65 * k, 0.65 * k, 0.35 * k, 16), steel, 0, 0, 0, g);
    mesh(new THREE.CylinderGeometry(0.2 * k, 0.26 * k, 0.5 * k, 10), steel, 0, 1.3 * k, 0, g);
    mesh(new THREE.TorusGeometry(1.7 * k, 0.1, 8, 28), shiny(0xffd040, null, 0.5, { emissive: 0x9a6400 }), 0, 0, 0, g);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: blobTex, color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.setScalar(5 * k);
    g.add(glow);
    g.position.set(c.x, 0, c.z);
    group.add(g);
    return g;
  });


  live.push((run, clock) => cans.forEach((g, i) => {
    const c = course.cans[i];
    g.visible = !run.taken.has(`${run.lap}:${i}`);
    g.rotation.y = clock * 2.5;
    g.position.y = c.level + (c.y || 0) + 1.6 + Math.sin(clock * 3 + i) * 0.25;
  }));

  return {
    group, theme, sky: skyTex,
    update(run, clock) {
      uniforms.uTime.value = run.t;
      sea.position.set(Math.round(run.x / SEA_STEP) * SEA_STEP, 0, Math.round(run.z / SEA_STEP) * SEA_STEP);
      for (const f of live) f(run, clock);
    },
    dispose() { group.traverse(o => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); for (const k of [o.material].flat()) k?.dispose(); }); for (const t of [depthMap, levelMap, seaSky]) t.dispose(); },
  };
}
