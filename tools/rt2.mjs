// Real-time capture via the DevTools screencast: frames arrive whenever the page shows a new picture,
// stamped with wall-clock time; they are later assembled at those real timestamps.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '@sparticuz/chromium';
import fs from 'fs';
const Q = process.env.Q || 'low', CAM = +(process.env.CAM || 0), SEC = +(process.env.SEC || 60), DIR = process.env.DIR || '/tmp/rt';
fs.mkdirSync(DIR, { recursive: true });
const args = [...sparticuz.args.filter(a=>!a.startsWith('--single-process')), '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await p.addInitScript(q => { localStorage.setItem('safina.q', JSON.stringify(q)); }, Q);
await p.goto('http://localhost:8767/index.html?' + Date.now());
for (let i = 0; i < 90; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load').className === 'hide')) break; }
const cdp = await p.context().newCDPSession(p);
const frames = [];
cdp.on('Page.screencastFrame', async (e) => { const n = frames.length; fs.writeFileSync(`${DIR}/s${String(n).padStart(5, '0')}.jpg`, Buffer.from(e.data, 'base64')); frames.push(e.metadata.timestamp); try { await cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }); } catch {} });
const t0 = await p.evaluate(([cam, skip]) => { const g = window.__game; g.G.auto = true; g.startRace(); g.G.cam = cam; if (skip > 0) g.sim(skip, 1 / 60); return performance.now(); }, [CAM, +(process.env.SKIP || 0)]);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
const w0 = Date.now() / 1000;
await p.waitForTimeout(SEC * 1000);
await cdp.send('Page.stopScreencast');
const st = await p.evaluate((t0) => { const g = window.__game; return { wallS: (performance.now() - t0) / 1000, gameRaceS: g.G.raceT, mode: g.G.mode, kmh: Math.round(g.player.speed * 3.6) }; }, t0);
// concat list with real durations
let list = ''; for (let i = 0; i < frames.length; i++) { const d = i + 1 < frames.length ? frames[i + 1] - frames[i] : (w0 + SEC) - frames[i]; list += `file 's${String(i).padStart(5, '0')}.jpg'\nduration ${Math.max(0.01, d).toFixed(4)}\n`; }
list += `file 's${String(frames.length - 1).padStart(5, '0')}.jpg'\n`;
fs.writeFileSync(`${DIR}/list.txt`, list);
console.log('rt', JSON.stringify({ ...st, screencastFrames: frames.length }));
await b.close();
