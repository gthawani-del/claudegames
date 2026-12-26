// Look-dev stills for group A_terrain (lightmap, triplanar, splatmap, height_fog, volumetric_fog).
// Like tools/fxcheck.mjs but one page load shoots several fixed cameras, and the sun preset can be chosen.
// Usage: Q=low|high TOD=midday|golden PARAMS="fxall=0&fx=lightmap" TAG=lm node tools/bake/lightmap/stills.mjs
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const Q = process.env.Q || 'low', TOD = process.env.TOD || 'midday', PARAMS = process.env.PARAMS || '', TAG = process.env.TAG || 'a';
const OUT = process.env.OUT || '/tmp/fxcheck/A'; fs.mkdirSync(OUT, { recursive: true });
const CAMS = {
  dunes1: [264.8, 14.6, 179.9, 253.5, 12.7, 202.3, 55],
  dunes2: [-214.9, 14.5, 178.9, -235.5, 10.9, 193.2, 55],
  aerial: [120, 70, 280, -60, 5, -120, 55],
  steep45: [-485.2, 17.7, 127.9, -503.2, 12.3, 126.7, 50],
  steep40: [-215.5, 15.3, 113.6, -229.2, 8.6, 125.2, 50],
  beach: [-100, 4, -282, 200, 1, -300, 55],
  trackdown: [44.6, 36, 223.2, 26.6, 14.2, 213.2, 50],
  shore: [0, 14, -228, 0, 0.3, -262, 50],
};
const pick = (process.env.CAMS || Object.keys(CAMS).join(',')).split(',');
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) } });
const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
await p.addInitScript(fs.readFileSync('/mnt/project-files/desert-racer/tools/vclock.js', 'utf8'));
await p.addInitScript(([q, tod]) => { localStorage.setItem('safina.q', JSON.stringify(q)); localStorage.setItem('safina.tod', JSON.stringify(tod)); }, [Q, TOD]);
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
await p.waitForTimeout(1500);
const tech = await p.evaluate(() => window.__game?.tech);
await p.evaluate(() => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(4, 1 / 60); });
const shots = [];
// warm-up: the first screenshot after the race starts can show a stale frame
await p.evaluate((v) => { window.__game.G.dbgCam = { pos: [v[0], v[1], v[2]], look: [v[3], v[4], v[5]], fov: v[6] }; }, CAMS.aerial);
for (let k = 0; k < 3; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
await p.screenshot({ type: 'jpeg', quality: 50, timeout: 180000 });
for (const name of pick) {
  await p.evaluate((v) => { window.__game.G.dbgCam = { pos: [v[0], v[1], v[2]], look: [v[3], v[4], v[5]], fov: v[6] }; }, CAMS[name]);
  for (let k = 0; k < 3; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
  const f = `${OUT}/${TAG}_${Q}_${TOD}_${name}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 90, timeout: 180000 }); shots.push(f);
}
console.log(JSON.stringify({ Q, TOD, PARAMS, tech, shots: shots.length, errs: errs.slice(0, 12) }));
await b.close();
