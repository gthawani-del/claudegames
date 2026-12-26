// Close-up stills of a truck for the group C_trucks techniques (look-dev aid, not a benchmark).
// Usage: Q=low|high PARAMS="fx=rim_light" TAG=rim TOD=golden SIM=18.6 \
//   SHOTS="side:4.5,1.2,0.5,0,0.8,0,40;rear:1.5,1.4,-6,0,1,0,45" CAR=player EVAL="js run before the shots" \
//   node tools/bake/rim_light/closeup.mjs
// Camera positions and look-at points are in the chosen truck's own frame (x = left, y = up, z = forward, metres);
// a 5-number shot "dist,height,lookHeight,fov,s" puts the camera on the far side of the truck from the sun (s = -1,
// back light) or on the sun side (s = 1).
// TOGGLE=a,b also saves each shot with technique a (then b) switched off in the same frame (_no-a.png).
// After SIM seconds of autopilot racing the game is paused (no simulation) and each shot is rendered with the
// camera placed by hand, so the truck stands still between shots. Prints errors, techniques, calls and triangles.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const Q = process.env.Q || 'low', PARAMS = process.env.PARAMS || '', TAG = process.env.TAG || 'cu', SIM = +(process.env.SIM || 18.6);
const OUT = process.env.OUT || '/tmp/fxcheck/c'; fs.mkdirSync(OUT, { recursive: true });
const SHOTS = (process.env.SHOTS || 'side:4.8,1.3,0.6,0,0.9,0,40').split(';').filter(Boolean).map(s => { const [n, v] = s.split(':'); return { n, v: v.split(',').map(Number) }; });
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) } });
const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
await p.addInitScript(fs.readFileSync('/mnt/project-files/desert-racer/tools/vclock.js', 'utf8'));
await p.addInitScript(([q, tod]) => { localStorage.setItem('safina.q', JSON.stringify(q)); if (tod) localStorage.setItem('safina.tod', JSON.stringify(tod)); }, [Q, process.env.TOD || 'midday']);
p.setDefaultTimeout(600000);
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
const tech = await p.evaluate(() => window.__game?.tech);
await p.evaluate((sim) => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(sim, 1 / 60); }, SIM);
if (process.env.EVAL) await p.evaluate(process.env.EVAL);
await p.evaluate(() => { for (const id of ['hud', 'touch']) document.getElementById(id)?.classList.add('hide'); });
const shots = [];
for (const s of SHOTS) {
  await p.evaluate(([v, car]) => {
    const g = window.__game, c = car === 'player' ? g.player : g.cars[+car], r = c.model.root, cam = g.camera, V = cam.position.constructor;
    g.G.paused = true; r.updateMatrixWorld();
    let pos, look;
    if (v.length === 5) { // backlit / front-lit shot: [distance, height, look height, fov, +1 toward the sun | -1 away]
      const sd = g.W.sunDir, h = new V(sd.x, 0, sd.z).normalize().multiplyScalar(v[0] * v[4]), c0 = r.localToWorld(new V(0, 0, 0));
      pos = c0.clone().add(h); pos.y = c0.y + v[1]; look = c0.clone(); look.y += v[2]; v[6] = v[3];
    } else { pos = r.localToWorld(new V(v[0], v[1], v[2])); look = r.localToWorld(new V(v[3], v[4], v[5])); }
    g.G.dbgCam = { pos: [pos.x, pos.y, pos.z], look: [look.x, look.y, look.z], fov: v[6] || 45 };
    cam.position.copy(pos); cam.up.set(0, 1, 0); cam.lookAt(look); cam.fov = v[6] || 45; cam.near = 0.05; cam.updateProjectionMatrix();
    for (const k of g.cars) k.model.cockpit.visible = false;
  }, [s.v, process.env.CAR || 'player']);
  // render three frames and read the WebGL canvas in the same task (no compositor wait, no HUD)
  const url = await p.evaluate(() => { for (let k = 0; k < 3; k++) window.__vt.step(1000 / 30); return document.getElementById('gl').toDataURL('image/png'); });
  const f = `${OUT}/${TAG}_${Q}_${s.n}.png`; fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); shots.push(f);
  // TOGGLE=id,id: the same frame again with each technique switched off (look-dev switch, no reload)
  for (const id of (process.env.TOGGLE || '').split(',').filter(Boolean)) {
    const u2 = await p.evaluate((id) => { const g = window.__game; g.W.ctToggle?.(id, false); for (let k = 0; k < 2; k++) window.__vt.step(1000 / 30);
      const u = document.getElementById('gl').toDataURL('image/png'); g.W.ctToggle?.(id, true); return u; }, id);
    const f2 = `${OUT}/${TAG}_${Q}_${s.n}_no-${id}.png`; fs.writeFileSync(f2, Buffer.from(u2.split(',')[1], 'base64')); shots.push(f2);
  }
}
const info = await p.evaluate(() => { const r = window.__game.renderer; r.info.autoReset = false; r.info.reset(); window.__vt.step(1000 / 30); return { calls: r.info.render.calls, tris: r.info.render.triangles }; });
const extra = process.env.REPORT ? await p.evaluate(process.env.REPORT) : undefined;
console.log(JSON.stringify({ Q, PARAMS, tech, ...info, shots, extra, errs: errs.slice(0, 12) }));
await b.close();
