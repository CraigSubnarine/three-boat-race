// Menus, controls, rivals, online races and the race loop. Rules are in sim.js, drawing in view.js, rooms in net.js.
import { createView } from './view.js';
import { openRoom, newCode, cleanCode } from './net.js';

const $ = id => document.getElementById(id);
const SPLITS = 4; // per lap
const RACERS = 6; // boats on the line when rivals are on
const MAPS = Object.keys(COURSES);

// --- Saved on this device. Every access is guarded: private windows can block it. ---
const store = { // the keys keep the game's first name, so nobody loses a best time
  get(k, d) { try { return JSON.parse(localStorage.getItem('reef-rocket-' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('reef-rocket-' + k, JSON.stringify(v)); } catch {} },
};
const settings = { sound: true, music: true, steer: 'touch', sens: 'normal', ghost: true, vibrate: true, picture: 'ps2', view: 'chase', rivals: 'normal', ...store.get('settings', {}) };
// Best scores (see toScore) as best2_<map>; true for every hidden shortcut found.
let save = store.get('save', {});
// 2: the maps were made longer, so times from before can't be compared. Raise it if a map's length changes again.
const bestKey = id => 'best2_' + id, ghostKey = id => 'ghost2_' + id, modeOf = id => id + '-2';
const bestOf = id => save[bestKey(id)] || 0;

const app = { state: 'menu', manual: false, menuOpen: false }; // menuOpen: the pause menu over an online race, which doesn't stop
const own = (o, k, d) => typeof k === 'string' && Object.hasOwn(o, k) ? k : d;
let boat = own(BOATS, store.get('boat', 'seven'), 'seven'), map = own(COURSES, store.get('map', 'cay'), 'cay');
const built = {};
let course = built[map] = buildCourse(map), ghost = store.get(ghostKey(map), null); // ghost: { boat, splits: [...], path: [x, z, y, h, ...] } at 10 a second
let run = newRun(course, boat), rivals = [], record = null, countdown = 0, view, settingsFrom = 'main', boardFrom = 'main';

// --- Account and leaderboard (arcade.js). Never blocks play. ---
const account = createArcade('three-boat-race', async () => {
  drawAccount();
  if (!account.user) return;
  save = await account.sync(save);
  store.set('save', save);
  for (const id of MAPS) await postBest(id);
  if (app.state === 'menu') drawMenu();
});
async function postBest(id) {
  const mark = `${account.user?.id}:${bestOf(id)}`, key = 'posted' + modeOf(id);
  if (bestOf(id) && account.user && store.get(key, '') !== mark && await account.post(bestOf(id), modeOf(id))) store.set(key, mark);
}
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
  const racing = app.state === 'playing' && !app.menuOpen;
  for (const e of ['pauseBtn', 'viewBtn', 'boostBtn', 'brakeBtn']) $(e).hidden = !racing;
  $('hud').hidden = app.state !== 'playing' && app.state !== 'paused';
  $('outline').hidden = id !== 'maps';
  opening++;
  still(id === 'maps');
  $(id)?.querySelector('button.primary')?.focus({ preventScroll: true });
}
const medalFor = (t, id = map) => ['Gold', 'Silver', 'Bronze'][COURSES[id].medals.findIndex(limit => t <= limit)];
const secrets = id => COURSES[id].cuts.filter(c => c.secret);
function drawMenu() {
  const golds = MAPS.filter(id => bestOf(id) && medalFor(toTime(bestOf(id)), id) === 'Gold').length, all = MAPS.flatMap(secrets);
  $('mainBest').textContent = `Gold medals: ${golds} of ${MAPS.length}`;
  $('secrets').textContent = `Hidden shortcuts found: ${all.filter(c => save[c.id]).length} of ${all.length}`;
}
// Building a map takes a moment, so choosing one shows a picture of it (tools/stills.js takes them), and only the one you pick is built.
let opening = 0;
function still(on, busy = false) {
  $('still').hidden = !on;
  if (on) { $('still').src = `maps/${map}.jpg`; for (const k of [1, MAPS.length - 1]) new Image().src = `maps/${MAPS[(MAPS.indexOf(map) + k) % MAPS.length]}.jpg`; } // and the ones either side, ready
  document.querySelector('[data-action=mapDone]').lastChild.textContent = busy ? 'Loading...' : 'Pick this map';
}
async function openMap(then) { // builds the map behind its picture; moving to another screen meanwhile drops `then`
  if (course.id === map && view.ready) return then();
  const mine = ++opening;
  still(true, true);
  await new Promise(r => setTimeout(r, 60)); // let the picture show first
  if (mine !== opening) return;
  loadMap();
  await view.warm();
  if (mine === opening) then();
}
function loadMap(id = map) {
  if (course.id === id && view.ready) return;
  course = built[id] ??= buildCourse(id);
  ghost = store.get(ghostKey(id), null);
  view.setCourse(course);
  audio.mood(id);
  view.ready = true;
  if (!['playing', 'paused', 'over'].includes(app.state)) lapBehind();
}
function lapBehind() { // the bot laps the map behind the menus
  rivals = [];
  run = newRun(course, boat);
  view.reset(run);
}
function toMenu() {
  if (room) leaveRoom();
  app.state = 'menu';
  app.menuOpen = false;
  if (!view.ready) loadMap();
  lapBehind();
  $('banner').hidden = true;
  drawMenu();
  show('main');
}

// --- Picking a map and a boat. ---
function pickMap(step = 0) {
  map = MAPS[(MAPS.indexOf(map) + step + MAPS.length) % MAPS.length];
  store.set('map', map);
  $('set-rivals').parentElement.hidden = !!room; // the room has its own switch for them
  const def = COURSES[map], best = bestOf(map) && toTime(bestOf(map)), hidden = secrets(map);
  $('mapName').textContent = def.name;
  $('mapLine').textContent = def.line;
  $('mapBest').textContent = best ? `Best ${formatTime(best)}${medalFor(best) ? ` · ${medalFor(best)}` : ''}` : `Gold time ${formatTime(def.medals[0])}`;
  $('mapSecrets').textContent = `Hidden shortcuts found: ${hidden.filter(c => save[c.id]).length} of ${hidden.length}`;
  $('mapSecrets').hidden = !hidden.length;
  built[map] ??= buildCourse(map);
  if (!$('maps').hidden) still(true);
}
// The map screen's corner: the course as a turning wire model, heights and all. Main route only: shortcuts are for finding (Craig's call).
const outline = $('outline').getContext('2d');
let spin = 0;
function drawOutline(dt) {
  const c = built[map], g = outline, S = g.canvas.width, xs = c.main.map(p => p.x), zs = c.main.map(p => p.z);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2, size = Math.max(...c.main.map(p => Math.hypot(p.x - mx, p.z - mz)));
  spin += dt * 0.7;
  const at = (x, z, y) => { const a = (x - mx) / size, b = (z - mz) / size, X = a * Math.cos(spin) - b * Math.sin(spin), Z = a * Math.sin(spin) + b * Math.cos(spin), k = S * 0.44 / (1 + Z * 0.22); return [S / 2 + X * k, S * 0.54 + Z * k * 0.6 - y / size * 2.2 * k]; };
  const line = (path, y, color, wide, closed) => { g.beginPath(); path.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...at(p.x, p.z, y(p)))); if (closed) g.closePath(); g.strokeStyle = color; g.lineWidth = wide * S / 150; g.stroke(); };
  g.clearRect(0, 0, S, S);
  g.lineJoin = g.lineCap = 'round';
  const top = p => levelAtS(c, p.s);
  line(c.main, () => -14, 'rgb(0 0 0 / .45)', 5, true);
  line(c.main, top, '#f0ac32', 3.2, true);
  const [sx, sy] = at(0, 0, levelAtS(c, 0)), lead = c.main[Math.floor(performance.now() / 14) % c.main.length], [bx, by] = at(lead.x, lead.z, top(lead));
  g.fillStyle = '#f0e9da'; g.fillRect(sx - S * 0.028, sy - S * 0.028, S * 0.056, S * 0.056);
  g.fillStyle = '#ff5a48'; g.beginPath(); g.arc(bx, by, S * 0.03, 0, 7); g.fill();
}
const STATS = [['Top speed', b => b.speed + b.boostSpeed], ['Pick-up', b => b.accel], ['Turning', b => b.turn * b.grip], ['Boost time', b => 1 / b.burn], ['Toughness', b => -b.bump]];
function pickBoat(step = 0) {
  const ids = Object.keys(BOATS), all = Object.values(BOATS);
  boat = ids[(ids.indexOf(boat) + step + ids.length) % ids.length];
  store.set('boat', boat);
  app.state = 'boats';
  loadMap();
  rivals = [];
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

// --- Rivals. Each: { key, name, run, cpu } here, or for someone else's browser { key, id, name, run, net, age }. ---
const CPU_NAMES = ['Barnacle Bob', 'Salty Sue', 'Captain Kipper', 'Dizzy Lizzie', 'Old Grumbles'];
const PACE = { easy: 0.84, normal: 0.92, hard: 0.985 };
const addCpu = (key, name, kind, slot, of, level) => ({ key, name, run: newRun(course, kind, slot, of), cpu: { pace: PACE[level] - slot * 0.006, lane: Math.random() * 1.6 - 0.8, level, lap: 0, cuts: [] } });
function driveCpu(r, dt) {
  const { cpu, run: b } = r;
  if (cpu.lap !== b.lap) { // a fresh choice of ways round every lap
    cpu.lap = b.lap;
    cpu.cuts = course.cuts.filter(c => Math.random() < (c.secret ? { easy: 0, normal: 0.25, hard: 0.5 }[cpu.level] : 0.35)).map(c => c.id);
  }
  // Rubber band: a little slower well ahead of the best person, a little quicker well behind.
  const people = [run, ...rivals.filter(q => !q.cpu && !q.gone).map(q => q.run)], lead = Math.max(...people.map(q => q.dist));
  b.pace = cpu.pace * (1 - Math.max(-0.07, Math.min(0.07, (b.dist - lead) / 2500)));
  const input = botInput(course, b, { cuts: cpu.cuts, lane: cpu.lane });
  r.steer = input.steer;
  stepRun(course, b, input, dt);
}

// --- The race. ---
function startRace(slot = 0, of = 1, laps = 0) { // laps: only a room's host changes them
  if (!room) {
    loadMap();
    const n = settings.rivals === 'off' ? 1 : RACERS, ids = Object.keys(BOATS);
    of = n;
    slot = Math.floor((n - 1) / 2);
    rivals = Array.from({ length: n }, (_, i) => i).filter(i => i !== slot).map((i, k) => addCpu('r' + i, CPU_NAMES[k], ids[(ids.indexOf(boat) + 1 + k) % ids.length], i, n, settings.rivals));
  }
  app.state = 'playing';
  app.menuOpen = false;
  run = newRun(course, boat, slot, of);
  if (laps) for (const b of [run, ...rivals.map(r => r.run)]) b.laps = laps;
  record = { splits: [], path: [] };
  countdown = 3.6;
  releaseControls();
  tilt.zero = null;
  view.reset(run);
  $('split').textContent = '';
  $('place').textContent = '';
  setGauge();
  banner('', '');
  show(null);
  if (settings.steer === 'tilt' && !tilt.seen) banner('GET READY', 'No tilt sensor heard yet: drag to steer');
}
function pause() {
  if (app.state !== 'playing' || app.menuOpen) return;
  if (room) app.menuOpen = true; else app.state = 'paused'; // an online race goes on without you
  releaseControls();
  audio.engine(0, false, false, true);
  $('pauseInfo').textContent = room ? 'The race goes on while this is open.' : `Lap ${run.lap} of ${run.laps} · ${formatTime(run.t)}`;
  document.querySelector('#pause [data-action=retry]').hidden = !!room;
  show('pause');
}
function finish() {
  app.state = 'over';
  app.menuOpen = false;
  releaseControls();
  const id = course.id, score = toScore(run.time), old = bestOf(id), counts = run.laps === course.def.laps, best = counts && score > old; // other lengths can't be compared, so they are just for fun
  if (best) {
    save[bestKey(id)] = score;
    ghost = { boat: run.boat, splits: record.splits, path: record.path };
    store.set(ghostKey(id), ghost);
  }
  store.set('save', save);
  const place = order().findIndex(r => r.run === run) + 1;
  $('overTitle').textContent = rivals.length ? (place === 1 ? 'YOU WIN!' : `${ordinal(place)} PLACE`) : best ? 'NEW BEST!' : 'FINISHED!';
  $('overTime').textContent = formatTime(run.time);
  const medal = medalFor(run.time, id), k = COURSES[id].medals.filter(limit => run.time > limit).pop();
  $('overMedal').textContent = [medal && `${medal} medal!`, k && `${medalFor(k, id)} is ${formatTime(k)}`].filter(Boolean).join(' ');
  const gap = run.time - toTime(old);
  $('overBest').textContent = !old ? 'Your first time here.' : best ? `New best, ${Math.abs(gap).toFixed(2)} s faster` : `Best ${formatTime(toTime(old))} (+${gap.toFixed(2)} s)`;
  if (!counts) { $('overMedal').textContent = `${run.laps} lap${run.laps > 1 ? 's' : ''}`; $('overBest').textContent = `Medals and best times are for ${course.def.laps}-lap races.`; }
  $('overRank').textContent = '';
  for (const e of document.querySelectorAll('#over .solo')) e.hidden = !!room;
  $('toRoom').hidden = !room;
  drawResults();
  show('over');
  if (account.user && counts) (async () => {
    if (await account.post(score, modeOf(id)) && best) store.set('posted' + modeOf(id), `${account.user.id}:${score}`);
    account.sync(save);
    const st = await account.standing(modeOf(id));
    if (st) $('overRank').textContent = `Leaderboard: #${st.rank} of ${st.of}`;
  })();
}
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n % 10 > 3 || Math.floor(n / 10) === 1 ? 0 : n % 10]);
const order = () => { const all = [{ name: 'You', run }, ...rivals.filter(r => !r.gone)], runs = standings(all.map(r => r.run)); return runs.map(q => all.find(r => r.run === q)); };
const listItem = (cells, me) => {
  const li = document.createElement('li');
  if (me) li.className = 'me';
  li.append(...cells.map(([cls, text]) => { const s = document.createElement('span'); s.className = cls; s.textContent = text; return s; })); // names only ever go in as text
  return li;
};
function drawResults() {
  $('results').replaceChildren(...(rivals.length ? order() : []).map((r, i) => listItem([['r', i + 1], ['n', r.name], ['', r.run.done ? formatTime(r.run.time) : 'racing']], r.run === run)));
  // The host keeps the race going for everyone, so it waits for the other people to finish.
  const waiting = room?.isHost && rivals.some(r => r.id && !r.gone && !r.run.done) && run.t < run.time + 22 * run.laps;
  $('toRoom').disabled = !!waiting;
  $('toRoom').lastChild.textContent = waiting ? 'Waiting for the others' : 'Back to the room';
}
async function drawBoard() {
  const id = map;
  $('boardMap').textContent = COURSES[id].name;
  $('boardList').replaceChildren();
  $('boardMsg').textContent = 'Loading...';
  const rows = await account.top(modeOf(id));
  if (id !== map) return; // moved on to another map meanwhile
  $('boardMsg').textContent = !rows ? "Can't reach the leaderboard right now." : rows.length ? '' : 'No times yet. Be the first!';
  $('boardList').replaceChildren(...(rows ?? []).map((r, i) => listItem([['r', i + 1], ['n', r.name], ['', formatTime(toTime(r.score))]], r.me)));
}

