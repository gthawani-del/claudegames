// Draw calls and triangles per frame for group B_water, over several consecutive frames (planar_reflection only
// renders every Nth frame, so one frame is not enough). Not a frame-rate benchmark.
// Usage: Q=high PARAMS="fxall=0&fx=planar_reflection" SIM=18.6 FRAMES=6 node tools/bake/reflection_probes/counts.mjs
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const Q = process.env.Q || 'low', PARAMS = process.env.PARAMS || '', SIM = +(process.env.SIM || 18.6), FR = +(process.env.FRAMES || 6), CAM = +(process.env.CAM || 0);
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
await p.addInitScript(fs.readFileSync('/mnt/project-files/desert-racer/tools/vclock.js', 'utf8'));
await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), Q);
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
await p.evaluate(([sim, cam]) => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(sim, 1 / 60); g.G.cam = cam; }, [SIM, CAM]);
for (let k = 0; k < 3; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
const per = await p.evaluate((n) => { const r = window.__game.renderer, out = []; r.info.autoReset = false;
  for (let k = 0; k < n; k++) { r.info.reset(); window.__vt.step(1000 / 30); out.push([r.info.render.calls, r.info.render.triangles]); } return out; }, FR);
const avg = i => Math.round(per.reduce((s, v) => s + v[i], 0) / per.length);
console.log(JSON.stringify({ Q, PARAMS, perFrame: per, avgCalls: avg(0), avgTris: avg(1), errs: errs.slice(0, 8) }));
await b.close();
