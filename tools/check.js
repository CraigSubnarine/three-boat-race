// Rules check in Node (no browser): a bot drives the course with and without the shortcuts.
// node tools/check.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
for (const f of ['course.js', 'sim.js', 'bot.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../js', f), 'utf8'), { filename: f });

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};

const course = buildCourse();
function drive(opts) {
  const b = newRun(course, opts.boat), seen = { jump: 0, can: 0, cut: new Set(), bump: 0, reset: 0, aground: 0, lap: 0 };
  while (!b.done && b.t < 300) {
    stepRun(course, b, botInput(course, b, opts), 1 / 60);
    for (const e of b.events) e.type === 'cut' ? seen.cut.add(e.id) : seen[e.type] !== undefined && seen[e.type]++;
  }
  return { b, seen };
}
const report = r => `${formatTime(r.b.t)}, jumps ${r.seen.jump}, cans ${r.seen.can}, bumps ${r.seen.bump}, resets ${r.seen.reset}, aground ${r.seen.aground}, cuts ${[...r.seen.cut]}`;

const plain = drive({}), slow = drive({ boost: false }), cave = drive({ cuts: ['cave'] }), bar = drive({ cuts: ['bar'] }), both = drive({ cuts: ['cave', 'bar'] });
const barSlow = drive({ cuts: ['bar'], boost: false });
for (const [name, r] of Object.entries({ plain, slow, cave, bar, both, barSlow })) console.log(name.padEnd(8), report(r));

