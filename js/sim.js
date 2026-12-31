// The boat: handling, jumps, boost, shortcuts, laps. No three.js, so tools/check.js runs it in Node.
// Heading h: forward is (sin h, cos h). Steering right (+1) lowers h.
const BOAT = {
  speed: 66, boostSpeed: 87, accel: 30, boostAccel: 75, brakeDrag: 1.1,
  turn: 2.3, brakeTurn: 3.2, turnResponse: 10, // rad/s, and how fast the helm answers
  grip: 4.9, // how fast sideways sliding dies (lower = driftier)
  gravity: 25, launch: 0.14, // ramp: upward speed = forward speed x launch
  scrub: 0.1, // speed lost to a hard turn
  airFill: 0.2, // tank a second while airborne and not boosting
  burn: 0.3, smallCan: 0.25, bigCan: 0.6, hull: 1.6,
  bump: 1, // how much of its speed a hit on the shore costs
};
// The fleet: each boat is BOAT with its own numbers. The bars on the boat screen are worked out from these.
const BOATS = {
  seven: { ...BOAT, name: 'Lucky Seven', line: 'The all-rounder. Good at everything, spooked by nothing.' },
  hummingbird: { ...BOAT, name: 'Hummingbird', line: 'Light and twitchy. Turns on a coin, flies off ramps, hates walls.', speed: 60, boostSpeed: 82, accel: 48, boostAccel: 85, turn: 2.8, brakeTurn: 3.8, grip: 6.2, launch: 0.16, bump: 1.6, scrub: 0, burn: 0.27 },
  marlin: { ...BOAT, name: 'Black Marlin', line: 'A dragster with a spear for a nose. Fastest by far, but corners and thirst cost it.', speed: 74, boostSpeed: 97, accel: 19, boostAccel: 62, turn: 2.1, brakeTurn: 2.9, grip: 4.5, launch: 0.115, bump: 1.2, scrub: 0.9, burn: 0.4 },
  grouper: { ...BOAT, name: 'Iron Grouper', line: 'Half boat, half bomber. Slow to wake, sips boost, shrugs off the shore.', speed: 62, boostSpeed: 84, accel: 23, boostAccel: 70, turn: 2.15, brakeTurn: 3.05, grip: 4.7, launch: 0.135, bump: 0.3, scrub: 0.2, burn: 0.23 },
};

function newRun(course, boat = 'seven') {
  const p = course.main[0];
  return {
    boat, x: p.x, z: p.z, y: 0, vy: 0, h: Math.atan2(p.tx, p.tz), vx: 0, vz: 0, yaw: 0, air: false, fuel: 0.3, boosting: false,
    t: 0, dist: 0, s: 0, lap: 1, done: false, taken: new Set(), onRamp: null, stuck: 0, aground: false, cut: null, events: [],
  };
}

const speedOf = b => Math.hypot(b.vx, b.vz);

