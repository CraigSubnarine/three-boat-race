// Menus, controls, the clock and the race loop. Rules are in sim.js, drawing in view.js.
import { createView } from './view.js';

const $ = id => document.getElementById(id);
const course = buildCourse();
const MEDALS = [['Gold', 54], ['Silver', 61], ['Bronze', 70]]; // seconds; the test bot does about 1:00 on the plain route and 0:51 with both shortcuts
const SPLITS = 4; // per lap
const QUARTER = course.length / SPLITS;

// --- Saved on this device. Every access is guarded: private windows can block it. ---
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('reef-rocket-' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('reef-rocket-' + k, JSON.stringify(v)); } catch {} },
};
const settings = { sound: true, music: true, steer: 'touch', sens: 'normal', ghost: true, vibrate: true, picture: 'ps2', ...store.get('settings', {}) };
let save = { best: 0, cave: false, bar: false, ...store.get('save', {}) }; // best is a leaderboard score (see toScore)
let ghost = store.get('ghost', null); // { splits: [...], path: [x, z, y, h, ...] } at 10 a second, from the best run on this device

const app = { state: 'menu', manual: false };
let boat = store.get('boat', 'seven');
if (!Object.hasOwn(BOATS, boat)) boat = 'seven';
let run = newRun(course, boat), record = null, countdown = 0, view, settingsFrom = 'main', boardFrom = 'main';

// --- Account and leaderboard (arcade.js). Never blocks play. ---
const account = createArcade('three-boat-race', async () => {
  drawAccount();
  if (!account.user) return;
  save = await account.sync(save);
  store.set('save', save);
  if (save.best && store.get('posted', '') !== `${account.user.id}:${save.best}` && await account.post(save.best)) store.set('posted', `${account.user.id}:${save.best}`);
  drawMenu();
});
function drawAccount() {
  const guest = account.online && !account.user;
  document.querySelectorAll('.signin').forEach(e => { e.hidden = !guest; });
  document.querySelectorAll('.acct').forEach(e => { e.hidden = !account.user; });
  $('acctName').textContent = account.name ?? '';
}

