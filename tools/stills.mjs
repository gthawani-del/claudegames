import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '@sparticuz/chromium';
import fs from 'fs';
const OUT = process.env.OUT || '/tmp/stills'; fs.mkdirSync(OUT, { recursive: true });
const args = [...sparticuz.args.filter(a=>!a.startsWith('--single-process')), '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
for (const Q of ['low', 'high']) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await p.addInitScript(fs.readFileSync('/tmp/tools/vclock.js', 'utf8'));
  await p.addInitScript(q => { localStorage.setItem('safina.q', JSON.stringify(q)); }, Q);
  await p.goto('http://localhost:8767/index.html?' + Date.now());
  for (let i = 0; i < 90; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load').className === 'hide')) break; }
  await p.evaluate(() => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(18.6, 1 / 60); });
  for (const cam of [0, 3]) {
    await p.evaluate((c) => { window.__game.G.cam = c; }, cam);
    for (let k = 0; k < 4; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
    await p.screenshot({ path: `${OUT}/${Q}_cam${cam}.jpg`, type: 'jpeg', quality: 92 });
    console.log('still', Q, cam);
  }
  await p.close();
}
await b.close();
