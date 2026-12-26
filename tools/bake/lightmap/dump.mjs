// Dump the exact game heightfield (hf.H, hf.W track weight, hf.U lateral, hf.C curvature) and the track
// centreline from the running dev build, so the lightmap and splat-map bakes use the same numbers the game uses.
// Usage: node tools/bake/lightmap/dump.mjs [outdir]   (server must be up on :8768)
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const OUT = process.argv[2] || '/tmp/bake'; fs.mkdirSync(OUT, { recursive: true });
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
await p.addInitScript(() => localStorage.setItem('safina.q', JSON.stringify('high')));
await p.goto(`http://localhost:8768/index.html?fxall=0&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
const d = await p.evaluate(() => {
  const hf = window.__game.TX.hf, t = window.__game.track;
  const enc = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const T = new Float32Array(t.N * 4); for (let i = 0; i < t.N; i++) { T[i * 4] = t.x[i]; T[i * 4 + 1] = t.z[i]; T[i * 4 + 2] = t.half[i]; T[i * 4 + 3] = t.h ? t.h[i] : 0; }
  return { V: hf.V, erosion: !!window.__game.W.erosion, H: enc(hf.H), W: enc(hf.W), U: enc(hf.U), C: enc(hf.C), T: enc(T), N: t.N };
});
for (const k of ['H', 'W', 'U', 'C', 'T']) fs.writeFileSync(`${OUT}/${k}.f32`, Buffer.from(d[k], 'base64'));
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify({ V: d.V, trackN: d.N, erosion: d.erosion }));
console.log(JSON.stringify({ V: d.V, trackN: d.N, erosion: d.erosion }));
await b.close();
