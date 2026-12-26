// fixed (fill-independent) cost breakdown at a tiny viewport
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const Q = process.env.Q || 'low', N = +(process.env.N || 8), PARAMS = process.env.PARAMS || 'drs_fixed=1';
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.addInitScript(fs.readFileSync('/mnt/project-files/desert-racer/tools/vclock.js', 'utf8'));
await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), Q);
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
await p.evaluate(() => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(18.6, 1 / 60); window.__vt.step(33); });
const res = await p.evaluate(async (N) => {
  const g = window.__game, r = g.renderer, sc = g.scene, cam = g.camera, gl = r.getContext(), px = new Uint8Array(4);
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const direct = () => { r.setRenderTarget(null); r.render(sc, cam); };
  const time = (f) => { f(); sync(); const t0 = Date.now(); for (let i = 0; i < N; i++) f(); sync(); return +((Date.now() - t0) / N).toFixed(1); };
  const pr = r.getPixelRatio(); r.setPixelRatio(0.05); g.TX.resize();
  const out = { tiny: time(direct) };
  r.info.autoReset = true; direct(); out.calls = r.info.render.calls; out.tris = r.info.render.triangles;
  const ls = g.TX.csm.lights; ls.forEach(l => l.castShadow = false); out.tiny_noshadow = time(direct); direct(); out.calls_noshadow = r.info.render.calls; out.tris_noshadow = r.info.render.triangles; ls.forEach(l => l.castShadow = true);
  // per top-level child, with shadows on
  const per = [];
  sc.children.forEach((c, i) => { let n = 0, t = 0; c.traverse(o => { if ((o.isMesh || o.isPoints) && o.geometry) { n++; const ge = o.geometry; t += (ge.index ? ge.index.count : ge.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
    if (!c.visible || !n) return; c.visible = false; const ms = time(direct); c.visible = true;
    let names = []; c.traverse(o => { if (o.name && names.length < 3) names.push(o.name); });
    per.push({ i, type: c.type, name: c.name, sub: names.join(','), meshes: n, tris: Math.round(t), saveMs: +(out.tiny - ms).toFixed(1) }); });
  out.per = per.sort((a, b) => b.saveMs - a.saveMs);
  r.setPixelRatio(pr); g.TX.resize();
  return out;
}, N);
console.log(JSON.stringify(res, null, 0));
await b.close();
