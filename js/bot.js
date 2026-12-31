// A simple driver: races behind the main menu, and in the tests: aim at a point ahead on the loop or on a chosen shortcut.
function botInput(course, b, { cuts = [], boost = true } = {}) {
  const m = course.main, look = 14 + speedOf(b) * 0.45;
  let entering = false; // eases off the boost to make a shortcut's mouth
  let target = m[Math.round(((b.s + look) % course.length) / 3) % m.length];
  for (const c of course.cuts) {
    if (!cuts.includes(c.id)) continue;
    const n = nearest(c.path, b.x, b.z);
    const rel = (b.s - c.from + course.length) % course.length;
    if (rel < c.to - c.from - 10 || rel > course.length - 70) {
      entering ||= rel < 50 || rel > course.length - 110;
      const s = rel > course.length - 70 ? 0 : n.p.s;
      target = c.path[Math.min(c.path.length - 1, Math.round((s + look) / 3))];
    }
  }
  let turn = Math.atan2(target.x - b.x, target.z - b.z) - b.h;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  return { steer: Math.max(-1, Math.min(1, -turn * 2.5)), boost: boost && !entering && Math.abs(turn) < 0.35, brake: Math.abs(turn) > 0.9 && speedOf(b) > 22 };
}
