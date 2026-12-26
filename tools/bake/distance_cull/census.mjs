// Scene census: every visible mesh, its triangles x instances, frustum flag, layer, and renderer.info per frame.
// Usage: Q=low PARAMS="fxall=0" node tools/bake/distance_cull/census.mjs
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const Q = process.env.Q || 'low', PARAMS = process.env.PARAMS || '', SIM = +(process.env.SIM || 18.6);
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
await p.addInitScript(fs.readFileSync('/mnt/project-files/desert-racer/tools/vclock.js', 'utf8'));
await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), Q);
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
await p.evaluate((sim) => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(sim, 1 / 60); }, SIM);
for (let k = 0; k < 4; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
const out = await p.evaluate(() => {
  const g = window.__game, rows = [];
  g.scene.traverseVisible(o => {
    if (!o.isMesh && !o.isPoints && !o.isLine) return;
    const geo = o.geometry; const n = geo.index ? geo.index.count : geo.attributes.position.count;
    const tris = o.isPoints ? 0 : Math.round(n / 3);
    const inst = o.isInstancedMesh ? o.count : 1;
    let name = o.name || ''; let p = o.parent; while (!name && p) { name = p.name; p = p.parent; }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    rows.push({ type: o.type, name, tris, inst, total: tris * inst, fc: o.frustumCulled, cast: o.castShadow, layers: o.layers.mask, mat: mats.map(m => m.type + (m.map ? '+map' : '')).join(','), pos: [o.position.x, o.position.y, o.position.z].map(v => Math.round(v)) });
  });
  const r = g.renderer; r.info.autoReset = false; r.info.reset(); window.__vt.step(1000 / 30);
  return { rows, calls: r.info.render.calls, tris: r.info.render.triangles, tech: g.tech };
});
out.rows.sort((a, b) => b.total - a.total);
console.log('calls', out.calls, 'tris', out.tris, 'tech', out.tech.join(','));
for (const r of out.rows) console.log(r.total.toString().padStart(8), r.tris.toString().padStart(7), 'x' + r.inst, r.type, 'fc=' + r.fc, 'cast=' + r.cast, 'L' + r.layers, r.mat, r.pos.join(','));
console.log('errs', errs);
await b.close();
