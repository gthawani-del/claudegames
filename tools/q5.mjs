import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0,200)); });
await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), 'low');
await p.goto(`http://localhost:8768/index.html?drs_fixed=1&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
console.log(JSON.stringify(await p.evaluate(() => ({ tech: window.__game.tech, mask: window.__game.W.seaMask, skyRO: window.__game.TX.sky.renderOrder }))), errs);
await b.close();