// --- Screens. ---
function show(id) {
  document.querySelectorAll('.screen').forEach(s => { s.hidden = s.id !== id; });
  $('ui').hidden = !id;
  const racing = app.state === 'playing';
  for (const e of ['pauseBtn', 'boostBtn', 'brakeBtn']) $(e).hidden = !racing;
  $('hud').hidden = !racing && app.state !== 'paused';
  $(id)?.querySelector('button.primary')?.focus({ preventScroll: true });
}
const medalFor = t => MEDALS.find(([, limit]) => t <= limit)?.[0];
function drawMenu() {
  $('mainBest').textContent = save.best ? `Best ${formatTime(toTime(save.best))}${medalFor(toTime(save.best)) ? ` · ${medalFor(toTime(save.best))}` : ''}` : `Gold time ${formatTime(MEDALS[0][1])}`;
  $('secrets').textContent = `Shortcuts found: ${save.cave + save.bar} of 2`;
}
function toMenu() {
  app.state = 'menu';
  run = newRun(course, boat);
  view.reset(run);
  $('banner').hidden = true;
  drawMenu();
  show('main');
}
// The boat screen: Play opens it, "Race again" skips it.
const STATS = [['Top speed', b => b.speed + b.boostSpeed], ['Pick-up', b => b.accel], ['Turning', b => b.turn * b.grip], ['Boost time', b => 1 / b.burn], ['Toughness', b => -b.bump]];
function pickBoat(step = 0) {
  const ids = Object.keys(BOATS), all = Object.values(BOATS);
  boat = ids[(ids.indexOf(boat) + step + ids.length) % ids.length];
  store.set('boat', boat);
  app.state = 'boats';
  run = newRun(course, boat);
  run.h += 2.4; // three-quarter view
  view.reset(run);
  $('banner').hidden = true;
  $('boatName').textContent = BOATS[boat].name;
  $('boatLine').textContent = BOATS[boat].line;
  $('boatStats').replaceChildren(...STATS.map(([label, of]) => {
    const vals = all.map(of), low = Math.min(...vals), row = document.createElement('div'), bar = document.createElement('i');
    const pct = Math.round(25 + 75 * (of(BOATS[boat]) - low) / (Math.max(...vals) - low));
    row.textContent = label;
    bar.style.setProperty('--v', `${pct}%`);
    for (const [k, v] of [['role', 'meter'], ['aria-label', label], ['aria-valuenow', pct], ['aria-valuemin', 0], ['aria-valuemax', 100]]) bar.setAttribute(k, v);
    row.append(bar);
    return row;
  }));
}
function startRace() {
  app.state = 'playing';
  run = newRun(course, boat);
  record = { splits: [], path: [] };
  countdown = 3.6;
  releaseControls();
  tilt.zero = null;
  view.reset(run);
  $('split').textContent = '';
  banner('', '');
  show(null);
  if (settings.steer === 'tilt' && !tilt.seen) banner('GET READY', 'No tilt sensor heard yet: drag to steer');
}
function pause() {
  if (app.state !== 'playing') return;
  app.state = 'paused';
  releaseControls();
  audio.engine(0, false, false, true);
  $('pauseInfo').textContent = `Lap ${run.lap} of ${COURSE.laps} · ${formatTime(run.t)}`;
  show('pause');
}
function finish() {
  app.state = 'over';
  const score = toScore(run.t), old = save.best, best = score > old;
  if (best) {
    save.best = score;
    ghost = { boat, splits: record.splits, path: record.path };
    store.set('ghost', ghost);
  }
  store.set('save', save);
  $('overTitle').textContent = best ? 'NEW BEST!' : 'FINISHED!';
  $('overTime').textContent = formatTime(run.t);
  const medal = medalFor(run.t), next = MEDALS.filter(([, limit]) => run.t > limit).pop();
  $('overMedal').textContent = [medal && `${medal} medal!`, next && `${next[0]} is ${formatTime(next[1])}`].filter(Boolean).join(' ');
  const gap = run.t - toTime(old);
  $('overBest').textContent = !old ? 'Your first time. Now race your own ghost.' : best ? `${Math.abs(gap).toFixed(2)} s faster than before` : `Best ${formatTime(toTime(old))} (+${gap.toFixed(2)} s)`;
  $('overRank').textContent = '';
  show('over');
  if (account.user) (async () => {
    if (await account.post(score) && best) store.set('posted', `${account.user.id}:${score}`);
    account.sync(save);
    const st = await account.standing();
    if (st) $('overRank').textContent = `Leaderboard: #${st.rank} of ${st.of}`;
  })();
}
async function drawBoard() {
  const list = $('boardList');
  list.replaceChildren();
  $('boardMsg').textContent = 'Loading...';
  const rows = await account.top();
  $('boardMsg').textContent = !rows ? "Can't reach the leaderboard right now." : rows.length ? '' : 'No times yet. Be the first!';
  list.replaceChildren(...(rows ?? []).map((r, i) => {
    const li = document.createElement('li');
    if (r.me) li.className = 'me';
    for (const [cls, text] of [['r', i + 1], ['n', r.name], ['', formatTime(toTime(r.score))]]) {
      const s = document.createElement('span');
      s.className = cls;
      s.textContent = text; // player names only ever go in as text
      li.append(s);
    }
    return li;
  }));
}

let bannerTimer = 0;
function banner(title, sub = '', secs = 1.8) {
  $('bannerTitle').textContent = title;
  $('bannerSub').textContent = sub;
  $('banner').hidden = !title && !sub;
  bannerTimer = secs;
}

