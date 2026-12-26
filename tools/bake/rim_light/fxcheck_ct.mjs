// Copy of tools/fxcheck.mjs for group C_trucks: same run and same numbers, but the stills are read from the WebGL canvas
// (toDataURL in the same task as the render) and timeouts are long, because page.screenshot timed out at 30 s while
// several builders shared the 4 cores. Functional check for Phase 3 technique modules (not a benchmark).
// Usage: Q=low|high PARAMS="fx=height_fog" TAG=fog node tools/fxcheck.mjs
//   Loads the dev build from http://localhost:8768, starts a race on autopilot, simulates SIM seconds,
//   saves chase + cockpit stills (and optional DBG camera: DBG="x,y,z,lx,ly,lz,fov" world coords) to /tmp/fxcheck/,
//   and prints errors, active techniques, draw calls and triangles of one frame.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const Q = process.env.Q || 'low', PARAMS = process.env.PARAMS || '', TAG = process.env.TAG || 'check', SIM = +(process.env.SIM || 18.6);
const OUT = process.env.OUT || '/tmp/fxcheck'; fs.mkdirSync(OUT, { recursive: true });
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) } });
p.setDefaultTimeout(900000);
const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
await p.addInitScript(fs.readFileSync('/mnt/project-files/desert-racer/tools/vclock.js', 'utf8'));
await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), Q);
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
const tech = await p.evaluate(() => window.__game?.tech);
await p.evaluate((sim) => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(sim, 1 / 60); }, SIM);
const shots = [];
for (const cam of [0, 3]) {
  await p.evaluate((c) => { window.__game.G.cam = c; window.__game.G.dbgCam = null; }, cam);
  const u = await p.evaluate(() => { for (let k = 0; k < 4; k++) window.__vt.step(1000 / 30); return document.getElementById('gl').toDataURL('image/jpeg', 0.9); });
  const f = `${OUT}/${TAG}_${Q}_cam${cam}.jpg`; fs.writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); shots.push(f);
}
if (process.env.DBG) {
  const v = process.env.DBG.split(',').map(Number);
  await p.evaluate((v) => { const g = window.__game, V = g.camera.position.constructor; g.G.dbgCam = { pos: [v[0], v[1], v[2]], look: [v[3], v[4], v[5]], fov: v[6] || 50 }; }, v);
  const u = await p.evaluate(() => { for (let k = 0; k < 4; k++) window.__vt.step(1000 / 30); return document.getElementById('gl').toDataURL('image/jpeg', 0.9); });
  const f = `${OUT}/${TAG}_${Q}_dbg.jpg`; fs.writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); shots.push(f);
}
const info = await p.evaluate(() => { const r = window.__game.renderer; r.info.autoReset = false; r.info.reset(); window.__vt.step(1000 / 30); const pl = window.__game.player.pos; return { calls: r.info.render.calls, tris: r.info.render.triangles, player: [pl.x, pl.y, pl.z].map(v => +v.toFixed(1)) }; });
console.log(JSON.stringify({ Q, PARAMS, tech, ...info, shots, errs: errs.slice(0, 12) }));
await b.close();
