// Every texture in the game, painted in code at PlayStation 2 sizes (64 to 256 px). No image files.
import * as THREE from 'three';

let seed = 11;
export const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same cay every time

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
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); // also runs backwards when a > b
  return t * t * (3 - 2 * t); };

export const sand = () => pixels(256, 256, (u, v) => {
  const n = fbm(u, v, 6), ripple = Math.sin((v * 14 + fbm(u, v, 4) * 2.2) * Math.PI * 2) * 0.5 + 0.5;
  const c = mix([205, 172, 112], [250, 228, 172], n * 0.65 + ripple * 0.35), g = (rand() - 0.5) * 26;
  return c.map(k => k + g);
});
export const grass = () => canvasTexture(256, 256, (g, w) => {
  g.fillStyle = '#4c7a2a'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 5200; i++) { // blades, wrapped so the tile joins
    const x = rand() * w, y = rand() * w, n = fbm(x / w, y / w, 5), l = 5 + rand() * 9, a = (rand() - 0.5) * 6;
    g.strokeStyle = `hsl(${74 + rand() * 34 + n * 14} ${46 + rand() * 24}% ${14 + n * 30 + rand() * 12}%)`;
    g.lineWidth = 1 + rand();
    for (const dx of [0, w, -w]) for (const dy of [0, w]) { g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + a, y + dy - l); g.stroke(); }
  }
}, true);
export const rock = () => pixels(256, 256, (u, v) => {
  const n = fbm(u, v, 4, 4, 5), layer = fbm(u, v, 2, 14, 3), crack = Math.abs(fbm(u, v, 5, 7, 4) - 0.5) * 2;
  const c = mix(mix([84, 72, 66], [176, 158, 136], n * 0.6 + layer * 0.4), [44, 38, 38], 1 - smooth(0.02, 0.14, crack));
  const moss = smooth(0.56, 0.72, fbm(u + 0.5, v, 3)) * 0.5, g = (rand() - 0.5) * 18;
  return mix(c, [92, 108, 52], moss).map(k => k + g);
});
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
  const s = g.createLinearGradient(0, 0, 0, 36); s.addColorStop(0, 'rgb(0 0 0 / .5)'); s.addColorStop(1, 'transparent'); g.fillStyle = s; g.fillRect(0, 0, w, 36); // painted shade under the eaves
});
export const frond = () => canvasTexture(256, 128, (g, w, h) => {
  for (let i = 0; i < 150; i++) {
    const t = i / 150, x = 4 + t * 236, len = Math.sin(Math.min(1, t * 1.25 + 0.16) * Math.PI) * 58 + 6;
    for (const s of [-1, 1]) {
      g.strokeStyle = `hsl(${82 + rand() * 24} ${50 + rand() * 18}% ${20 + rand() * 24}%)`;
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, h / 2); g.quadraticCurveTo(x + 12, h / 2 + s * len * 0.6, x + 26 + rand() * 6, h / 2 + s * len); g.stroke();
    }
  }
  g.strokeStyle = '#b6b35c'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w - 14, h / 2); g.stroke();
});
export const bush = () => canvasTexture(128, 128, (g, w) => {
  for (let i = 0; i < 260; i++) {
    const a = -Math.PI / 2 + (rand() - 0.5) * 2.5, l = 30 + rand() * 72, x = 64 + (rand() - 0.5) * 26;
    g.strokeStyle = `hsl(${78 + rand() * 40} ${44 + rand() * 22}% ${14 + (l / 100) * 24 + rand() * 10}%)`;
    g.lineWidth = 2 + rand() * 4;
    g.beginPath(); g.moveTo(x, w); g.quadraticCurveTo(x + Math.cos(a) * l * 0.4, w + Math.sin(a) * l, x + Math.cos(a) * l, w + Math.sin(a) * l * 0.85); g.stroke();
  }
  for (let i = 0; i < 9; i++) { g.fillStyle = ['#ff4f7b', '#ffd34d', '#ff8a3d'][i % 3]; g.beginPath(); g.arc(30 + rand() * 68, 50 + rand() * 45, 4, 0, 7); g.fill(); }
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
export function sky(sun) {
  const W = 1024, H = 512, sunLon = Math.atan2(sun.z, sun.x), sunLat = Math.asin(sun.y);
  const t = canvasTexture(W, H, g => {
    const img = g.createImageData(W, H);
    const ridges = Array.from({ length: W }, (_, x) => 0.012 + 0.075 * Math.max(0, fbm(x / W, 0.3, 9, 9, 4) - 0.42) * 3); // islands on the horizon
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, lat = (0.5 - y / H) * Math.PI, lon = (u - 0.5) * Math.PI * 2, up = Math.sin(lat);
      let c;
      if (lat <= 0) c = mix([150, 196, 208], [16, 74, 112], smooth(0, 0.5, -up));
      else {
        c = mix([222, 236, 236], [104, 180, 232], smooth(0, 0.22, up));
        c = mix(c, [26, 92, 190], smooth(0.18, 0.95, up));
        const cos = Math.sin(lat) * Math.sin(sunLat) + Math.cos(lat) * Math.cos(sunLat) * Math.cos(lon - sunLon), near = Math.max(0, cos);
        const v = 0.9 / (up + 0.28), n = fbm(u, v / 6, 14, 14, 5), cover = smooth(0.5, 0.68, n) * smooth(0.015, 0.12, up) * smooth(1, 0.5, up);
        const lit = cover && fbm(u + (sunLon > lon ? 0.004 : -0.004), (v - 0.06) / 6, 14, 14, 5);
        if (cover) c = mix(c, mix([168, 184, 206], [255, 252, 244], clamp(0.62 + (n - lit) * 9 + near * 0.2)), cover * 0.95);
        c = mix(c, [255, 240, 204], near ** 14 * 0.55);
        c = mix(c, [255, 252, 236], clamp(near ** 160 * 0.9 + smooth(0.9983, 0.9992, cos)));
        const ridge = ridges[x];
        c = mix(c, mix([118, 160, 182], [182, 208, 214], clamp(1 - up / ridge)), smooth(ridge + 0.007, ridge - 0.003, up));
      }
      img.data.set([c[0], c[1], c[2], 255], (y * W + x) * 4);
    }
    g.putImageData(img, 0, 0);
  });
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

// The boat's paint. x runs stern to bow; y runs from the keel up the right side, over the deck and down the left.
export const livery = () => canvasTexture(512, 256, (g, w, h) => {
  const band = (a, b, color) => { g.fillStyle = color; g.fillRect(0, a * h, w, (b - a) * h); };
  band(0, 1, '#f4f6f8');
  for (const flip of [false, true]) {
    g.save();
    if (flip) { g.translate(0, h); g.scale(1, -1); }
    band(0.1, 0.3, '#e0144c');
    g.fillStyle = '#ffc21a'; // a swoosh along the side
    g.beginPath(); g.moveTo(0, 0.11 * h); g.bezierCurveTo(200, 0.11 * h, 260, 0.27 * h, 512, 0.2 * h); g.lineTo(512, 0.24 * h); g.bezierCurveTo(260, 0.31 * h, 150, 0.2 * h, 0, 0.19 * h); g.fill();
    g.restore();
  }
  band(0.3, 0.7, '#ffc21a');
  g.fillStyle = '#e0144c'; g.beginPath(); g.moveTo(512, 0.3 * h); g.lineTo(330, 0.3 * h); g.lineTo(420, 0.5 * h); g.lineTo(330, 0.7 * h); g.lineTo(512, 0.7 * h); g.fill();
  band(0.44, 0.47, '#ffffff'); band(0.53, 0.56, '#ffffff');
  g.fillStyle = '#16203c'; g.font = 'italic 900 44px system-ui, sans-serif'; g.textAlign = 'center';
  g.save(); g.translate(300, h / 2); g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 29, 0, 7); g.fill(); g.rotate(Math.PI / 2); g.fillStyle = '#16203c'; g.fillText('7', 0, 15); g.restore();
  g.fillStyle = 'rgb(0 0 0 / .22)'; for (const y of [0.1, 0.3, 0.7, 0.9]) g.fillRect(0, y * h - 1, w, 2); // panel lines
});
