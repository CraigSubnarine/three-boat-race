// The courses as data, plus the geometry both the rules (sim.js) and the 3D view use.
// Plain script, no three.js, so tools/check.js can load it in Node. Units are metres; the water is the x/z plane.
//
// main    the loop: [x, z, half width]. The start line is the first point, heading +z.
// cuts    other ways round: corridors that leave the loop and rejoin it. secret ones are for players to find.
// ramps   sit across a corridor: `on` is 'main' or a cut's id, `at` the fraction along it.
// cans    boost. side: -1..1 across the corridor; big ones are red; y is height above the water. `cans.every` adds that
//         many round the loop, swapping sides.
// levels  [x, z, y]: the water's height at points along the loop, straight lines between. A sudden step down is a waterfall.
// pipe    [[x, z], [x, z]]: from..to along the loop; it grabs boats and fires them out of the top.
// blocks  things in the water: r is the radius, sway how far it drifts from side to side.
// medals  gold, silver, bronze in seconds.
const cansEvery = (n, extra = []) => [...Array.from({ length: n }, (_, i) => ({ on: 'main', at: (i + 0.6) / n, side: [0.5, -0.5, 0, -0.4, 0.4][i % 5], big: i % 5 === 2 })), ...extra];
const COURSES = {
  cay: {
    name: 'Cutlass Cay', line: 'Sun, sand and big ramps. Two shortcuts are hiding.', laps: 2, medals: [54, 61, 70],
    main: [[0, 0, 22], [0, 180, 22], [40, 320, 18], [160, 390, 16], [300, 360, 18], [360, 240, 15], [330, 130, 15],
      [420, 40, 18], [520, -60, 22], [500, -220, 16], [380, -300, 14], [250, -260, 14], [180, -330, 16], [40, -330, 20], [-30, -190, 22]],
    cuts: [
      { id: 'cave', name: 'Waterfall Cave', secret: true, points: [[0, 180, 18], [65, 250, 10], [170, 272, 9], [280, 262, 9], [358, 232, 10]] },
      { id: 'bar', name: "Smuggler's Bar", secret: true, points: [[518, -68, 18], [430, -157, 11], [350, -195, 10], [255, -258, 11]] },
    ],
    ramps: [{ on: 'main', at: 0.028 }, { on: 'main', at: 0.47 }, { on: 'main', at: 0.875 }, { on: 'bar', at: 0.27 }],
    // The sand bar the last ramp has to clear: from..to in metres past that ramp. Too slow and you run aground.
    sandbar: { from: 6, to: 78 },
    cans: [
      { on: 'main', at: 0.012, side: 0 }, { on: 'main', at: 0.043, side: 0, big: true, y: 4 }, { on: 'main', at: 0.16, side: -0.5 },
      { on: 'main', at: 0.25, side: 0.5 }, { on: 'main', at: 0.33, side: 0 }, { on: 'main', at: 0.42, side: -0.5 },
      { on: 'main', at: 0.484, side: 0, big: true, y: 4 }, { on: 'main', at: 0.58, side: 0.5 }, { on: 'main', at: 0.67, side: -0.4 },
      { on: 'main', at: 0.77, side: 0.4 }, { on: 'main', at: 0.889, side: 0, big: true, y: 4 }, { on: 'main', at: 0.96, side: -0.4 },
      { on: 'cave', at: 0.5, side: 0, big: true }, { on: 'bar', at: 0.12, side: 0, big: true }, { on: 'bar', at: 0.7, side: 0, big: true },
    ],
  },
  isles: {
    name: 'Splinter Isles', line: 'The channel keeps splitting. Pick your way between the islands.', laps: 2, medals: [55, 61, 70],
    main: [[0, 0, 22], [0, 170, 22], [-25, 300, 18], [55, 425, 18], [200, 470, 20], [340, 430, 20], [425, 310, 17], [405, 180, 17], [480, 50, 20],
      [470, -90, 20], [350, -195, 17], [200, -210, 17], [90, -270, 18], [0, -170, 22]],
    cuts: [
      { id: 'needle', name: 'Needle Gap', points: [[0, 165, 18], [80, 240, 10], [115, 345, 10], [205, 465, 14]] },
      { id: 'mango', name: 'Mangrove Run', points: [[335, 432, 16], [318, 310, 10], [325, 180, 10], [385, 80, 10], [478, 35, 14]] },
      { id: 'reach', name: 'Long Reach', points: [[342, 430, 16], [490, 400, 15], [560, 280, 15], [555, 140, 15], [482, 45, 16]] },
      { id: 'lagoon', name: 'Middle Lagoon', points: [[472, -85, 16], [340, -85, 12], [200, -95, 12], [85, -120, 12], [2, -110, 16]] },
    ],
    ramps: [{ on: 'needle', at: 0.45 }, { on: 'main', at: 0.2 }, { on: 'reach', at: 0.42 }, { on: 'lagoon', at: 0.4 }, { on: 'main', at: 0.8 }],
    cans: cansEvery(12, [{ on: 'reach', at: 0.3, side: 0, big: true }, { on: 'reach', at: 0.55, side: 0, big: true, y: 4 }, { on: 'reach', at: 0.75, side: 0.3, big: true }, { on: 'needle', at: 0.3, side: 0 }, { on: 'mango', at: 0.5, side: 0 }, { on: 'lagoon', at: 0.52, side: 0, big: true, y: 4 }]),
    blocks: [{ on: 'mango', at: 0.38, side: 0.8, r: 2.4 }, { on: 'mango', at: 0.62, side: -0.8, r: 2.4 }, { on: 'lagoon', at: 0.75, side: 0.7, r: 2.5 }],
  },
  yard: {
    name: 'Rustwater Yard', line: 'Dead ships, two long drops, and a pipe that fires you back to the top.', laps: 2, medals: [58, 64, 74],
    main: [[0, 0, 20], [0, 170, 20], [50, 310, 17], [180, 375, 17], [340, 380, 18], [475, 335, 18], [530, 210, 17], [532, 60, 18], [530, -90, 20],
      [500, -250, 18], [390, -370, 17], [220, -410, 17], [70, -405, 15], [2, -310, 9], [0, -250, 8], [0, -150, 8], [0, -90, 17]],
    levels: [[0, 0, 30], [215, 377, 30], [218, 377, 15], [532, 70, 15], [532, 67, 0], [1, -285, 0], [0, -165, 30]],
    pipe: [[1, -288], [0, -165]],
    cuts: [{ id: 'hull', name: 'Through the Hull', secret: true, points: [[531, -85, 16], [445, -165, 10], [345, -225, 10], [265, -310, 10], [215, -408, 13]] }],
    ramps: [{ on: 'main', at: 0.06 }, { on: 'main', at: 0.62 }],
    cans: cansEvery(12, [{ on: 'hull', at: 0.5, side: 0, big: true }]),
    blocks: [{ on: 'main', at: 0.14, side: 0.7, r: 3 }, { on: 'main', at: 0.33, side: -0.6, r: 3 }, { on: 'main', at: 0.53, side: 0.6, r: 3 }, { on: 'main', at: 0.69, side: -0.6, r: 3 }],
  },
  dino: {
    name: 'Bone Creek Park', line: 'The fences are down. Mind the legs.', laps: 2, medals: [62, 71, 82],
    main: [[0, 0, 20], [0, 160, 20], [-60, 290, 17], [-10, 410, 16], [120, 440, 16], [205, 350, 15], [270, 240, 16], [390, 230, 17], [490, 310, 17],
      [600, 260, 18], [610, 120, 17], [520, 20, 16], [430, -60, 16], [460, -180, 17], [380, -280, 17], [240, -250, 16], [140, -180, 16], [50, -230, 17], [0, -130, 20]],
    cuts: [
      { id: 'ribs', name: 'Rib Cage Run', secret: true, points: [[0, 158, 16], [65, 225, 10], [165, 245, 10], [268, 242, 13]] },
      { id: 'raptor', name: 'Raptor Alley', points: [[487, 308, 14], [512, 215, 10], [525, 120, 10], [521, 24, 13]] },
    ],
    ramps: [{ on: 'main', at: 0.04 }, { on: 'main', at: 0.36 }, { on: 'main', at: 0.72 }],
    cans: cansEvery(12, [{ on: 'ribs', at: 0.5, side: 0, big: true }, { on: 'raptor', at: 0.5, side: 0 }]),
    // Four legs of each long-neck; the view stands the animal on them. Then rocks.
    herd: [{ at: 0.25 }, { at: 0.485 }, { at: 0.77 }],
    blocks: [{ on: 'main', at: 0.17, side: 0.6, r: 2.6 }, { on: 'main', at: 0.59, side: -0.6, r: 2.6 }, { on: 'main', at: 0.87, side: 0.6, r: 2.6 }, { on: 'raptor', at: 0.35, side: 0.7, r: 2.2 }, { on: 'raptor', at: 0.68, side: -0.7, r: 2.2 }],
  },
  ice: {
    name: 'Frostbite Sound', line: 'Wide, fast and full of ice. Some of it moves.', laps: 2, medals: [58, 64, 74],
    main: [[0, 0, 28], [0, 200, 28], [80, 340, 26], [230, 400, 26], [380, 350, 26], [440, 210, 24], [560, 130, 26], [600, -20, 28], [520, -160, 26],
      [360, -190, 26], [270, -310, 26], [110, -330, 26], [5, -190, 28]],
    cuts: [{ id: 'crevasse', name: 'Blue Crevasse', secret: true, points: [[558, 132, 18], [478, 30, 10], [435, -90, 10], [362, -188, 14]] }],
    ramps: [{ on: 'main', at: 0.05 }, { on: 'main', at: 0.55 }],
    cans: cansEvery(12, [{ on: 'crevasse', at: 0.5, side: 0, big: true }]),
    blocks: [[0.1, -0.7, 4], [0.135, 0.5, 4, 5], [0.17, -0.3, 3], [0.2, 0.8, 5], [0.235, -0.8, 4], [0.265, 0.1, 4, 8], [0.3, 0.8, 4], [0.335, -0.6, 4, 5], [0.37, 0.5, 3], [0.405, -0.2, 3, 7], [0.44, 0.8, 5], [0.475, -0.7, 4],
      [0.51, 0.6, 3], [0.6, -0.5, 4, 5], [0.635, 0.6, 4], [0.67, 0, 3, 9], [0.705, -0.8, 5], [0.74, 0.5, 4, 5], [0.775, -0.3, 3], [0.81, 0.8, 4], [0.845, -0.6, 4], [0.88, 0.2, 3, 8], [0.915, 0.8, 4], [0.95, -0.7, 4]]
      .map(([at, side, r, sway]) => ({ on: 'main', at, side, r, sway })),
  },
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

// How far round the loop a point on a corridor is. A cut's distance stretches over the stretch of loop it skips.
const lapS = (course, n) => n.cut ? (n.cut.from + (n.cut.to - n.cut.from) * n.p.s / n.cut.path.length_) % course.length : n.p.s;

function buildCourse(id = 'cay') {
  const def = COURSES[id], main = samplePath(def.main, true), length = main.length_;
  const paths = { main };
  const cuts = def.cuts.map(c => {
    const path = samplePath(c.points, false);
    paths[c.id] = path;
    // Where it leaves and rejoins the loop, so progress along a cut maps onto the loop.
    const from = nearest(main, path[0].x, path[0].z).p.s;
    let to = nearest(main, path[path.length - 1].x, path[path.length - 1].z).p.s;
    if (to < from) to += length;
    return { ...c, path, from, to };
  });
  const along = (x, z) => { const { p } = nearest(main, x, z); return p.s + (x - p.x) * p.tx + (z - p.z) * p.tz; };
  const course = { id, def, main, cuts, length };
  course.levels = def.levels?.map(([x, z, y]) => ({ s: Math.max(0, along(x, z)), y }));
  course.pipe = def.pipe && { from: along(...def.pipe[0]), to: along(...def.pipe[1]) };
  // A point `at` (fraction) along a corridor, `side` (-1..1) across it.
  const place = o => {
    const path = paths[o.on], p = path[Math.min(path.length - 1, Math.round(o.at * (path.length - 1)))];
    const k = (o.side || 0) * p.w * 0.7;
    const x = p.x - p.tz * k, z = p.z + p.tx * k;
    return { ...o, x, z, tx: p.tx, tz: p.tz, w: p.w, level: levelAt(course, x, z) };
  };
  course.ramps = def.ramps.map(place);
  course.cans = def.cans.map(place);
  course.herd = (def.herd ?? []).map(h => place({ on: 'main', side: 0, ...h }));
  // A long-neck's feet: 5 m either side of the middle and 7 m apart, so there is room to go between them.
  const feet = course.herd.flatMap(h => [-1, 1].flatMap(a => [-1, 1].map(b => ({ kind: 'leg', r: 1.3, x: h.x - h.tz * a * 6 + h.tx * b * 5, z: h.z + h.tx * a * 6 + h.tz * b * 5, tx: h.tx, tz: h.tz, side: 0, w: h.w, level: h.level }))));
  course.blocks = [...(def.blocks ?? []).map(place), ...feet];
  return course;
}
// Where a block is at time t: some drift across the channel.
const blockAt = (o, t) => { const k = o.sway ? Math.sin(t * 0.6 + o.at * 40) * o.sway : 0; return [o.x - o.tz * k, o.z + o.tx * k]; };

// Which corridor a place belongs to: the loop first, else the cut it is deepest inside. inside > 0 means ashore.
function locate(course, x, z, hull = 0) {
  const m = nearest(course.main, x, z);
  let best = { p: m.p, d: m.d, cut: null, inside: m.d - m.p.w + hull };
  for (const cut of course.cuts) {
    const n = nearest(cut.path, x, z), inside = n.d - n.p.w + hull;
    if (inside < best.inside && best.inside > 0) best = { p: n.p, d: n.d, cut, inside };
  }
  return best;
}
// The water's height before waves.
function levelAtS(course, s) {
  const L = course.levels;
  if (!L) return 0;
  s = (s + course.length) % course.length;
  for (let i = 1; i < L.length; i++) if (s < L[i].s) return L[i - 1].y + (L[i].y - L[i - 1].y) * Math.max(0, s - L[i - 1].s) / (L[i].s - L[i - 1].s);
  return L[L.length - 1].y;
}
function levelAt(course, x, z, n = null) {
  if (!course.levels) return 0;
  n ??= locate(course, x, z);
  const past = n.cut ? 0 : Math.max(-1.5, Math.min(1.5, (x - n.p.x) * n.p.tx + (z - n.p.z) * n.p.tz)); // between two samples
  return levelAtS(course, lapS(course, n) + past);
}

// Signed distance to the water's edge: negative in a corridor, positive on land.
const shoreDistance = (course, x, z) => locate(course, x, z).inside;

// The waves. The water shader in world.js uses the same three waves, so the boat sits on what you see.
const WAVES = [[0.09, 0, 1.6, 0.22], [0, 0.13, -2.1, 0.16], [0.17, 0.17, 2.6, 0.1]]; // [kx, kz, speed, height]
const waveHeight = (x, z, t) => WAVES.reduce((h, [kx, kz, w, a]) => h + a * Math.sin(x * kx + z * kz + t * w), 0);
// The top of the water anywhere on a course.
const seaAt = (course, x, z, t) => waveHeight(x, z, t) + levelAt(course, x, z);
