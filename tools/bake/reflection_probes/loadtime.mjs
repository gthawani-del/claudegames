// Load-time check for reflection_probes (group B_water). Not a frame-rate benchmark.
// TODSWITCH=1 also clicks the golden-hour button in the menu afterwards and reports the re-bake.
// Usage: Q=low|high PARAMS="fxall=0&fx=reflection_probes" RUNS=2 node tools/bake/reflection_probes/loadtime.mjs
// Prints, per run: seconds from navigation to the loading screen hiding, the bake time the module measured itself
// (window.__game.W.probes.bakeMs), whether the bake finished before the loading screen hid, and errors.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
const Q = process.env.Q || 'low', PARAMS = process.env.PARAMS || '', RUNS = +(process.env.RUNS || 1);
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
for (let r = 0; r < RUNS; r++) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 200)); });
  await p.addInitScript(([q, tod]) => { localStorage.setItem('safina.q', JSON.stringify(q)); if (tod) localStorage.setItem('safina.tod', JSON.stringify(tod)); }, [Q, process.env.TOD || '']);
  const t0 = Date.now();
  await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
  let hideAt = 0;
  for (let i = 0; i < 3000; i++) { await p.waitForTimeout(50); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) { hideAt = Date.now(); break; } }
  const info = await p.evaluate(() => { const W = window.__game.W; return { probes: W.probes || null, tech: window.__game.tech, nav: performance.timing.navigationStart, now: performance.now() }; });
  await p.waitForTimeout(1500);
  if (process.env.TODSWITCH) { // switch the time of day in the menu: the probes must re-bake once
    await p.evaluate(() => document.querySelector('#optTod button[data-v="golden"]').click());
    await p.waitForTimeout(6000);
  }
  const after = await p.evaluate(() => window.__game.W.probes || null);
  console.log(JSON.stringify({ Q, PARAMS, run: r, loadSec: +((hideAt - t0) / 1000).toFixed(2), probesAtHide: info.probes, probesAfter: after, errs: errs.slice(0, 6) }));
  await p.close();
}
await b.close();
