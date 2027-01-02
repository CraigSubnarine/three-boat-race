// The boats, spray and the chase camera. Reads each boat's state from sim.js; world.js draws everything round them.
// The look is PlayStation 2: painted textures, smooth shading, reflections, haze, glare and a soft 480-line picture.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as tex from './textures.js';
import { createPicture } from './picture.js';
import { createWorld } from './world.js';

const { canvasTexture } = tex;

export function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = location.hostname === 'localhost'; // asking makes the browser wait for each one
  const picture = createPicture(renderer);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#b9b3a0', 60, 470);
  const camera = new THREE.PerspectiveCamera(65, 1, 0.3, 1500);
  const hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight();
  const lamp = new THREE.SpotLight(0xfff0d0, 0, 110, 0.5, 0.7, 1); // your headlight, on the dark maps
  scene.add(hemi, sun, lamp, lamp.target);
  let course, world, home, stale = null;
  const sea = (x, z, t) => seaAt(course, x, z, t);

  const reflective = [];
  const matte = (color, map = null, more) => new THREE.MeshLambertMaterial({ color, map, ...more });
  const shiny = (color, map = null, reflectivity = 0.28, more) => {
    const m = new THREE.MeshPhongMaterial({ color, map, envMap: world.sky, reflectivity: reflectivity * 0.45, combine: THREE.MixOperation, specular: 0xfff4d8, shininess: 70, ...more });
    reflective.push(m);
    return m;
  };
  const mesh = (geo, material, x = 0, y = 0, z = 0, parent = scene) => {
    const m = new THREE.Mesh(geo, material.isMaterial ? material : matte(material));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const blobTex = tex.blob(), rustTex = tex.rustyMetal(), puffTex = tex.puff();
  // Joins a boat's many parts into one mesh per kind of paint, so six boats stay cheap to draw.
  function fuse(parent) {
    const lots = new Map();
    for (const m of [...parent.children]) {
      const k = m.material;
      if (!m.isMesh || k.transparent) continue;
      const key = [k.type, k.color.getHex(), k.map?.uuid, k.side, k.reflectivity, k.shininess].join();
      m.updateMatrix();
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      g = g.clone().applyMatrix4(m.matrix);
      if (!lots.has(key)) lots.set(key, { material: k, parts: [] });
      lots.get(key).parts.push(g);
      parent.remove(m);
    }
    for (const { material, parts } of lots.values()) parent.add(new THREE.Mesh(mergeGeometries(parts), material));
  }

  // --- The boats (and a see-through twin for the ghost). All fully enclosed; each has its own outline. ---
  const PAINT = {
    seven: { base: '#dcd6c8', main: '#a81a2c', trim: '#d9961e', number: '7' },
    hummingbird: { base: '#e0d8c0', main: '#d8a018', trim: '#127c80', number: '22' },
    viper: { base: '#2a2e30', main: '#16191c', trim: '#7ad020', number: '13' },
    manta: { base: '#b8c4d8', main: '#4a2a7a', trim: '#20c8d8', number: '' },
    witch: { base: '#8a8c6a', main: '#23544a', trim: '#e07820', number: '66' },
    shark: { base: '#9aa0a2', main: '#6a7276', trim: '#c03020', number: '', teeth: true },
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
    } else if (kind === 'viper') { // a racing catamaran: two long thin hulls, a low cab slung between them
      both(0.98, x => loft({ x, z0: -3.5, len: 8.8, beam: 0.42, fine: 0.35, pow: 1.9, keel: -0.4, rise: 0.95, rail: 0.62, sheer: 0.22, plain: x < 0 }));
      box(1.9, 0.16, 4.6, main, 0, 0.72, -0.7);
      box(1.9, 0.1, 0.5, trim, 0, 0.76, 1.55, 0.25);
      drop(0.78, 0.5, 1.9, 2.3, main, 0.78, -0.6);
      canopy(0.58, 0.6, 1.7, 1.1, 0.82, 0.0, [-0.35, 0.3, 0.7], trim);
      both(0.98, x => scoop(x, 1.02, -1.5, 0.17, 0.9));
      wing(2.9, 1.6, -3.2, 1.3, 0.6);
      both(1.45, x => box(0.05, 0.5, 0.8, trim, x, 1.6, -3.2));
      both(0.98, x => { pipe(x, 0.4, -3.5, 0.2); flame(x, 0.4, -3.9, 1.1, body); });
      both(0.98, x => box(0.05, 0.5, 0.26, dark, x, -0.1, -4));
      boosters(0.5, 1.5, -1.9, 0.24, 1.7);
    } else if (kind === 'manta') { // a flying wing: one broad swept slab with fins, glowing along its edges
      loft({ z0: -3, len: 8, beam: 0.85, fine: 0.25, pow: 1.5, keel: -0.2, rise: 0.7, rail: 0.5, sheer: 0.2 });
      for (const s of [-1, 1]) {
        const shape = new THREE.Shape([[0.4, 3], [1.5, 1.2], [2.7, -1.9], [2.5, -2.8], [1.5, -2.1], [0.4, -2.7]].map(([x, z]) => new THREE.Vector2(x * s, z)));
        const slab = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 2 }).rotateX(Math.PI / 2);
        mesh(slab, main, 0, 0.72, 0, body).material.side = THREE.DoubleSide;
        const edge = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.4, 3.05], [1.55, 1.25], [2.78, -1.9]].map(([x, z]) => new THREE.Vector3(x * s, 0.66, z))), 16, 0.055, 6);
        mesh(edge, new THREE.MeshBasicMaterial({ color: 0x30e8f8 }), 0, 0, 0, body);
        box(0.08, 0.85, 1.1, trim, 2.1 * s, 1.1, -2.2, -0.45);
      }
      canopy(0.55, 0.52, 2, 1.7, 0.72, 0.1, [-0.5, 0.55], trim);
      both(0.5, x => { pipe(x, 0.5, -3, 0.24); flame(x, 0.5, -3.4, 1.5, body); });
      box(0.1, 0.1, 3, trim, 0, 0.95, -1.6);
      boosters(1.25, 1.1, -1.5, 0.28, 1.5);
    } else if (kind === 'witch') { // an airboat: a flat punt, a closed cab, and a great caged fan behind
      loft({ z0: -3.2, len: 7.2, beam: 1.3, fine: 0.62, pow: 2.6, keel: -0.12, rise: 0.75, rail: 0.5, sheer: 0.16 });
      box(1.9, 0.5, 1.7, main, 0, 0.9, 0.1);
      canopy(0.82, 0.95, 1.2, 1.2, 0.86, 0.35, [-0.55, 0, 0.55]);
      box(0.7, 0.75, 1, dark, 0, 1.1, -1.6);
      for (let i = 0; i < 3; i++) both(0.45, x => mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.6, 8), chrome, x, 1.4, -1.3 - i * 0.28, body).rotation.set(0, 0, x > 0 ? -0.9 : 0.9));
      mesh(new THREE.TorusGeometry(1.45, 0.08, 8, 30), trim, 0, 1.95, -2.5, body);
      mesh(new THREE.TorusGeometry(1.45, 0.05, 8, 30), dark, 0, 1.95, -2.1, body);
      mesh(new THREE.TorusGeometry(0.8, 0.03, 6, 24), chrome, 0, 1.95, -2.5, body);
      for (let i = 0; i < 6; i++) mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.9, 5), chrome, 0, 1.95, -2.52, body).rotation.z = i * Math.PI / 6;
      for (let i = 0; i < 3; i++) mesh(new THREE.BoxGeometry(0.26, 2.7, 0.06), dark, 0, 1.95, -2.3, body).rotation.set(0, 0.35, i * Math.PI / 3);
      both(0.5, x => box(0.07, 2.3, 0.7, main, x, 1.9, -3));
      both(0.8, x => { pipe(x, 0.42, -3.2); flame(x, 0.42, -3.6, 1.2, body); });
      boosters(1.5, 1.2, -1.2, 0.26, 1.3);
    } else if (kind === 'shark') { // a riveted iron submarine running on the surface
      loft({ z0: -3.3, len: 8.2, beam: 1.15, fine: 0.5, pow: 2.8, keel: -0.5, rise: 0.75, rail: 0.75, sheer: 0.08 });
      drop(0.98, 0.62, 3.6, 2.9, main, 0.72, 0.1);
      mesh(new THREE.CylinderGeometry(0.5, 0.62, 1.1, 20).scale(1, 1, 1.5), main, 0, 1.6, -0.4, body); // conning tower
      canopy(0.46, 0.5, 0.75, 0.75, 2.1, -0.4, [-0.4, 0.4], trim);
      for (const z of [0.9, 1.7, 2.4]) both(0.62 - z * 0.06, x => { mesh(new THREE.SphereGeometry(0.17, 12, 8), glass, x, 1.14 - z * 0.03, z, body); mesh(new THREE.TorusGeometry(0.18, 0.04, 6, 16).rotateX(Math.PI / 2), chrome, x, 1.16 - z * 0.03, z, body); });
      box(0.1, 1.2, 1.2, trim, 0, 1.9, -2.2, -0.6); // the fin
      mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), chrome, 0.2, 2.9, -0.6, body);
      box(0.12, 0.12, 0.3, chrome, 0.2, 3.4, -0.5);
      box(2.9, 0.08, 0.7, main, 0, 0.75, -2.7);
      both(0.55, x => { pipe(x, 0.5, -3.3, 0.22); flame(x, 0.5, -3.7, 1.4, body); });
      drives(0.4, -3.3);
      boosters(1.35, 1.15, -1.3, 0.34, 1.8);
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
    fuse(body);
    fuse(pods);
    Object.assign(boat.userData, { body, flames, pods, podY: pods.position.y, out: 0 });
    return boat;
  }
  // --- Seen from aboard. Nose: where the camera sits on each boat, [height, distance forward], with its bow in view. ---
  const NOSE = { seven: [1.75, 2], hummingbird: [1.75, 1.7], marlin: [1.7, 2.1], viper: [1.65, 1.8], manta: [1.6, 2.1], witch: [1.85, 1.5], shark: [2, 1.5], grouper: [2.1, 1.7] };
  const AXLE = [1.75, 0.3]; // the cockpit's eye, the same in every boat
  // The cockpit hangs in front of the camera, 1 m away, in the boat's own colours: windscreen, dashboard with live dials, wheel, bonnet.
  const cabs = {};
  function makeCab(kind) {
    const cab = new THREE.Group(), frame = new THREE.Group(), main = shiny(PAINT[kind].main, null, 0.3), trim = shiny(PAINT[kind].trim, null, 0.3), dark = shiny(0x1c1f24, null, 0.08), chrome = shiny(0xd0ccc2, null, 0.9);
    const hood = mesh(new THREE.SphereGeometry(1, 24, 16, Math.PI, Math.PI).scale(0.8, 0.36, 3.2), main, 0, -0.86, -1.12, cab);
    mesh(hood.geometry.clone().scale(0.2, 1.02, 1), trim, 0, -0.86, -1.12, cab);
    // The windscreen: a wall with a hole in it, stretched to the screen's shape.
    const hole = [[-1, -0.6], [-0.93, 0.36], [-0.78, 0.5], [0, 0.55], [0.78, 0.5], [0.93, 0.36], [1, -0.6]], wall = new THREE.Shape([[-4, -3], [4, -3], [4, 3], [-4, 3]].map(p => new THREE.Vector2(...p)));
    wall.holes.push(new THREE.Path(hole.map(p => new THREE.Vector2(...p))));
    mesh(new THREE.ShapeGeometry(wall), dark, 0, 0, -1, frame);
    const edge = new THREE.CurvePath();
    hole.slice(1).forEach((p, i) => edge.add(new THREE.LineCurve3(new THREE.Vector3(...hole[i], -0.99), new THREE.Vector3(...p, -0.99))));
    mesh(new THREE.TubeGeometry(edge, 60, 0.035, 8), main, 0, 0, 0, frame);
    cab.add(frame);
    mesh(new THREE.BoxGeometry(3.4, 0.6, 0.3), dark, 0, -0.63, -0.95, cab);
    mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 12).rotateZ(Math.PI / 2), main, 0, -0.33, -0.82, cab); // the padded lip
    mesh(new THREE.BoxGeometry(3.4, 0.012, 0.02), trim, 0, -0.385, -0.79, cab);
    const dial = (x, label) => {
      const map = canvasTexture(128, 128, g => {
        g.fillStyle = '#0c0f12'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
        g.translate(64, 64);
        for (let i = 0; i <= 8; i++) { const a = Math.PI * (0.75 + i / 8 * 1.5); g.strokeStyle = i > 5 ? '#ff5a48' : '#f0ac32'; g.lineWidth = 6; g.beginPath(); g.moveTo(Math.cos(a) * 42, Math.sin(a) * 42); g.lineTo(Math.cos(a) * 54, Math.sin(a) * 54); g.stroke(); }
        g.fillStyle = '#f0e9da'; g.font = '800 20px "Saira Condensed", sans-serif'; g.textAlign = 'center'; g.fillText(label, 0, 46);
      });
      mesh(new THREE.CircleGeometry(0.075, 28), new THREE.MeshBasicMaterial({ map }), x, -0.475, -0.795, cab);
      mesh(new THREE.TorusGeometry(0.077, 0.008, 8, 30), chrome, x, -0.475, -0.795, cab);
      return mesh(new THREE.BoxGeometry(0.007, 0.055, 0.004).translate(0, 0.025, 0), new THREE.MeshBasicMaterial({ color: 0xff5a48 }), x, -0.475, -0.785, cab);
    };
    const needles = [dial(-0.17, 'KM/H'), dial(0.17, 'BOOST')], wheel = new THREE.Group();
    mesh(new THREE.TorusGeometry(0.15, 0.017, 10, 40), dark, 0, 0, 0, wheel);
    mesh(new THREE.TorusGeometry(0.15, 0.019, 10, 8, 0.5).rotateZ(Math.PI / 2 - 0.25), trim, 0, 0, 0, wheel); // the top, marked
    for (const a of [0, 2.3, -2.3]) mesh(new THREE.BoxGeometry(0.022, 0.15, 0.01).translate(0, -0.075, 0).rotateZ(a), chrome, 0, 0, 0, wheel);
    mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 18).rotateX(Math.PI / 2), trim, 0, 0, 0, wheel);
    wheel.position.set(0, -0.44, -0.66);
    wheel.rotation.x = -0.35;
    cab.add(wheel);
    Object.assign(cab.userData, { frame, wheel, needles });
    scene.add(cab);
    return cab;
  }
  const wakeTex = tex.wake();
  wakeTex.wrapS = THREE.ClampToEdgeWrapping;
  const nameTag = name => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false, sizeAttenuation: false, map: canvasTexture(256, 48, g => {
      g.font = '800 30px "Saira Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center';
      const w = Math.min(250, g.measureText(name).width + 26);
      g.fillStyle = 'rgb(14 17 20 / .72)'; g.fillRect(128 - w / 2, 4, w, 40); g.fillStyle = '#f0ac32'; g.fillRect(128 - w / 2, 4, 5, 40);
      g.fillStyle = '#f0e9da'; g.fillText(name, 130, 35, 226);
    }) }));
    s.scale.set(0.2, 0.0375, 1); // the same size on screen however near the boat is
    s.position.y = 4.4;
    s.renderOrder = 4;
    return s;
  };

  // A boat on the water, with its shadow and the foam ribbon it lays behind it.
  const WAKE = 44;
  let wakeTint = [1, 1, 1];
  function makeRacer(kind, name, ghost) {
    const boat = makeBoat(kind), body = boat.userData.body, group = new THREE.Group();
    boat.userData.pods.visible = false;
    group.add(boat);
    if (name) boat.add(nameTag(name));
    if (ghost) boat.traverse(o => { if (o.material) Object.assign(o.material, { transparent: true, opacity: 0.3, depthWrite: false }); });
    const shadow = mesh(new THREE.PlaneGeometry(3.8, 11).translate(0, 0, 0.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, color: 0x04121c, transparent: true, depthWrite: false }), 0, 0, 0, group);
    shadow.renderOrder = 1;
    const trail = [], wakePos = new Float32Array(WAKE * 6), wakeUv = new Float32Array(WAKE * 4), wakeCol = new Float32Array(WAKE * 8).fill(1), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(wakePos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(wakeUv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(wakeCol, 4)); // the fourth number fades it out
    geo.setIndex(Array.from({ length: WAKE - 1 }, (_, i) => [0, 1, 2, 2, 1, 3].map(k => i * 2 + k)).flat());
    const wake = mesh(geo, new THREE.MeshBasicMaterial({ map: wakeTex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), 0, 0, 0, group);
    wake.frustumCulled = false;
    wake.renderOrder = 1;
    shadow.visible = wake.visible = !ghost;
    scene.add(group);
    let laid = 0;
    function layWake(run, fx, fz, speed, t, dt) {
      laid += speed * dt;
      const x = run.x - fx * 3.2, z = run.z - fz * 3.2;
      const here = { x, z, y: levelAt(course, x, z), fx, fz, on: run.air ? 0 : Math.min(1, speed / 22), at: laid, t };
      if (!trail.length || laid - trail[1]?.at > 1.6 || trail.length < 2) trail.unshift(here); else trail[0] = here;
      if (trail.length > WAKE) trail.pop();
      for (let i = 0; i < WAKE; i++) {
        const p = trail[Math.min(i, trail.length - 1)], wide = 1 + (laid - p.at) * 0.085, y = waveHeight(p.x, p.z, t) * course.swell + p.y + 0.07;
        for (const s of [0, 1]) {
          const off = (s * 2 - 1) * wide, k = i * 2 + s;
          wakePos.set([p.x - p.fz * off, y, p.z + p.fx * off], k * 3);
          wakeUv.set([s, p.at * 0.09], k * 2);
          wakeCol.set(wakeTint, k * 4);
          wakeCol[k * 4 + 3] = p.on * Math.max(0, 1 - i / (WAKE - 2)) * Math.max(0, 1 - (t - p.t) / 2.5);
        }
      }
      for (const a of ['position', 'uv', 'color']) geo.attributes[a].needsUpdate = true;
    }
    return {
      group, boat, used: true,
      clear() { trail.length = 0; laid = 0; },
      // run: a sim state, or as much of one as another player's browser sends.
      draw(run, t, dt, steer, showroom) {
        const fx = Math.sin(run.h), fz = Math.cos(run.h), speed = Math.hypot(run.vx, run.vz), u = boat.userData;
        boat.position.set(run.x, run.y + 0.05, run.z);
        if (showroom) { boat.position.x -= fx * 1.6; boat.position.z -= fz * 1.6; } // spin about the middle, not the cockpit
        boat.rotation.y = run.h;
        const nose = Math.max(-0.6, Math.min(0.6, (sea(run.x + fx * 2.5, run.z + fz * 2.5, t) - sea(run.x - fx * 2.5, run.z - fz * 2.5, t)) / 5));
        const pitch = run.air ? -Math.atan2(run.vy, Math.max(20, speed)) * 0.8 : run.onRamp ? -0.24 : -nose - speed * 0.0022 - 0.02;
        body.rotation.x += (pitch - body.rotation.x) * Math.min(1, 9 * dt);
        body.rotation.z += (steer * 0.3 * Math.min(1, speed / 25) - body.rotation.z) * Math.min(1, 7 * dt); // lean into the turn
        u.out += ((run.boosting ? 1 : 0) - u.out) * Math.min(1, (run.boosting ? 14 : 6) * dt); // boosters swing out, then tuck away
        u.pods.visible = u.out > 0.03;
        u.pods.scale.setScalar(Math.max(0.01, u.out));
        u.pods.position.y = u.podY - (1 - u.out) * 0.7;
        for (const flame of u.flames) { flame.visible = run.boosting; flame.scale.z = 0.8 + Math.random() * 0.6; }
        if (ghost) return;
        const top = sea(run.x, run.z, t);
        shadow.position.set(run.x, top + 0.05, run.z);
        shadow.rotation.y = run.h;
        shadow.material.opacity = 0.6 / (1 + Math.max(0, run.y - top) * 0.35);
        layWake(run, fx, fz, speed, t, dt);
        if (!dt || run.air || speed <= 6) return;
        const y = top + 0.25;
        for (let i = 0; i < (run.boosting ? 4 : 3); i++) {
          const side = i % 2 ? 1 : -1, out = 2 + Math.random() * 3 + Math.abs(steer) * 3, back = 4 + Math.random() * speed * dt; // spread along the frame's travel, or it lays rungs
          emit(run.x - fx * back - fz * side * 1.1, y, run.z - fz * back + fx * side * 1.1,
            run.vx * 0.25 - fz * side * out + jitter(2), 1 + Math.random() * speed * 0.055, run.vz * 0.25 + fx * side * out + jitter(2), 0.35 + Math.random() * 0.45, top);
        }
        if (speed > 20) { // the rooster tail thrown up by the propellers
          const jet = run.boosting ? 6.5 : 4, back = 5.6 + Math.random() * speed * dt;
          emit(run.x - fx * back + jitter(0.9), y, run.z - fz * back + jitter(0.9), run.vx * 0.55 + jitter(1.5), jet * (0.6 + Math.random() * 0.4), run.vz * 0.55 + jitter(1.5), 0.4 + Math.random() * 0.2, top);
        }
      },
    };
  }
  const racers = new Map(); // by place, boat and name
  const racer = (key, kind, name, ghost) => {
    const id = [key, kind, name].join('|');
    if (!racers.has(id)) racers.set(id, makeRacer(kind, name, ghost));
    const r = racers.get(id);
    r.used = true;
    return r;
  };
  const forget = (id, r) => { scene.remove(r.group); r.group.traverse(o => { o.geometry?.dispose(); if (o.isSprite && o.material.map !== blobTex) o.material.map?.dispose(); o.material?.dispose(); }); racers.delete(id); };

  // --- Spray: one pool of points for every wake and splash. ---
  const N = 1300, sp = new Float32Array(N * 3).fill(-99), sv = new Float32Array(N * 3), life = new Float32Array(N), floor = new Float32Array(N);
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage));
  const spray = new THREE.Points(sprayGeo, new THREE.PointsMaterial({ size: 1.15, transparent: true, depthWrite: false, opacity: 0.42, map: puffTex }));
  spray.frustumCulled = false;
  spray.renderOrder = 3;
  scene.add(spray);
  let head = 0;
  const emit = (x, y, z, vx, vy, vz, secs, low) => {
    const i = head = (head + 1) % N;
    sp.set([x, y, z], i * 3);
    sv.set([vx, vy, vz], i * 3);
    life[i] = secs;
    floor[i] = low;
  };

  const eye = new THREE.Vector3(), aim = new THREE.Vector3();
  let nod = 0, lean = 0, rush = 0, camH = 0, lookY = 0, shake = 0, clock = 0, fresh = true, width = 1, height = 1;
  const sunSpot = new THREE.Vector3(), look = new THREE.Vector3();
  const jitter = k => (Math.random() - 0.5) * k;

  return {
    renderer,
    setCourse(c) {
      if (world) { scene.remove(world.group); stale?.dispose(); stale = world; } // kept until the new one has been drawn, so they can share shaders
      course = c;
      home = c.main[0];
      world = createWorld(c);
      scene.add(world.group);
      const { theme } = world;
      scene.background = world.sky;
      scene.fog.color.set(theme.haze);
      [scene.fog.near, scene.fog.far] = theme.fog;
      hemi.color.set(theme.hemi[0]); hemi.groundColor.set(theme.hemi[1]); hemi.intensity = theme.hemi[2];
      sun.color.set(theme.sunlight); sun.intensity = theme.power;
      sun.position.copy(theme.sun).setY(0.75); // a little higher than it looks, so the near side of things isn't black
      for (const m of reflective) m.envMap = world.sky;
      lamp.visible = !!theme.dark;
      lamp.intensity = (theme.dark || 0) * 260;
      wakeTint = theme.wake ?? [1, 1, 1].fill(1 - (theme.dark || 0) * 0.5);
      spray.material.color.setRGB(...wakeTint);
      picture.look(theme.look);
    },
    // Gets the graphics card ready without holding up the page; the first frame after it is then quick.
    async warm() {
      const back = renderer.getRenderTarget();
      renderer.setRenderTarget(picture.target);
      const ready = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(back);
      await Promise.race([ready, new Promise(r => setTimeout(r, 5000))]).catch(() => {});
    },
    resize(w, h, sharp) {
      picture.resize(w, h, sharp);
      camera.aspect = w / h;
      width = w;
      height = h;
    },
    reset(b) { camH = b.h; shake = 0; rush = 0; fresh = true; life.fill(0); sp.fill(-99); for (const r of racers.values()) r.clear(); },
    splash(b, hard) {
      shake = Math.min(0.5, hard / 35);
      const y = sea(b.x, b.z, b.t);
      for (let i = 0; i < hard * 7; i++) emit(b.x + jitter(3), y + 0.2, b.z + jitter(3), b.vx * 0.4 + jitter(13), 3 + Math.random() * hard * 0.6, b.vz * 0.4 + jitter(13), 0.5 + Math.random() * 0.5, y);
    },
    bump(hard) { shake = Math.min(0.5, hard / 40); },
    // run: your boat's sim state. others: [{ key, name, steer, ...state }]. ghost: { x, y, z, h, boat } or null.
    // dt = 0 while paused. steer: for the lean. showroom: the boat screen.
    render(run, { others = [], ghost = null, dt, steer = 0, showroom = false, from = 'chase' }) { // from: chase, nose or cockpit
      clock += dt;
      const t = run.t, tall = camera.aspect < 1;
      world.update(run, clock);
      hemi.intensity = world.theme.hemi[2] + world.flash * 5;
      scene.backgroundIntensity = 1 + world.flash * 3;
      for (const r of racers.values()) r.used = false;
      const mine = racer('me', run.boat, ''), body = mine.boat.userData.body, aboard = !showroom && from !== 'chase', inside = aboard && from === 'cockpit';
      mine.draw(run, t, dt, steer, showroom);
      body.visible = !inside;
      for (const o of others) racer(o.key, o.boat, o.name).draw(o, t, dt, o.steer || 0);
      if (ghost && Math.hypot(ghost.x - run.x, ghost.z - run.z) > 4) racer('ghost', ghost.boat, '', true).draw({ vx: 0, vz: 0, vy: 0, ...ghost }, t, 0, 0); // never blocks your own boat
      for (const [id, r] of racers) { r.group.visible = r.used; if (!r.used && racers.size > 9) forget(id, r); }

      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) { sp[i * 3 + 1] = -99; continue; }
        sv[i * 3 + 1] -= 14 * dt;
        for (let k = 0; k < 3; k++) sp[i * 3 + k] += sv[i * 3 + k] * dt;
        if (sp[i * 3 + 1] < floor[i] + 0.05) sp[i * 3 + 1] = floor[i] + 0.05;
      }
      sprayGeo.attributes.position.needsUpdate = true;

      // Chase camera: behind the boat, swinging round a little late so turns read.
      const fx = Math.sin(run.h), fz = Math.cos(run.h), speed = Math.hypot(run.vx, run.vz), level = levelAt(course, run.x, run.z), pushed = run.boosting || run.pipe || run.zoom > 0;
      camH += Math.atan2(Math.sin(run.h - camH), Math.cos(run.h - camH)) * Math.min(1, 5 * dt);
      // Boost: the boat surges ahead of the camera, the view widens and the edges streak. In fast, out slowly.
      if (showroom) rush = shake = 0;
      else if (pushed && rush < 0.05) shake = 0.35;
      rush += ((pushed && !showroom ? 1 : 0) - rush) * Math.min(1, (pushed ? 9 : 2.5) * dt);
      const back = (tall ? 11.8 : 10.8) + rush * 2.2;
      aim.set(run.x - Math.sin(camH) * back, 0, run.z - Math.cos(camH) * back);
      // Over a drop the camera waits at the top, looking down, then follows; it never sinks under the water it is above.
      aim.y = levelAt(course, aim.x, aim.z) + (tall ? 4.9 : 3.8) + Math.max(0, run.y - level) * 0.6;
      const to = level + 1.4 + (run.y - level) * 0.75;
      if (fresh) { eye.copy(aim); lookY = to; } else { eye.x = aim.x; eye.z = aim.z; eye.y += (aim.y - eye.y) * Math.min(1, 8 * dt); lookY += (to - lookY) * Math.min(1, 14 * dt); }
      fresh = false;
      shake *= Math.exp(-6 * dt);
      camera.position.set(eye.x, eye.y + jitter(shake + rush * 0.05) * (dt ? 1.6 : 0), eye.z);
      camera.lookAt(run.x + fx * 9, lookY, run.z + fz * 9);
      const fov = (tall ? 78 : 62) + rush * 21 + Math.max(0, speed - 25) * 0.2;
      camera.fov += (fov - camera.fov) * Math.min(1, 8 * dt);
      for (const k in cabs) cabs[k].visible = false;
      if (aboard) { // fixed to the boat, but taking only part of its pitch and lean, which is easier on the stomach
        const [up, ahead] = inside ? AXLE : NOSE[run.boat];
        mine.boat.updateWorldMatrix(true, true);
        body.localToWorld(camera.position.set(0, up, ahead));
        camera.position.y = Math.max(camera.position.y, sea(camera.position.x, camera.position.z, t) + 0.7) + jitter(shake * 0.35 + rush * 0.025) * (dt ? 1 : 0);
        nod += (body.rotation.x * 0.5 - nod) * Math.min(1, 4 * dt); // eased, so landings don't snap your head
        lean += (body.rotation.z * 0.35 - lean) * Math.min(1, 5 * dt);
        camera.rotation.set(-nod - (inside ? 0.02 : 0.09), run.h + Math.PI, -lean, 'YXZ');
        const base = (tall ? 80 : 64), want = base + rush * (inside ? 9 : 17) + Math.max(0, speed - 25) * 0.12;
        camera.fov += (want - camera.fov) * (dt ? Math.min(1, 10 * dt) : 1);
        if (inside) {
          const cab = cabs[run.boat] ??= makeCab(run.boat), { frame, wheel, needles } = cab.userData, high = Math.tan(camera.fov * Math.PI / 360);
          cab.visible = true;
          cab.position.copy(camera.position);
          cab.quaternion.copy(camera.quaternion);
          frame.scale.set(high * camera.aspect / 1.02, high / 0.6, 1); // the same share of any screen
          wheel.rotation.z += (-steer * 1.5 - wheel.rotation.z) * Math.min(1, 12 * dt);
          [speed * 3.6 / 400, run.fuel].forEach((k, i) => { needles[i].rotation.z = Math.PI * 0.75 - Math.min(1, k) * Math.PI * 1.5; });
        }
      }
      const beam = aboard ? 7 : 2; // from aboard it starts past the bow, or it would dazzle you
      lamp.position.set(run.x + fx * beam, run.y + 2.2, run.z + fz * beam);
      lamp.target.position.set(run.x + fx * 40, run.y - 2, run.z + fz * 40);
      if (showroom) { // the boat turns on the spot, clear of the panel: above it on a tall screen, left of it on a wide one
        const d = tall ? 27 : 15.5, y = level;
        camera.position.set(run.x - home.tx * d, y + 4.6, run.z - home.tz * d);
        camera.lookAt(run.x, y + 0.9, run.z);
        camera.fov = tall ? 56 : 42;
        camera.setViewOffset(width, height, tall ? 0 : width * 0.2, tall ? height * 0.24 : 0, width, height);
      } else if (camera.view?.enabled) camera.clearViewOffset();
      if (window.shot) window.shot(camera, run); // tools can set up a picture of their own
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const sunDir = world.theme.sun, facing = camera.getWorldDirection(look).dot(sunDir);
      sunSpot.copy(sunDir).multiplyScalar(1000).add(camera.position).project(camera);
      picture.draw(scene, camera, dt, { x: sunSpot.x * 0.5 + 0.5, y: sunSpot.y * 0.5 + 0.5, on: facing > 0 && world.theme.flare !== false ? 1 : 0 }, rush * (aboard ? 0.9 : 1.15));
      if (stale) { stale.dispose(); stale = null; }
    },
  };
}
