// Takes the picture of each map for the map screen: maps/<id>.jpg. Run it after changing how a map looks.
// Needs tools/serve.py running and NODE_PATH as for tools/playtest.js. node tools/stills.js [map...]
const path = require('path');
const { chromium } = (() => { try { return require('playwright'); } catch { return require('playwright-core'); } })();
const AT = { cay: 0.055, isles: 0.25, yard: 0.26, dino: 0.425, ice: 0.25, temple: 0.33, volcano: 0.42, storm: 0.43, neon: 0.28 }; // how far round the lap
(async () => {
  const browser = await chromium.launch({ args: process.platform === 'win32' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : [] });
  for (const id of process.argv[2] ? process.argv.slice(2) : Object.keys(AT)) {
    const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
    await page.addInitScript(id => { localStorage.setItem('reef-rocket-map', JSON.stringify(id)); }, id);
    await page.goto('http://localhost:8791/');
    await page.waitForFunction(() => window.game);
    await page.evaluate(at => {
      game.app.manual = true;
      game.app.state = 'menu';
      for (let i = 0; i < 9000 && game.run.dist < game.course.length * at; i++) game.update(1 / 60);
      game.snap();
      for (let i = 0; i < 25; i++) game.frame(1 / 60);
      for (const e of document.querySelectorAll('body > :not(canvas)')) e.style.visibility = 'hidden';
      document.querySelectorAll('#ui, #ui *').forEach(e => { e.style.visibility = 'hidden'; });
    }, AT[id]);
    await page.screenshot({ path: path.join(__dirname, '../maps', `${id}.jpg`), type: 'jpeg', quality: 72 });
    await page.close();
  }
  await browser.close();
})();