let bannerTimer = 0;
function banner(title, sub = '', secs = 1.8) {
  $('bannerTitle').textContent = title;
  $('bannerSub').textContent = sub;
  $('banner').hidden = !title && !sub;
  bannerTimer = secs;
}

// --- Racing friends. The host's browser is the hub: it runs the computer racers and passes everyone's boat on. ---
// host -> all   { t: 'lobby', map, laps, cpu, players: [{ id, name, boat }] }, { t: 'go', map, laps, grid: [{ id, name, boat }] }, { t: 'gone', slot }
// guest -> host { t: 'me', name, boat }, and fast { t: 'p', s }; host -> all, fast: { t: 'w', s: [[slot, s], ...] }
let room = null, lobby = null, sinceSent = 0, joining = 0;
const cleanName = n => String(n ?? '').replace(/[^\p{L}\p{N} _.'-]/gu, '').trim().slice(0, 16) || 'Player';
const myName = () => cleanName($('roomName').value || account.name);
function drawLobby() {
  if (!room || !lobby) return;
  const host = room.isHost;
  $('roomCode').textContent = room.code;
  $('lobbyList').replaceChildren(...lobby.players.map((p, i) => listItem([['r', i + 1], ['n', p.name], ['', BOATS[p.boat].name]], p.id === room.me)));
  $('lobbyMap').textContent = COURSES[lobby.map].name;
  $('lobbyMapBtn').hidden = $('lobbyStart').hidden = $('lobbyCpu').hidden = $('lobbyLaps').hidden = !host;
  $('lobbyLen').textContent = `${lobby.laps} lap${lobby.laps > 1 ? 's' : ''}`;
  $('lobbyMsg').textContent = host ? (lobby.players.length > 1 ? 'Start when everyone is in.' : 'Send your friends the code, or start against the computer.') : 'Waiting for the host to start.';
}
function tellLobby() { if (room?.isHost && app.state !== 'playing' && app.state !== 'over') room.send({ t: 'lobby', ...lobby }); }
$('set-roomlaps').addEventListener('change', e => { if (!lobby) return; lobby.laps = +e.target.value; tellLobby(); drawLobby(); });
setInterval(tellLobby, 2000); // said again now and then, in case a message was lost
function toLobby() {
  app.state = 'lobby';
  app.menuOpen = false;
  if (room.isHost) { lobby.map = map; room.locked = false; }
  const me = lobby.players.find(p => p.id === room.me);
  if (me) me.boat = boat;
  if (!room.isHost) room.send({ t: 'me', name: myName(), boat });
  map = lobby.map;
  lapBehind();
  $('banner').hidden = true;
  tellLobby();
  drawLobby();
  show('lobby');
  openMap(() => still(false));
}
function leaveRoom() { const r = room; room = lobby = null; r?.leave(); }
async function enterRoom(code, host) {
  const mine = ++joining;
  store.set('name', $('roomName').value);
  $('roomErr').textContent = 'Connecting...';
  try {
    const r = await openRoom(code, host);
    if (mine !== joining || app.state !== 'rooms') return r.leave(); // gave up meanwhile
    room = r;
    $('roomErr').textContent = '';
    lobby = { map, laps: +$('set-roomlaps').value, cpu: true, players: [{ id: r.me, name: myName(), boat }] };
    r.on('msg', onMessage);
    r.on('join', () => tellLobby());
    r.on('leave', id => {
      if (!lobby) return;
      lobby.players = lobby.players.filter(p => p.id !== id);
      const slot = rivals.findIndex(q => q.id === id);
      if (slot >= 0) { rivals[slot].gone = true; r.send({ t: 'gone', key: rivals[slot].key }); }
      tellLobby();
      drawLobby();
    });
    r.on('closed', why => {
      room = lobby = null;
      if (app.state === 'playing') { rivals = []; banner('ROOM CLOSED', 'Finish the race on your own', 2.5); if (app.menuOpen) actions.resume(); } // the race itself is yours
      else if (app.state === 'over') { $('toRoom').hidden = true; for (const e of document.querySelectorAll('#over .solo')) e.hidden = false; }
      else { openRooms(); $('roomErr').textContent = why; }
    });
    toLobby();
  } catch (e) { if (mine === joining) $('roomErr').textContent = e.message; }
}
function openRooms() {
  app.state = 'rooms';
  $('roomName').value = store.get('name', '') || account.name || '';
  $('roomErr').textContent = '';
  show('rooms');
}
function startOnline() { // the host
  const people = lobby.players.slice(0, RACERS), ids = Object.keys(BOATS);
  const cpus = $('set-roomcpu').checked ? CPU_NAMES.slice(0, RACERS - people.length).map((name, i) => ({ id: '', name, boat: ids[i % ids.length] })) : [];
  const grid = [...people, ...cpus];
  room.locked = true;
  room.send({ t: 'go', map: lobby.map, laps: lobby.laps, grid });
  beginOnline(lobby.map, lobby.laps, grid);
}
const goodLaps = n => [1, 2, 3, 4, 5].includes(n) ? n : 2;
function beginOnline(id, laps, grid) {
  const slot = grid.findIndex(p => p.id === room.me);
  if (slot < 0) return;
  map = id;
  app.state = 'playing';
  loadMap();
  rivals = grid.map((p, i) => i === slot ? null
    : !p.id && room.isHost ? addCpu('r' + i, p.name, p.boat, i, grid.length, 'normal')
    : { key: 'r' + i, id: p.id || 'cpu', name: p.name, run: newRun(course, p.boat, i, grid.length), net: null, age: 0 }).filter(Boolean);
  room.slot = 'r' + slot;
  startRace(slot, grid.length, laps);
}
const pack = b => [b.x, b.y, b.z, b.h, b.vx, b.vz, b.vy, b.dist, b.steer || 0, b.done ? b.time : 0].map(v => Math.round(v * 100) / 100).concat((b.air ? 1 : 0) | (b.boosting ? 2 : 0));
const goodState = s => Array.isArray(s) && s.length === 11 && s.every(Number.isFinite) && s.every(v => Math.abs(v) < 1e6);
const heard = (key, s) => { const r = rivals.find(q => q.key === key && !q.cpu); if (r && goodState(s)) { r.net = s; r.age = 0; } };
const goodPlayer = p => p && typeof p.id === 'string' && Object.hasOwn(BOATS, p.boat);
const tidy = p => ({ id: p.id.slice(0, 20), name: cleanName(p.name), boat: p.boat });
function onMessage(from, m) {
  if (!room || !lobby || !m) return;
  if (room.isHost) {
    if (m.t === 'me' && Object.hasOwn(BOATS, m.boat)) {
      const p = lobby.players.find(q => q.id === from), said = { id: from, name: cleanName(m.name), boat: m.boat };
      if (p) Object.assign(p, said); else if (lobby.players.length < RACERS) lobby.players.push(said);
      tellLobby();
      drawLobby();
    } else if (m.t === 'p') { const r = rivals.find(q => q.id === from); if (r) heard(r.key, m.s); }
    return;
  }
  if (m.t === 'lobby' && Object.hasOwn(COURSES, m.map) && Array.isArray(m.players)) {
    const moved = lobby.map !== m.map;
    lobby = { map: m.map, laps: goodLaps(m.laps), players: m.players.filter(goodPlayer).slice(0, RACERS).map(tidy) };
    if (app.state === 'lobby') {
      if (!lobby.players.some(p => p.id === room.me)) room.send({ t: 'me', name: myName(), boat }); // our hello was lost
      if (moved) { map = m.map; openMap(() => still(false)); }
      drawLobby();
    }
  } else if (m.t === 'go' && Object.hasOwn(COURSES, m.map) && Array.isArray(m.grid)) beginOnline(m.map, goodLaps(m.laps), m.grid.slice(0, RACERS).filter(p => p && Object.hasOwn(BOATS, p.boat)).map(p => tidy({ ...p, id: String(p.id ?? '') })));
  else if (m.t === 'w' && Array.isArray(m.s)) { for (const e of m.s) if (Array.isArray(e) && e[0] !== room.slot) heard(e[0], e[1]); }
  else if (m.t === 'gone') { const r = rivals.find(q => q.key === m.key); if (r) r.gone = true; }
}
function talk(dt) { // about 15 times a second
  if (!room || (sinceSent += dt) < 1 / 15) return;
  sinceSent = 0;
  run.steer = steerNow;
  if (!room.isHost) return room.sendFast({ t: 'p', s: pack(run) });
  room.sendFast({ t: 'w', s: [[room.slot, pack(run)], ...rivals.filter(r => !r.gone).map(r => [r.key, r.cpu ? pack({ ...r.run, steer: r.steer }) : r.net]).filter(e => e[1])] });
}
// Someone else's boat: carried on at its last known speed, and eased towards where they say it is.
function follow(r, dt) {
  if (!r.net) return;
  const b = r.run, [x, y, z, h, vx, vz, vy, dist, steer, time, flags] = r.net;
  r.age += dt;
  const lead = Math.min(0.5, r.age + 0.05), k = Math.min(1, 9 * dt), far = Math.hypot(x - b.x, z - b.z) > 40;
  b.x += vx * dt; b.z += vz * dt;
  b.x += (x + vx * lead - b.x) * (far ? 1 : k); b.z += (z + vz * lead - b.z) * (far ? 1 : k);
  b.y += (y - b.y) * (far ? 1 : Math.min(1, 14 * dt));
  b.h += Math.atan2(Math.sin(h - b.h), Math.cos(h - b.h)) * Math.min(1, 12 * dt);
  Object.assign(b, { vx, vz, vy, dist, done: time > 0, time, air: !!(flags & 1), boosting: !!(flags & 2), t: run.t });
  r.steer = steer;
}

const actions = {
  play() { app.state = 'maps'; pickMap(); show('maps'); },
  prevMap() { pickMap(-1); if (!$('board').hidden) drawBoard(); },
  nextMap() { pickMap(1); if (!$('board').hidden) drawBoard(); },
  mapDone() { openMap(() => { if (room) { lobby.map = map; toLobby(); } else { pickBoat(); $('raceLabel').textContent = 'Race'; show('boats'); } }); },
  mapBack() { if (room) toLobby(); else toMenu(); },
  prevBoat() { pickBoat(-1); },
  nextBoat() { pickBoat(1); },
  boatDone() { if (room) toLobby(); else startRace(); },
  boatBack() { if (room) toLobby(); else actions.play(); },
  changeBoat() { pickBoat(); $('raceLabel').textContent = 'Race'; show('boats'); },
  race() { startRace(); },
  resume() { if (app.menuOpen) app.menuOpen = false; else app.state = 'playing'; show(null); },
  retry() { startRace(); },
  unstick() { resetBoat(course, run); view.reset(run); actions.resume(); },
  menu: toMenu,
  settings() { settingsFrom = $('pause').hidden ? 'main' : 'pause'; show('settings'); },
  settingsBack() { show(settingsFrom); },
  board() { boardFrom = app.state === 'over' ? 'over' : 'main'; show('board'); drawBoard(); },
  boardBack() { if (boardFrom === 'main') toMenu(); else { map = course.id; show('over'); } },
  signin() { account.signIn(); },
  signout() { account.signOut(); },
  rename() { $('nameInput').value = account.name ?? ''; $('nameErr').textContent = ''; show('nameScreen'); },
  async saveName() { const err = await account.rename($('nameInput').value); if (err) $('nameErr').textContent = err; else show('main'); },
  nameBack() { show('main'); },
  friends: openRooms,
  createRoom() { enterRoom(newCode(), true); },
  joinRoom() { const code = cleanCode($('codeInput').value); if (code.length === 5) enterRoom(code, false); else $('roomErr').textContent = 'The code is 5 letters and numbers.'; },
  roomsBack() { joining++; toMenu(); },
  async invite() {
    const url = `${location.origin}${location.pathname}?room=${room.code}`;
    try { if (navigator.share) await navigator.share({ title: 'The Grate Race', text: `Race me! Room ${room.code}`, url }); else { await navigator.clipboard.writeText(url); $('lobbyMsg').textContent = 'Link copied.'; } } catch {}
  },
  lobbyMap() { app.state = 'maps'; pickMap(); show('maps'); },
  lobbyBoat() { pickBoat(); $('raceLabel').textContent = 'Done'; show('boats'); },
  startOnline,
  toRoom: toLobby,
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-action]');
  if (b) { audio.start(); actions[b.dataset.action](); }
});
window.addEventListener('pagehide', leaveRoom); // the others see the boat go at once
$('pauseBtn').addEventListener('click', pause);
const VIEWS = { chase: 'CHASE VIEW', nose: 'NOSE VIEW', cockpit: 'COCKPIT' };
function nextView() {
  const all = Object.keys(VIEWS);
  settings.view = all[(all.indexOf(settings.view) + 1) % all.length];
  $('set-view').value = settings.view;
  store.set('settings', settings);
  if (countdown <= 0) banner(VIEWS[settings.view], '', 0.8);
}
$('viewBtn').addEventListener('click', nextView);
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); audio.suspend(); } else audio.resume(); });