// One step. input: { steer: -1..1, boost: bool, brake: bool }. Things worth a sound or a splash land in b.events.
function stepRun(course, b, input, dt) {
  b.events.length = 0;
  if (b.done) return;
  const S = BOATS[b.boat];
  b.t += dt;
  const fx = Math.sin(b.h), fz = Math.cos(b.h);
  let fwd = b.vx * fx + b.vz * fz, side = b.vx * -fz + b.vz * fx; // along the boat, and to its right

  const boosting = input.boost && b.fuel > 0;
  if (boosting && !b.boosting) b.events.push({ type: 'boost' });
  b.boosting = boosting;
  if (boosting) b.fuel = Math.max(0, b.fuel - S.burn * dt);

  // Helm: slower to answer in the air, and weaker when barely moving.
  const steer = Math.max(-1, Math.min(1, input.steer || 0));
  const rate = (input.brake ? S.brakeTurn : S.turn) * Math.min(1, 0.35 + Math.abs(fwd) / 18) * (b.air ? 0.45 : 1);
  b.yaw += (-steer * rate - b.yaw) * Math.min(1, S.turnResponse * dt);
  b.h += b.yaw * dt;

  if (!b.air) {
    const top = boosting ? S.boostSpeed : S.speed;
    if (input.brake) fwd -= fwd * S.brakeDrag * dt;
    else if (fwd < top) fwd = Math.min(top, fwd + (boosting ? S.boostAccel : S.accel) * dt);
    fwd -= fwd * S.scrub * steer * steer * dt; // hard turns cost speed
    if (fwd > top) fwd -= (fwd - top) * Math.min(1, 1.2 * dt); // boost speed bleeds off, not snaps
    side *= Math.exp(-S.grip * dt);
    b.vx = fx * fwd - fz * side;
    b.vz = fz * fwd + fx * side;
  } else if (!boosting) b.fuel = Math.min(1, b.fuel + S.airFill * dt); // jumps slowly fill the tank
  else if (fwd < S.boostSpeed) { // boost still pushes in the air
    b.vx += fx * S.boostAccel * 0.4 * dt;
    b.vz += fz * S.boostAccel * 0.4 * dt;
  }
  b.x += b.vx * dt;
  b.z += b.vz * dt;

  // Which corridor are we in? The loop first, else the shortcut we're deepest inside.
  const m = nearest(course.main, b.x, b.z);
  let inside = m.d - m.p.w + S.hull, here = { p: m.p, d: m.d, cut: null };
  for (const c of course.cuts) {
    const n = nearest(c.path, b.x, b.z), over = n.d - n.p.w + S.hull;
    if (over < inside && inside > 0) { inside = over; here = { p: n.p, d: n.d, cut: c }; }
  }
  if (inside > 0 && b.y < 4) { // shore: slide along it, lose speed by how square the hit was
    const nx = (b.x - here.p.x) / (here.d || 1), nz = (b.z - here.p.z) / (here.d || 1);
    b.x -= nx * inside;
    b.z -= nz * inside;
    const into = b.vx * nx + b.vz * nz;
    if (into > 0) {
      b.vx -= nx * into * 1.25;
      b.vz -= nz * into * 1.25;
      const keep = 1 - Math.min(0.35, into / 60) * S.bump;
      b.vx *= keep;
      b.vz *= keep;
      if (into > 6) b.events.push({ type: 'bump', hard: into });
      // Nudge the bow along the shore so a glancing hit doesn't pin you.
      const along = Math.sign(fx * here.p.tx + fz * here.p.tz) || 1;
      const want = Math.atan2(here.p.tx * along, here.p.tz * along);
      b.h += Math.atan2(Math.sin(want - b.h), Math.cos(want - b.h)) * Math.min(1, 2.5 * dt);
    }
  }

  // Ramps and the sand bar.
  let ramp = null;
  for (const r of course.ramps) {
    const along = (b.x - r.x) * r.tx + (b.z - r.z) * r.tz, across = Math.abs((b.x - r.x) * -r.tz + (b.z - r.z) * r.tx);
    if (along > -9 && along < 0 && across < r.w * 0.75 && !b.air) ramp = { r, along };
  }
  const water = waveHeight(b.x, b.z, b.t);
  const bar = course.ramps.find(r => r.on === 'bar');
  const pastBar = (b.x - bar.x) * bar.tx + (b.z - bar.z) * bar.tz;
  const overBar = here.cut?.id === 'bar' && pastBar > course.def.sandbar.from && pastBar < course.def.sandbar.to;

  if (ramp) {
    b.y = water + (ramp.along + 9) / 9 * 2.2;
    b.onRamp = ramp.r;
  } else if (b.onRamp && !b.air) {
    const v = speedOf(b);
    if (v > 12 && b.vx * b.onRamp.tx + b.vz * b.onRamp.tz > 0) {
      b.air = true;
      b.vy = v * S.launch;
      b.events.push({ type: 'jump' });
    }
    b.onRamp = null;
  }
  if (b.air) {
    b.vy -= S.gravity * dt;
    b.y += b.vy * dt;
    if (b.y <= water && b.vy < 0) {
      b.events.push({ type: 'land', hard: -b.vy });
      b.air = false;
      b.y = water;
      b.vy = 0;
    }
  } else if (!ramp) b.y = water;

  const aground = overBar && !b.air;
  if (aground) {
    const k = Math.exp(-2.6 * dt);
    if (speedOf(b) > 7) { b.vx *= k; b.vz *= k; }
    if (!b.aground) b.events.push({ type: 'aground' });
  }
  b.aground = aground;

  // Boost cans (each comes back next lap).
  course.cans.forEach((c, i) => {
    const key = `${b.lap}:${i}`;
    if (b.taken.has(key) || Math.hypot(c.x - b.x, c.z - b.z) > 4.5 || Math.abs((c.y || 0) - b.y) > 4) return;
    b.taken.add(key);
    b.fuel = Math.min(1, b.fuel + (c.big ? S.bigCan : S.smallCan));
    b.events.push({ type: 'can', big: !!c.big, index: i });
  });

  // Progress round the loop. A shortcut's distance stretches over the stretch of loop it skips.
  let s = here.p.s;
  if (here.cut) {
    const c = here.cut;
    s = (c.from + (c.to - c.from) * here.p.s / c.path.length_) % course.length;
    if (b.cut !== c.id) b.events.push({ type: 'cut', id: c.id, name: c.name });
  }
  b.cut = here.cut?.id ?? null;
  let d = s - b.s;
  if (d > course.length / 2) d -= course.length;
  if (d < -course.length / 2) d += course.length;
  b.s = s;
  b.dist += d;
  b.wrong = speedOf(b) > 8 && b.vx * here.p.tx + b.vz * here.p.tz < -0.4 * speedOf(b);
  if (b.dist >= course.length * b.lap) {
    if (b.lap >= course.def.laps) { b.done = true; b.events.push({ type: 'finish' }); }
    else { b.lap++; b.events.push({ type: 'lap', lap: b.lap }); }
  }

  // Wedged somewhere: put the boat back on the water, pointing the right way.
  b.stuck = speedOf(b) < 5 && b.t > 3 ? b.stuck + dt : 0;
  if (b.stuck > 2.5) resetBoat(course, b);
}

function resetBoat(course, b) {
  const p = course.main.reduce((a, q) => Math.abs(q.s - b.s) < Math.abs(a.s - b.s) ? q : a);
  Object.assign(b, { x: p.x, z: p.z, h: Math.atan2(p.tx, p.tz), vx: p.tx * 10, vz: p.tz * 10, yaw: 0, air: false, vy: 0, onRamp: null, stuck: 0 });
  b.events.push({ type: 'reset' });
}

const formatTime = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
// Leaderboards keep the biggest score, so a time is stored as points under ten minutes.
const toScore = t => Math.max(0, 600000 - Math.round(t * 1000));
const toTime = score => (600000 - score) / 1000;
