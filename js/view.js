// Everything you see: the sea, the cay, the boat, spray and the chase camera. Reads the run from sim.js.
// The look is PlayStation 2: painted textures, smooth shading, reflections, haze, glare and a soft 480-line picture.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as tex from './textures.js';
import { createPicture } from './picture.js';

const { rand, canvasTexture } = tex;
const HAZE = '#c3dde4';
const SUN = new THREE.Vector3(-0.42, 0.36, 0.83).normalize();
const BOUNDS = { x0: -190, x1: 720, z0: -520, z1: 580, step: 5 };

export function createView(canvas, course) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  const picture = createPicture(renderer);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 90, 520);
  const camera = new THREE.PerspectiveCamera(65, 1, 0.3, 1500);
  scene.add(new THREE.HemisphereLight(0xd4ecff, 0x8a7a50, 1.9));
  const sun = new THREE.DirectionalLight(0xffe2b0, 2.6);
  sun.position.copy(SUN).setY(0.75); // a little higher than it looks, so the near side of things isn't black
  scene.add(sun);
  const skyTex = tex.sky(SUN);
  scene.background = skyTex;

  const matte = (color, map = null, more) => new THREE.MeshLambertMaterial({ color, map, ...more });
  const shiny = (color, map = null, reflectivity = 0.28, more) => new THREE.MeshPhongMaterial({ color, map, envMap: skyTex, reflectivity: reflectivity * 0.45, combine: THREE.MixOperation, specular: 0xfff4d8, shininess: 70, ...more });
  const mesh = (geo, material, x = 0, y = 0, z = 0, parent = scene) => {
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
  const rockTex = tex.rock(), plankTex = tex.planks(), blobTex = tex.blob();
  const rockMat = byPlace(matte(0xffffff), { uRock: rockTex }, `
    vec3 b = pow(abs(normalize(wn)), vec3(4.0)); b /= b.x + b.y + b.z;
    diffuseColor.rgb *= (texture2D(uRock, wp.zy * 0.11) * b.x + texture2D(uRock, wp.xz * 0.11) * b.y + texture2D(uRock, wp.xy * 0.11) * b.z).rgb * 1.25;
    diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(-0.2, 1.6, wp.y));`); // dark and wet at the waterline

  // --- Distance to the shore on a grid: shapes the land and tints the shallows. ---
  const { x0, x1, z0, z1, step } = BOUNDS;
  const nx = Math.round((x1 - x0) / step) + 1, nz = Math.round((z1 - z0) / step) + 1;
  const dist = new Float32Array(nx * nz);
  const bar = course.ramps.find(r => r.on === 'bar');
  const onBar = (x, z) => {
    const along = (x - bar.x) * bar.tx + (z - bar.z) * bar.tz, across = Math.abs((x - bar.x) * -bar.tz + (z - bar.z) * bar.tx);
    return across < 14 && along > course.def.sandbar.from && along < course.def.sandbar.to;
  };
  const land = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx - 1, nz - 1);
  land.rotateX(-Math.PI / 2);
  land.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const pos = land.attributes.position, colors = [], depth = new Uint8Array(nx * nz * 4); // vertex i is row z, column x
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), d = dist[i] = shoreDistance(course, x, z);
    const hill = 5 + 6 * Math.sin(x * 0.031) * Math.cos(z * 0.027) + 3 * Math.sin((x - z) * 0.071);
    let h = d < 0 ? -0.8 + d * 0.6 : d < 9 ? -0.8 + d * 0.33 : 2.2 + Math.max(0, hill) * Math.min(1, (d - 9) / 35);
    if (d > 70) h -= (d - 70) * 0.25; // out to sea again
    h = Math.max(-7, h);
    const shoal = d < 0 && onBar(x, z);
    if (shoal) h = 0.1;
    pos.setY(i, h);
    const tone = 0.82 + 0.36 * tex.fbm((x - x0) / 1000, (z - z0) / 1000, 40) - (h > 3 ? 0.08 : 0); // baked light and shade
    colors.push(tone, tone, tone * 0.97);
    depth[i * 4] = shoal ? 0 : h < -5 ? 255 : Math.min(255, Math.max(0, -d / 20 * 255)); // 0 at the shore, 1 from 20 m out
  }
  land.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  land.computeVertexNormals();
  scene.add(new THREE.Mesh(land, byPlace(matte(0xffffff, null, { vertexColors: true }), { uSand: tex.sand(), uGrass: tex.grass(), uRock: rockTex }, `
    vec3 sandC = texture2D(uSand, wp.xz * 0.09).rgb, grassC = texture2D(uGrass, wp.xz * 0.13).rgb;
    float broad = texture2D(uSand, wp.xz * 0.011).g;
    grassC *= 0.7 + broad * 0.9;
    float edge = smoothstep(1.2, 2.7, wp.y + (broad - 0.6) * 3.5);
    vec3 ground = mix(sandC, grassC * 1.25, edge);
    float steep = smoothstep(0.90, 0.78, normalize(wn).y) * smoothstep(1.5, 3.0, wp.y);
    ground = mix(ground, texture2D(uRock, vec2(wp.x + wp.z, wp.y * 1.6) * 0.1).rgb, steep);
    ground *= mix(0.55, 1.0, smoothstep(-0.5, 0.7, wp.y)); // wet sand
    diffuseColor.rgb *= ground;`)));
  const depthMap = new THREE.DataTexture(depth, nx, nz);
  depthMap.magFilter = depthMap.minFilter = THREE.LinearFilter;
  depthMap.needsUpdate = true;

  // --- The sea: the same waves as the physics, shallow turquoise, foam at the shore, sun glitter. ---
  const seaSky = canvasTexture(256, 128, g => g.drawImage(skyTex.image, 0, 0, 256, 128)); // a small blurry sky to reflect
  seaSky.generateMipmaps = false;
  seaSky.minFilter = THREE.LinearFilter;
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: { value: 0 }, uDepth: { value: depthMap }, uBounds: { value: new THREE.Vector4(x0 - step / 2, z0 - step / 2, nx * step, nz * step) },
    uWater: { value: tex.water() }, uFoam: { value: tex.foam() }, uSky: { value: seaSky }, uSun: { value: SUN },
  };
  const f = n => n.toFixed(4);
  const waves = WAVES.map(([kx, kz, w, a]) => `${f(a)}*sin(p.x*${f(kx)}+p.z*${f(kz)}+uTime*${f(w)})`).join('+');
  const slope = k => WAVES.filter(w => w[k]).map(w => `${f(w[3] * w[k])}*cos(vPos.x*${f(w[0])}+vPos.z*${f(w[1])}+uTime*${f(w[2])})`).join('+');
  const SEA_STEP = 5;
  const seaGeo = new THREE.PlaneGeometry(1100, 1100, 1100 / SEA_STEP, 1100 / SEA_STEP);
  seaGeo.rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(seaGeo, new THREE.ShaderMaterial({
    uniforms, fog: true, transparent: true,
    vertexShader: `uniform float uTime; varying vec3 vPos;
      #include <fog_pars_vertex>
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.0);
        p.y = ${waves};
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
        vec3 col = mix(vec3(0.06, 0.62, 0.55), vec3(0.0, 0.10, 0.24), smoothstep(0.0, 0.9, d));
        col += a.b * b.b * vec3(0.55, 0.9, 0.8) * (1.0 - smoothstep(0.1, 0.8, d)) * 0.9; // light webbing on the shallows
        col *= 0.8 + (a.b + b.b) * 0.35;
        col = mix(col, skyC, fres);
        float glint = max(dot(r, uSun), 0.0);
        col += vec3(1.0, 0.86, 0.6) * (pow(glint, 220.0) * 3.0 + pow(glint, 18.0) * 0.22);
        float foamT = texture2D(uFoam, p * 0.12 + uTime * vec2(0.03, -0.02)).a, foamS = texture2D(uFoam, p * 0.05 - uTime * 0.01).a;
        float wash = 0.10 + 0.05 * sin(uTime * 1.3 + p.x * 0.05 + p.y * 0.04); // waves running up the beach
        float foam = smoothstep(wash, 0.0, d) * (0.35 + foamT) + smoothstep(0.05, 0.0, abs(d - wash - 0.07)) * foamT * 0.8;
        foam += foamT * foamS * smoothstep(0.55, 0.9, a.b + c.b) * 0.35;
        col = mix(col, vec3(0.86, 0.94, 0.95), clamp(foam, 0.0, 0.95));
        gl_FragColor = vec4(col, mix(0.62, 0.98, smoothstep(0.0, 0.45, d)));
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sea.frustumCulled = false;
  scene.add(sea);

  // --- Palms, bushes and rocks on the land. ---
  const spot = new THREE.Object3D(), tint = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), slopeN = new THREE.Vector3();
  const landN = land.attributes.normal;
  // Puts copies of some parts (all sharing one place each) on land between `near` and `far` metres from the shore.
  const scatter = (parts, count, near, far, big = 1, sink = 0.4) => {
    const insts = parts.map(([geo, material]) => new THREE.InstancedMesh(geo, material, count));
    const shade = new THREE.InstancedMesh(shadeGeo, shadeMat, count);
    let n = 0;
    for (let tries = 0; n < count && tries < count * 60; tries++) {
      const i = Math.floor(rand() * pos.count);
      if (dist[i] < near || dist[i] > far || pos.getY(i) < 0.2) continue;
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
      for (const inst of insts) { inst.setMatrixAt(n, spot.matrix); inst.setColorAt(n, tint); }
      n++;
    }
    for (const inst of [...insts, shade]) { inst.count = n; scene.add(inst); }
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
  const barkTex = tex.bark();
  barkTex.repeat.y = 2;
  scatter([[trunk, matte(0xffffff, barkTex)], [mergeGeometries(fronds), cutout(tex.frond())]], 620, 7, 62);
  const card = r => faceUp(new THREE.PlaneGeometry(3.2, 2.4).translate(0, 1.1, 0).rotateY(r));
  scatter([[mergeGeometries([card(0), card(1.05), card(2.1)]), cutout(tex.bush())]], 700, 9, 50, 0.9, 0.3);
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
  scatter([[rock.clone().scale(2.3, 1.7, 2), rockMat]], 230, 4, 28);

  // --- Course markers: buoys (red left, yellow right), turn arrows, the start gate. ---
  const m = course.main;
  const inCut = (x, z) => course.cuts.some(c => { const n = nearest(c.path, x, z); return n.d < n.p.w; });
  const buoy = new THREE.LatheGeometry([[0, -0.5], [0.95, -0.35], [1.05, 0.1], [0.8, 0.5], [0.45, 1.3], [0.3, 2.1], [0.32, 2.3], [0, 2.5]].map(p => new THREE.Vector2(...p)), 12);
  const bands = canvasTexture(4, 64, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 4, 64); g.fillStyle = '#888'; g.fillRect(0, 50, 4, 14); g.fillStyle = '#fff'; g.fillRect(0, 24, 4, 10); });
  for (const [dir, color] of [[-1, 0xe81c2e], [1, 0xffb800]]) {
    const inst = new THREE.InstancedMesh(buoy, shiny(color, bands, 0.18), Math.ceil(m.length / 9));
    let n = 0;
    for (let i = 4; i < m.length; i += 9) {
      const p = m[i], off = (p.w - 1) * dir, x = p.x - p.tz * off, z = p.z + p.tx * off;
      if (inCut(x, z)) continue; // a gap in the buoys is the only hint a shortcut gives
      spot.position.set(x, 0, z);
      spot.rotation.set(0, 0, 0);
      spot.scale.setScalar(1);
      spot.updateMatrix();
      inst.setMatrixAt(n++, spot.matrix);
    }
    inst.count = n;
    scene.add(inst);
  }

  const arrowTex = dir => canvasTexture(128, 64, g => {
    g.fillStyle = '#16203c'; g.fillRect(0, 0, 128, 64);
    g.strokeStyle = '#ffc21a'; g.lineWidth = 12;
    if (dir < 0) { g.translate(128, 0); g.scale(-1, 1); }
    for (let x = 16; x < 100; x += 34) { g.beginPath(); g.moveTo(x, 6); g.lineTo(x + 24, 32); g.lineTo(x, 58); g.stroke(); }
  });
  const signMats = [-1, 1].map(d => shiny(0xffffff, arrowTex(d), 0.1, { emissive: 0xffffff, emissiveMap: arrowTex(d), emissiveIntensity: 0.35 }));
  const steel = shiny(0xb8c4cc, null, 0.4), postGeo = new THREE.CylinderGeometry(0.13, 0.13, 6, 8);
  for (let i = 0, last = -30; i < m.length; i++) {
    const a = m[i], b = m[(i + 10) % m.length];
    const bend = Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz); // > 0 turns right
    if (Math.abs(bend) < 0.4 || i - last < 7) continue;
    last = i;
    const out = (b.w + 4) * (bend > 0 ? -1 : 1); // the outside of the turn
    const x = b.x - b.tz * out, z = b.z + b.tx * out;
    if (inCut(x, z)) continue;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), signMats[bend > 0 ? 1 : 0]);
    sign.position.set(x, 3.4, z);
    sign.lookAt(a.x, 3.4, a.z);
    scene.add(sign);
    for (const px of [-2.6, 2.6]) mesh(postGeo, steel, px, -3, -0.12, sign);
  }

  const start = m[0], gate = new THREE.Group();
  gate.position.set(start.x, 0, start.z);
  gate.rotation.y = Math.atan2(start.tx, start.tz);
  for (const x of [-1, 1]) mesh(new THREE.CylinderGeometry(0.7, 0.9, 20, 14), steel, x * (start.w + 1), 8, 0, gate);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(start.w * 2 + 2, 3.5), new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide,
    map: canvasTexture(1024, 80, g => {
      const grad = g.createLinearGradient(0, 0, 0, 80);
      grad.addColorStop(0, '#ff5a78'); grad.addColorStop(0.5, '#e0144c'); grad.addColorStop(1, '#8c0a32');
      g.fillStyle = grad; g.fillRect(0, 0, 1024, 80);
      g.fillStyle = '#fff'; g.font = 'italic 900 56px system-ui, sans-serif'; g.textAlign = 'center';
      g.translate(1024, 0); g.scale(-1, 1); // boats see the back of this plane
      g.fillText('★  CUTLASS CAY  ★', 512, 60);
    }),
  }));
  banner.position.y = 17; // above a phone's view of the start
  gate.add(banner);
  scene.add(gate);

  // --- Landmarks: a lighthouse, a wreck by the sand bar, huts. ---
  const landAt = (x, z) => pos.getY(Math.round((z - z0) / step) * nx + Math.round((x - x0) / step));
  const lightY = landAt(200, 440);
  const towerTex = canvasTexture(8, 128, g => { for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#c81e2e' : '#f4f0e6'; g.fillRect(0, i * 21.4, 8, 22); } });
  mesh(new THREE.CylinderGeometry(1.9, 3.4, 26, 18), matte(0xffffff, towerTex), 200, lightY + 12, 440);
  mesh(new THREE.CylinderGeometry(2.9, 2.9, 0.5, 18), steel, 200, lightY + 25, 440);
  mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.6, 12), new THREE.MeshBasicMaterial({ color: 0xfff2b8 }), 200, lightY + 26.5, 440);
  mesh(new THREE.ConeGeometry(2.1, 1.8, 14), shiny(0xc81e2e), 200, lightY + 28.7, 440);
  const wood = matte(0xb08a62, plankTex, { side: THREE.DoubleSide }), wreck = new THREE.Group();
  mesh(new THREE.CylinderGeometry(4, 2.4, 18, 14).scale(1, 1, 0.7).rotateX(Math.PI / 2), wood, 0, 0, 0, wreck);
  mesh(new THREE.CylinderGeometry(0.3, 0.4, 14, 8), wood, 0, 8, 2, wreck);
  mesh(new THREE.CylinderGeometry(0.15, 0.15, 7, 6).rotateZ(Math.PI / 2), wood, 0, 13, 2, wreck);
  const sail = mesh(new THREE.PlaneGeometry(6, 5, 6, 6), matte(0xe8dcc0, null, { side: THREE.DoubleSide }), 0, 10.4, 2, wreck), sp0 = sail.geometry.attributes.position;
  for (let i = 0; i < sp0.count; i++) sp0.setZ(i, Math.cos(sp0.getX(i) * 0.5) * Math.cos(sp0.getY(i) * 0.5) * 1.3);
  sail.geometry.computeVertexNormals();
  wreck.position.set(384, 0.5, -215);
  wreck.rotation.set(0.1, -0.8, 0.28);
  scene.add(wreck);
  const wallTex = tex.hutWall(), thatchTex = tex.thatch();
  thatchTex.repeat.set(4, 1);
  const roof = matte(0xffffff, thatchTex, { side: THREE.DoubleSide });
  for (const [x, z, color] of [[-45, 90, 0xff9c86], [-50, 115, 0x86dcd8], [42, 40, 0xffe07a], [455, -200, 0xc6a8f0], [80, -372, 0xff9c86], [-34, -120, 0x86dcd8], [-60, -180, 0xffe07a], [558, -90, 0xff9c86]]) {
    const y = landAt(x, z), hut = new THREE.Group();
    mesh(new THREE.BoxGeometry(6.4, 4.6, 6.4), matte(color, wallTex), 0, 2.6, 0, hut);
    mesh(new THREE.BoxGeometry(8.4, 0.4, 8.4), wood, 0, 0.3, 0, hut);
    mesh(new THREE.ConeGeometry(6.6, 3.4, 4, 3).rotateY(Math.PI / 4), roof, 0, 6.5, 0, hut);
    for (const px of [-3.9, 3.9]) for (const pz of [-3.9, 3.9]) mesh(new THREE.CylinderGeometry(0.16, 0.16, 5, 6), wood, px, 2.4, pz, hut);
    hut.position.set(x, y, z);
    hut.rotation.y = Math.round(rand() * 4) * Math.PI / 2 + 0.2;
    scene.add(hut);
  }

  // --- The cave: a rock roof, and a waterfall hiding its mouth. ---
  const cave = course.cuts.find(c => c.id === 'cave').path;
  const boulders = [];
  const boulder = (p, off, y, sx, sy) => boulders.push([p.x - p.tz * off, y, p.z + p.tx * off, sx, sy]);
  const mouth = Math.floor(cave.length * 0.2);
  for (let i = mouth; i < cave.length * 0.76; i += 2) {
    const p = cave[i];
    boulder(p, p.w + 4, 4, 4.5, 8);
    boulder(p, -p.w - 4, 4, 4.5, 8);
    boulder(p, rand() * 6 - 3, 14.5, p.w * 1.1, 4);
  }
  const caveInst = new THREE.InstancedMesh(rock, rockMat, boulders.length);
  boulders.forEach(([x, y, z, sx, sy], i) => {
    spot.position.set(x, y, z);
    spot.rotation.set(0, rand() * 6, 0);
    spot.scale.set(sx * 1.12, sy * 1.12, sx * 1.12);
    spot.updateMatrix();
    caveInst.setMatrixAt(i, spot.matrix);
  });
  scene.add(caveInst);
  const fallTex = tex.fall();
  const fp = cave[mouth - 1];
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(fp.w * 2 + 4, 13), new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, opacity: 0.96, side: THREE.DoubleSide, depthWrite: false }));
  fall.position.set(fp.x, 6, fp.z);
  fall.rotation.y = Math.atan2(fp.tx, fp.tz);
  fall.renderOrder = 2;
  scene.add(fall);
  const puffTex = tex.puff();
  const mist = Array.from({ length: 9 }, (_, i) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, opacity: 0.5, depthWrite: false })), off = (i - 4) * fp.w * 0.24;
    m.position.set(fp.x - fp.tz * off - fp.tx * 1.5, 0.8, fp.z + fp.tx * off - fp.tz * 1.5);
    m.renderOrder = 3;
    scene.add(m);
    return m;
  });

  // --- Ramps and boost cans. ---
  const stripes = canvasTexture(128, 128, g => { // painted boards
    g.drawImage(plankTex.image, 0, 0);
    g.fillStyle = 'rgb(224 20 76 / .82)'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgb(255 255 255 / .92)'; g.beginPath(); g.moveTo(0, 88); g.lineTo(64, 32); g.lineTo(128, 88); g.lineTo(128, 120); g.lineTo(64, 64); g.lineTo(0, 120); g.fill();
    g.fillStyle = 'rgb(30 10 16 / .45)'; for (let y = 0; y < 128; y += 21.3) g.fillRect(0, y, 128, 2);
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
    ramp.position.set(r.x, 0, r.z);
    ramp.rotation.y = Math.atan2(r.tx, r.tz);
    scene.add(ramp);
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
    scene.add(g);
    return g;
  });

  // --- The boat (and its see-through twin for the ghost). ---
  const paintTex = tex.livery();
  function makeBoat() {
    const boat = new THREE.Group(), body = new THREE.Group();
    boat.add(body);
    // The hull: 11 points round each of 19 ribs, from the keel up over the deck, skinned and smooth-shaded.
    const RIBS = 18, v = [], uv = [], idx = [], ribs = [];
    for (let i = 0; i <= RIBS; i++) {
      const t = i / RIBS, w = 1.3 * (1 - Math.max(0, (t - 0.42) / 0.58) ** 2.3) + 0.02, keel = -0.2 + 0.85 * Math.max(0, (t - 0.55) / 0.45) ** 2, rail = 0.62 + 0.26 * t;
      const half = [[0, keel], [0.74 * w, keel + (rail - keel) * 0.36], [w, rail], [0.94 * w, rail + 0.09], [0.5 * w, rail + 0.09 + 0.1 * w], [0, rail + 0.09 + 0.14 * w]];
      const ring = [...half, ...half.slice(0, 5).reverse().map(([x, y]) => [-x, y])];
      ribs.push(ring);
      ring.forEach(([x, y], j) => { v.push(x, y, -2.3 + t * 5.7); uv.push(t, 1 - j / 10); });
    }
    for (let i = 0; i < RIBS; i++) for (let j = 0; j < 10; j++) { const a = i * 11 + j; idx.push(a, a + 11, a + 1, a + 1, a + 11, a + 12); }
    const hull = new THREE.BufferGeometry();
    hull.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    hull.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    hull.setIndex(idx);
    hull.computeVertexNormals();
    const dark = shiny(0x141c30, null, 0.15), glass = shiny(0x183848, null, 0.6, { transparent: true, opacity: 0.8, side: THREE.DoubleSide });
    mesh(hull, shiny(0xffffff, paintTex, 0.2, { side: THREE.DoubleSide }), 0, 0, 0, body);
    mesh(new THREE.ShapeGeometry(new THREE.Shape(ribs[0].map(p => new THREE.Vector2(...p)))), matte(0x30384c, null, { side: THREE.DoubleSide }), 0, 0, -2.29, body); // the flat stern
    mesh(new THREE.SphereGeometry(1, 18, 10).scale(0.68, 0.16, 1.1), dark, 0, 0.92, -0.55, body); // cockpit
    mesh(new THREE.CylinderGeometry(0.72, 0.86, 0.5, 18, 1, true, -1.15, 2.3), glass, 0, 1.18, -0.35, body); // wrap-round windscreen
    mesh(new THREE.CapsuleGeometry(0.3, 0.36, 5, 12).scale(1.1, 1, 0.8), matte(0x1c8c78), 0, 1.24, -0.72, body);
    for (const x of [-1, 1]) mesh(new THREE.CapsuleGeometry(0.1, 0.42, 4, 8).rotateX(-1.1), matte(0x1c8c78), x * 0.34, 1.26, -0.42, body);
    mesh(new THREE.SphereGeometry(0.34, 18, 14), shiny(0xffc21a, null, 0.35), 0, 1.84, -0.7, body); // helmet and visor
    mesh(new THREE.SphereGeometry(0.35, 14, 8, 0, Math.PI, 1.2, 0.7), glass, 0, 1.84, -0.69, body);
    for (const x of [-0.72, 0.72]) {
      mesh(new THREE.CapsuleGeometry(0.33, 0.9, 6, 14).rotateX(Math.PI / 2), shiny(0xe0144c, null, 0.3), x, 1, -1.8, body);
      mesh(new THREE.CylinderGeometry(0.25, 0.31, 0.5, 14, 1, true).rotateX(Math.PI / 2), steel.clone(), x, 1, -2.6, body).material.side = THREE.DoubleSide;
      mesh(new THREE.CircleGeometry(0.24, 14).rotateY(Math.PI), new THREE.MeshBasicMaterial({ color: 0x0a0a10 }), x, 1, -2.62, body);
      mesh(new THREE.BoxGeometry(0.08, 0.85, 0.6), shiny(0xffffff, null, 0.2), x * 1.72, 1.35, -1.95, body).rotation.x = -0.25;
    }
    mesh(new THREE.CapsuleGeometry(0.3, 2.4, 4, 12).rotateZ(Math.PI / 2).scale(1, 0.18, 1), shiny(0xe0144c, null, 0.3), 0, 1.8, -2.05, body); // wing
    boat.userData.body = body;
    boat.userData.flames = [-0.75, 0.75].map(x => {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.26, 2.4, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -1.1), new THREE.MeshBasicMaterial({ color: 0x6ad8ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      flame.position.set(x, 1, -2.7);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: blobTex, color: 0x4ab8ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.scale.setScalar(1.7);
      flame.add(glow);
      flame.visible = false;
      body.add(flame);
      return flame;
    });
    return boat;
  }
  const boat = makeBoat(), ghost = makeBoat();
  ghost.traverse(o => { if (o.material) Object.assign(o.material, { transparent: true, opacity: 0.3, depthWrite: false }); });
  ghost.visible = false;
  scene.add(boat, ghost);
  const shadow = mesh(new THREE.PlaneGeometry(4.2, 7.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, color: 0x04121c, transparent: true, depthWrite: false }));
  shadow.renderOrder = 1;

  // --- The wake: a foam ribbon laid on the water where the boat has been. ---
  const WAKE = 44, trail = [], wakePos = new Float32Array(WAKE * 6), wakeUv = new Float32Array(WAKE * 4), wakeCol = new Float32Array(WAKE * 8).fill(1);
  const wakeGeo = new THREE.BufferGeometry();
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(wakePos, 3));
  wakeGeo.setAttribute('uv', new THREE.BufferAttribute(wakeUv, 2));
  wakeGeo.setAttribute('color', new THREE.BufferAttribute(wakeCol, 4)); // the fourth number fades it out
  wakeGeo.setIndex(Array.from({ length: WAKE - 1 }, (_, i) => [0, 1, 2, 2, 1, 3].map(k => i * 2 + k)).flat());
  const wakeTex = tex.wake();
  wakeTex.wrapS = THREE.ClampToEdgeWrapping;
  const wake = mesh(wakeGeo, new THREE.MeshBasicMaterial({ map: wakeTex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  wake.frustumCulled = false;
  wake.renderOrder = 1;
  let laid = 0;
  function layWake(run, fx, fz, speed, t, dt) {
    laid += speed * dt;
    const here = { x: run.x - fx * 1.6, z: run.z - fz * 1.6, fx, fz, on: run.air ? 0 : Math.min(1, speed / 22), at: laid, t };
    if (!trail.length || laid - trail[1]?.at > 1.6 || trail.length < 2) trail.unshift(here); else trail[0] = here;
    if (trail.length > WAKE) trail.pop();
    for (let i = 0; i < WAKE; i++) {
      const p = trail[Math.min(i, trail.length - 1)], wide = 1 + (laid - p.at) * 0.085, y = waveHeight(p.x, p.z, t) + 0.07;
      for (const s of [0, 1]) {
        const off = (s * 2 - 1) * wide, k = i * 2 + s;
        wakePos.set([p.x - p.fz * off, y, p.z + p.fx * off], k * 3);
        wakeUv.set([s, p.at * 0.09], k * 2);
        wakeCol[k * 4 + 3] = p.on * Math.max(0, 1 - i / (WAKE - 2)) * Math.max(0, 1 - (t - p.t) / 2.5);
      }
    }
    for (const a of ['position', 'uv', 'color']) wakeGeo.attributes[a].needsUpdate = true;
  }

  // --- Spray: one pool of points for the wake and splashes. ---
  const N = 700, sp = new Float32Array(N * 3).fill(-99), sv = new Float32Array(N * 3), life = new Float32Array(N);
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage));
  const spray = new THREE.Points(sprayGeo, new THREE.PointsMaterial({
    size: 1.15, transparent: true, depthWrite: false, opacity: 0.6, map: puffTex,
  }));
  spray.frustumCulled = false;
  spray.renderOrder = 3;
  scene.add(spray);
  let head = 0;
  const emit = (x, y, z, vx, vy, vz, secs) => {
    const i = head = (head + 1) % N;
    sp.set([x, y, z], i * 3);
    sv.set([vx, vy, vz], i * 3);
    life[i] = secs;
  };

  const eye = new THREE.Vector3(), aim = new THREE.Vector3();
  let rush = 0, camH = 0, shake = 0, clock = 0, fresh = true;
  const sunSpot = new THREE.Vector3(), look = new THREE.Vector3();
  const jitter = k => (Math.random() - 0.5) * k;

  return {
    renderer,
    resize(w, h, sharp) {
      picture.resize(w, h, sharp);
      camera.aspect = w / h;
    },
    reset(b) { camH = b.h; shake = 0; rush = 0; fresh = true; life.fill(0); sp.fill(-99); trail.length = 0; laid = 0; },
    splash(b, hard) {
      shake = Math.min(0.5, hard / 35);
      for (let i = 0; i < hard * 7; i++) emit(b.x + jitter(3), 0.2, b.z + jitter(3), b.vx * 0.4 + jitter(13), 3 + Math.random() * hard * 0.6, b.vz * 0.4 + jitter(13), 0.5 + Math.random() * 0.5);
    },
    bump(hard) { shake = Math.min(0.5, hard / 40); },
    // run: the sim state. ghostPose: [x, z, y, h] or null. dt = 0 while paused. steer: for the lean.
    render(run, ghostPose, dt, steer = 0) {
      clock += dt;
      const t = run.t;
      uniforms.uTime.value = t;
      fallTex.offset.y = clock * 1.1;
      mist.forEach((m, i) => { const k = (clock * 0.7 + i * 0.37) % 1; m.scale.setScalar(3 + k * 4); m.position.y = 0.6 + k * 1.6; m.material.opacity = 0.55 * (1 - k); });

      const fx = Math.sin(run.h), fz = Math.cos(run.h), speed = Math.hypot(run.vx, run.vz);
      boat.position.set(run.x, run.y - 0.15, run.z);
      boat.rotation.y = run.h;
      const body = boat.userData.body;
      const ahead = waveHeight(run.x + fx * 2.5, run.z + fz * 2.5, t), behind = waveHeight(run.x - fx * 2.5, run.z - fz * 2.5, t);
      const pitch = run.air ? -Math.atan2(run.vy, Math.max(20, speed)) * 0.8 : run.onRamp ? -0.24 : -(ahead - behind) / 5 - speed * 0.0022;
      body.rotation.x += (pitch - body.rotation.x) * Math.min(1, 9 * dt);
      body.rotation.z += (steer * 0.3 * Math.min(1, speed / 25) - body.rotation.z) * Math.min(1, 7 * dt); // lean into the turn
      for (const flame of boat.userData.flames) { flame.visible = run.boosting; flame.scale.z = 0.8 + Math.random() * 0.6; }

      const sea0 = waveHeight(run.x, run.z, t);
      shadow.position.set(run.x, sea0 + 0.05, run.z);
      shadow.rotation.y = run.h;
      shadow.material.opacity = 0.6 / (1 + Math.max(0, run.y - sea0) * 0.35);
      layWake(run, fx, fz, speed, t, dt);

      ghost.visible = !!ghostPose && Math.hypot(ghostPose[0] - run.x, ghostPose[1] - run.z) > 4; // never blocks your own boat
      if (ghostPose) { ghost.position.set(ghostPose[0], ghostPose[2] - 0.15, ghostPose[1]); ghost.rotation.y = ghostPose[3]; }

      if (dt && !run.air && speed > 6) {
        for (let i = 0; i < (run.boosting ? 6 : 3); i++) {
          const side = i % 2 ? 1 : -1, out = 2 + Math.random() * 3 + Math.abs(steer) * 3, back = 2.4 + Math.random() * speed * dt; // spread along the frame's travel, or it lays rungs
          emit(run.x - fx * back - fz * side * 1.1, 0.25, run.z - fz * back + fx * side * 1.1,
            run.vx * 0.25 - fz * side * out + jitter(2), 1 + Math.random() * speed * 0.07, run.vz * 0.25 + fx * side * out + jitter(2), 0.35 + Math.random() * 0.45);
        }
      }
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) { sp[i * 3 + 1] = -99; continue; }
        sv[i * 3 + 1] -= 14 * dt;
        for (let k = 0; k < 3; k++) sp[i * 3 + k] += sv[i * 3 + k] * dt;
        if (sp[i * 3 + 1] < 0.05) sp[i * 3 + 1] = 0.05;
      }
      sprayGeo.attributes.position.needsUpdate = true;

      cans.forEach((g, i) => {
        g.visible = !run.taken.has(`${run.lap}:${i}`);
        g.rotation.y = clock * 2.5;
        g.position.y = (course.cans[i].y || 0) + 1.6 + Math.sin(clock * 3 + i) * 0.25;
      });

      // Chase camera: behind the boat, swinging round a little late so turns read.
      camH += Math.atan2(Math.sin(run.h - camH), Math.cos(run.h - camH)) * Math.min(1, 5 * dt);
      // Boost: the boat surges ahead of the camera, the view widens and the edges streak. In fast, out slowly.
      if (run.boosting && rush < 0.05) shake = 0.35;
      rush += ((run.boosting ? 1 : 0) - rush) * Math.min(1, (run.boosting ? 9 : 2.5) * dt);
      const tall = camera.aspect < 1, back = (tall ? 10.5 : 9.5) + rush * 2.2;
      aim.set(run.x - Math.sin(camH) * back, (tall ? 4.9 : 3.8) + run.y * 0.6, run.z - Math.cos(camH) * back);
      if (fresh) eye.copy(aim);
      else { eye.x = aim.x; eye.z = aim.z; eye.y += (aim.y - eye.y) * Math.min(1, 8 * dt); }
      fresh = false;
      shake *= Math.exp(-6 * dt);
      camera.position.set(eye.x, eye.y + jitter(shake + rush * 0.05) * (dt ? 1.6 : 0), eye.z);
      camera.lookAt(run.x + fx * 9, 1.4 + run.y * 0.75, run.z + fz * 9);
      const fov = (tall ? 78 : 62) + rush * 17 + Math.max(0, speed - 25) * 0.2;
      camera.fov += (fov - camera.fov) * Math.min(1, 8 * dt);
      camera.updateProjectionMatrix();
      sea.position.set(Math.round(run.x / SEA_STEP) * SEA_STEP, 0, Math.round(run.z / SEA_STEP) * SEA_STEP);
      camera.updateMatrixWorld();
      const facing = camera.getWorldDirection(look).dot(SUN);
      sunSpot.copy(SUN).multiplyScalar(1000).add(camera.position).project(camera);
      picture.draw(scene, camera, dt, { x: sunSpot.x * 0.5 + 0.5, y: sunSpot.y * 0.5 + 0.5, on: facing > 0 ? 1 : 0 }, rush + Math.min(0.14, speed * 0.003));
    },
  };
}