const actions = {
  play() { pickBoat(); show('boats'); },
  prevBoat() { pickBoat(-1); },
  nextBoat() { pickBoat(1); },
  race: startRace,
  resume() { app.state = 'playing'; show(null); },
  retry: startRace,
  unstick() { resetBoat(course, run); view.reset(run); actions.resume(); },
  menu: toMenu,
  settings() { settingsFrom = app.state === 'paused' ? 'pause' : 'main'; show('settings'); },
  settingsBack() { show(settingsFrom); },
  board() { boardFrom = app.state === 'over' ? 'over' : 'main'; show('board'); drawBoard(); },
  boardBack() { show(boardFrom); },
  signin() { account.signIn(); },
  signout() { account.signOut(); },
  rename() { $('nameInput').value = account.name ?? ''; $('nameErr').textContent = ''; show('nameScreen'); },
  async saveName() { const err = await account.rename($('nameInput').value); if (err) $('nameErr').textContent = err; else show('main'); },
  nameBack() { show('main'); },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-action]');
  if (b) { audio.start(); actions[b.dataset.action](); }
});
$('pauseBtn').addEventListener('click', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); audio.suspend(); } else audio.resume(); });

// --- Settings. ---
for (const key of Object.keys(settings)) {
  const el = $('set-' + key), box = el.type === 'checkbox';
  el[box ? 'checked' : 'value'] = settings[key];
  el.addEventListener('change', async () => {
    settings[key] = box ? el.checked : el.value;
    if (key === 'steer' && el.value === 'tilt') await askTilt();
    store.set('settings', settings);
    audio.set(settings.sound, settings.music);
    fit();
  });
}
audio.set(settings.sound, settings.music);

