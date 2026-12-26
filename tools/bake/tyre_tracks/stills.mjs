// Look-dev stills for group D_groundfx (tyre_tracks, sand_deform, wind_sand). Not a benchmark.
// Usage: Q=low|high PARAMS="fxall=0&fx=tyre_tracks" TAG=tt SIM=24 CAMS=behind,low,side,top node tools/bake/tyre_tracks/stills.mjs
//   Starts a race on autopilot, simulates SIM seconds, then places debug cameras relative to the player truck
//   (in its own frame: x right, z forward) or at fixed world points (WCAM="x,y,z,lx,ly,lz,fov;..."), saves stills to OUT
//   and prints errors, draw calls, triangles, the player position and the D_groundfx stats on the world state.
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import sparticuz from '/tmp/tools/node_modules/@sparticuz/chromium/build/index.js';
import fs from 'fs';
const Q = process.env.Q || 'high', PARAMS = process.env.PARAMS || '', TAG = process.env.TAG || 'd', SIM = +(process.env.SIM || 24);
const OUT = process.env.OUT || '/tmp/fxcheck/D'; fs.mkdirSync(OUT, { recursive: true });
const CAMS = (process.env.CAMS || 'behind,low,side').split(',').filter(Boolean);
// relative cameras: [right, up, forward] offsets of the eye and of the look point in the truck's frame, fov
const REL = {
  behind: [[1.2, 1.3, -9], [0, 0, 2], 55],      // low chase, looking past the truck at the sand behind and around it
  low: [[2.5, 0.7, -5], [0.4, -0.2, -18], 50],  // knee height, looking back along the ruts
  side: [[5.5, 1.1, -3], [-1, 0, -7], 50],      // from the side, rut walls and the patch edge
  top: [[0, 9, -12], [0, 0, -10], 55],          // high, looking down at the track behind
  ahead: [[0, 2.2, -4], [0, 0.5, 25], 60],      // like the chase camera, the sand ahead
  rut: [[0.4, 0.45, -3.6], [0.8, 0.0, -9], 45],  // just behind the truck, low, back along its own right rut (sand_deform's full-depth zone)
  cross: [[3.0, 0.3, -5], [-1.0, 0.02, -5.5], 28], // grazing, across both ruts 5 m behind the truck: rut cross-section
};
const args = [...sparticuz.args.filter(a => !a.startsWith('--single-process')), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: await sparticuz.executablePath(), args, headless: true });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) } });
const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
await p.addInitScript(fs.readFileSync('/mnt/project-files/desert-racer/tools/vclock.js', 'utf8'));
await p.addInitScript(q => localStorage.setItem('safina.q', JSON.stringify(q)), Q);
if (process.env.TOD) await p.addInitScript(t => localStorage.setItem('safina.tod', JSON.stringify(t)), process.env.TOD);
await p.goto(`http://localhost:8768/index.html?${PARAMS}&t=${Date.now()}`);
for (let i = 0; i < 150; i++) { await p.waitForTimeout(1000); if (await p.evaluate(() => document.getElementById('load')?.className === 'hide')) break; }
const tech = await p.evaluate(() => window.__game?.tech);
// TIME=1 (real clock via performance.mark; vclock fakes performance.now): wrap the frame() of the D_groundfx modules with a timer (CPU ms per simulation step; shared CPU, indicative only)
if (process.env.TIME === '1') await p.evaluate(async () => {
  const m = await import('/js/tech/index.js'); window.__dT = {};
  for (const mod of m.allTech()) if (['tyre_tracks', 'sand_deform', 'wind_sand'].includes(mod.id) && mod.frame) {
    const f = mod.frame, id = mod.id, T = window.__dT[id] = { n: 0, ms: 0, max: 0 };
    mod.frame = function (...a) { const t0 = performance.mark('d0').startTime; const r = f.apply(this, a); const d = performance.mark('d1').startTime - t0; performance.clearMarks(); T.n++; T.ms += d; T.max = Math.max(T.max, d); if (d > 50) T.slow = (T.slow || 0) + 1; return r; };
  }
  // and the two halves of tyre_tracks: CPU stamping and the texture upload (the upload can wait for the renderer)
  const g = window.__game, f = g.W.__ttField, st = g.W.__ttStamper;
  const wrap = (o, k, id) => { if (!o) return; const fn = o[k].bind(o), T = window.__dT[id] = { n: 0, ms: 0, max: 0 };
    o[k] = (...a) => { const t0 = performance.mark('d0').startTime; const r = fn(...a); const d = performance.mark('d1').startTime - t0; performance.clearMarks(); T.n++; T.ms += d; T.max = Math.max(T.max, d); if (d > 50) T.slow = (T.slow || 0) + 1; return r; }; };
  wrap(f, 'flush', 'tt.flush'); wrap(st, 'update', 'tt.stamp');
});
await p.evaluate((sim) => { const g = window.__game; window.__vt.enable(); g.G.auto = true; g.startRace(); g.sim(sim, 1 / 60); document.getElementById('hud')?.classList.add('hide'); if (window.__dT) window.__dTsim = JSON.parse(JSON.stringify(window.__dT)); }, SIM);
// freeze the race so every camera sees the same moment
const pose = await p.evaluate((clr) => { const g = window.__game, c = g.player; g.G.paused = true;
  // CLEARFX=1: remove the dust and spray puffs (look-dev only) so the sand itself can be judged
  if (clr) { g.TX.fx.clear(); g.TX.fx.update(0); } return { x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: c.yaw }; }, process.env.CLEARFX === '1');
