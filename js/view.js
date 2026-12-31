// Everything you see: the sea, the cay, the boat, spray and the chase camera. Reads the run from sim.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SKY = '#8fd8ff', HAZE = '#bfeaff';
const BOUNDS = { x0: -190, x1: 720, z0: -520, z1: 580, step: 5 };

export function createView(canvas, course) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(HAZE, 180, 520);
  const camera = new THREE.PerspectiveCamera(65, 1, 0.3, 1500);
  scene.add(new THREE.HemisphereLight(0xe8f8ff, 0x6a8a50, 1.7));
  const sun = new THREE.DirectionalLight(0xfff0d0, 2);
  sun.position.set(-0.4, 0.8, 0.3);
  scene.add(sun);

  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same cay every time
  const lambert = color => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const mesh = (geo, color, x = 0, y = 0, z = 0, parent = scene) => {
    const m = new THREE.Mesh(geo, lambert(color));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const canvasTexture = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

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
  const sand = new THREE.Color(0xf4dc9a), green = new THREE.Color(0x4fae4a), dark = new THREE.Color(0x247a46), bed = new THREE.Color(0x3f9d8f), col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), d = dist[i] = shoreDistance(course, x, z);
    const hill = 5 + 6 * Math.sin(x * 0.031) * Math.cos(z * 0.027) + 3 * Math.sin((x - z) * 0.071);
    let h = d < 0 ? -0.8 + d * 0.6 : d < 9 ? -0.8 + d * 0.33 : 2.2 + Math.max(0, hill) * Math.min(1, (d - 9) / 35);
    if (d > 70) h -= (d - 70) * 0.25; // out to sea again
    h = Math.max(-7, h);
    const shoal = d < 0 && onBar(x, z);
    if (shoal) h = 0.1;
    pos.setY(i, h);
    if (h < -0.6) col.copy(bed);
    else if (h < 2) col.copy(sand);
    else col.copy(green).lerp(dark, Math.min(1, Math.max(0, (h - 4) / 8 + rand() * 0.3)));
    colors.push(col.r, col.g, col.b);
    depth[i * 4] = shoal ? 0 : h < -5 ? 255 : Math.min(255, Math.max(0, -d / 20 * 255)); // 0 at the shore, 1 from 20 m out
  }
  land.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  land.computeVertexNormals();
  scene.add(new THREE.Mesh(land, new THREE.MeshLambertMaterial({ vertexColors: true })));
  const depthMap = new THREE.DataTexture(depth, nx, nz);
  depthMap.magFilter = depthMap.minFilter = THREE.LinearFilter;
  depthMap.needsUpdate = true;

  // --- The sea: the same waves as the physics, shallow turquoise, foam at the shore, sun glitter. ---
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: { value: 0 }, uDepth: { value: depthMap }, uBounds: { value: new THREE.Vector4(x0 - step / 2, z0 - step / 2, nx * step, nz * step) },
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
    fragmentShader: `uniform float uTime; uniform sampler2D uDepth; uniform vec4 uBounds; varying vec3 vPos;
      #include <fog_pars_fragment>
      float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float ripples(vec2 p) { return noise(p*0.35 + uTime*vec2(0.5,0.3)) + 0.5*noise(p*0.9 - uTime*vec2(0.4,0.8)); }
      void main() {
        vec2 p = vPos.xz + 1000.0, uv = (vPos.xz - uBounds.xy) / uBounds.zw;
        float d = (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) ? 1.0 : texture2D(uDepth, uv).r;
        float far = length(cameraPosition - vPos), calm = 1.0 / (1.0 + far * 0.015); // ripples fade out before they shimmer
        float r = ripples(p);
        vec3 n = normalize(vec3(-(${slope(0)}) - (ripples(p+vec2(0.6,0))-r)*0.4*calm, 1.0, -(${slope(1)}) - (ripples(p+vec2(0,0.6))-r)*0.4*calm));
        vec3 view = normalize(cameraPosition - vPos);
        float fres = pow(1.0 - max(dot(view, n), 0.0), 4.0);
        vec3 col = mix(vec3(0.05,0.66,0.60), vec3(0.0,0.13,0.33), smoothstep(0.0, 0.95, d));
        col = mix(col, vec3(0.32,0.66,0.90), fres * 0.7);
        vec3 sunDir = normalize(vec3(-0.4, 0.45, 0.75));
        col += vec3(1.0,0.95,0.8) * pow(max(dot(reflect(-sunDir, n), view), 0.0), 120.0) * 0.8;
        float foam = smoothstep(0.14, 0.02, d + (noise(p*0.6 + uTime*0.7)-0.5)*0.12) * 0.85;
        foam += smoothstep(0.80, 1.05, noise(p*0.22 - uTime*0.15) * r) * 0.5 * calm;
        col = mix(col, vec3(0.92,0.98,1.0), clamp(foam, 0.0, 1.0));
        gl_FragColor = vec4(col, mix(0.7, 0.97, smoothstep(0.0, 0.5, d)));
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sea.frustumCulled = false;
  scene.add(sea);

  // --- Sky. ---
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), new THREE.MeshBasicMaterial({
    side: THREE.BackSide, fog: false, depthWrite: false,
    map: canvasTexture(1024, 512, g => {
      const grad = g.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, '#2f8fe8'); grad.addColorStop(0.4, SKY); grad.addColorStop(0.5, HAZE);
      g.fillStyle = grad; g.fillRect(0, 0, 1024, 512);
      g.fillStyle = 'rgba(255,255,255,.6)';
      for (let i = 0; i < 26; i++) {
        const x = rand() * 960, y = 165 + rand() * 65;
        for (let k = 0; k < 7; k++) { g.beginPath(); g.ellipse(x + k * 9, y + rand() * 5, 9 + rand() * 12, 3 + rand() * 6, 0, 0, 7); g.fill(); }
      }
    }),
  }));
  sky.renderOrder = -1;
  scene.add(sky);

  // --- Palms and rocks on the land. ---
  const paint = (geo, hex) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.deleteAttribute('uv');
    return g;
  };
  const trunk = paint(new THREE.CylinderGeometry(0.22, 0.4, 7, 6).translate(0, 3.5, 0), 0x8a5a33);
  const leaves = Array.from({ length: 6 }, (_, i) => paint(new THREE.ConeGeometry(0.8, 3.8, 4).scale(1, 1, 0.8).rotateZ(-Math.PI / 2 - 0.35).scale(1, 0.35, 1).translate(1.8, 6.8, 0).rotateY(i * Math.PI / 3), i % 2 ? 0x2f9e44 : 0x40c057));
  const spot = new THREE.Object3D();
  const painted = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const scatter = (geo, count, near, far) => {
    const inst = new THREE.InstancedMesh(geo, painted, count);
    let n = 0;
    for (let tries = 0; n < count && tries < count * 60; tries++) {
      const i = Math.floor(rand() * pos.count);
      if (dist[i] < near || dist[i] > far || pos.getY(i) < 0.2) continue;
      spot.position.set(pos.getX(i) + rand() * 3 - 1.5, pos.getY(i) - 0.5, pos.getZ(i) + rand() * 3 - 1.5);
      spot.rotation.set(rand() * 0.2 - 0.1, rand() * 7, rand() * 0.2 - 0.1);
      spot.scale.setScalar(0.7 + rand() * 0.7);
      spot.updateMatrix();
      inst.setMatrixAt(n++, spot.matrix);
    }
    inst.count = n;
    scene.add(inst);
  };
  scatter(mergeGeometries([trunk, ...leaves]), 750, 6, 60);
  scatter(paint(new THREE.IcosahedronGeometry(2.2, 0).scale(1, 0.7, 1), 0x8d9099), 220, 4, 25);

  // --- Course markers: buoys (red left, yellow right), turn arrows, the start gate. ---
  const m = course.main;
  const inCut = (x, z) => course.cuts.some(c => { const n = nearest(c.path, x, z); return n.d < n.p.w; });
  const buoy = new THREE.ConeGeometry(0.8, 2, 8).translate(0, 0.8, 0);
  for (const [dir, color] of [[-1, 0xff4d4d], [1, 0xffd43b]]) {
    const inst = new THREE.InstancedMesh(buoy, lambert(color), Math.ceil(m.length / 9));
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
    g.fillStyle = '#ffd43b'; g.fillRect(0, 0, 128, 64);
    g.strokeStyle = '#1b1b2f'; g.lineWidth = 13;
    if (dir < 0) { g.translate(128, 0); g.scale(-1, 1); }
    for (let x = 16; x < 100; x += 34) { g.beginPath(); g.moveTo(x, 6); g.lineTo(x + 24, 32); g.lineTo(x, 58); g.stroke(); }
  });
  const signMats = [-1, 1].map(d => new THREE.MeshBasicMaterial({ map: arrowTex(d) }));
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
  }

  const start = m[0], gate = new THREE.Group();
  gate.position.set(start.x, 0, start.z);
  gate.rotation.y = Math.atan2(start.tx, start.tz);
  for (const x of [-1, 1]) mesh(new THREE.CylinderGeometry(0.7, 0.9, 20, 8), 0xf8f9fa, x * (start.w + 1), 8, 0, gate);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(start.w * 2 + 2, 3.5), new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide,
    map: canvasTexture(1024, 80, g => {
      g.fillStyle = '#ff6b35'; g.fillRect(0, 0, 1024, 80);
      g.fillStyle = '#fff'; g.font = '900 56px system-ui, sans-serif'; g.textAlign = 'center';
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
  for (let i = 0; i < 6; i++) mesh(new THREE.CylinderGeometry(3 - i * 0.25, 3.25 - i * 0.25, 4, 10), i % 2 ? 0xe03131 : 0xf8f9fa, 200, lightY + 2 + i * 4, 440);
  mesh(new THREE.SphereGeometry(2, 8, 6), 0xffe066, 200, lightY + 26, 440);
  const wreck = new THREE.Group();
  mesh(new THREE.CylinderGeometry(4, 2.4, 18, 7).scale(1, 1, 0.7).rotateX(Math.PI / 2), 0x6b4226, 0, 0, 0, wreck);
  mesh(new THREE.CylinderGeometry(0.3, 0.4, 14, 6), 0x8a5a33, 0, 8, 2, wreck);
  mesh(new THREE.BoxGeometry(6, 4, 0.2), 0xe9ecef, 0, 11, 2, wreck);
  wreck.position.set(384, 0.5, -215);
  wreck.rotation.set(0.1, -0.8, 0.28);
  scene.add(wreck);
  for (const [x, z, color] of [[-45, 90, 0xff8787], [-50, 115, 0x66d9e8], [42, 40, 0xffd43b], [455, -200, 0xb197fc], [80, -372, 0xff8787]]) {
    const y = landAt(x, z);
    mesh(new THREE.BoxGeometry(6, 5, 6), color, x, y + 2, z);
    mesh(new THREE.ConeGeometry(5.5, 3, 4).rotateY(Math.PI / 4), 0x9c6644, x, y + 6, z);
  }

  // --- The cave: a rock roof, and a waterfall hiding its mouth. ---
  const cave = course.cuts.find(c => c.id === 'cave').path;
  const rock = new THREE.IcosahedronGeometry(1, 1);
  const boulder = (p, off, y, sx, sy) => {
    const b = mesh(rock, rand() > 0.5 ? 0x6c6f7a : 0x5c5f6b, p.x - p.tz * off, y, p.z + p.tx * off);
    b.scale.set(sx, sy, sx);
    b.rotation.y = rand() * 6;
  };
  const mouth = Math.floor(cave.length * 0.2);
  for (let i = mouth; i < cave.length * 0.76; i += 2) {
    const p = cave[i];
    boulder(p, p.w + 4, 4, 4.5, 8);
    boulder(p, -p.w - 4, 4, 4.5, 8);
    boulder(p, rand() * 6 - 3, 14.5, p.w * 1.1, 4);
  }
  const fallTex = canvasTexture(64, 256, g => {
    g.fillStyle = 'rgba(120,205,245,.8)'; g.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + rand() * 0.6})`; g.fillRect(rand() * 64, rand() * 256, 1 + rand() * 3, 20 + rand() * 60); }
  });
  fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping;
  fallTex.repeat.x = 3;
  const fp = cave[mouth - 1];
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(fp.w * 2 + 4, 13), new THREE.MeshBasicMaterial({ map: fallTex, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false }));
  fall.position.set(fp.x, 6, fp.z);
  fall.rotation.y = Math.atan2(fp.tx, fp.tz);
  fall.renderOrder = 2;
  scene.add(fall);

  // --- Ramps and boost cans. ---
  const stripes = canvasTexture(64, 64, g => {
    g.fillStyle = '#ff6b35'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, 44); g.lineTo(32, 16); g.lineTo(64, 44); g.lineTo(64, 60); g.lineTo(32, 32); g.lineTo(0, 60); g.fill();
  });
  stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
  stripes.repeat.set(3, 2);
  for (const r of course.ramps) {
    // A wedge 9 m long rising to 2.2 m, its top edge where the sim launches the boat.
    const hw = r.w * 0.75, g = new THREE.BufferGeometry();
    const v = [[-hw, -0.4, -9], [hw, -0.4, -9], [-hw, 2.2, 0], [hw, 2.2, 0], [-hw, -0.4, 0], [hw, -0.4, 0]];
    const tris = [[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5], [0, 4, 2], [1, 3, 5]].flat();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flatMap(i => v[i]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(tris.flatMap(i => [(v[i][0] + hw) / (2 * hw), 1 + v[i][2] / 9]), 2));
    g.computeVertexNormals();
    const ramp = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: stripes, side: THREE.DoubleSide }));
    ramp.position.set(r.x, 0, r.z);
    ramp.rotation.y = Math.atan2(r.tx, r.tz);
    scene.add(ramp);
  }
  const cans = course.cans.map(c => {
    const g = new THREE.Group(), color = c.big ? 0xff3b30 : 0x22d3ee, k = c.big ? 1.4 : 1;
    mesh(new THREE.CylinderGeometry(0.7 * k, 0.7 * k, 1.8 * k, 10), color, 0, 0, 0, g).material.emissive.set(color).multiplyScalar(0.5);
    mesh(new THREE.CylinderGeometry(0.73 * k, 0.73 * k, 0.4 * k, 10), 0xffffff, 0, 0, 0, g);
    mesh(new THREE.TorusGeometry(1.7 * k, 0.12, 6, 20), 0xfff3bf, 0, 0, 0, g).material.emissive.set(0x886600);
    g.position.set(c.x, 0, c.z);
    scene.add(g);
    return g;
  });

  // --- The boat (and its see-through twin for the ghost). ---
  function makeBoat() {
    const boat = new THREE.Group(), body = new THREE.Group();
    boat.add(body);
    const hull = new THREE.Shape();
    hull.moveTo(-1.25, -2.2); hull.lineTo(1.25, -2.2); hull.lineTo(1.3, 0.6); hull.quadraticCurveTo(0.9, 2.3, 0, 3.1); hull.quadraticCurveTo(-0.9, 2.3, -1.3, 0.6);
    const slab = h => new THREE.ExtrudeGeometry(hull, { depth: h, bevelEnabled: false }).rotateX(Math.PI / 2); // hangs down from its y
    mesh(slab(0.7), 0xf8f9fa, 0, 0.62, 0, body).scale.set(0.9, 1, 0.95);
    mesh(slab(0.2), 0xff5d8f, 0, 0.8, 0, body);
    mesh(slab(0.12), 0xffd43b, 0, 0.9, 0.1, body).scale.set(0.8, 1, 0.85);
    mesh(new THREE.BoxGeometry(1.3, 0.3, 1.5), 0x20304a, 0, 0.98, -0.5, body);
    mesh(new THREE.BoxGeometry(1.4, 0.5, 0.1), 0x74c0fc, 0, 1.3, 0.4, body).rotation.x = -0.6;
    mesh(new THREE.BoxGeometry(0.7, 0.6, 0.45), 0x12b886, 0, 1.25, -0.6, body);
    mesh(new THREE.SphereGeometry(0.33, 10, 8), 0x8d5524, 0, 1.75, -0.55, body);
    mesh(new THREE.SphereGeometry(0.37, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xffd43b, 0, 1.8, -0.55, body);
    for (const x of [-0.75, 0.75]) {
      mesh(new THREE.CylinderGeometry(0.34, 0.42, 1.1, 8).rotateX(Math.PI / 2), 0x495057, x, 0.95, -2.1, body);
      mesh(new THREE.BoxGeometry(0.12, 0.9, 0.7), 0xff5d8f, x * 1.5, 1.35, -1.8, body);
    }
    mesh(new THREE.BoxGeometry(2.6, 0.12, 0.7), 0x20304a, 0, 1.85, -1.85, body);
    boat.userData.body = body;
    boat.userData.flames = [-0.75, 0.75].map(x => {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.2, 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7df9ff, transparent: true, opacity: 0.85 }));
      flame.position.set(x, 0.95, -3.7);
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

  // --- Spray: one pool of points for the wake and splashes. ---
  const N = 700, sp = new Float32Array(N * 3).fill(-99), sv = new Float32Array(N * 3), life = new Float32Array(N);
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage));
  const spray = new THREE.Points(sprayGeo, new THREE.PointsMaterial({
    size: 0.8, transparent: true, depthWrite: false, opacity: 0.85,
    map: canvasTexture(32, 32, g => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 15); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }),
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
  let camH = 0, shake = 0, clock = 0, fresh = true;
  const jitter = k => (Math.random() - 0.5) * k;

  return {
    renderer,
    resize(w, h) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
    },
    reset(b) { camH = b.h; shake = 0; fresh = true; life.fill(0); sp.fill(-99); },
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
      fallTex.offset.y = clock * 1.3;

      const fx = Math.sin(run.h), fz = Math.cos(run.h), speed = Math.hypot(run.vx, run.vz);
      boat.position.set(run.x, run.y - 0.15, run.z);
      boat.rotation.y = run.h;
      const body = boat.userData.body;
      const ahead = waveHeight(run.x + fx * 2.5, run.z + fz * 2.5, t), behind = waveHeight(run.x - fx * 2.5, run.z - fz * 2.5, t);
      const pitch = run.air ? -Math.atan2(run.vy, Math.max(20, speed)) * 0.8 : run.onRamp ? -0.24 : -(ahead - behind) / 5 - speed * 0.0022;
      body.rotation.x += (pitch - body.rotation.x) * Math.min(1, 9 * dt);
      body.rotation.z += (steer * 0.3 * Math.min(1, speed / 25) - body.rotation.z) * Math.min(1, 7 * dt); // lean into the turn
      for (const flame of boat.userData.flames) { flame.visible = run.boosting; flame.scale.z = 0.8 + Math.random() * 0.6; }

      ghost.visible = !!ghostPose && Math.hypot(ghostPose[0] - run.x, ghostPose[1] - run.z) > 4; // never blocks your own boat
      if (ghostPose) { ghost.position.set(ghostPose[0], ghostPose[2] - 0.15, ghostPose[1]); ghost.rotation.y = ghostPose[3]; }

      if (dt && !run.air && speed > 6) {
        for (let i = 0; i < (run.boosting ? 6 : 3); i++) {
          const side = i % 2 ? 1 : -1, out = 2 + Math.random() * 3 + Math.abs(steer) * 3;
          emit(run.x - fx * 2.4 - fz * side * 1.1, 0.25, run.z - fz * 2.4 + fx * side * 1.1,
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
      const tall = camera.aspect < 1, back = tall ? 11 : 10;
      aim.set(run.x - Math.sin(camH) * back, (tall ? 5.6 : 4.4) + run.y * 0.6, run.z - Math.cos(camH) * back);
      if (fresh) eye.copy(aim);
      else { eye.x = aim.x; eye.z = aim.z; eye.y += (aim.y - eye.y) * Math.min(1, 8 * dt); }
      fresh = false;
      shake *= Math.exp(-6 * dt);
      camera.position.set(eye.x, eye.y + jitter(shake) * (dt ? 1.6 : 0), eye.z);
      camera.lookAt(run.x + fx * 9, 1.4 + run.y * 0.75, run.z + fz * 9);
      const fov = (tall ? 78 : 62) + (run.boosting ? 12 : 0) + Math.max(0, speed - 30) * 0.15;
      camera.fov += (fov - camera.fov) * Math.min(1, 5 * dt);
      camera.updateProjectionMatrix();
      sea.position.set(Math.round(run.x / SEA_STEP) * SEA_STEP, 0, Math.round(run.z / SEA_STEP) * SEA_STEP);
      sky.position.set(camera.position.x, 0, camera.position.z);
      renderer.render(scene, camera);
    },
  };
}