// --- Controls: drag anywhere (or tilt, or keys) to steer; hold BOOST and BRAKE. ---
const keys = new Set(), held = { boost: false, brake: false };
const drag = { id: null, x: 0, value: 0 };
const tilt = { value: 0, zero: null, seen: false };
function releaseControls() {
  keys.clear();
  held.boost = held.brake = false;
  drag.id = null;
  drag.value = 0;
  $('stick').hidden = true;
  $('boostBtn').classList.remove('down');
  $('brakeBtn').classList.remove('down');
}
const RANGE = { gentle: 95, normal: 65, quick: 42 }; // pixels of drag for full lock
const TILT = { gentle: 34, normal: 25, quick: 17 }; // degrees for full lock
// iPhones only hand over the sensor if asked from a tap; other phones just send it, on https or localhost pages.
async function askTilt() {
  const note = $('tiltNote');
  if (!window.isSecureContext || !window.DeviceOrientationEvent) { note.textContent = 'Tilt needs a phone and a secure (https) page. Dragging still works.'; return; }
  try {
    if (DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') { note.textContent = 'Tilt was not allowed, so dragging still works.'; return; }
  } catch { note.textContent = 'Tap Tilt again to allow the sensor.'; return; }
  note.textContent = 'Hold the phone how you like: straight ahead is set when the race starts.';
}
window.addEventListener('deviceorientation', e => {
  if (e.gamma == null) return;
  tilt.seen = true;
  // How far the phone is rolled like a steering wheel, from gravity, so it works upright, flat or sideways.
  const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180;
  let x = Math.cos(b) * Math.sin(g), y = -Math.sin(b); // gravity across and up the phone's own frame
  const turn = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
  [x] = [x * Math.cos(turn) - y * Math.sin(turn)];
  const roll = Math.asin(Math.max(-1, Math.min(1, x))) * 180 / Math.PI;
  tilt.zero ??= roll;
  const off = roll - tilt.zero, dead = 1.5;
  tilt.value = Math.abs(off) < dead ? 0 : Math.max(-1, Math.min(1, (off - Math.sign(off) * dead) / TILT[settings.sens]));
});
window.addEventListener('pointerdown', e => {
  audio.start();
  if (app.state !== 'playing' || drag.id !== null || e.target.closest('button, a, label, input, select')) return;
  Object.assign(drag, { id: e.pointerId, x: e.clientX, value: 0 });
  Object.assign($('stick').style, { left: `${e.clientX}px`, top: `${e.clientY}px` });
  $('knob').style.transform = '';
  $('stick').hidden = false;
});
window.addEventListener('pointermove', e => {
  if (e.pointerId !== drag.id) return;
  const max = RANGE[settings.sens];
  let dx = e.clientX - drag.x;
  if (Math.abs(dx) > max) { drag.x += dx - Math.sign(dx) * max; dx = Math.sign(dx) * max; } // the centre follows, so turning back is instant
  drag.value = dx / max;
  $('stick').style.left = `${drag.x}px`;
  $('knob').style.transform = `translateX(${drag.value * 44}px)`;
});
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, e => {
  if (e.pointerId !== drag.id) return;
  drag.id = null;
  drag.value = 0;
  $('stick').hidden = true;
});
for (const name of ['boost', 'brake']) {
  const b = $(name + 'Btn');
  const set = v => () => { held[name] = v; b.classList.toggle('down', v); };
  b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); set(true)(); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, set(false));
}
window.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('keydown', e => {
  if (e.target.closest?.('input[type=text], textarea, select')) return;
  audio.start();
  if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { if (app.state === 'playing') pause(); else if (app.state === 'paused') actions.resume(); return; }
  if (app.state === 'boats' && /^Arrow(Left|Right)$/.test(e.code)) pickBoat(e.code === 'ArrowLeft' ? -1 : 1);
  if (app.state !== 'playing') return;
  if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
  keys.add(e.code);
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
const key = (...codes) => codes.some(c => keys.has(c));
let keySteer = 0; // keys ease in, so a tap is a nudge
function readInput(dt) {
  const want = key('ArrowRight', 'KeyD') - key('ArrowLeft', 'KeyA');
  keySteer += (want - keySteer) * Math.min(1, 14 * dt);
  let steer = drag.id !== null ? drag.value : settings.steer === 'tilt' && !want ? tilt.value : keySteer;
  steer = Math.sign(steer) * Math.abs(steer) ** 1.25; // finer near the middle
  return { steer, boost: held.boost || key('Space', 'ShiftLeft', 'ShiftRight'), brake: held.brake || key('ArrowDown', 'KeyS') };
}

// --- The race. ---
const buzz = ms => { if (settings.vibrate) navigator.vibrate?.(ms); };
function onEvent(e) {
  if (e.type === 'can') { audio.play(e.big ? 'big' : 'can'); buzz(15); if (!store.get('taught', false)) { store.set('taught', true); banner('BOOST!', 'Hold the BOOST button (or Space)', 2.5); } }
  if (e.type === 'boost') buzz(35);
  if (e.type === 'boost' || e.type === 'jump' || e.type === 'aground') audio.play(e.type);
  if (e.type === 'aground') banner('AGROUND!', 'Hit that ramp with boost to clear the sand');
  if (e.type === 'land') { audio.play('land', e.hard); view.splash(run, e.hard); buzz(30); }
  if (e.type === 'bump') { audio.play('bump'); view.bump(e.hard); buzz(40); }
  if (e.type === 'reset') view.reset(run);
  if (e.type === 'lap') { audio.play('lap'); banner(e.lap === COURSE.laps ? 'FINAL LAP' : `LAP ${e.lap}`); }
  if (e.type === 'cut') {
    audio.play('secret');
    banner(e.name.toUpperCase(), save[e.id] ? 'Shortcut' : 'New shortcut found!');
    if (!save[e.id]) { save[e.id] = true; store.set('save', save); }
  }
  if (e.type === 'finish') { audio.play('finish'); buzz(120); }
}
function ghostPose() {
  if (!settings.ghost || !ghost || countdown > 0.6) return null;
  const i = Math.floor(run.t * 10), k = run.t * 10 - i, p = ghost.path;
  if ((i + 2) * 4 > p.length) return null;
  const at = n => p[i * 4 + n], to = n => p[i * 4 + 4 + n], turn = to(3) - at(3);
  return [0, 1, 2].map(n => at(n) + (to(n) - at(n)) * k).concat(at(3) + Math.atan2(Math.sin(turn), Math.cos(turn)) * k, BOATS[ghost.boat] ? ghost.boat : 'seven');
}
let steerNow = 0;
function update(dt) {
  if (app.state === 'menu') { // the bot laps the cay behind the menu
    const input = botInput(course, run);
    steerNow = input.steer;
    stepRun(course, run, input, dt);
    if (run.done) { run = newRun(course, boat); view.reset(run); }
    return;
  }
  if (app.state === 'boats') { // turning on the spot, showing off its boosters now and then
    run.t += dt;
    run.h += 0.6 * dt;
    run.y = waveHeight(run.x, run.z, run.t);
    run.boosting = run.t % 4 > 2.4;
    return;
  }
  if (app.state !== 'playing') return;
  if (bannerTimer > 0 && (bannerTimer -= dt) <= 0) banner('', '');
  if (countdown > 0) {
    const was = Math.ceil(countdown - 0.6);
    countdown -= dt;
    const n = Math.ceil(countdown - 0.6);
    if (n !== was || !$('banner').textContent.trim()) {
      if (n > 0) { audio.play('count'); banner(String(n), settings.steer === 'tilt' ? 'Tilt to steer' : 'Slide a thumb anywhere to steer', 2); }
      else if (n !== was) { audio.play('go'); banner('GO!', '', 0.9); }
    }
    if (n > 0) return;
  }
  const input = app.bot ? botInput(course, run, app.bot) : readInput(dt);
  steerNow = input.steer;
  stepRun(course, run, input, dt);
  run.events.forEach(onEvent);
  if (run.t * 10 >= record.path.length / 4) record.path.push(...[run.x, run.z, run.y, run.h].map(v => Math.round(v * 100) / 100));
  const due = Math.floor(run.dist / QUARTER);
  if (due > record.splits.length) {
    record.splits.push(run.t);
    const old = ghost?.splits[record.splits.length - 1];
    if (old) {
      const gap = run.t - old;
      $('split').textContent = `${gap < 0 ? '−' : '+'}${Math.abs(gap).toFixed(2)}`;
      $('split').className = gap < 0 ? 'ahead' : 'behind';
    }
  }
  if (run.done) finish();
}
function drawHud() {
  $('time').textContent = formatTime(run.t);
  $('lap').textContent = `LAP ${run.lap}/${COURSE.laps}`;
  $('speed').textContent = Math.round(speedOf(run) * 3.6);
  $('boostBtn').style.setProperty('--fuel', run.fuel);
  $('boostBtn').classList.toggle('ready', run.fuel > 0.05);
  $('boostBtn').classList.toggle('filling', run.air && !run.boosting && run.fuel < 1);
  $('wrong').hidden = !run.wrong;
}
function frame(dt) {
  // Long frames are split, so handling feels the same on a slow phone.
  const n = Math.max(1, Math.ceil(dt * 70));
  for (let i = 0; i < n; i++) update(dt / n);
  const moving = app.state !== 'paused' && app.state !== 'over';
  if (app.state === 'playing') { drawHud(); audio.engine(speedOf(run), run.boosting, run.air, false); } else audio.engine(0, false, false, true);
  view.render(run, app.state === 'menu' || app.state === 'boats' ? null : ghostPose(), moving ? dt : 0, app.state === 'boats' ? 0 : steerNow, app.state === 'boats');
}

view = createView($('view'), course);
function fit() { view.resize(innerWidth, innerHeight, settings.picture === 'sharp'); }
window.addEventListener('resize', fit);
fit();
$('loading').remove();
drawAccount();
toMenu();
let lastTime = 0;
view.renderer.setAnimationLoop(now => {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!app.manual) frame(dt);
});
// For tools/playtest.js.
window.game = { app, settings, frame, update, course, snap() { view.reset(run); }, get run() { return run; }, get save() { return save; }, get ghost() { return ghost; }, readInput };
