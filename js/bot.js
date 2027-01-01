// The computer driver: the rivals, the boat behind the menu, and the tests. Aims at a point ahead on the loop or on a
// chosen cut, and goes round whatever is in the way. lane: -1..1, which side it likes.
function botInput(course, b, { cuts = [], boost = true, lane = 0 } = {}) {
  const m = course.main, look = 14 + speedOf(b) * 0.45;
  let entering = false; // eases off the boost to make a narrow mouth
  let path = m, target = m[Math.round(((b.s + look) % course.length) / 3) % m.length];
  for (const c of course.cuts) {
    if (!cuts.includes(c.id) && b.cut !== c.id) continue; // knocked into one it didn't choose: follow it out
    const rel = (b.s - c.from + course.length) % course.length;
    if (rel > 45 && rel < c.to - c.from && b.cut !== c.id) continue; // missed the mouth: carry on round
    if (rel < c.to - c.from - 10 || rel > course.length - 70) {
      const s = rel > course.length - 70 ? 0 : nearest(c.path, b.x, b.z).p.s;
      entering ||= rel < 50 || rel > course.length - 110;
      path = c.path;
      target = path[Math.min(path.length - 1, Math.round((s + look) / 3))];
      break;
    }
  }
  const off = lane * target.w * 0.45;
  let tx = target.x - target.tz * off, tz = target.z + target.tx * off;
  // The nearest thing between here and there: aim past its open side instead.
  const fx = Math.sin(b.h), fz = Math.cos(b.h);
  let first = look * 1.5, blocked = false;
  const wary = course.hazards.filter(h => h.does !== 'pad' && h.does !== 'lift' && Math.abs(h.x - b.x) + Math.abs(h.z - b.z) < 120).map(h => ({ ...h, hazard: h, r: h.wide * (h.does === 'pull' ? 0.7 : 1) }));
  for (const o of [...course.blocks, ...wary]) {
    const [ox, oz, otx, otz] = blockAt(o, b.t + 0.6), dx = ox - b.x, dz = oz - b.z, ahead = dx * fx + dz * fz;
    if (ahead < 0 || ahead > first) continue;
    if (o.hazard) { const eta = b.t + ahead / Math.max(20, speedOf(b)); if (![-0.35, 0, 0.35].some(k => hazardOn(o.hazard, eta + k))) continue; }
    const l = Math.hypot(tx - b.x, tz - b.z) || 1, ux = (tx - b.x) / l, uz = (tz - b.z) / l, miss = dx * -uz + dz * ux; // > 0: it is to the right of our line
    if (Math.abs(miss) > o.r + 3.2) continue;
    first = ahead;
    blocked = true;
    const side = Math.abs(o.side) > 0.3 ? -Math.sign(o.side) : -Math.sign(miss) || 1, room = o.r + 4.5; // round the side with more water
    tx = ox - otz * room * side;
    tz = oz + otx * room * side;
  }
  let turn = Math.atan2(tx - b.x, tz - b.z) - b.h;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  return { steer: Math.max(-1, Math.min(1, -turn * 2.5)), boost: boost && !entering && !blocked && Math.abs(turn) < 0.35, brake: Math.abs(turn) > 0.9 && speedOf(b) > 22 };
}