// --- Settings. ---
for (const key of Object.keys(settings)) {
  const el = $('set-' + key);
  if (!el) continue;
  const box = el.type === 'checkbox';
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
  if (app.state !== 'playing' || app.menuOpen || drag.id !== null || e.target.closest('button, a, label, input, select')) return;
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
  if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { if (app.menuOpen || app.state === 'paused') actions.resume(); else if (app.state === 'playing') pause(); return; }
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.code];
  if (step && app.state === 'boats') pickBoat(step);
  if (step && app.state === 'maps') pickMap(step);
  if (app.state !== 'playing' || app.menuOpen) return;
  if (e.code === 'KeyC' && !e.repeat) nextView();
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

// --- The race loop. ---
const buzz = ms => { if (settings.vibrate) navigator.vibrate?.(ms); };
function onEvent(e) {
  if (e.type === 'can') { audio.play(e.big ? 'big' : 'can'); buzz(15); if (!store.get('taught', false)) { store.set('taught', true); banner('BOOST!', 'Hold the BOOST button (or Space)', 2.5); } }
  if (e.type === 'boost' || e.type === 'pipe') buzz(35);
  if (e.type === 'boost' || e.type === 'jump' || e.type === 'aground') audio.play(e.type);
  if (e.type === 'pipe') audio.play('boost');
  if (e.type === 'drop') audio.play('jump');
  if (e.type === 'hit') { audio.play('zap'); view.bump(16); buzz(70); banner({ cannon: 'CANNON!', bomb: 'LAVA BOMB!', icefall: 'ICE!', bolt: 'STRUCK!', laser: 'ZAPPED!', flame: 'BURNED!', slam: 'SLAMMED!' }[e.kind], '', 0.9); }
  if (e.type === 'geyser') { audio.play('geyser'); buzz(50); }
  if (e.type === 'pull') { audio.play('pull'); buzz(40); }
  if (e.type === 'pad') { audio.play('boost'); buzz(25); }
  if (e.type === 'aground') banner('AGROUND!', 'Hit that ramp with boost to clear the sand');
  if (e.type === 'land') { audio.play('land', e.hard); view.splash(run, e.hard); buzz(30); }
  if (e.type === 'bump') { audio.play('bump'); view.bump(e.hard); buzz(40); }
  if (e.type === 'reset') view.reset(run);
  if (e.type === 'lap') { audio.play('lap'); banner(e.lap === run.laps ? 'FINAL LAP' : `LAP ${e.lap}`); }
  if (e.type === 'cut') {
    const found = e.secret && !save[e.id];
    if (e.secret) audio.play('secret');
    banner(e.name.toUpperCase(), found ? 'New shortcut found!' : e.secret ? 'Shortcut' : '', e.secret ? 1.8 : 1.1);
    if (found) { save[e.id] = true; store.set('save', save); }
  }
  if (e.type === 'finish') { audio.play('finish'); buzz(120); }
}
function ghostPose() {
  if (!settings.ghost || !ghost || rivals.length || app.state !== 'playing' || countdown > 0.6) return null; // the ghost is for racing alone
  const i = Math.floor(run.t * 10), k = run.t * 10 - i, p = ghost.path;
  if ((i + 2) * 4 > p.length) return null;
  const at = n => p[i * 4 + n], to = n => p[i * 4 + 4 + n], turn = to(3) - at(3), mid = n => at(n) + (to(n) - at(n)) * k;
  return { x: mid(0), z: mid(1), y: mid(2), h: at(3) + Math.atan2(Math.sin(turn), Math.cos(turn)) * k, boat: own(BOATS, ghost.boat, 'seven') };
}
let steerNow = 0;
function others(dt) {
  for (const r of rivals) if (!r.gone) { if (r.cpu) driveCpu(r, dt); else follow(r, dt); }
  const near = rivals.filter(r => !r.gone);
  near.forEach((r, i) => {
    if (shove(run, r.run, !r.cpu) > 5 && app.state === 'playing') { audio.play('bump'); view.bump(8); buzz(25); }
    if (r.cpu) for (const q of near.slice(i + 1)) if (q.cpu) shove(r.run, q.run);
  });
}
function update(dt) {
  if (['menu', 'maps', 'rooms', 'lobby'].includes(app.state)) { // the bot laps behind the menus
    const input = botInput(course, run);
    steerNow = input.steer;
    stepRun(course, run, input, dt);
    if (run.done) lapBehind();
    return;
  }
  if (app.state === 'boats') { // turning on the spot, showing off its boosters now and then
    run.t += dt;
    run.h += 0.6 * dt;
    run.y = seaAt(course, run.x, run.z, run.t);
    run.boosting = run.t % 4 > 2.4;
    return;
  }
  if (app.state === 'over') { // everyone coasts on, so the others can finish
    const input = botInput(course, run, { boost: false });
    steerNow = input.steer;
    run.pace = 0.6;
    stepRun(course, run, input, dt);
    others(dt);
    talk(dt);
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
  others(dt);
  talk(dt);
  if (run.t * 10 >= record.path.length / 4) record.path.push(...[run.x, run.z, run.y, run.h].map(v => Math.round(v * 100) / 100));
  const due = Math.floor(run.dist / (course.length / SPLITS));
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
// The speed gauge: half a circle, 0 to 400 km/h, red from the boat's own cruising speed to its boosted top speed.
const FULL = 400;
$('ticks').innerHTML = Array.from({ length: 9 }, (_, i) => `<path d="M${i % 2 ? 15 : 12} 80H22" transform="rotate(${i * 22.5} 80 80)"/>`).join('');
function setGauge() {
  const { speed, boostSpeed } = BOATS[boat], a = speed * 3.6;
  $('gaugeHot').setAttribute('stroke-dasharray', `0 ${a} ${boostSpeed * 3.6 - a} ${FULL}`);
}
function drawHud() {
  const kmh = Math.round(speedOf(run) * 3.6), v = Math.min(FULL, kmh);
  $('time').textContent = formatTime(run.t);
  $('lap').textContent = `LAP ${Math.min(run.lap, run.laps)}/${run.laps}`;
  if (rivals.length) $('place').textContent = `${ordinal(order().findIndex(r => r.run === run) + 1)} of ${rivals.filter(r => !r.gone).length + 1}`;
  $('speed').textContent = kmh;
  $('gaugeFill').setAttribute('stroke-dasharray', `${v} ${FULL * 2}`);
  $('needle').setAttribute('transform', `rotate(${v / FULL * 180} 80 80)`);
  $('boostBtn').style.setProperty('--fuel', run.fuel);
  $('boostBtn').classList.toggle('ready', run.fuel > 0.05);
  $('boostBtn').classList.toggle('filling', run.air && !run.boosting && run.fuel < 1);
  $('wrong').hidden = !run.wrong;
}
let resultsAge = 0;
function frame(dt) {
  // Long frames are split, so handling feels the same on a slow phone.
  const n = Math.max(1, Math.ceil(dt * 70));
  for (let i = 0; i < n; i++) update(dt / n);
  if (app.state === 'playing') { drawHud(); if (!app.menuOpen) audio.engine(speedOf(run), run.boosting, run.air, false); } else audio.engine(0, false, false, true);
  if (app.state === 'maps') drawOutline(dt);
  if (app.state === 'over' && (resultsAge += dt) > 0.5) { resultsAge = 0; drawResults(); }
  if (!$('still').hidden) return; // covered by a picture: nothing to draw
  const boats = app.state === 'boats';
  view.render(run, { others: rivals.filter(r => !r.gone).map(r => ({ ...r.run, key: r.key, name: r.name, steer: r.steer })), ghost: ghostPose(), dt: app.state === 'paused' ? 0 : dt, steer: boats ? 0 : steerNow, showroom: boats, from: ['playing', 'paused'].includes(app.state) ? settings.view : 'chase' });
}

view = createView($('view'));
function fit() { view.resize(innerWidth, innerHeight, settings.picture === 'sharp'); }
window.addEventListener('resize', fit);
fit();
drawAccount();
toMenu();
$('loading').remove();
{ // an invite link opens the join screen with the code filled in
  const code = cleanCode(new URLSearchParams(location.search).get('room') ?? '');
  if (code) { openRooms(); $('codeInput').value = code; }
}
let lastTime = 0;
view.renderer.setAnimationLoop(now => {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!app.manual) frame(dt);
});
// For tools/playtest.js.
window.game = { app, settings, frame, update, loadMap, snap() { view.reset(run); }, get course() { return course; }, get run() { return run; }, get rivals() { return rivals; }, get room() { return room; }, get lobby() { return lobby; }, get save() { return save; }, get ghost() { return ghost; }, readInput };
