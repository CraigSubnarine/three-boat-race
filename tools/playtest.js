// Headless playtest: plays the real page at phone and desktop size, saves screenshots to playtest-output/, exits 1 on
// any failure or page error. Needs playwright-core and its Chromium (see "Testing" in CLAUDE.md), and
// python tools/serve.py running. node tools/playtest.js [phone|sideways|desktop]  (no name: all three at once)
const fs = require('fs');
const path = require('path');
const { chromium } = (() => { try { return require('playwright'); } catch { return require('playwright-core'); } })();
const out = path.join(__dirname, '../playtest-output');
fs.mkdirSync(out, { recursive: true });
const URL = 'http://localhost:8791/';
if (!process.argv[2]) { // one process per screen size, side by side
  const runs = ['phone', 'sideways', 'desktop'].map(s => new Promise(done => require('child_process').spawn(process.execPath, [__filename, s], { stdio: 'inherit' }).on('exit', done)));
  Promise.all(runs).then(codes => { console.log(codes.some(Boolean) ? 'FAILED' : 'All good'); process.exit(codes.some(Boolean) ? 1 : 0); });
  return;
}
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? `  (${detail})` : ''}`); if (!ok) failed++; };

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const sizes = { phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, sideways: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }, desktop: { viewport: { width: 1280, height: 800 } } };
  for (const [name, options] of Object.entries(sizes).filter(([n]) => n === process.argv[2])) {
    const context = await browser.newContext(options), page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    const shot = async s => { await page.evaluate(() => { game.snap(); for (let i = 0; i < 10; i++) game.frame(1 / 60); }); await page.screenshot({ path: path.join(out, `${name}-${s}.png`) }); };
    // Runs the game forward without drawing (software WebGL is slow).
    const steps = secs => page.evaluate(s => { for (let i = 0; i < s * 60 && game.app.state !== 'over'; i++) game.update(1 / 60); }, secs);
    // Runs until a condition on the run is true.
    const until = src => page.evaluate(s => { const f = new Function('run', `return ${s}`); for (let i = 0; i < 18000 && game.app.state === 'playing'; i++) { game.update(1 / 60); if (f(game.run)) return true; } return false; }, src);
    const tap = sel => (options.hasTouch ? page.tap(sel) : page.click(sel));

    await page.goto(URL);
    await page.waitForFunction(() => window.game, null, { timeout: 60000 });
    await page.evaluate(() => { game.app.manual = true; });
    await steps(6);
    await shot('menu');
    check(`${name}: opens on its menu`, await page.isVisible('#main') && await page.isVisible('#main .flag svg'));
    check(`${name}: menu fits without sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await tap('#main .flag');
    check(`${name}: the flag opens the suggestion form`, await page.isVisible('#arcade-suggest'));
    await tap('#arcade-suggest .as-close');
    await tap('#main [data-action=settings]');
    await shot('settings');
    await tap('[data-action=settingsBack]');
    await tap('#main [data-action=play]');
    const names = new Set();
    for (let i = 0; i < 4; i++) {
      names.add(await page.textContent('#boatName'));
      await steps(3.2);
      await shot(`boat${i}`);
      await tap('[data-action=nextBoat]');
    }
    check(`${name}: four boats to pick from, and round again`, names.size === 4 && names.has(await page.textContent('#boatName')));
    check(`${name}: the boat screen fits`, await page.evaluate(() => { const e = document.getElementById('boats'); return e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth; }));
    await tap('#boats [data-action=race]');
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

    // A full race by the bot, through both shortcuts, with a look at the sights.
    await page.evaluate(() => { game.app.bot = { cuts: ['cave', 'bar'] }; });
    for (const [label, cond] of [['ramp', 'run.air && run.vy < 3'], ['falls', "run.cut === 'cave' || (run.s > 215 && run.s < 260)"], ['cave', "run.cut === 'cave' && run.s > 420"], ['turn', '!run.cut && run.s > 830'], ['bar', "run.cut === 'bar' && run.air"], ['lagoon', 'run.s > 1700']]) {
      check(`${name}: reaches the ${label}`, await until(cond));
      await shot(label);
    }
    await until('run.done');
    await shot('over');
    const first = await page.evaluate(() => ({ state: game.app.state, best: game.save.best, cave: game.save.cave, bar: game.save.bar, splits: game.ghost?.splits.length }));
    check(`${name}: finishes, saves the best and both shortcuts`, first.state === 'over' && first.best > 0 && first.cave && first.bar && first.splits >= 7, JSON.stringify(first));
    await tap('#over [data-action=race]');
    await page.evaluate(() => { game.app.bot = {}; });
    await steps(20);
    await shot('ghost');
    check(`${name}: shows the gap to your best`, /^[−+]\d/.test(await page.textContent('#split')), await page.textContent('#split'));
    await until('run.done');
    check(`${name}: a slower run keeps the best`, await page.evaluate(() => game.save.best) === first.best);
    await tap('#over [data-action=board]');
    await page.waitForFunction(() => document.getElementById('boardMsg').textContent !== 'Loading...', null, { timeout: 15000 }).catch(() => {});
    console.log('     leaderboard says:', await page.textContent('#boardMsg'));
    await tap('[data-action=boardBack]');
    await tap('#over [data-action=menu]');
    check(`${name}: back to the menu with the best time`, /Best \d/.test(await page.textContent('#mainBest')), await page.textContent('#mainBest'));
    await page.reload();
    await page.waitForFunction(() => window.game, null, { timeout: 60000 });
    check(`${name}: the best survives a reload`, await page.evaluate(() => game.save.best) === first.best);
    check(`${name}: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await context.close();
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
