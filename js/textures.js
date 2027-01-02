// Every texture in the game, painted in code at PlayStation 2 sizes (64 to 256 px). No image files.
import * as THREE from 'three';

let seed = 11;
export const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same cay every time

export const reseed = (n = 4711) => { seed = n; };

// Smooth noise that tiles every `period` cells, and layers of it (0..1).
const lattice = Array.from({ length: 4096 }, rand);
const cell = (x, y, px, py) => lattice[((((x % px) + px) % px) * 57 + (((y % py) + py) % py) * 131) & 4095];
function noise(x, y, px, py) {
  const i = Math.floor(x), j = Math.floor(y), s = t => t * t * (3 - 2 * t), u = s(x - i), v = s(y - j);
  const a = cell(i, j, px, py), b = cell(i + 1, j, px, py), c = cell(i, j + 1, px, py), d = cell(i + 1, j + 1, px, py);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(u, v, fu, fv = fu, octaves = 4) { // u, v in 0..1; fu, fv = cells across
  let sum = 0, amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++, fu *= 2, fv *= 2, amp /= 2) { sum += amp * noise(u * fu, v * fv, fu, fv); total += amp; }
  return sum / total;
}

export function canvasTexture(w, h, draw, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
// Pixel by pixel: fn(u, v) returns [r, g, b] (0..255), and maybe alpha.
const pixels = (w, h, fn, repeat = true) => canvasTexture(w, h, g => {
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = fn(x / w, y / h);
    img.data.set([c[0], c[1], c[2], c[3] ?? 255], (y * w + x) * 4);
  }
  g.putImageData(img, 0, 0);
}, repeat);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); // also runs backwards when a > b
  return t * t * (3 - 2 * t); };

