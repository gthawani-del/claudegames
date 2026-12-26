// Fixed-camera stills + draw calls / triangles for E_perf checks (deterministic Math.random).
// Usage: Q=low PARAMS="fxall=0&fx=terrain_chunks" TAG=tc node tools/bake/terrain_chunks/views.mjs
//   VIEWS=dune,aerial,low,start (default all); OUT=/tmp/eperf/views
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const Q = process.env.Q || 'low', PARAMS = process.env.PARAMS || '', TAG = process.env.TAG || 'v', SIM = +(process.env.SIM || 18.6);
const OUT = process.env.OUT || '/tmp/eperf/views'; fs.mkdirSync(OUT, { recursive: true });
const VIEWS = (process.env.VIEWS || 'dune,aerial,low,start,chase').split(',');
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) } });
p.setDefaultTimeout(600000);
const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
await p.addInitScript(fs.readFileSync('/mnt/project-files/desert-racer/tools/vclock.js', 'utf8'));
await p.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }; });
await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), Q);
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 400; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
await p.evaluate((sim) => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(sim, 1 / 60); document.getElementById('hud').style.visibility = 'hidden'; }, SIM);
const res = { Q, PARAMS, tech: await p.evaluate(() => window.__game.tech), views: {} };
for (const v of VIEWS) {
  const cam = await p.evaluate((v) => {
    const g = window.__game, T = g.track, gr = g.ground;
    const at = (f, up, ahead, side = 0) => { const i = Math.floor(T.N * f) % T.N, j = (i + ahead) % T.N; const x = T.x[i] - T.tz[i] * side, z = T.z[i] + T.tx[i] * side; return { pos: [x, gr.height(x, z) + up, z], look: [T.x[j], gr.height(T.x[j], T.z[j]) + 1, T.z[j]] }; };
    let c;
    if (v === 'dune') c = { ...at(0.45, 9, 60), fov: 55 };
    else if (v === 'low') c = { ...at(0.62, 2.2, 30, 3), fov: 60 };
    else if (v === 'start') c = { ...at(0.002, 4, 40, 10), fov: 55 };
    else if (v === 'aerial') c = { pos: [0, 260, -780], look: [0, 0, 60], fov: 55 };
    else if (v === 'side') c = { ...at(0.3, 30, 120, 60), fov: 50 };
    else if (v === 'camp') c = { ...at(0.985, 5, 60, -12), fov: 50 };       // back along the start straight toward the camp
    else if (v === 'campfar') c = { ...at(0.95, 9, 160, -8), fov: 40 };     // camp seen from ~110-160 m (impostor band)
    else if (v === 'campnear') c = { ...at(0.0, 3, 20, 14), fov: 60 };
    else if (v.startsWith('rival')) { // look at a rival truck from behind at a given distance (rival80 = 80 m), narrow lens
      const d = +(v.slice(5) || 80), car = g.cars.find(k => k !== g.player), yw = car.yaw;
      const px = car.pos.x - Math.sin(yw) * d, pz = car.pos.z - Math.cos(yw) * d;
      c = { pos: [px, Math.max(gr.height(px, pz), car.pos.y) + 2.5, pz], look: [car.pos.x, car.pos.y + 0.6, car.pos.z], fov: Math.max(4, 300 / d) };
    }
    if (c) g.G.dbgCam = c; else { g.G.dbgCam = null; g.G.cam = 0; }
    return c || 'chase';
  }, v);
  for (let k = 0; k < 6; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
  const f = `${OUT}/${TAG}_${Q}_${v}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 92, timeout: 600000 });
  const info = await p.evaluate(() => { const r = window.__game.renderer; r.info.autoReset = false; r.info.reset(); window.__vt.step(1000 / 30); const out = { calls: r.info.render.calls, tris: r.info.render.triangles }; r.info.autoReset = true; const W = window.__game.W; if (W.terrainChunks) out.tc = W.terrainChunks.stats(); if (W.drs) out.drs = W.drs; if (W.ePerf) out.ePerf = W.ePerf; return out; });
  res.views[v] = { ...info, shot: f };
}
res.errs = errs.slice(0, 12);
console.log(JSON.stringify(res));
await b.close();
