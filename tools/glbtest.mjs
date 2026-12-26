import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '@sparticuz/chromium';
import fs from 'fs';
const OUT = '/tmp/glbt'; fs.mkdirSync(OUT, { recursive: true });
const args = [...sparticuz.args.filter(a=>!a.startsWith('--single-process')), '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
for (const Q of (process.env.QS || 'low').split(',')) for (const glb of ['0', '1']) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ':' + m.text().slice(0, 200)); });
  await p.addInitScript(fs.readFileSync('/tmp/tools/vclock.js', 'utf8'));
  await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), Q);
  const t0 = Date.now();
  await p.goto(`http://localhost:8768/index.html?glbtrucks=${glb}&${Date.now()}`);
  for (let i = 0; i < 120; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load').className === 'hide')) break; }
  const loadS = (Date.now() - t0) / 1000;
  // per-truck triangle count, read from the scene graph
  const tri = await p.evaluate(() => { const g = window.__game; return g.cars.map(c => { let t = 0, m = 0; c.model.root.traverse(o => { if (o.isMesh && o.visible !== false) { m++; const ge = o.geometry; t += (ge.index ? ge.index.count : ge.attributes.position.count) / 3; } }); return { id: c.spec.id, tris: Math.round(t), meshes: m }; }); });
  // studio shot: the four trucks lined up, then a chase-cam still mid-race
  await p.evaluate(() => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(18.6, 1 / 60); });
  for (const cam of [0, 3]) {
    await p.evaluate((c) => { window.__game.G.cam = c; }, cam);
    for (let k = 0; k < 4; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
    await p.screenshot({ path: `${OUT}/${Q}_glb${glb}_cam${cam}.jpg`, type: 'jpeg', quality: 90 });
  }
  const info = await p.evaluate(() => { const r = window.__game.renderer; r.info.autoReset = false; r.info.reset(); window.__vt.step(1000 / 30); return { calls: r.info.render.calls, tris: r.info.render.triangles }; });
  const race = await p.evaluate(() => { const g = window.__game; g.sim(80, 1 / 60); const pl = g.player; return { lap: pl.lap, best: pl.bestLap ?? null, raceT: +g.G.raceT.toFixed(1), kmh: Math.round(pl.speed * 3.6), ai: g.cars.map(c => +(c.bestLap ?? 0).toFixed?.(2) ?? null) }; });
  console.log(JSON.stringify({ Q, glb, loadS, glbFlag: await p.evaluate(() => !!window.__game && (window.W?.glbTrucks ?? null)), tri, frame: info, race, errs: errs.slice(0, 6) }));
  await p.close();
}
await b.close();
