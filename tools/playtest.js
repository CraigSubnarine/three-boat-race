// Headless playtest: plays the real page at phone and desktop size, saves screenshots to playtest-output/, exits 1 on
// any failure or page error. Needs playwright-core and its Chromium (see "Testing" in CLAUDE.md), and
// python tools/serve.py running. node tools/playtest.js [phone|sideways|desktop|room]  (no name: all at once)
const fs = require('fs');
const path = require('path');
const { chromium } = (() => { try { return require('playwright'); } catch { return require('playwright-core'); } })();
const out = path.join(__dirname, '../playtest-output');
fs.mkdirSync(out, { recursive: true });
const URL = 'http://localhost:8791/';
if (!process.argv[2]) { // one process per screen size, side by side
  const runs = ['phone', 'sideways', 'desktop', 'room'].map(s => new Promise(done => require('child_process').spawn(process.execPath, [__filename, s], { stdio: 'inherit' }).on('exit', done)));
  Promise.all(runs).then(codes => { console.log(codes.some(Boolean) ? 'FAILED' : 'All good'); process.exit(codes.some(Boolean) ? 1 : 0); });
  return;
}
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? `  (${detail})` : ''}`); if (!ok) failed++; };

// Three browser tabs in one room, over the stand-in network (?net=local): join, race with computer racers, results, leave.
async function room(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } }), errors = [];
  const open = async (query = '') => {
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.goto(`${URL}?net=local${query}`);
    await page.waitForFunction(() => window.game, null, { timeout: 60000 });
    await page.evaluate(() => { game.app.manual = true; });
    return page;
  };
  const wait = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000, polling: 100 }).then(() => true, () => false);
  const host = await open();
  await host.click('[data-action=play]');
  await host.click('[data-action=nextMap]');
  await host.click('[data-action=mapBack]');
  await host.click('[data-action=friends]');
  await host.fill('#roomName', 'Hosty');
  await host.click('[data-action=createRoom]');
  check('room: the host gets a code', await wait(host, () => game.app.state === 'lobby'));
  const code = await host.textContent('#roomCode');
  const guests = [await open(`&room=${code}`), await open(`&room=${code}`)];
  for (const [i, g] of guests.entries()) {
    check(`room: invite link ${i + 1} fills in the code`, await g.inputValue('#codeInput') === code);
    await g.fill('#roomName', i ? '<b>Bo' : 'Ann');
    await g.click('[data-action=joinRoom]');
  }
  const all = [host, ...guests];
  for (const p of all) check('room: everyone sees three players and the map', await wait(p, () => document.querySelectorAll('#lobbyList li').length === 3 && document.getElementById('lobbyMap').textContent === 'Splinter Isles' && !document.querySelector('#lobbyList b')));
  await guests[0].click('[data-action=lobbyBoat]');
  await guests[0].click('[data-action=nextBoat]');
  const picked = await guests[0].textContent('#boatName');
  await guests[0].click('[data-action=boatDone]');
  check('room: a boat change reaches the host', await wait(host, n => document.getElementById('lobbyList').textContent.includes(n), picked));
  await host.screenshot({ path: path.join(out, 'room-lobby.png') });
  await host.selectOption('#set-roomlaps', '3');
  for (const g of guests) check('room: the host sets the laps, guests see them', await wait(g, () => document.getElementById('lobbyLen').textContent === '3 laps') && !await g.isVisible('#lobbyLaps'));
  await host.click('#lobbyStart');
  for (const p of all) check('room: the race starts with six boats', await wait(p, () => game.app.state === 'playing' && game.rivals.length === 5 && [game.run, ...game.rivals.map(r => r.run)].every(b => b.laps === 3)));
  // All pages move together: a slice of the race on each, then a breath for the messages.
  const go = async (secs, stop) => { for (let t = 0; t < secs; t += 0.25) { for (const p of all) if (!p.isClosed()) await p.evaluate(() => { game.app.bot ??= {}; for (let i = 0; i < 15; i++) game.update(1 / 60); }); await host.waitForTimeout(4); if (stop && await stop()) return true; } return false; };
  await go(12);
  for (const p of all) await p.evaluate(() => { game.snap(); for (let i = 0; i < 5; i++) game.frame(1 / 60); });
  await guests[0].screenshot({ path: path.join(out, 'room-race.png') });
  const seen = await Promise.all(all.map(p => p.evaluate(() => ({ me: [game.run.x, game.run.z], slot: game.room.slot, others: Object.fromEntries(game.rivals.map(r => [r.key, [r.run.x, r.run.z]])) }))));
  const gaps = seen.flatMap(a => seen.filter(b => b !== a).map(b => Math.hypot(a.others[b.slot][0] - b.me[0], a.others[b.slot][1] - b.me[1])));
  check('room: boats are where their drivers are', Math.max(...gaps) < 40, gaps.map(g => g.toFixed(0)).join(' ') + ' m out');
  await guests[0].click('#pauseBtn');
  const t = await guests[0].evaluate(() => game.run.t);
  await go(1);
  check("room: pausing doesn't stop an online race", await guests[0].evaluate(() => game.run.t) > t + 0.5);
  await guests[0].click('[data-action=resume]');
  await guests[1].close({ runBeforeUnload: true });
  check('room: someone leaving takes their boat away', await wait(host, () => game.rivals.filter(r => !r.gone).length === 4) && await wait(guests[0], () => game.rivals.filter(r => !r.gone).length === 4));
  check('room: the rest finish', await go(130, async () => (await host.evaluate(() => game.app.state)) === 'over' && (await guests[0].evaluate(() => game.app.state)) === 'over'));
  await go(35, async () => await host.evaluate(() => game.rivals.every(r => r.gone || r.run.done)));
  await go(1);
  for (const p of [host, guests[0]]) { await p.evaluate(() => { for (let i = 0; i < 40; i++) game.frame(1 / 60); }); check('room: results for all five left', await p.evaluate(() => document.querySelectorAll('#results li').length === 5 && !/racing/.test(document.getElementById('results').textContent)), (await p.textContent('#results')).slice(0, 120)); }
  await guests[0].screenshot({ path: path.join(out, 'room-results.png') });
  check('room: a 3-lap race runs the distance and leaves the 2-lap best alone', await host.evaluate(() => game.run.dist >= game.course.length * 3 && !game.save.best2_isles));
  await host.click('#toRoom');
  await guests[0].click('#toRoom');
  check('room: back in the room together', await wait(host, () => document.querySelectorAll('#lobbyList li').length === 2) && await wait(guests[0], () => document.querySelectorAll('#lobbyList li').length === 2));
  await host.click('#lobby [data-action=menu]');
  check('room: the host leaving is explained', await wait(guests[0], () => game.app.state === 'rooms' && document.getElementById('roomErr').textContent.length > 5), await guests[0].textContent('#roomErr'));
  check('room: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
}

(async () => {
  const browser = await chromium.launch({ args: process.platform === 'win32' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const sizes = { phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, sideways: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }, desktop: { viewport: { width: 1280, height: 800 } } };
  if (process.argv[2] === 'room') await room(browser);
  for (const [name, options] of Object.entries(sizes).filter(([n]) => n === process.argv[2])) {
    const context = await browser.newContext(options), page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    const shot = async s => { await page.evaluate(() => { game.snap(); for (let i = 0; i < 10; i++) game.frame(1 / 60); }); await page.screenshot({ path: path.join(out, `${name}-${s}.png`) }); };
    // Runs the game forward without drawing (software WebGL is slow).
    const steps = secs => page.evaluate(s => { for (let i = 0; i < s * 60 && game.app.state !== 'over'; i++) game.update(1 / 60); }, secs);
    // Runs until a condition on the run is true.
    const until = src => page.evaluate(s => { const f = new Function('run', `return ${s}`); for (let i = 0; i < 18000 && game.app.state === 'playing'; i++) { game.update(1 / 60); if (f(game.run)) return true; } return false; }, src);
    const pick = async () => { await tap('[data-action=mapDone]'); await page.waitForSelector('#boats:not([hidden])'); };
    const tap = sel => (options.hasTouch ? page.tap(sel) : page.click(sel));

    await page.goto(URL);
    await page.waitForFunction(() => window.game, null, { timeout: 60000 });
    await page.evaluate(() => { game.app.manual = true; });
    await steps(6);
    await shot('menu');
    check(`${name}: opens on its menu`, await page.isVisible('#main') && await page.isVisible('#main .flag svg'));
    check(`${name}: menu fits without sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    check(`${name}: the title is on one line`, await page.evaluate(() => { const h = document.querySelector('#main h1'), r = document.createRange(); r.selectNodeContents(h); return r.getBoundingClientRect().height < parseFloat(getComputedStyle(h).fontSize) * 1.6 && r.getBoundingClientRect().right < document.querySelector('#main .flag').getBoundingClientRect().left; }));
    await tap('#main .flag');
    check(`${name}: the flag opens the suggestion form`, await page.isVisible('#arcade-suggest'));
    await tap('#arcade-suggest .as-close');
    await tap('#main [data-action=settings]');
    await shot('settings');
    await tap('[data-action=settingsBack]');
    await tap('#main [data-action=play]');
    const maps = new Set();
    for (let i = 0; i < 9; i++) {
      maps.add(await page.textContent('#mapName'));
      check(`${name}: map ${i + 1} has its picture`, await page.waitForFunction(() => { const s = document.getElementById('still'); return !s.hidden && s.complete && s.naturalWidth > 0 && getComputedStyle(s).display !== 'none'; }, null, { timeout: 5000 }).then(() => true, () => false));
      await shot(`map${i}`);
      await tap('[data-action=nextMap]');
    }
    check(`${name}: nine maps to pick from, and round again`, maps.size === 9 && maps.has(await page.textContent('#mapName')));
    check(`${name}: looking through the maps builds none of them`, await page.evaluate(() => game.course.id) === 'cay');
    check(`${name}: the map's outline is drawn`, await page.evaluate(() => { const c = document.getElementById('outline'); return c.offsetWidth > 60 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v > 200); }));
    check(`${name}: the map screen fits`, await page.evaluate(() => { const e = document.getElementById('maps'); return e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth; }));
    await page.selectOption('#set-rivals', 'off'); // alone first: the ghost and the splits
    await pick();
    const names = new Set();
    for (let i = 0; i < 8; i++) {
      names.add(await page.textContent('#boatName'));
      await steps(3.2);
      await shot(`boat${i}`);
      await tap('[data-action=nextBoat]');
    }
    check(`${name}: eight boats to pick from, and round again`, names.size === 8 && names.has(await page.textContent('#boatName')));
    check(`${name}: the boat screen fits`, await page.evaluate(() => { const e = document.getElementById('boats'); return e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth; }));
    await tap('#boats [data-action=boatDone]');
    await steps(0.5);
    await shot('countdown');
    check(`${name}: waits for the countdown`, await page.evaluate(() => game.run.t === 0));
    await steps(5);
    check(`${name}: drives off by itself`, await page.evaluate(() => speedOf(game.run) > 25));

    // Steering with real input, right then left.
    const turned = async fn => { const h = await page.evaluate(() => game.run.h); await fn(); return (await page.evaluate(() => game.run.h)) - h; };
    if (options.hasTouch) {
      const cdp = await context.newCDPSession(page), y = options.viewport.height * 0.6;
      const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
      for (const [side, dx] of [['right', 60], ['left', -60]]) {
        const d = await turned(async () => { await touch('touchStart', [150, y, 1]); await touch('touchMove', [150 + dx, y, 1]); await steps(0.4); if (side === 'right') await shot('steer'); await touch('touchEnd'); });
        check(`${name}: dragging ${side} turns ${side}`, side === 'right' ? d < -0.1 : d > 0.1, d.toFixed(2));
      }
      const b = await (await page.$('#boostBtn')).boundingBox(), bx = b.x + b.width / 2, by = b.y + b.height / 2;
      await page.evaluate(() => { game.run.fuel = 1; });
      await touch('touchStart', [120, y, 1]);
      await touch('touchStart', [120, y, 1], [bx, by, 2]);
      await touch('touchMove', [140, y, 1], [bx, by, 2]);
      const both = await page.evaluate(() => game.readInput(1 / 60));
      check(`${name}: two thumbs steer and boost together`, both.boost && both.steer > 0.1, JSON.stringify(both));
      await touch('touchEnd');
      check(`${name}: letting go stops the boost`, !(await page.evaluate(() => game.readInput(1 / 60).boost)));

      // Tilt: right side down turns right, in either orientation; upright is beta 60, sideways is gamma -40.
      const tilt = await page.evaluate(wide => {
        const send = o => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', o));
        Object.defineProperty(screen, 'orientation', { value: { angle: wide ? 90 : 0 }, configurable: true });
        game.settings.steer = 'tilt';
        const read = o => { send(o); return game.readInput(1 / 60).steer; };
        const res = wide ? [read({ alpha: 0, beta: 0, gamma: -40 }), read({ alpha: 0, beta: 20, gamma: -40 }), read({ alpha: 0, beta: -20, gamma: -40 })]
          : [read({ alpha: 0, beta: 45, gamma: 0 }), read({ alpha: 0, beta: 45, gamma: 25 }), read({ alpha: 0, beta: 45, gamma: -25 })];
        game.settings.steer = 'touch';
        return res;
      }, name === 'sideways');
      check(`${name}: tilt steers both ways`, Math.abs(tilt[0]) < 0.05 && tilt[1] > 0.3 && tilt[2] < -0.3, tilt.map(v => v.toFixed(2)).join(' '));
    } else {
      for (const [side, k] of [['right', 'ArrowRight'], ['left', 'ArrowLeft']]) {
        const d = await turned(async () => { await page.keyboard.down(k); await steps(0.4); await page.keyboard.up(k); });
        await steps(0.3);
        check(`${name}: ${k} turns ${side}`, side === 'right' ? d < -0.1 : d > 0.1, d.toFixed(2));
      }
      await page.keyboard.press('Escape');
      check(`${name}: Esc pauses`, await page.isVisible('#pause'));
      await page.keyboard.press('Escape');
    }

    await tap('#pauseBtn');
    const t = await page.evaluate(() => game.run.t);
    await steps(1);
    check(`${name}: pausing stops the clock`, await page.evaluate(() => game.run.t) === t);
    await shot('pause');
    await tap('#pause [data-action=retry]');

    // The three views: by the button (or C), kept for next time, and drawn.
    for (const v of ['nose', 'cockpit', 'chase']) {
      if (options.hasTouch) await tap('#viewBtn'); else await page.keyboard.press('c');
      await steps(4);
      await shot(`view-${v}`);
      check(`${name}: changes to the ${v} view`, await page.evaluate(() => game.settings.view + JSON.parse(localStorage.getItem('reef-rocket-settings')).view) === v + v);
    }

    // A full race by the bot, through both shortcuts, with a look at the sights.
    await page.evaluate(() => { game.app.bot = { cuts: ['cave', 'bar'] }; });
    for (const [label, cond] of [['ramp', 'run.air && run.vy < 3'], ['falls', "run.cut === 'cave' || (run.s > 160 && run.s < 260)"], ['cave', "run.cut === 'cave' && run.s > 420"], ['turn', '!run.cut && run.s > 830'], ['bar', "run.cut === 'bar' && run.air"], ['lagoon', 'run.s > 2300']]) {
      check(`${name}: reaches the ${label}`, await until(cond));
      await shot(label);
    }
    await until('run.done');
    await shot('over');
    const first = await page.evaluate(() => ({ state: game.app.state, best: game.save.best2_cay, cave: game.save.cave, bar: game.save.bar, splits: game.ghost?.splits.length }));
    check(`${name}: finishes, saves the best and both shortcuts`, first.state === 'over' && first.best > 0 && first.cave && first.bar && first.splits >= 7, JSON.stringify(first));
    await tap('#over [data-action=race]');
    await page.evaluate(() => { game.app.bot = {}; });
    await steps(20);
    await shot('ghost');
    check(`${name}: shows the gap to your best`, /^[−+]\d/.test(await page.textContent('#split')), await page.textContent('#split'));
    await until('run.done');
    check(`${name}: a slower run keeps the best`, await page.evaluate(() => game.save.best2_cay) === first.best);
    // With rivals: places on screen, and everyone gets a result.
    await tap('#over [data-action=play]');
    await page.selectOption('#set-rivals', 'normal');
    await pick();
    await tap('[data-action=boatDone]');
    await steps(12);
    await shot('rivals');
    check(`${name}: races five rivals`, /^[1-6](st|nd|rd|th) of 6$/.test(await page.textContent('#place')) && await page.evaluate(() => game.rivals.every(r => r.run.dist > 100)), await page.textContent('#place'));
    await until('run.done');
    await page.evaluate(() => { for (let i = 0; i < 60 * 40; i++) game.update(1 / 60); for (let i = 0; i < 40; i++) game.frame(1 / 60); });
    await shot('results');
    check(`${name}: everyone gets a result`, await page.evaluate(() => document.querySelectorAll('#results li').length === 6 && !/racing/.test(document.getElementById('results').textContent)), (await page.textContent('#overTitle')) + ' ' + await page.evaluate(() => game.rivals.map(r => r.run.time.toFixed(1)).join(' ')));
    await tap('#over [data-action=board]');
    await page.waitForFunction(() => document.getElementById('boardMsg').textContent !== 'Loading...', null, { timeout: 15000 }).catch(() => {});
    console.log('     leaderboard says:', await page.textContent('#boardMsg'));
    await tap('[data-action=boardBack]');
    await tap('#over [data-action=menu]');
    check(`${name}: back to the menu with the best time`, /medals: \d of 9/.test(await page.textContent('#mainBest')), await page.textContent('#mainBest'));
    await page.reload();
    await page.waitForFunction(() => window.game, null, { timeout: 60000 });
    check(`${name}: the best survives a reload`, await page.evaluate(() => game.save.best2_cay) === first.best);
    check(`${name}: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await context.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
