// Phase 5 render-cost profiler: same frame rendered N times per configuration, synced with a 1-px readPixels.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const Q = process.env.Q || 'low', N = +(process.env.N || 6), PARAMS = process.env.PARAMS || 'drs_fixed=1';
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.addInitScript(fs.readFileSync('/mnt/project-files/desert-racer/tools/vclock.js', 'utf8'));
await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), Q);
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
await p.evaluate(() => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(18.6, 1 / 60); window.__vt.step(33); });
const res = await p.evaluate(async ([N, SCALE, NOSH]) => {
  const g = window.__game, r = g.renderer, sc = g.scene, cam = g.camera, post = g.post, gl = r.getContext(), px = new Uint8Array(4);
  const sync = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const W = g.W, sun = W.sunDir;
  const full = () => post.render({ time: g.G.t, haze: W.haze, god: 0, mb: 0, sunDir: sun, sunCol: g.TX.sun.color });
  const direct = () => { r.setRenderTarget(null); r.render(sc, cam); };
  const time = (f) => { f(); sync(); const t0 = Date.now(); for (let i = 0; i < N; i++) f(); sync(); return +((Date.now() - t0) / N).toFixed(1); };
  if (SCALE !== 1) { g.renderer.setPixelRatio(g.renderer.getPixelRatio() * SCALE); g.TX.resize(); }
  if (NOSH) g.TX.csm.lights.forEach(l => l.castShadow = false);
  const out = {}; const info = () => ({ calls: r.info.render.calls, tris: r.info.render.triangles });
  r.info.autoReset = true;
  out.full = time(full);
  out.direct_no_post = time(direct);
  // classify top-level scene children
  const groups = {}; sc.traverse(o => { if (!(o.isMesh || o.isPoints || o.isLine || o.isInstancedMesh)) return; let top = o; while (top.parent && top.parent !== sc) top = top.parent; const k = (top.name || top.type) + ':' + (o.material?.type || ''); });
  const kids = sc.children.map((c, i) => ({ i, name: c.name || c.type, n: (() => { let n = 0; c.traverse(o => { if (o.isMesh || o.isPoints) n++; }); return n; })() }));
  out.kids = kids.length;
  // shadows off
  const csm = g.TX.csm; const ls = csm.lights;
  const se = r.shadowMap.enabled; r.shadowMap.autoUpdate = true;
  ls.forEach(l => l.castShadow = false); out.direct_no_shadowcast = time(direct); ls.forEach(l => l.castShadow = true);
  // hide each top-level child in turn (direct render)
  const per = [];
  for (const k of kids) { const c = sc.children[k.i]; if (!c.visible || k.n === 0) continue; c.visible = false; const t = time(direct); c.visible = true; per.push({ i: k.i, name: k.name + '/' + (c.material?.type || '') + '/' + (c.geometry?.index ? c.geometry.index.count / 3 : c.geometry?.attributes?.position?.count / 3), meshes: k.n, ms: t }); }
  out.base_direct_again = time(direct);
  out.hide_each = per.sort((a, b) => a.ms - b.ms).slice(0, 14);
  // half resolution
  const pr = r.getPixelRatio(); r.setPixelRatio(pr * 0.5); g.TX.resize(); out.direct_half_res = time(direct); out.full_half_res = time(full); r.setPixelRatio(pr); g.TX.resize();
  // override material: plain lambert for everything = shading cost
  const ov = new (sc.constructor === Object ? Object : window.__game.TX.THREE.MeshBasicMaterial)({ color: 0x888888 });
  sc.overrideMaterial = ov; out.direct_basic_material = time(direct); sc.overrideMaterial = null;
  // fill-independent cost: tiny viewport (vertex processing + draw overhead)
  const sz = new (g.TX.THREE.Vector2)(); r.getSize(sz);
  r.setPixelRatio(0.05); g.TX.resize(); out.direct_tiny = time(direct); sc.overrideMaterial = ov; out.direct_tiny_basic = time(direct); sc.overrideMaterial = null;
  r.setPixelRatio(pr * 0.5); g.TX.resize(); sc.overrideMaterial = ov; out.half_basic = time(direct); sc.overrideMaterial = null;
  ls.forEach(l => l.castShadow = false); out.half_noshadow = time(direct); ls.forEach(l => l.castShadow = true);
  r.setPixelRatio(pr * 0.35); g.TX.resize(); out.direct_035 = time(direct);
  r.setPixelRatio(pr); g.TX.resize();
  // names of the two costly meshes
  out.names = kids.map(k => { const c = sc.children[k.i]; return (c.name || c.type) + '/' + (c.material?.name || c.material?.type || '') + '/' + (c.geometry ? (c.geometry.index ? c.geometry.index.count / 3 : c.geometry.attributes.position.count / 3) : '-'); });
  return out;
}, [N, +(process.env.SCALE || 1), !!process.env.NOSH]);
console.log(JSON.stringify({ Q, PARAMS, ...res, errs }));
await b.close();
