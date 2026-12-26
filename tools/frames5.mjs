// per-frame draw calls and frame intervals in real time (no virtual clock)
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
const PARAMS = process.env.PARAMS || 'profile=perf', SEC = +(process.env.SEC || 12);
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), 'low');
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
await p.evaluate(() => { const g = window.__game; g.G.auto = true; g.startRace(); g.sim(12, 1 / 60); });
if (process.env.LIST) { console.log(JSON.stringify(await p.evaluate(() => { const g = window.__game, sc = g.scene, cam = g.camera, T = g.TX.THREE; cam.updateMatrixWorld(); const fr = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const out = {}; sc.traverseVisible(o => { if (!(o.isMesh || o.isPoints || o.isSprite)) return; if (!o.layers.test(cam.layers)) return; if (o.frustumCulled && o.geometry && !fr.intersectsObject(o)) return; let top = o, path = []; while (top.parent && top.parent !== sc) { top = top.parent; } const k = (top.name || top.type) + "|" + (o.parent?.parent?.name || o.parent?.parent?.type || "") + "/" + (o.parent?.name || o.parent?.type || "") + "|" + (o.name || o.type) + "|" + (o.material?.type || "") + "|" + (o.material?.name || ""); const ge = o.geometry; const t = ge ? (ge.index ? ge.index.count : ge.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1) : 0; out[k] = out[k] || [0, 0]; out[k][0]++; out[k][1] += Math.round(t); }); return Object.entries(out).sort((a, b) => b[1][0] - a[1][0]); }))); await b.close(); process.exit(0); }
const r = await p.evaluate(([sec, FIN]) => new Promise(res => { const g = window.__game, R = g.renderer; R.info.autoReset = false; R.info.reset(); const out = []; let last = performance.now(); const t0 = last;
  const gl = R.getContext(), PX = new Uint8Array(4); const f = (t) => { if (FIN) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PX); t = performance.now(); } out.push([Math.round(t - last), R.info.render.calls, R.info.render.triangles, g.G.mode]); last = t; R.info.reset(); if (t - t0 < sec * 1000) requestAnimationFrame(f); else res(out); }; requestAnimationFrame(f); }), [SEC, !!process.env.FIN]);
console.log(JSON.stringify(r));
await b.close();