// Wear for painted things: streaks running down, rust blooms, chips and scratches over whatever is drawn already.
function grime(g, w, h, { streaks = 30, rust = 8, scratches = 30, dark = 0.4 } = {}) {
  for (let i = 0; i < streaks; i++) {
    const x = rand() * w, y = rand() * h * 0.6, l = h * (0.15 + rand() * 0.5), s = g.createLinearGradient(0, y, 0, y + l);
    s.addColorStop(0, `rgb(38 28 20 / ${dark * (0.4 + rand() * 0.6)})`); s.addColorStop(1, 'rgb(38 28 20 / 0)');
    g.fillStyle = s; g.fillRect(x, y, 1 + rand() * 5, l);
  }
  for (let i = 0; i < rust; i++) {
    const x = rand() * w, y = rand() * h;
    for (let k = 0; k < 26; k++) { g.fillStyle = `rgb(${96 + rand() * 60} ${46 + rand() * 26} ${18 + rand() * 14} / .55)`; g.beginPath(); g.arc(x + (rand() - 0.5) * 22, y + (rand() - 0.5) * 16, 1 + rand() * 4, 0, 7); g.fill(); }
  }
  for (let i = 0; i < scratches; i++) {
    const x = rand() * w, y = rand() * h, a = rand() * 7, l = 5 + rand() * 26;
    g.strokeStyle = rand() > 0.5 ? 'rgb(225 220 205 / .5)' : 'rgb(22 18 16 / .6)'; g.lineWidth = 0.6 + rand();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.3); g.stroke();
  }
}
export const rustyMetal = () => canvasTexture(128, 128, (g, w) => { // sheet metal: roofs and oil drums, tinted by the material
  for (let x = 0; x < w; x += 8) { const s = g.createLinearGradient(x, 0, x + 8, 0); s.addColorStop(0, '#8f8b84'); s.addColorStop(0.5, '#d2cdc2'); s.addColorStop(1, '#77726b'); g.fillStyle = s; g.fillRect(x, 0, 8, w); }
  grime(g, w, w, { streaks: 60, rust: 30, scratches: 40, dark: 0.6 });
}, true);
export const sand = () => pixels(256, 256, (u, v) => {
  const n = fbm(u, v, 6), ripple = Math.sin((v * 14 + fbm(u, v, 4) * 2.2) * Math.PI * 2) * 0.5 + 0.5;
  const c = mix([138, 112, 76], [206, 180, 132], n * 0.7 + ripple * 0.3), g = (rand() - 0.5) * 34;
  const weed = smooth(0.6, 0.72, fbm(u, v, 9, 12, 4)) * 0.55, pebble = rand() > 0.985 ? -46 : 0; // washed-up weed and stones
  return mix(c, [70, 58, 40], weed).map(k => k + g + pebble);
});
export const grass = () => canvasTexture(256, 256, (g, w) => {
  g.fillStyle = '#4a5126'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 5200; i++) { // blades, wrapped so the tile joins
    const x = rand() * w, y = rand() * w, n = fbm(x / w, y / w, 5), l = 5 + rand() * 9, a = (rand() - 0.5) * 6;
    g.strokeStyle = `hsl(${50 + rand() * 34 + n * 14} ${26 + rand() * 22}% ${11 + n * 26 + rand() * 13}%)`;
    g.lineWidth = 1 + rand();
    for (const dx of [0, w, -w]) for (const dy of [0, w]) { g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + a, y + dy - l); g.stroke(); }
  }
}, true);
export const rock = () => pixels(256, 256, (u, v) => {
  const n = fbm(u, v, 4, 4, 5), layer = fbm(u, v, 2, 14, 3), crack = Math.abs(fbm(u, v, 5, 7, 4) - 0.5) * 2;
  const c = mix(mix([58, 52, 50], [144, 132, 116], n * 0.6 + layer * 0.4), [44, 38, 38], 1 - smooth(0.02, 0.14, crack));
  const moss = smooth(0.56, 0.72, fbm(u + 0.5, v, 3)) * 0.5, g = (rand() - 0.5) * 18;
  return mix(c, [92, 108, 52], moss).map(k => k + g);
});
export const snow = () => pixels(256, 256, (u, v) => { const n = fbm(u, v, 5), drift = fbm(u, v, 3, 18, 3); return mix([150, 172, 194], [240, 246, 250], clamp(n * 0.7 + drift * 0.6 - 0.1)).map(k => k + (rand() - 0.5) * 10); });
export const hide = () => pixels(128, 128, (u, v) => { const n = fbm(u, v, 6), scale = Math.abs(fbm(u, v, 22, 22, 2) - 0.5) * 2; return mix([120, 116, 100], [230, 222, 196], clamp(n * 0.6 + scale * 0.9)); }); // scaly skin, tinted by the material
export const bark = () => pixels(64, 128, (u, v) => {
  const ring = Math.abs(((v * 12 + fbm(u, v, 4) * 0.7) % 1) - 0.5) * 2;
  return mix([92, 66, 42], [182, 148, 106], ring * 0.7 + fbm(u, v, 8, 16) * 0.4).map(k => k + (rand() - 0.5) * 16);
});
export const planks = () => pixels(128, 128, (u, v) => {
  const board = Math.floor(v * 6), f = (v * 6) % 1, tone = [0.2, 0.7, 0.4, 0.9, 0.3, 0.6][board];
  const grain = fbm(u, v, 3, 48, 3), c = mix([150, 116, 80], [226, 196, 150], tone * 0.5 + grain * 0.6);
  return f < 0.07 ? [66, 46, 32] : c;
});
export const thatch = () => canvasTexture(128, 128, (g, w) => {
  g.fillStyle = '#7a5a2c'; g.fillRect(0, 0, w, w);
  for (let row = 0; row < 7; row++) for (let i = 0; i < 230; i++) {
    const x = rand() * w, y = row * 20 - 6;
    g.strokeStyle = `hsl(${36 + rand() * 10} ${38 + rand() * 24}% ${26 + rand() * 36}%)`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - 0.5) * 5, y + 15 + rand() * 9); g.stroke();
  }
}, true);
export const hutWall = () => canvasTexture(128, 128, (g, w) => { // white boards, tinted per hut by the material
  for (let i = 0; i < 8; i++) { const k = 205 + rand() * 45; g.fillStyle = `rgb(${k} ${k} ${k})`; g.fillRect(0, i * 16, w, 16); g.fillStyle = 'rgb(0 0 0 / .3)'; g.fillRect(0, i * 16 + 14, w, 2); }
  g.fillStyle = '#4a3222'; g.fillRect(18, 46, 32, 82); g.fillStyle = '#7b5638'; g.fillRect(22, 50, 24, 78);
  g.fillStyle = '#f8f4e6'; g.fillRect(68, 42, 46, 42); g.fillStyle = '#1d4458'; g.fillRect(73, 47, 36, 32);
  g.fillStyle = 'rgb(190 235 255 / .65)'; g.beginPath(); g.moveTo(73, 72); g.lineTo(98, 47); g.lineTo(109, 47); g.lineTo(80, 79); g.lineTo(73, 79); g.fill();
  g.fillStyle = '#f8f4e6'; g.fillRect(89, 47, 3, 32);
  const s = g.createLinearGradient(0, 0, 0, 36); s.addColorStop(0, 'rgb(0 0 0 / .5)'); s.addColorStop(1, 'transparent'); g.fillStyle = s; g.fillRect(0, 0, w, 36);
  grime(g, w, w, { streaks: 70, rust: 7, scratches: 50, dark: 0.55 }); // above: painted shade under the eaves
});
export const frond = () => canvasTexture(256, 128, (g, w, h) => {
  for (let i = 0; i < 150; i++) {
    const t = i / 150, x = 4 + t * 236, len = Math.sin(Math.min(1, t * 1.25 + 0.16) * Math.PI) * 58 + 6;
    for (const s of [-1, 1]) {
      g.strokeStyle = `hsl(${62 + rand() * 32} ${30 + rand() * 20}% ${14 + rand() * 24}%)`;
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, h / 2); g.quadraticCurveTo(x + 12, h / 2 + s * len * 0.6, x + 26 + rand() * 6, h / 2 + s * len); g.stroke();
    }
  }
  g.strokeStyle = '#b6b35c'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w - 14, h / 2); g.stroke();
});
export const bush = () => canvasTexture(128, 128, (g, w) => {
  for (let i = 0; i < 260; i++) {
    const a = -Math.PI / 2 + (rand() - 0.5) * 2.5, l = 30 + rand() * 72, x = 64 + (rand() - 0.5) * 26;
    g.strokeStyle = `hsl(${58 + rand() * 44} ${28 + rand() * 20}% ${14 + (l / 100) * 24 + rand() * 10}%)`;
    g.lineWidth = 2 + rand() * 4;
    g.beginPath(); g.moveTo(x, w); g.quadraticCurveTo(x + Math.cos(a) * l * 0.4, w + Math.sin(a) * l, x + Math.cos(a) * l, w + Math.sin(a) * l * 0.85); g.stroke();
  }
  for (let i = 0; i < 9; i++) { g.fillStyle = ['#a83a4c', '#b8963a', '#a8592c'][i % 3]; g.beginPath(); g.arc(30 + rand() * 68, 50 + rand() * 45, 4, 0, 7); g.fill(); }
});
// The sea's surface: red and green lean the light (a normal map), blue is the bright web of caustics.
export function water() {
  const S = 256, height = new Float32Array(S * S), web = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, warp = fbm(u, v, 4) * 0.12;
    height[y * S + x] = fbm(u + warp, v, 6, 9, 4);
    web[y * S + x] = (1 - Math.abs(fbm(u + warp, v + warp, 7, 7, 2) - 0.5) * 2) ** 7;
  }
  const at = (x, y) => height[((y + S) % S) * S + ((x + S) % S)];
  const t = pixels(S, S, (u, v) => {
    const x = Math.round(u * S), y = Math.round(v * S);
    return [128 + (at(x - 1, y) - at(x + 1, y)) * 1100, 128 + (at(x, y - 1) - at(x, y + 1)) * 1100, web[y * S + x] * 255];
  });
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
export const foam = () => pixels(128, 128, (u, v) => [255, 255, 255, 255 * smooth(0.42, 0.7, fbm(u, v, 8, 8, 4) + (1 - Math.abs(fbm(u, v, 6, 6, 3) - 0.5) * 2) ** 8 * 0.3)]);
// The wake, seen from above: two foam edges and churned water between them. u across, v along.
export const wake = () => pixels(128, 128, (u, v) => {
  const e = Math.abs(u - 0.5) * 2, n = fbm(u, v, 8, 8, 4);
  const edge = smooth(0.5, 0.82, e) * smooth(1, 0.86, e), mid = smooth(0.5, 0, e) * 0.75;
  return [240, 252, 255, 255 * clamp((edge * 1.3 + mid) * smooth(0.28, 0.62, n))];
});
export const fall = () => pixels(128, 256, (u, v) => {
  const n = fbm(u, v, 24, 3, 3), k = smooth(0.35, 0.75, n);
  return [...mix([96, 164, 196], [250, 254, 255], k), 165 + k * 90];
});
export const puff = () => pixels(64, 64, (u, v) => {
  const r = Math.hypot(u - 0.5, v - 0.5) * 2;
  return [255, 255, 255, 255 * clamp(smooth(1, 0.15, r) * (0.35 + fbm(u, v, 5) * 1.1))];
}, false);
export const blob = () => canvasTexture(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(0.5, 'rgb(255 255 255 / .6)'); r.addColorStop(1, 'rgb(255 255 255 / 0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });

// The sky, wrapped all the way round (equirectangular): sun, clouds and hazy far-off islands. It's also what the boat
// and the sea reflect.
// p: colours [horizon, middle, top, cloud shade, cloud light, glow, land far, land near], and how much cloud (0..1).
// Extras: stars, aurora (0..1), city (a lit skyline), retro (a big striped sun), disc (the sun or moon's colour).
export function sky(sun, p) {
  const blocks = Array.from({ length: 160 }, () => 0.02 + 0.15 * rand() ** 2.2);
  const W = 1024, H = 512, sunLon = Math.atan2(sun.z, sun.x), sunLat = Math.asin(sun.y);
  const t = canvasTexture(W, H, g => {
    const img = g.createImageData(W, H);
    const ridges = Array.from({ length: W }, (_, x) => p.city ? blocks[Math.floor(x / 6.4)] : 0.012 + 0.075 * Math.max(0, fbm(x / W, 0.3, 9, 9, 4) - 0.42) * 3); // islands on the horizon
    const out = img.data, sea = p.low.map(k => k * 0.65);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, lat = (0.5 - y / H) * Math.PI, lon = (u - 0.5) * Math.PI * 2, up = Math.sin(lat);
      let c;
      if (lat <= 0) c = mix(sea, [18, 46, 58], smooth(0, 0.5, -up));
      else {
        c = mix(p.low, p.mid, smooth(0, 0.26, up));
        c = mix(c, p.top, smooth(0.18, 0.95, up));
        if (p.stars && rand() < 0.0035 * p.stars * smooth(0.05, 0.3, up)) c = mix(c, [255, 255, 255], 0.35 + rand() * 0.65);
        const cos = Math.sin(lat) * Math.sin(sunLat) + Math.cos(lat) * Math.cos(sunLat) * Math.cos(lon - sunLon), near = Math.max(0, cos);
        const v = 0.9 / (up + 0.28), n = fbm(u, v / 6, 14, 14, 5), cover = smooth(0.68 - p.cloud * 0.4, 0.92 - p.cloud * 0.4, n) * smooth(0.01, 0.1, up);
        const lit = cover && fbm(u + (sunLon > lon ? 0.004 : -0.004), (v - 0.06) / 6, 14, 14, 5);
        if (cover) c = mix(c, mix(p.shade, p.light, clamp(0.42 + (n - lit) * 10 + near * 0.35 - smooth(0.55, 0.8, n) * 0.35)), cover * 0.95);
        if (p.aurora) for (const [at, k, color] of [[0.3, 1, [60, 255, 150]], [0.46, 0.7, [150, 90, 255]]]) { // curtains of light
          const edge = at + 0.1 * Math.sin(lon * 2 + at * 20) + 0.05 * Math.sin(lon * 5 + 1), d = up - edge;
          const a = (d > 0 ? Math.exp(-d * 5) : Math.exp(d * 45)) * (0.25 + 0.75 * fbm(u, 0.2, 90, 4, 2)) * smooth(0.3, 0.6, fbm(u, at, 5, 5, 2)) * k * p.aurora;
          c = mix(c, color, clamp(a));
        }
        c = mix(c, p.glow, near ** (p.retro ? 5 : 12) * 0.6);
        if (p.retro) {
          const t = (up - sun.y) / 0.2, r = Math.acos(clamp(cos, -1, 1)) / 0.2; // -1 at its foot, 1 at the top
          if (r < 1 && (t > 0.15 || (up * 42) % 1 > 0.28 - t * 0.35)) c = mix([255, 40, 150], [255, 224, 90], clamp(t * 0.5 + 0.5));
        } else c = mix(c, p.disc ?? [255, 252, 236], clamp(near ** 160 * 0.9 + smooth(0.9983, 0.9992, cos)));
        const ridge = ridges[x];
        c = mix(c, mix(p.far, p.low, clamp(1 - up / ridge)), smooth(ridge + (p.city ? 0.001 : 0.007), ridge - 0.003, up));
        if (p.city && up < ridge - 0.006 && x % 2 && y % 2 && rand() > 0.5) c = [[255, 90, 200], [80, 230, 255], [255, 210, 130]][(Math.floor(x / 6.4) * 7) % 3];
      }
      const o = (y * W + x) * 4;
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

// The boat's paint. x runs stern to bow; y runs from the keel up one side, over the deck and down the other:
// 0-0.1 bottom, 0.1-0.26 side, 0.26-0.3 rub rail, 0.3-0.7 deck.
export const livery = ({ base, main, trim, number, teeth }) => canvasTexture(1024, 512, (g, w, h) => {
  const band = (a, b, color) => { g.fillStyle = color; g.fillRect(0, a * h, w, (b - a) * h); };
  band(0, 1, base);
  for (const flip of [false, true]) {
    g.save();
    if (flip) { g.translate(0, h); g.scale(1, -1); }
    band(0, 0.1, '#23262b');
    g.fillStyle = main; g.beginPath(); g.moveTo(0, 0.1 * h); g.lineTo(w, 0.1 * h); g.lineTo(w, 0.2 * h); g.lineTo(620, 0.17 * h); g.lineTo(480, 0.26 * h); g.lineTo(0, 0.26 * h); g.fill(); // the side, slashed towards the bow
    g.fillStyle = trim; g.beginPath(); g.moveTo(500, 0.26 * h); g.lineTo(640, 0.17 * h); g.lineTo(w, 0.2 * h); g.lineTo(w, 0.215 * h); g.lineTo(670, 0.19 * h); g.lineTo(560, 0.26 * h); g.fill();
    band(0.265, 0.3, '#1d1f23');
    g.restore();
  }
  g.fillStyle = main; g.beginPath(); g.moveTo(w, 0.3 * h); g.lineTo(700, 0.36 * h); g.lineTo(0, 0.38 * h); g.lineTo(0, 0.62 * h); g.lineTo(700, 0.64 * h); g.lineTo(w, 0.7 * h); g.fill(); // foredeck arrow
  g.fillStyle = trim; for (const y of [0.455, 0.525]) g.fillRect(470, y * h, w - 470, 0.02 * h);
  if (number) {
  g.fillStyle = '#dcd6c8'; g.beginPath(); g.ellipse(745, h / 2, 40, 58, 0, 0, 7); g.fill();
  g.save(); g.translate(745, h / 2); g.rotate(Math.PI / 2); g.scale(1.25, 1); g.fillStyle = '#16181c'; g.font = 'italic 900 74px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(number, 0, 26); g.restore();
  }
  if (teeth) for (const y of [0.13, 0.87]) { // a warplane's grin on each side of the bow
    g.fillStyle = '#5a1016'; g.fillRect(770, (y - 0.055) * h, 200, 0.11 * h);
    g.fillStyle = '#e8e2d2';
    for (let x = 770; x < 970; x += 25) for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x, (y + d * 0.055) * h); g.lineTo(x + 25, (y + d * 0.055) * h); g.lineTo(x + 12, (y + d * 0.005) * h); g.fill(); }
  }
  const soot = g.createLinearGradient(0, 0, 330, 0); soot.addColorStop(0, 'rgb(18 14 12 / .75)'); soot.addColorStop(1, 'rgb(18 14 12 / 0)'); g.fillStyle = soot; g.fillRect(0, 0, w, h); // from the exhausts
  for (const [x, y, a, b] of [[560, 0.62, 70, 26], [250, 0.15, 100, 26], [800, 0.84, 90, 22]]) { g.fillStyle = '#7d7a74'; g.fillRect(x, y * h, a, b); } // bare primer
  grime(g, w, h, { streaks: 40, rust: 16, scratches: 330, dark: 0.4 });
});