const shots = [];
const place = async (pos, look, fov) => {
  // paused: the loop only draws, so the camera stays where it is put
  await p.evaluate(([pos, look, fov]) => { const cam = window.__game.camera; cam.position.set(...pos); cam.up.set(0, 1, 0); cam.lookAt(...look); cam.fov = fov; cam.near = 0.1; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); }, [pos, look, fov]);
  for (let k = 0; k < 3; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
};
for (const name of CAMS) {
  const r = REL[name]; if (!r) continue;
  const s = Math.sin(pose.yaw), c = Math.cos(pose.yaw);
  // truck frame: forward = (sin yaw, cos yaw), right = (cos yaw, -sin yaw)
  const W = ([rx, ry, rz]) => [pose.x + c * rx + s * rz, pose.y + ry, pose.z - s * rx + c * rz];
  await place(W(r[0]), W(r[1]), r[2]);
  const f = `${OUT}/${TAG}_${Q}_${name}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 90, timeout: 180000 }); shots.push(f);
  // SDAB=1: the same view with sand_deform switched off in the same page (exact A/B for seams at the patch edge)
  if (process.env.SDAB === '1' && await p.evaluate(() => { const s = window.__game.W.sandDeform; if (!s) return false; s.set(false); return true; })) {
    for (let q = 0; q < 3; q++) await p.evaluate(() => window.__vt.step(1000 / 30));
    const f2 = `${OUT}/${TAG}_${Q}_${name}_sdoff.jpg`; await p.screenshot({ path: f2, type: 'jpeg', quality: 90, timeout: 180000 }); shots.push(f2);
    await p.evaluate(() => window.__game.W.sandDeform.set(true));
  }
}
for (const [i, w] of (process.env.WCAM || '').split(';').filter(Boolean).entries()) {
  const v = w.split(',').map(Number);
  await place([v[0], v[1], v[2]], [v[3], v[4], v[5]], v[6] || 50);
  const f = `${OUT}/${TAG}_${Q}_w${i}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 90, timeout: 180000 }); shots.push(f);
}
// RUTCAM=1: find the deepest rut in the tyre-track field within 10 m of the player (needs tyre_tracks on), then shoot it
// grazing from +x and from +z, 3.5 m away at 0.35 m height, so the rut cross-section shows
if (process.env.RUTCAM === '1') {
  const rc = await p.evaluate(() => {
    const g = window.__game, f = g.W.__ttField, c = g.player.pos; if (!f) return null;
    let best = 0, bx = 0, bz = 0;
    for (let dz = -14; dz <= 14; dz += 0.3) for (let dx = -14; dx <= 14; dx += 0.3) {
      const x = c.x + dx, z = c.z + dz, v = f.sample(x, z);
      if (g.cars.some(k => (k.pos.x - x) ** 2 + (k.pos.z - z) ** 2 < 6.5 * 6.5)) continue;   // keep trucks out of the shot
      if (v > best + 1e-3 || (v > best - 1e-3 && dx * dx + dz * dz < (bx - c.x) ** 2 + (bz - c.z) ** 2)) { best = Math.max(best, v); bx = x; bz = z; }
    }
    const eye = [[3.5, 0.6], [0.6, 3.5]].map(([ox, oz]) => Math.max(g.ground.height(bx + ox, bz + oz), g.ground.height(bx, bz)) + 0.35);
    return { p: [bx, g.ground.height(bx, bz), bz], v: best, eye };
  });
  console.log(JSON.stringify({ rutcam: rc }));
  if (rc) for (const [k, [ox, oz]] of [[0, [3.5, 0.6]], [1, [0.6, 3.5]]]) {
    const [x, y, z] = rc.p;
    await place([x + ox, rc.eye[k], z + oz], [x - ox * 0.6, y - 0.02, z - oz * 0.6], 30);
    const f = `${OUT}/${TAG}_${Q}_rut${k}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 90, timeout: 180000 }); shots.push(f);
    // same view with sand_deform switched off in the same page (exact A/B), if it is running
    if (await p.evaluate(() => { const s = window.__game.W.sandDeform; if (!s) return false; s.set(false); return true; })) {
      for (let q = 0; q < 3; q++) await p.evaluate(() => window.__vt.step(1000 / 30));
      const f2 = `${OUT}/${TAG}_${Q}_rut${k}_sdoff.jpg`; await p.screenshot({ path: f2, type: 'jpeg', quality: 90, timeout: 180000 }); shots.push(f2);
      await p.evaluate(() => window.__game.W.sandDeform.set(true));
    }
  }
}
// CREST=1: find the sharpest high dune crest within 120 m of the player, park a debug camera 28 m upwind of it
// (wind blows toward +(0.94, 0.34)), let the race run CREST_SIM seconds so wind_sand spawns around that camera, then shoot
if (process.env.CREST === '1') {
  const cr = await p.evaluate((sec) => {
    const g = window.__game, hf = g.TX.hf, V = hf.V, C = hf.C, c = g.player.pos, CELL = 1500 / 440;
    let best = 0, bx = 0, bz = 0;
    for (let dz = -120; dz <= 120; dz += 3) for (let dx = -120; dx <= 120; dx += 3) {
      const x = c.x + dx, z = c.z + dz, i = Math.round((x + 750) / CELL), j = Math.round((z + 750) / CELL);
      if (i < 0 || j < 0 || i >= V || j >= V) continue;
      const y = g.ground.height(x, z), v = -C[j * V + i] * Math.min(1, Math.max(0, (y - 2) / 5));
      if (v > best) { best = v; bx = x; bz = z; }
    }
    const wx = 0.94 / Math.hypot(0.94, 0.34), wz = 0.34 / Math.hypot(0.94, 0.34), by = g.ground.height(bx, bz);
    // side-on to the wind, 30 m from the crest, a little below it, so streamers cross the view with sky behind them
    const ex = bx + wz * 30 - wx * 4, ez = bz - wx * 30 - wz * 4, ey = Math.max(g.ground.height(ex, ez) + 1.6, by - 2.0);
    g.G.dbgCam = { pos: [ex, ey, ez], look: [bx + wx * 5, by + 0.5, bz + wz * 5], fov: 45 };
    g.G.paused = false; g.sim(sec, 1 / 60); g.G.paused = true;
    return { crest: [bx, by, bz].map(v => +v.toFixed(1)), score: +best.toFixed(2), eye: [ex, ey, ez].map(v => +v.toFixed(1)) };
  }, +(process.env.CREST_SIM || 6));
  for (let k = 0; k < 3; k++) await p.evaluate(() => window.__vt.step(1000 / 30));
  const f = `${OUT}/${TAG}_${Q}_crest.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 90, timeout: 180000 }); shots.push(f);
  console.log(JSON.stringify(cr));
}
const info = await p.evaluate(() => {
  const g = window.__game, r = g.renderer; r.info.autoReset = false; r.info.reset(); window.__vt.step(1000 / 30);
  const W = g.W, F = W.__ttField; let nz = 0, nzw = 0;
  if (F) { for (let s = 0; s < F.nSlots; s++) if (F.slotTile[s] >= 0) { const sx = (s % F.atlasTX) * 64, sy = Math.floor(s / F.atlasTX) * 64; let c = 0; for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) if (F.data[(sy + j) * F.AW + sx + i] > 8) c++; nz += c; if (F.slotH[s]) nzw += c; } }
  return { ttTexels: F ? { pressed: nz, pressedInWetTiles: nzw } : undefined, calls: r.info.render.calls, tris: r.info.render.triangles, tt: W.tyreTracks && W.tyreTracks.stats, sd: W.sandDeform && W.sandDeform.stats, ws: W.windSand && W.windSand.stats, timingSim: window.__dTsim && Object.fromEntries(Object.entries(window.__dTsim).map(([k, v]) => [k, { calls: v.n, avgMs: +(v.ms / Math.max(1, v.n)).toFixed(3), maxMs: +v.max.toFixed(2), over50ms: v.slow || 0 }])), timing: window.__dT && Object.fromEntries(Object.entries(window.__dT).map(([k, v]) => [k, { calls: v.n, avgMs: +(v.ms / Math.max(1, v.n)).toFixed(3), maxMs: +v.max.toFixed(2), over50ms: v.slow || 0 }])) };
});
console.log(JSON.stringify({ Q, PARAMS, tech, pose: Object.fromEntries(Object.entries(pose).map(([k, v]) => [k, +v.toFixed(2)])), ...info, shots, errs: errs.slice(0, 12) }));
await b.close();
