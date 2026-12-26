// Draw calls and triangles for E_perf (no frame-rate numbers): chase camera after SIM seconds of autopilot,
// counted over FRAMES consecutive frames (min / mean / max, because some passes run every 2nd or 6th frame).
// Same start as tools/fxcheck.mjs, deterministic Math.random, long timeouts for a loaded machine.
// Usage: Q=high PARAMS="fxall=0&fx=lod" node tools/bake/distance_cull/counts.mjs   (SHOT=1 also saves chase + cockpit stills)
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const Q = process.env.Q || 'low', PARAMS = process.env.PARAMS || '', SIM = +(process.env.SIM || 18.6), FR = +(process.env.FRAMES || 6), TAG = process.env.TAG || 'c';
const OUT = process.env.OUT || '/tmp/eperf/counts'; fs.mkdirSync(OUT, { recursive: true });
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.setDefaultTimeout(600000);
const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
await p.addInitScript(fs.readFileSync('/mnt/project-files/desert-racer/tools/vclock.js', 'utf8'));
await p.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }; });
await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), Q);
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 400; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
const tech = await p.evaluate(() => window.__game?.tech);
await p.evaluate((sim) => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(sim, 1 / 60); }, SIM);
const shots = [];
if (process.env.SHOT) for (const cam of [0, 3]) {
  await p.evaluate((c) => { window.__game.G.cam = c; }, cam);
  for (let k = 0; k < 4; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
  const f = `${OUT}/${TAG}_${Q}_cam${cam}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 90, timeout: 600000 }); shots.push(f);
}
await p.evaluate(() => { window.__game.G.cam = 0; });
for (let k = 0; k < 4; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
const info = await p.evaluate((FR) => {
  const g = window.__game, r = g.renderer; r.info.autoReset = false; const c = [], t = [];
  for (let k = 0; k < FR; k++) { r.info.reset(); window.__vt.step(1000 / 30); c.push(r.info.render.calls); t.push(r.info.render.triangles); }
  r.info.autoReset = true;
  const s = a => ({ min: Math.min(...a), mean: Math.round(a.reduce((x, y) => x + y, 0) / a.length), max: Math.max(...a) });
  const pl = g.player.pos;
  return { calls: s(c), tris: s(t), player: [pl.x, pl.y, pl.z].map(v => +v.toFixed(1)), ePerf: g.W.ePerf, drs: g.W.drs, tc: g.W.terrainChunks?.stats() };
}, FR);
console.log(JSON.stringify({ Q, PARAMS, tech, ...info, shots, errs: errs.slice(0, 12) }));
await b.close();