for (const id of Object.keys(COURSES)) { const l = buildCourse(id).length; check(`${id}: a long lap`, l > 2700 && l < 3600, `${l.toFixed(0)} m`); }
for (const [name, r] of Object.entries({ plain, slow, cave, bar, both })) check(`${name}: finishes both laps with no resets`, r.b.done && r.seen.reset === 0 && r.seen.lap === 1);
check('the main course needs no shortcut', plain.seen.cut.size === 0);
check('ramps launch the boat', plain.seen.jump >= 6);
check('boost is faster', plain.b.t < slow.b.t - 4);
check('the cave saves time', cave.b.t < plain.b.t - 1, `${(plain.b.t - cave.b.t).toFixed(1)} s`);
check('the bar saves time with boost', bar.b.t < plain.b.t - 1, `${(plain.b.t - bar.b.t).toFixed(1)} s`);
check('boost clears the sand bar', bar.seen.aground === 0);
check('without boost the bar runs you aground', barSlow.seen.aground > 0);
// Every boat must finish cleanly, clear the bar, and be worth picking.
const times = Object.keys(BOATS).map(boat => {
  const p = drive({ boat }), s = drive({ boat, cuts: ['cave', 'bar'] });
  console.log(boat.padEnd(12), report(p), '|', report(s));
  check(`${boat}: finishes both routes, clears the bar`, p.b.done && s.b.done && p.seen.reset + s.seen.reset === 0 && s.seen.cut.size === 2 && s.seen.aground === 0);
  check(`${boat}: without boost the bar runs it aground`, drive({ boat, cuts: ['bar'], boost: false }).seen.aground > 0);
  return s.b.t;
});
const tops = Object.values(BOATS).map(b => b.speed).sort((a, b) => a - b);
check('the fastest boat is well clear of the slowest', tops.at(-1) - tops[0] >= 12, tops.join(' '));
{
  const b = newRun(course), c = newRun(course);
  for (const r of [b, c]) Object.assign(r, { air: true, y: 50, fuel: 0.2 });
  for (let i = 0; i < 60; i++) { stepRun(course, b, { steer: 0 }, 1 / 60); stepRun(course, c, { steer: 0, boost: true }, 1 / 60); }
  check('a jump tops up the boost, unless you are using it', b.fuel > 0.3 && c.fuel < 0.01, `${b.fuel.toFixed(2)} and ${c.fuel.toFixed(2)}`);
}
check('the boats are within 4 s of each other', Math.max(...times) - Math.min(...times) < 4, times.map(t => t.toFixed(1)).join(' '));
// Clumsy drivers: full-lock weaving at full boost must stay on the water and keep moving.
for (const swing of [0.4, 0.9, 2]) {
  const b = newRun(course);
  let worst = 0, resets = 0, crawl = 0;
  for (let i = 0; i < 60 * 90 && !b.done; i++) {
    const bot = botInput(course, b, {});
    b.fuel = 1;
    stepRun(course, b, { steer: Math.max(-1, Math.min(1, bot.steer * 0.5 + Math.sign(Math.sin(b.t / swing)))), boost: true }, 1 / 60);
    if (!b.air) worst = Math.max(worst, shoreDistance(course, b.x, b.z));
    if (speedOf(b) < 8 && b.t > 3) crawl += 1 / 60;
    resets += b.events.filter(e => e.type === 'reset').length;
  }
  check(`weaving driver (${swing} s) stays on the water`, worst < 1 && Number.isFinite(b.x), `${worst.toFixed(1)} m ashore, ${resets} resets, ${crawl.toFixed(1)} s crawling, ${(b.dist / course.length).toFixed(1)} laps in ${b.t.toFixed(0)} s`);
}
{
  const b = newRun(course);
  for (let i = 0; i < 60 * 60; i++) stepRun(course, b, { steer: 0 }, 1 / 60);
  check('hands off still slides round the shore', b.dist > 200, `${b.dist.toFixed(0)} m in a minute`);
}
// The other maps: every boat gets round them, by every way through, without being put back.
for (const id of Object.keys(COURSES).filter(id => id !== 'cay')) {
  const c = buildCourse(id), gold = COURSES[id].medals[0], best = [];
  for (const boat of Object.keys(BOATS)) for (const cuts of [[], ...c.cuts.map(k => [k.id])]) {
    const b = newRun(c, boat), n = { reset: 0, drop: 0, pipe: 0, cut: new Set() };
    while (!b.done && b.t < 200) { stepRun(c, b, botInput(c, b, { cuts }), 1 / 60); for (const e of b.events) e.type === 'cut' ? n.cut.add(e.id) : e.type in n && n[e.type]++; }
    best.push(b.time);
    if (!b.done || n.reset || cuts.some(k => !n.cut.has(k))) check(`${id}: ${boat} by ${cuts[0] ?? 'the main way'}`, false, `${b.t.toFixed(0)} s, ${n.reset} resets`);
    const drops = (c.levels ?? []).filter((l, i) => i && c.levels[i - 1].y - l.y > 4 && l.s - c.levels[i - 1].s < 6).length;
    if (!cuts.length && (n.drop < drops * 2 || n.pipe !== (c.pipe ? 2 : 0))) check(`${id}: ${boat} takes all ${drops} drops and any pipe every lap`, false, JSON.stringify(n));
  }
  check(`${id}: every boat, every way round`, best.every(Number.isFinite), `best ${Math.min(...best).toFixed(1)}, gold ${gold}`);
  check(`${id}: gold is near the best a clean run does`, Math.abs(Math.min(...best) - gold) < 4);
}
// Hazards: each does its job when live, nothing when not, warns first, and leaves a way round.
for (const id of Object.keys(COURSES)) {
  const c = buildCourse(id), bad = [], does = { hit: 'hit', lift: 'geyser', pull: 'pull', pad: 'pad' };
  for (const h of c.hazards) {
    const met = live => { let t = 0; while ((hazardOn(h, t) !== live || hazardOn(h, t + 0.1) !== live) && t < 20) t += 0.01; const b = newRun(c), [x, z] = blockAt(h, t + 0.05); Object.assign(b, { t: t + 0.05, x, z, y: h.level, vx: h.tx * 30, vz: h.tz * 30, h: Math.atan2(h.tx, h.tz) }); stepRun(c, b, { steer: 0 }, 1 / 60); return b.events.some(e => e.type === does[h.does]); };
    if (!met(true)) bad.push(`${h.kind}@${h.at} does nothing`);
    if (h.every && met(false)) bad.push(`${h.kind}@${h.at} hits when it is off`);
    if (h.every && h.every * (1 - h.up) < WARN) bad.push(`${h.kind}@${h.at} has no time to warn`);
    if (h.does === 'hit' && h.w * 2 - h.wide * 2 < 9) bad.push(`${h.kind}@${h.at} fills the channel`);
  }
  check(`${id}: its ${c.hazards.length} hazards work, warn and leave room`, c.hazards.length > 0 && !bad.length, bad.join(', '));
}
{ // a full grid with boats that can knock each other about
  const runs = Object.keys(BOATS).slice(0, 4).map((boat, i) => newRun(course, boat, i, 4));
  for (let i = 0; i < 60 * 100; i++) { runs.forEach((b, k) => stepRun(course, b, botInput(course, b, { lane: k / 2 - 0.75 }), 1 / 60)); for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) shove(runs[a], runs[b]); }
  const placed = standings(runs);
  check('four boats race, all finish, placed by time', runs.every(b => b.done) && placed.every((b, i) => !i || placed[i - 1].time <= b.time), placed.map(b => b.time.toFixed(1)).join(' '));
}
check('times survive the leaderboard score', Math.abs(toTime(toScore(83.456)) - 83.456) < 0.001);
process.exit(failed ? 1 : 0);
