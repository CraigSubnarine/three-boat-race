// Cutlass Cay: the course as data, plus the geometry both the rules (sim.js) and the 3D view use.
// Plain script, no three.js, so tools/check.js can load it in Node. Units are metres; the water is the x/z plane.
const COURSE = {
  name: 'Cutlass Cay',
  laps: 2,
  // The loop: [x, z, half width]. The start line is the first point, heading +z.
  main: [[0, 0, 22], [0, 180, 22], [40, 320, 18], [160, 390, 16], [300, 360, 18], [360, 240, 15], [330, 130, 15],
    [420, 40, 18], [520, -60, 22], [500, -220, 16], [380, -300, 14], [250, -260, 14], [180, -330, 16], [40, -330, 20], [-30, -190, 22]],
  // Hidden shortcuts: open corridors that leave the loop and rejoin it.
  cuts: [
    { id: 'cave', name: 'Waterfall Cave', points: [[0, 180, 18], [65, 250, 10], [170, 272, 9], [280, 262, 9], [358, 232, 10]] },
    { id: 'bar', name: "Smuggler's Bar", points: [[518, -68, 18], [430, -157, 11], [350, -195, 10], [255, -258, 11]] },
  ],
  // Ramps sit across a corridor. `on` is 'main' or a shortcut id, `at` the fraction along it.
  ramps: [{ on: 'main', at: 0.028 }, { on: 'main', at: 0.47 }, { on: 'main', at: 0.875 }, { on: 'bar', at: 0.27 }],
  // The sand bar the last ramp has to clear: from..to in metres past that ramp. Too slow and you run aground.
  sandbar: { from: 6, to: 78 },
  // Boost cans. side: -1..1 across the corridor; big ones are red; y is height above the water.
  cans: [
    { on: 'main', at: 0.012, side: 0 }, { on: 'main', at: 0.043, side: 0, big: true, y: 4 }, { on: 'main', at: 0.16, side: -0.5 },
    { on: 'main', at: 0.25, side: 0.5 }, { on: 'main', at: 0.33, side: 0 }, { on: 'main', at: 0.42, side: -0.5 },
    { on: 'main', at: 0.484, side: 0, big: true, y: 4 }, { on: 'main', at: 0.58, side: 0.5 }, { on: 'main', at: 0.67, side: -0.4 },
    { on: 'main', at: 0.77, side: 0.4 }, { on: 'main', at: 0.889, side: 0, big: true, y: 4 }, { on: 'main', at: 0.96, side: -0.4 },
    { on: 'cave', at: 0.5, side: 0, big: true }, { on: 'bar', at: 0.12, side: 0, big: true }, { on: 'bar', at: 0.7, side: 0, big: true },
  ],
};

// Catmull-Rom through the points, then resampled every ~3 m: [{x, z, w, tx, tz, s}] (s = distance from the start).
function samplePath(points, closed, step = 3) {
  const n = points.length, at = i => points[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  const fine = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 40; k++) {
      const u = k / 40;
      fine.push([0, 1, 2].map(c => 0.5 * (2 * p[1][c] + (p[2][c] - p[0][c]) * u + (2 * p[0][c] - 5 * p[1][c] + 4 * p[2][c] - p[3][c]) * u * u + (3 * p[1][c] - p[0][c] - 3 * p[2][c] + p[3][c]) * u * u * u)));
    }
  }
  fine.push(closed ? fine[0] : points[n - 1].slice());
  const out = [];
  let s = 0, next = 0;
  for (let i = 1; i < fine.length; i++) {
    const a = fine[i - 1], b = fine[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (next <= s + d && d > 0) {
      const u = (next - s) / d;
      out.push({ x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, w: a[2] + (b[2] - a[2]) * u, tx: (b[0] - a[0]) / d, tz: (b[1] - a[1]) / d, s: next });
      next += step;
    }
    s += d;
  }
  if (!closed) { const a = out[out.length - 1], e = points[n - 1]; out.push({ x: e[0], z: e[1], w: e[2], tx: a.tx, tz: a.tz, s }); }
  out.length_ = s;
  return out;
}

function nearest(path, x, z) {
  let best = null, bd = Infinity;
  for (const p of path) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return { p: best, d: Math.sqrt(bd) };
}

function buildCourse(def = COURSE) {
  const main = samplePath(def.main, true), length = main.length_;
  const paths = { main };
  const cuts = def.cuts.map(c => {
    const path = samplePath(c.points, false);
    paths[c.id] = path;
    // Where it leaves and rejoins the loop, so progress along a shortcut maps onto the loop.
    const from = nearest(main, path[0].x, path[0].z).p.s;
    let to = nearest(main, path[path.length - 1].x, path[path.length - 1].z).p.s;
    if (to < from) to += length;
    return { ...c, path, from, to };
  });
  // A point `at` (fraction) along a corridor, `side` (-1..1) across it.
  const place = o => {
    const path = paths[o.on], p = path[Math.min(path.length - 1, Math.round(o.at * (path.length - 1)))];
    const k = (o.side || 0) * p.w * 0.7;
    return { ...o, x: p.x - p.tz * k, z: p.z + p.tx * k, tx: p.tx, tz: p.tz, w: p.w };
  };
  return { def, main, cuts, length, ramps: def.ramps.map(place), cans: def.cans.map(place) };
}

// Signed distance to the water's edge: negative in a corridor, positive on land.
function shoreDistance(course, x, z) {
  let best = Infinity;
  for (const path of [course.main, ...course.cuts.map(c => c.path)]) {
    const n = nearest(path, x, z);
    best = Math.min(best, n.d - n.p.w);
  }
  return best;
}

// The sea's height. The water shader in game.js uses the same three waves, so the boat sits on what you see.
const WAVES = [[0.09, 0, 1.6, 0.22], [0, 0.13, -2.1, 0.16], [0.17, 0.17, 2.6, 0.1]]; // [kx, kz, speed, height]
const waveHeight = (x, z, t) => WAVES.reduce((h, [kx, kz, w, a]) => h + a * Math.sin(x * kx + z * kz + t * w), 0);
