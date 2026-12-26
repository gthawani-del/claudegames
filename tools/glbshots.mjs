import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '@sparticuz/chromium';
import fs from 'fs';
const OUT = '/tmp/glbs'; fs.mkdirSync(OUT, { recursive: true });
const args = [...sparticuz.args.filter(a=>!a.startsWith('--single-process')), '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const Q = process.env.Q || 'high';
for (const glb of ['0', '1']) {
  const p = await b.newPage({ viewport: { width: 960, height: 600 } });
  await p.addInitScript(fs.readFileSync('/tmp/tools/vclock.js', 'utf8'));
  await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), Q);
  await p.goto(`http://localhost:8768/index.html?glbtrucks=${glb}&${Date.now()}`);
  for (let i = 0; i < 120; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load').className === 'hide')) break; }
  await p.evaluate(() => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(1.0, 1 / 60); for (const e of document.querySelectorAll('#hud,#menu,.panel,#mini,#minimap')) e.style.display = 'none'; });
  for (let i = 0; i < 4; i++) {
    await p.evaluate((i) => { const g = window.__game, c = g.cars[i].model.root, T = g.cars[i].model.root.position;
      const q = c.quaternion; const V = T.constructor; const back = new V(0, 0, 1).applyQuaternion(q), left = new V(1, 0, 0).applyQuaternion(q);
      const side = i === 3 ? 1 : 1, rear = i === 3 ? 1.0 : -1.0;   // wadi from the front, the others from the rear, like the photos
      const pos = T.clone().addScaledVector(back, rear * 4.6).addScaledVector(left, side * 3.6); pos.y = T.y + 0.9;
      g.G.dbgCam = { pos, look: T.clone().add(new V(0, 0.55, 0)), fov: 42 }; }, i);
    for (let k = 0; k < 3; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
    await p.screenshot({ path: `${OUT}/${Q}_glb${glb}_car${i}.jpg`, type: 'jpeg', quality: 92 });
  }
  await p.close();
}
await b.close();
