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
  viper: { ...BOAT, name: 'Twin Viper', line: 'Two thin hulls that bite. Corners on rails, but every knock stings.', speed: 65, boostSpeed: 86, accel: 34, boostAccel: 76, turn: 2.6, brakeTurn: 3.5, grip: 8, launch: 0.125, bump: 1.5, scrub: 0, burn: 0.33 },
  manta: { ...BOAT, name: 'Ghost Manta', line: 'A wing that barely touches the water. Savage boost, slides like soap.', speed: 64, boostSpeed: 96, accel: 27, boostAccel: 110, turn: 2.6, brakeTurn: 3.7, grip: 4, launch: 0.165, bump: 1.1, scrub: 0.15, burn: 0.41 },
  witch: { ...BOAT, name: 'Swamp Witch', line: 'An airboat with a grudge. Leaps off the line and drifts for fun.', speed: 63, boostSpeed: 83, accel: 60, boostAccel: 92, turn: 2.7, brakeTurn: 4, grip: 3.7, launch: 0.15, bump: 0.8, scrub: 0.05, burn: 0.25 },
  shark: { ...BOAT, name: 'Tin Shark', line: 'A riveted iron submarine. Takes an age to get going and then nothing stops it.', speed: 69, boostSpeed: 87, accel: 16, boostAccel: 58, turn: 2, brakeTurn: 2.8, grip: 5.2, launch: 0.11, bump: 0.15, scrub: 0.25, burn: 0.28 },
};

// slot, of: a place on the start line, side by side.
const PIPE = { speed: 100, accel: 130, launch: 12 };
const PAD = { secs: 1.1, faster: 1.06, accel: 110 }; // a pad: this long at a bit over the boat's boosted speed, no fuel used
const HIT = { keep: 0.5, fuel: 0.15, safe: 1.8 }; // a hit: the speed kept, fuel lost, and seconds before another can land
const LIFT = 13.5; // a geyser's throw

// Two boats touching: a shove apart. `fixed` is a boat someone else's browser moves, so only `a` gives way.
function shove(a, b, fixed = false) {
  const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz) || 1, gap = 3.2 - d;
  if (gap <= 0 || Math.abs(a.y - b.y) > 2) return 0;
  const nx = dx / d, nz = dz / d, into = Math.max(0, (b.vx - a.vx) * nx + (b.vz - a.vz) * nz), k = fixed ? 1 : 0.5;
  a.x += nx * gap * k; a.z += nz * gap * k;
  a.vx += nx * into * k * 1.2; a.vz += nz * into * k * 1.2;
  if (!fixed) { b.x -= nx * gap * k; b.z -= nz * gap * k; b.vx -= nx * into * k * 1.2; b.vz -= nz * into * k * 1.2; }
  return into;
}
// Who is where: finished boats by time, the rest by how far they have gone.
const standings = runs => [...runs].sort((a, b) => b.done - a.done || (a.done ? a.time - b.time : b.dist - a.dist));

function newRun(course, boat = 'seven', slot = 0, of = 1) {
  const p = course.main[0], off = (slot - (of - 1) / 2) * 6.2;
  return {
    boat, pace: 1, x: p.x - p.tz * off, z: p.z + p.tx * off, y: levelAtS(course, 0), vy: 0, h: Math.atan2(p.tx, p.tz), vx: 0, vz: 0, yaw: 0, air: false, fuel: 0.3, boosting: false,
    t: 0, dist: 0, s: 0, lap: 1, laps: course.def.laps, done: false, time: 0, pipe: false, zoom: 0, safe: 0, taken: new Set(), onRamp: null, stuck: 0, aground: false, cut: null, events: [],
  };
}

const speedOf = b => Math.hypot(b.vx, b.vz);

