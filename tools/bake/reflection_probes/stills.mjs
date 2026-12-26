// Look-dev stills for group B_water (planar_reflection, caustics, reflection_probes). Not a benchmark.
// Like tools/fxcheck.mjs, but the debug camera is given in the PLAYER TRUCK'S local frame (x right, y up, z forward),
// the HUD/countdown text is hidden, and several cameras can be shot in one run.
// TOD=golden|midday picks the time of day.
// Usage: Q=low PARAMS="fxall=0&fx=caustics" TAG=cz SIM=18.6 CAMS="-5,1.2,2,0,0.6,0,40;0,2,-8,0,0,6,50" node tools/bake/reflection_probes/stills.mjs
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const Q = process.env.Q || 'low', PARAMS = process.env.PARAMS || '', TAG = process.env.TAG || 'bw', SIM = +(process.env.SIM || 18.6);
const OUT = process.env.OUT || '/tmp/bw'; fs.mkdirSync(OUT, { recursive: true });
const CAMS = (process.env.CAMS || '-5,1.4,1,0,0.8,0,45').split(';').map(s => s.split(',').map(Number));
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) } });
const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
await p.addInitScript(fs.readFileSync('/mnt/project-files/desert-racer/tools/vclock.js', 'utf8'));
await p.addInitScript(([q, tod]) => { localStorage.setItem('safina.q', JSON.stringify(q)); if (tod) localStorage.setItem('safina.tod', JSON.stringify(tod)); }, [Q, process.env.TOD || '']);
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
await p.addStyleTag({ content: '#hud,#msg,#sub,#touch{display:none!important}' });
await p.evaluate((sim) => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(sim, 1 / 60); }, SIM);
// freeze the race so every camera sees the same moment (the loop still renders, simulation time stops)
await p.evaluate(() => { window.__game.G.paused = true; document.getElementById('pause')?.classList.add('hide'); });
const shots = [];
for (let k = 0; k < CAMS.length; k++) {
  const v = CAMS[k];
  await p.evaluate((v) => {
    const g = window.__game, r = g.player.model.root; r.updateMatrixWorld();
    const P = r.position.clone().set(v[0], v[1], v[2]).applyMatrix4(r.matrixWorld), L = r.position.clone().set(v[3], v[4], v[5]).applyMatrix4(r.matrixWorld);
    g.G.dbgCam = { pos: [P.x, P.y, P.z], look: [L.x, L.y, L.z], fov: v[6] || 45 };
    g.G.paused = false; g.sim(3 / 60, 1 / 60); g.G.paused = true; // three tiny steps so the camera and the techniques' frame() see it
  }, v);
  for (let i = 0; i < 3; i++) await p.evaluate(() => window.__vt.step(1000 / 30));
  const f = `${OUT}/${TAG}_${Q}_v${k}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 92, timeout: 180000 }); shots.push(f);
}
const info = await p.evaluate(() => { const g = window.__game, r = g.renderer; r.info.autoReset = false; r.info.reset(); window.__vt.step(1000 / 30); const pl = g.player; return { calls: r.info.render.calls, tris: r.info.render.triangles, player: [pl.pos.x, pl.pos.y, pl.pos.z].map(v => +v.toFixed(1)), depth: +pl.depth.toFixed(2), W: { probes: g.W.probes, pr: g.W.planar, cz: g.W.caustics } }; });
console.log(JSON.stringify({ Q, PARAMS, ...info, shots, errs: errs.slice(0, 12) }));
await b.close();
