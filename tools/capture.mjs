// Frame-stepped capture: the game runs with a virtual clock advanced exactly 1/FPS s per frame,
// then each rendered frame is screenshotted. Output plays at true game speed; it is NOT real-time rendering.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '@sparticuz/chromium';
import fs from 'fs';
const Q = process.env.Q || 'low', CAM = +(process.env.CAM || 0), SEC = +(process.env.SEC || 20), FPS = +(process.env.FPS || 30), OUT = process.env.OUT || '/tmp/cap', WARM = +(process.env.WARM || 8);
fs.mkdirSync(OUT, { recursive: true });
const args = [...sparticuz.args.filter(a=>!a.startsWith('--single-process')), '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.addInitScript(fs.readFileSync('/tmp/tools/vclock.js', 'utf8'));
await p.addInitScript(q => { localStorage.setItem('safina.q', JSON.stringify(q)); }, Q);
await p.goto((process.env.URL || 'http://localhost:8767/index.html') + '?' + Date.now());
for (let i = 0; i < 90; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load').className === 'hide')) break; }
await p.evaluate((cam) => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.G.cam = cam; }, CAM);
const dtMs = 1000 / FPS, t0 = Date.now();
// countdown + warm-up at game speed without saving frames
for (let i = 0; i < WARM * FPS; i++) await p.evaluate((d) => window.__vt.step(d), dtMs);
const N = SEC * FPS;
for (let i = 0; i < N; i++) {
  await p.evaluate((d) => window.__vt.step(d), dtMs);
  await p.screenshot({ path: `${OUT}/f${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 90 });
  if (i % 60 === 0) console.log('frame', i, '/', N, ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
const st = await p.evaluate(() => { const g = window.__game; return { raceT: g.G.raceT, kmh: Math.round(g.player.speed * 3.6), mode: g.G.mode }; });
console.log('done', JSON.stringify(st), 'wall s', ((Date.now() - t0) / 1000).toFixed(0));
await b.close();