// One step. input: { steer: -1..1, boost: bool, brake: bool }. Things worth a sound or a splash land in b.events.
function stepRun(course, b, input, dt) {
  b.events.length = 0;
  const S = BOATS[b.boat];
  b.t += dt; // it keeps going after the finish; b.time is the result
  const fx = Math.sin(b.h), fz = Math.cos(b.h);
  let fwd = b.vx * fx + b.vz * fz, side = b.vx * -fz + b.vz * fx; // along the boat, and to its right

  const boosting = input.boost && b.fuel > 0;
  if (boosting && !b.boosting) b.events.push({ type: 'boost' });
  b.boosting = boosting;
  b.zoom = Math.max(0, b.zoom - dt);
  b.safe = Math.max(0, b.safe - dt);
  if (boosting) b.fuel = Math.max(0, b.fuel - S.burn * dt);

  // Helm: slower to answer in the air, and weaker when barely moving.
  const steer = Math.max(-1, Math.min(1, input.steer || 0));
  const rate = (input.brake ? S.brakeTurn : S.turn) * Math.min(1, 0.35 + Math.abs(fwd) / 18) * (b.air ? 0.45 : 1);
  b.yaw += (-steer * rate - b.yaw) * Math.min(1, S.turnResponse * dt);
  b.h += b.yaw * dt;

  if (!b.air) {
    const top = (b.pipe ? PIPE.speed : b.zoom ? S.boostSpeed * PAD.faster : boosting ? S.boostSpeed : S.speed) * b.pace;
    if (input.brake) fwd -= fwd * S.brakeDrag * dt;
    else if (fwd < top) fwd = Math.min(top, fwd + (b.pipe ? PIPE.accel : b.zoom ? PAD.accel : boosting ? S.boostAccel : S.accel) * dt);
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

  const here = locate(course, b.x, b.z, S.hull), inside = here.inside;
  const water = waveHeight(b.x, b.z, b.t) * course.swell + levelAt(course, b.x, b.z, here);
  if (inside > 0 && b.y - water < 4) { // shore: slide along it, lose speed by how square the hit was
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

  // Rocks, wrecks, ice and very large feet.
  for (const o of course.blocks) {
    if (o.flow && b.pipe) continue; // no traffic in the tube
    const [ox, oz] = blockAt(o, b.t), dx = b.x - ox, dz = b.z - oz, d = Math.hypot(dx, dz) || 1, near = o.r + S.hull;
    if (d >= near || b.y - water > 5) continue;
    const nx = dx / d, nz = dz / d, into = -(b.vx * nx + b.vz * nz);
    b.x += nx * (near - d);
    b.z += nz * (near - d);
    if (into <= 0) continue;
    const keep = 1 - Math.min(0.4, into / 90) * S.bump;
    b.vx = (b.vx + nx * into * 1.3) * keep;
    b.vz = (b.vz + nz * into * 1.3) * keep;
    if (into > 6) b.events.push({ type: 'bump', hard: into });
  }

  // Stage hazards: a box round each one's middle, lined up with the channel.
  for (const h of course.hazards) {
    if (Math.abs(h.x - b.x) + Math.abs(h.z - b.z) > 50 || !hazardOn(h, b.t) || b.y - water > 4) continue;
    const [hx, hz] = blockAt(h, b.t), dx = b.x - hx, dz = b.z - hz, along = dx * h.tx + dz * h.tz, across = dz * h.tx - dx * h.tz;
    if (Math.abs(along) > h.long + 1 || Math.abs(across) > h.wide + 1) continue;
    if (h.does === 'pull') {
      const d = Math.hypot(dx, dz) || 1, k = Math.max(0, 1 - d / (h.wide + 1));
      b.vx += (-dx / d * 34 - dz / d * 26) * k * dt; // in, and round
      b.vz += (-dz / d * 34 + dx / d * 26) * k * dt;
      b.vx *= 1 - 0.7 * k * dt; b.vz *= 1 - 0.7 * k * dt;
      if (!b.air) b.h -= 1.1 * k * dt;
      if (k > 0.25 && !b.safe) { b.safe = HIT.safe; b.events.push({ type: 'pull' }); }
    } else if (b.air) continue;
    else if (h.does === 'pad') {
      if (!b.zoom) b.events.push({ type: 'pad' });
      b.zoom = PAD.secs;
    } else if (b.safe) continue;
    else if (h.does === 'lift') {
      b.air = true;
      b.vy = LIFT;
      b.safe = 1;
      b.events.push({ type: 'geyser' });
    } else {
      const keep = 1 - (1 - HIT.keep) * (0.6 + 0.4 * Math.min(1.3, S.bump)); // tough boats shrug some of it off
      b.vx *= keep; b.vz *= keep;
      b.fuel = Math.max(0, b.fuel - HIT.fuel);
      b.safe = HIT.safe;
      b.events.push({ type: 'hit', kind: h.kind });
    }
  }

  // Ramps and the sand bar.
  let ramp = null;
  for (const r of course.ramps) {
    const along = (b.x - r.x) * r.tx + (b.z - r.z) * r.tz, across = Math.abs((b.x - r.x) * -r.tz + (b.z - r.z) * r.tx);
    if (along > -9 && along < 0 && across < r.w * 0.75 && !b.air) ramp = { r, along };
  }
  const bar = course.ramps.find(r => r.on === 'bar');
  const pastBar = bar && (b.x - bar.x) * bar.tx + (b.z - bar.z) * bar.tz;
  const overBar = bar && here.cut?.id === 'bar' && pastBar > course.def.sandbar.from && pastBar < course.def.sandbar.to;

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
  // The pipe: grabs the boat at the bottom and fires it out of the top.
  const lap = lapS(course, here), inPipe = !!course.pipe && !here.cut && lap > course.pipe.from && lap < course.pipe.to;
  if (inPipe && !b.pipe) b.events.push({ type: 'pipe' });
  if (b.pipe && !inPipe && lap >= course.pipe.to && !b.air) {
    b.air = true;
    b.vy = PIPE.launch;
    b.events.push({ type: 'jump' });
  } else if (!b.air && !ramp && b.y - water > 1.5) { // the water fell away: a waterfall
    b.air = true;
    b.vy = 0;
    b.events.push({ type: 'drop' });
  }
  b.pipe = inPipe;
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
    if (b.taken.has(key) || Math.hypot(c.x - b.x, c.z - b.z) > 4.5 || Math.abs((c.y || 0) + c.level - b.y) > 4) return;
    b.taken.add(key);
    b.fuel = Math.min(1, b.fuel + (c.big ? S.bigCan : S.smallCan));
    b.events.push({ type: 'can', big: !!c.big, index: i });
  });

  // Progress round the loop.
  const s = lap;
  if (here.cut && b.cut !== here.cut.id) b.events.push({ type: 'cut', id: here.cut.id, name: here.cut.name, secret: !!here.cut.secret });
  b.cut = here.cut?.id ?? null;
  let d = s - b.s;
  if (d > course.length / 2) d -= course.length;
  if (d < -course.length / 2) d += course.length;
  b.s = s;
  b.dist += d;
  b.wrong = speedOf(b) > 8 && b.vx * here.p.tx + b.vz * here.p.tz < -0.4 * speedOf(b);
  if (!b.done && b.dist >= course.length * b.lap) {
    if (b.lap >= b.laps) { b.done = true; b.time = b.t; b.events.push({ type: 'finish' }); }
    else { b.lap++; b.events.push({ type: 'lap', lap: b.lap }); }
  }

  // Wedged somewhere: put the boat back on the water, pointing the right way.
  b.stuck = speedOf(b) < 5 && !b.done && b.t > 3 ? b.stuck + dt : 0;
  if (b.stuck > 2.5) resetBoat(course, b);
}

function resetBoat(course, b) {
  const p = course.main.reduce((a, q) => Math.abs(q.s - b.s) < Math.abs(a.s - b.s) ? q : a);
  Object.assign(b, { x: p.x, z: p.z, h: Math.atan2(p.tx, p.tz), vx: p.tx * 10, vz: p.tz * 10, yaw: 0, air: false, vy: 0, y: levelAtS(course, p.s), onRamp: null, stuck: 0 });
  b.events.push({ type: 'reset' });
}

const formatTime = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
// Leaderboards keep the biggest score, so a time is stored as points under ten minutes.
const toScore = t => Math.max(0, 600000 - Math.round(t * 1000));
const toTime = score => (600000 - score) / 1000;
