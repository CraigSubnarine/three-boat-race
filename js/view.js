// Everything you see: the sea, the cay, the boat, spray and the chase camera. Reads the run from sim.js.
// The look is PlayStation 2: painted textures, smooth shading, reflections, haze, glare and a soft 480-line picture.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as tex from './textures.js';
import { createPicture } from './picture.js';

const { rand, canvasTexture } = tex;
const HAZE = '#b9b3a0';
const SUN = new THREE.Vector3(-0.42, 0.36, 0.83).normalize();
const BOUNDS = { x0: -190, x1: 720, z0: -520, z1: 580, step: 5 };

export function createView(canvas, course) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  const picture = createPicture(renderer);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 60, 470);
  const camera = new THREE.PerspectiveCamera(65, 1, 0.3, 1500);
  scene.add(new THREE.HemisphereLight(0xb8c8d4, 0x5c4e38, 1.55));
  const sun = new THREE.DirectionalLight(0xffcf90, 3);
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
  const rockMat = byPlace(matte(0xffffff, null, { emissive: 0x0d0b09 }), { uRock: rockTex }, `
    vec3 b = pow(abs(normalize(wn)), vec3(4.0)); b /= b.x + b.y + b.z;
    diffuseColor.rgb *= (texture2D(uRock, wp.zy * 0.11) * b.x + texture2D(uRock, wp.xz * 0.11) * b.y + texture2D(uRock, wp.xy * 0.11) * b.z).rgb * 1.7;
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
        vec3 col = mix(vec3(0.07, 0.34, 0.29), vec3(0.008, 0.055, 0.085), smoothstep(0.0, 0.9, d));
        col += a.b * b.b * vec3(0.40, 0.52, 0.42) * (1.0 - smoothstep(0.1, 0.8, d)) * 0.9; // light webbing on the shallows
        col *= 0.8 + (a.b + b.b) * 0.35;
        col = mix(col, skyC, fres);
        float glint = max(dot(r, uSun), 0.0);
        col += vec3(1.0, 0.86, 0.6) * (pow(glint, 220.0) * 3.0 + pow(glint, 18.0) * 0.22);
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
  const drumTex = tex.rustyMetal();
  scatter([[mergeGeometries([[0, 0], [1.1, 0.5], [0.3, 1.2]].map(([x, z]) => new THREE.CylinderGeometry(0.5, 0.5, 1.5, 12).translate(x, 1, z))), matte(0xe0b090, drumTex)]], 90, 3, 9, 1, 0.2); // rusting oil drums on the beach
  scatter([[rock.clone().scale(2.3, 1.7, 2), rockMat]], 230, 4, 28);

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
  const rustTex = tex.rustyMetal(), steel = shiny(0xa8a49c, rustTex, 0.3), postGeo = new THREE.CylinderGeometry(0.13, 0.13, 6, 8);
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
      grad.addColorStop(0, '#c8434f'); grad.addColorStop(0.5, '#a01c2c'); grad.addColorStop(1, '#8c0a32');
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
  const sail = mesh(new THREE.PlaneGeometry(6, 5, 6, 6), matte(0xa89a7c, null, { side: THREE.DoubleSide }), 0, 10.4, 2, wreck), sp0 = sail.geometry.attributes.position;
  for (let i = 0; i < sp0.count; i++) sp0.setZ(i, Math.cos(sp0.getX(i) * 0.5) * Math.cos(sp0.getY(i) * 0.5) * 1.3);
  sail.geometry.computeVertexNormals();
  wreck.position.set(384, 0.5, -215);
  wreck.rotation.set(0.1, -0.8, 0.28);
  scene.add(wreck);
  const wallTex = tex.hutWall(), thatchTex = tex.thatch();
  thatchTex.repeat.set(4, 1);
  const roof = matte(0xb0a288, thatchTex, { side: THREE.DoubleSide }), tin = matte(0xa88c78, rustTex, { side: THREE.DoubleSide });
  let hutNo = 0;
  for (const [x, z, color] of [[-45, 90, 0xb87a66], [-50, 115, 0x7fa09a], [42, 40, 0xb8a064], [455, -200, 0x968aa0], [80, -372, 0xb87a66], [-34, -120, 0x7fa09a], [-60, -180, 0xb8a064], [558, -90, 0xb87a66]]) {
    const y = landAt(x, z), hut = new THREE.Group();
    mesh(new THREE.BoxGeometry(6.4, 4.6, 6.4), matte(color, wallTex), 0, 2.6, 0, hut);
    mesh(new THREE.BoxGeometry(8.4, 0.4, 8.4), wood, 0, 0.3, 0, hut);
    mesh(new THREE.ConeGeometry(6.6, 3.4, 4, 3).rotateY(Math.PI / 4), hutNo++ % 2 ? tin : roof, 0, 6.5, 0, hut);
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

  // --- The boats (and a see-through twin for the ghost). All fully enclosed; each has its own outline. ---
  const PAINT = {
    seven: { base: '#dcd6c8', main: '#a81a2c', trim: '#d9961e', number: '7' },
    hummingbird: { base: '#e0d8c0', main: '#d8a018', trim: '#127c80', number: '22' },
    marlin: { base: '#aab4bc', main: '#1d3a78', trim: '#8fc0e8', number: '1' },
    grouper: { base: '#9a9a80', main: '#4f5a3a', trim: '#c8641c', number: '', teeth: true },
  };
  const paints = {};
  const paintFor = (kind, plain) => paints[kind + !!plain] ??= tex.livery({ ...PAINT[kind], ...(plain && { number: '' }) });
  const step01 = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
  function makeBoat(kind) {
    const boat = new THREE.Group(), body = new THREE.Group(), pods = new THREE.Group(), flames = [];
    boat.add(body);
    body.add(pods);
    const dark = shiny(0x15181d, null, 0.15), glass = shiny(0x0c1418, null, 1.1, { shininess: 160 }), chrome = shiny(0xd0ccc2, null, 1.1), black = new THREE.MeshBasicMaterial({ color: 0x070809 });
    const main = shiny(PAINT[kind].main, null, 0.3), trim = shiny(PAINT[kind].trim, null, 0.3);
    const both = (x, fn) => { fn(-x); fn(x); };

    // A hull: 13 points round each rib, from the keel up the side and over the deck, skinned and smooth-shaded.
    // `fine` is where the bow starts to narrow (0 stern, 1 bow), `pow` how bluntly.
    const loft = ({ x: at = 0, y: lift = 0, z0 = -3.4, len = 8.4, beam = 1.22, fine = 0.36, pow = 2.1, keel: low = -0.35, rise = 1.08, rail: high = 0.7, sheer = 0.32, plain }) => {
      const RIBS = 42, v = [], uv = [], idx = [], across = [0, 0.1, 0.26, 0.3, 0.36, 0.4, 0.5];
      let stern;
      for (let i = 0; i <= RIBS; i++) {
        const t = i / RIBS, w = beam * (0.93 + 0.07 * step01(0, 0.3, t)) * (1 - Math.max(0, (t - fine) / (1 - fine)) ** pow) + 0.015;
        const keel = low + rise * Math.max(0, (t - 0.52) / 0.48) ** 2.1, rail = high + sheer * t ** 1.6, dome = 0.17 * w;
        const half = [[0, keel], [0.8 * w, keel + (rail - keel) * 0.42], [w, rail], [0.95 * w, rail + 0.05], [0.76 * w, rail + 0.07 + dome * 0.6], [0.7 * w, rail + 0.07 + dome * 0.7], [0, rail + 0.09 + dome]];
        const ring = [...half, ...half.slice(0, 6).reverse().map(([x, y]) => [-x, y])];
        if (!i) stern = ring;
        ring.forEach(([x, y], k) => { v.push(x, y, z0 + t * len); uv.push(t, 1 - (k < 7 ? across[k] : 1 - across[12 - k])); });
      }
      for (let i = 0; i < RIBS; i++) for (let k = 0; k < 12; k++) { const a = i * 13 + k; idx.push(a, a + 13, a + 1, a + 1, a + 13, a + 14); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      mesh(g, shiny(0xffffff, paintFor(kind, plain), 0.25, { side: THREE.DoubleSide }), at, lift, 0, body);
      mesh(new THREE.ShapeGeometry(new THREE.Shape(stern.map(p => new THREE.Vector2(...p)))), shiny(0x6e6a64, rustTex, 0.15, { side: THREE.DoubleSide }), at, lift, z0 + 0.01, body); // transom
    };
    const drop = (w, h, front, back, material, y, z) => { // a half-teardrop: rounded nose, long tail
      const g = new THREE.SphereGeometry(1, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2), q = g.attributes.position;
      for (let i = 0; i < q.count; i++) { const k = q.getZ(i); q.setXYZ(i, q.getX(i) * w, q.getY(i) * h, k * (k > 0 ? front : back)); }
      g.computeVertexNormals();
      return mesh(g, material, 0, y, z, body);
    };
    const canopy = (w, h, front, back, y, z, frames, paint = main) => { // dark glass, with painted frames that hug it
      drop(w, h, front, back, glass, y, z);
      for (const u of frames) {
        const k = Math.sqrt(1 - u * u) * 1.012;
        const arch = Array.from({ length: 13 }, (_, i) => new THREE.Vector3(Math.cos(i / 12 * Math.PI) * w * k, Math.sin(i / 12 * Math.PI) * h * k, 0));
        mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arch), 20, 0.032, 6), paint, 0, y, z + u * (u > 0 ? front : back), body);
      }
    };
    const box = (w, h, d, material, x, y, z, tilt = 0) => { mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z, body).rotation.x = tilt; };
    const tube = (r, len, material, x, y, z, parent = body) => mesh(new THREE.CylinderGeometry(r, r, len, 16, 1, true).rotateX(Math.PI / 2), material, x, y, z, parent);
    const wing = (w, y, z, finX, finLow) => {
      box(w, 0.045, 0.5, main, 0, y, z, 0.12);
      box(w, 0.07, 0.05, trim, 0, y, z - 0.24);
      both(finX, x => box(0.05, y - finLow, 0.62, dark, x, (y + finLow) / 2, z + 0.22, -0.4));
    };
    const flame = (x, y, z, size, parent) => {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.26, 2.4, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -1.1), new THREE.MeshBasicMaterial({ color: 0x6ad8ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      f.position.set(x, y, z);
      f.scale.set(size, size, 1);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: blobTex, color: 0x4ab8ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.scale.setScalar(1.7);
      f.add(glow);
      f.visible = false;
      parent.add(f);
      flames.push(f);
    };
    const pipe = (x, y, z, r = 0.14) => { tube(r, 0.5, shiny(0xc8c2b6, null, 0.9, { side: THREE.DoubleSide }), x, y, z - 0.16, body); mesh(new THREE.CircleGeometry(r * 0.95, 14).rotateY(Math.PI), black, x, y, z - 0.2, body); };
    const scoop = (x, y, z, r, len) => {
      mesh(new THREE.CapsuleGeometry(r, len, 5, 12).rotateX(Math.PI / 2), trim, x, y, z, body);
      mesh(new THREE.CircleGeometry(r * 0.87, 16), black, x, y, z + len / 2 + r + 0.005, body);
      mesh(new THREE.TorusGeometry(r * 0.9, 0.025, 6, 18), chrome, x, y, z + len / 2 + r, body);
    };
    const drives = (gap, z) => both(gap, x => { mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.9, 10).rotateX(1.3), dark, x, 0, z - 0.35, body); box(0.05, 0.5, 0.26, dark, x, -0.1, z - 0.7); });
    // Boosters: a pair of jets that swing up out of the deck when you boost.
    const boosters = (gap, y, z, r, len) => {
      pods.position.set(0, y, z);
      both(gap, x => {
        mesh(new THREE.CylinderGeometry(r, r * 0.8, len, 18, 1, true).rotateX(Math.PI / 2), shiny(PAINT[kind].trim, null, 0.4, { side: THREE.DoubleSide }), x, 0, 0, pods);
        mesh(new THREE.TorusGeometry(r, r * 0.13, 8, 22), chrome, x, 0, len / 2, pods);
        mesh(new THREE.CircleGeometry(r * 0.96, 18), black, x, 0, len / 2 - 0.08, pods);
        mesh(new THREE.ConeGeometry(r * 0.42, r * 1.1, 12).rotateX(Math.PI / 2), chrome, x, 0, len / 2, pods);
        tube(r * 0.86, 0.3, dark, x, 0, -len / 2 - 0.1, pods);
        mesh(new THREE.BoxGeometry(0.08, 0.7, len * 0.5), dark, x * 0.85, -0.45, 0, pods); // pylon
        flame(x, 0, -len / 2 - 0.2, r * 4, pods);
      });
    };

    if (kind === 'seven') { // a long-nosed offshore racer
      loft({});
      drop(0.86, 0.5, 1.5, 2.55, main, 0.84, -0.75);
      canopy(0.62, 0.68, 1.75, 1.35, 0.88, 0.15, [-0.4, 0.2, 0.6]);
      both(0.5, x => scoop(x, 1.16, -1.85, 0.19, 0.95));
      box(0.07, 0.22, 1.5, dark, 0, 1.24, -2.2, -0.12);
      for (let i = 0; i < 4; i++) box(0.5, 0.03, 0.07, dark, 0, 0.99, 2 + i * 0.16); // foredeck vents
      wing(2.25, 1.5, -3.3, 0.98, 0.75);
      for (const x of [-0.86, -0.52, 0.52, 0.86]) pipe(x, 0.5, -3.4);
      both(0.69, x => flame(x, 0.5, -3.8, 1.2, body));
      drives(0.4, -3.4);
      boosters(1.0, 1.45, -1.7, 0.3, 1.5);
    } else if (kind === 'hummingbird') { // a hydroplane: two sponsons out front, a slim body, a tall tail
      loft({ z0: -3, len: 6.3, beam: 0.72, fine: 0.5, keel: -0.1, rise: 0.5, rail: 0.72, sheer: 0.12 });
      both(1.0, x => loft({ x, z0: -0.9, len: 5.4, beam: 0.42, fine: 0.4, pow: 2.4, keel: -0.35, rise: 0.75, rail: 0.52, sheer: 0.12, plain: true }));
      box(2.1, 0.12, 3.2, main, 0, 0.62, 0.7);
      box(1.9, 0.08, 0.35, trim, 0, 0.72, 2.35, 0.2);
      canopy(0.5, 0.66, 1.1, 1.2, 0.86, 1.1, [-0.35, 0.35]);
      drop(0.5, 0.55, 0.9, 2.3, main, 0.86, -0.7);
      scoop(0, 1.5, -0.75, 0.24, 0.7);
      wing(2.5, 2.35, -3, 0.62, 0.7);
      both(1.24, x => box(0.05, 0.55, 0.75, trim, x, 2.35, -3));
      both(0.3, x => pipe(x, 0.5, -3));
      flame(0, 0.5, -3.4, 1.3, body);
      drives(0.25, -3);
      boosters(0.85, 1.3, -1.6, 0.25, 1.3);
    } else if (kind === 'marlin') { // a water dragster: needle nose, outriggers, bare engine, cockpit right at the back
      loft({ z0: -3.4, len: 10.6, beam: 0.8, fine: 0.12, pow: 1.25, keel: -0.3, rise: 0.95, rail: 0.68, sheer: 0.25 });
      mesh(new THREE.ConeGeometry(0.05, 1.5, 8).rotateX(Math.PI / 2), chrome, 0, 0.97, 7.8, body); // the spear
      both(1.35, x => loft({ x, z0: -3.6, len: 4.6, beam: 0.3, fine: 0.35, pow: 1.8, keel: -0.3, rise: 0.6, rail: 0.35, sheer: 0.1, plain: true }));
      for (const z of [-2.6, -0.7]) box(2.7, 0.09, 0.5, dark, 0, 0.62, z, 0.08);
      canopy(0.5, 0.7, 1.1, 1.5, 0.84, -1.7, [-0.3, 0.45], trim);
      box(0.62, 0.4, 1.5, dark, 0, 1.0, 0.45); // the engine, with its blower and stacks
      box(0.42, 0.26, 0.7, chrome, 0, 1.32, 0.5);
      scoop(0, 1.56, 0.45, 0.17, 0.35);
      both(0.42, x => { for (let i = 0; i < 4; i++) { const s = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 10), chrome, x * 1.25, 1.2, -0.1 + i * 0.36, body); s.rotation.set(-0.5, 0, -Math.sign(x) * 0.6); } });
      wing(3.0, 1.75, -3.5, 1.35, 0.4);
      both(0.36, x => pipe(x, 0.45, -3.4, 0.2));
      both(0.36, x => flame(x, 0.45, -3.8, 1.2, body));
      drives(0.3, -3.4);
      boosters(0.95, 1.15, -1.9, 0.27, 2);
    } else { // Iron Grouper: broad and blunt, a bomber's nose glass, guns gone but the attitude kept
      loft({ z0: -3.4, len: 7.6, beam: 1.5, fine: 0.45, pow: 3.4, keel: -0.4, rise: 0.8, rail: 0.95, sheer: 0.25 });
      drop(1.05, 0.62, 1.6, 2.4, main, 1.12, -0.7);
      canopy(0.72, 0.85, 1.5, 1.9, 1.2, 0.1, [-0.65, -0.3, 0.1, 0.45, 0.75]);
      both(1.02, x => scoop(x, 1.28, -1.2, 0.3, 1.5));
      both(1.02, x => { for (let i = 0; i < 4; i++) box(0.34, 0.05, 0.1, dark, x, 1.57, -1.8 + i * 0.3); });
      box(0.09, 0.95, 1.1, main, 0, 1.85, -2.7, -0.35); // a warplane's tail
      box(0.1, 0.25, 0.5, trim, 0, 2.3, -3.0, -0.35);
      box(2.5, 0.07, 0.7, main, 0, 1.55, -3.1);
      for (const x of [-1.05, -0.65, 0.65, 1.05]) pipe(x, 0.7, -3.4, 0.17);
      both(0.85, x => flame(x, 0.7, -3.8, 1.5, body));
      drives(0.5, -3.4);
      boosters(1.45, 1.75, -1.5, 0.38, 1.7);
    }
    Object.assign(boat.userData, { body, flames, pods, podY: pods.position.y, out: 0 });
    return boat;
  }
  const fleet = {};
  const getBoat = (kind, isGhost) => fleet[kind + !!isGhost] ??= (() => {
    const b = makeBoat(kind);
    if (isGhost) b.traverse(o => { if (o.material) Object.assign(o.material, { transparent: true, opacity: 0.3, depthWrite: false }); });
    b.userData.pods.visible = false;
    scene.add(b);
    return b;
  })();
  const home = course.main[0];
  let width = 1, height = 1;
  const shadow = mesh(new THREE.PlaneGeometry(3.8, 11).translate(0, 0, 0.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, color: 0x04121c, transparent: true, depthWrite: false }));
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
    const here = { x: run.x - fx * 3.2, z: run.z - fz * 3.2, fx, fz, on: run.air ? 0 : Math.min(1, speed / 22), at: laid, t };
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
    size: 1.15, transparent: true, depthWrite: false, opacity: 0.42, map: puffTex,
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
      width = w;
      height = h;
    },
    reset(b) { camH = b.h; shake = 0; rush = 0; fresh = true; life.fill(0); sp.fill(-99); trail.length = 0; laid = 0; },
    splash(b, hard) {
      shake = Math.min(0.5, hard / 35);
      for (let i = 0; i < hard * 7; i++) emit(b.x + jitter(3), 0.2, b.z + jitter(3), b.vx * 0.4 + jitter(13), 3 + Math.random() * hard * 0.6, b.vz * 0.4 + jitter(13), 0.5 + Math.random() * 0.5);
    },
    bump(hard) { shake = Math.min(0.5, hard / 40); },
    // run: the sim state. ghostPose: [x, z, y, h, boat] or null. dt = 0 while paused. steer: for the lean. showroom: the boat screen.
    render(run, ghostPose, dt, steer = 0, showroom = false) {
      clock += dt;
      const t = run.t;
      uniforms.uTime.value = t;
      fallTex.offset.y = clock * 1.1;
      mist.forEach((m, i) => { const k = (clock * 0.7 + i * 0.37) % 1; m.scale.setScalar(3 + k * 4); m.position.y = 0.6 + k * 1.6; m.material.opacity = 0.55 * (1 - k); });

      const fx = Math.sin(run.h), fz = Math.cos(run.h), speed = Math.hypot(run.vx, run.vz);
      const boat = getBoat(run.boat), ghost = ghostPose && getBoat(ghostPose[4], true);
      for (const b of Object.values(fleet)) b.visible = b === boat;
      boat.position.set(run.x, run.y + 0.05, run.z);
      boat.rotation.y = run.h;
      const body = boat.userData.body;
      const ahead = waveHeight(run.x + fx * 2.5, run.z + fz * 2.5, t), behind = waveHeight(run.x - fx * 2.5, run.z - fz * 2.5, t);
      const pitch = run.air ? -Math.atan2(run.vy, Math.max(20, speed)) * 0.8 : run.onRamp ? -0.24 : -(ahead - behind) / 5 - speed * 0.0022 - 0.02;
      body.rotation.x += (pitch - body.rotation.x) * Math.min(1, 9 * dt);
      body.rotation.z += (steer * 0.3 * Math.min(1, speed / 25) - body.rotation.z) * Math.min(1, 7 * dt); // lean into the turn
      const u = boat.userData;
      u.out += ((run.boosting ? 1 : 0) - u.out) * Math.min(1, (run.boosting ? 14 : 6) * dt); // boosters swing out, then tuck away
      u.pods.visible = u.out > 0.03;
      u.pods.scale.setScalar(Math.max(0.01, u.out));
      u.pods.position.y = u.podY - (1 - u.out) * 0.7;
      for (const flame of u.flames) { flame.visible = run.boosting; flame.scale.z = 0.8 + Math.random() * 0.6; }

      const sea0 = waveHeight(run.x, run.z, t);
      shadow.position.set(run.x, sea0 + 0.05, run.z);
      shadow.rotation.y = run.h;
      shadow.material.opacity = 0.6 / (1 + Math.max(0, run.y - sea0) * 0.35);
      layWake(run, fx, fz, speed, t, dt);

      if (ghost) ghost.visible = Math.hypot(ghostPose[0] - run.x, ghostPose[1] - run.z) > 4; // never blocks your own boat
      if (ghost) { ghost.position.set(ghostPose[0], ghostPose[2] + 0.05, ghostPose[1]); ghost.rotation.y = ghostPose[3]; }

      if (dt && !run.air && speed > 6) {
        for (let i = 0; i < (run.boosting ? 4 : 3); i++) {
          const side = i % 2 ? 1 : -1, out = 2 + Math.random() * 3 + Math.abs(steer) * 3, back = 4 + Math.random() * speed * dt; // spread along the frame's travel, or it lays rungs
          emit(run.x - fx * back - fz * side * 1.1, 0.25, run.z - fz * back + fx * side * 1.1,
            run.vx * 0.25 - fz * side * out + jitter(2), 1 + Math.random() * speed * 0.07, run.vz * 0.25 + fx * side * out + jitter(2), 0.35 + Math.random() * 0.45);
        }
      }
      if (dt && !run.air && speed > 20) { // the rooster tail thrown up by the propellers
        const jet = run.boosting ? 6.5 : 4;
        const back = 5.6 + Math.random() * speed * dt; emit(run.x - fx * back + jitter(0.9), 0.2, run.z - fz * back + jitter(0.9), run.vx * 0.55 + jitter(1.5), jet * (0.6 + Math.random() * 0.4), run.vz * 0.55 + jitter(1.5), 0.4 + Math.random() * 0.2);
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
      if (showroom) rush = shake = 0;
      else if (run.boosting && rush < 0.05) shake = 0.35;
      rush += ((run.boosting && !showroom ? 1 : 0) - rush) * Math.min(1, (run.boosting ? 9 : 2.5) * dt);
      const tall = camera.aspect < 1, back = (tall ? 11.8 : 10.8) + rush * 2.2;
      aim.set(run.x - Math.sin(camH) * back, (tall ? 4.9 : 3.8) + run.y * 0.6, run.z - Math.cos(camH) * back);
      if (fresh) eye.copy(aim);
      else { eye.x = aim.x; eye.z = aim.z; eye.y += (aim.y - eye.y) * Math.min(1, 8 * dt); }
      fresh = false;
      shake *= Math.exp(-6 * dt);
      camera.position.set(eye.x, eye.y + jitter(shake + rush * 0.05) * (dt ? 1.6 : 0), eye.z);
      camera.lookAt(run.x + fx * 9, 1.4 + run.y * 0.75, run.z + fz * 9);
      const fov = (tall ? 78 : 62) + rush * 17 + Math.max(0, speed - 25) * 0.2;
      camera.fov += (fov - camera.fov) * Math.min(1, 8 * dt);
      if (showroom) { boat.position.x -= fx * 1.6; boat.position.z -= fz * 1.6; } // spin about the middle, not the cockpit
      if (showroom) { // the boat turns on the spot, clear of the panel: above it on a tall screen, left of it on a wide one
        const d = tall ? 27 : 15.5;
        camera.position.set(run.x - home.tx * d, 4.6, run.z - home.tz * d);
        camera.lookAt(run.x, 0.9, run.z);
        camera.fov = tall ? 56 : 42;
        camera.setViewOffset(width, height, tall ? 0 : width * 0.2, tall ? height * 0.24 : 0, width, height);
      } else if (camera.view?.enabled) camera.clearViewOffset();
      camera.updateProjectionMatrix();
      sea.position.set(Math.round(run.x / SEA_STEP) * SEA_STEP, 0, Math.round(run.z / SEA_STEP) * SEA_STEP);
      camera.updateMatrixWorld();
      const facing = camera.getWorldDirection(look).dot(SUN);
      sunSpot.copy(SUN).multiplyScalar(1000).add(camera.position).project(camera);
      picture.draw(scene, camera, dt, { x: sunSpot.x * 0.5 + 0.5, y: sunSpot.y * 0.5 + 0.5, on: facing > 0 ? 1 : 0 }, rush + Math.min(0.14, speed * 0.003));
    },
  };
}
