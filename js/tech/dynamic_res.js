// Technique 38: Dynamic resolution scaling (group E_perf).
// A controller measures the real time between frames (performance.now, every frame) and scales the render
// resolution through the renderer's pixel ratio, between a floor and 1.0 of the tier's own pixel ratio, to hold a
// target frame time. ctx.resize() is called after each change, so the post buffers, cascaded shadow frustums and
// every module that sizes its targets from post.rt follow.
// - Smoothing: exponential average of the frame time with a 250 ms time constant (so it reacts within a frame or two
//   at 1 FPS and within ~8 frames at 30 FPS).
// - Down: when the average is more than 8 % over the target, the scale jumps toward the estimate
//   scale * sqrt(target / average) (pixels scale with the square), at most 25 % per step, at most every 250 ms.
// - Up: only after the average has stayed under 80 % of the target for 1.5 s, one 0.05 step at a time. Each drop
//   that follows a raise doubles the wait (up to 12 s), so it settles instead of oscillating; the wait resets after
//   10 s without a drop. Between 80 % and 108 % nothing changes (the dead band).
// - Steps are quantised to 0.05, so the render targets are reallocated only when the scale really moves.
// - If something else changes the pixel ratio (main.js applyTier, the auto quality check), that becomes the new base.
// Floor 0.5 (a quarter of the pixels): below that the flags, gantry lettering and thin poles break up even at 720p,
// and the cost that does not scale with pixels (vertex work, shadows, game logic) dominates anyway.
// Options: ?drs_floor=0.5  ?drs_fps=30 (target)  ?drs_fixed=0.6 (pin the scale, for benchmarks and stills).
// ctx.W.drs = { scale, base, ratio, emaMs, targetMs, floor, changes } for benchmarking.
import { register } from './index.js';

const q = new URLSearchParams(location.search);
const num = (k, d) => { const v = parseFloat(q.get(k)); return isFinite(v) ? v : d; };
const S = {};
const STEP = 0.05;

export default register({
  id: 'dynamic_res', tech: 38, label: 'Dynamic resolution scaling', defaults: { low: true, high: true },
  init(ctx) {
    const floor = Math.min(1, Math.max(0.25, num('drs_floor', 0.5)));
    const fixed = q.has('drs_fixed') ? Math.min(1, Math.max(0.1, num('drs_fixed', 1))) : null;
    Object.assign(S, {
      floor, fixed, targetMs: 1000 / Math.max(5, num('drs_fps', 30)), scale: fixed ?? 1, base: null, applied: null,
      ema: null, last: 0, lastChange: -1e9, goodSince: null, wait: 1500, lastDrop: -1e9, raisedAt: -1e9, changes: 0,
    });
    ctx.W.drs = { scale: S.scale, base: null, ratio: null, emaMs: null, targetMs: S.targetMs, floor, changes: 0, fixed };
  },
  frame(ctx) {
    if (!S.targetMs) return;
    const r = ctx.renderer, now = performance.now();
    const pr = r.getPixelRatio();
    if (S.applied === null || Math.abs(pr - S.applied) > 1e-6) { S.base = pr; S.applied = null; } // first frame or external change
    const ft = now - S.last; S.last = now;
    let want = S.scale;
    if (S.fixed !== null) want = S.fixed;
    else if (ft > 0 && ft < 20000) { // longer gaps are a stalled or hidden tab
      const a = 1 - Math.exp(-ft / 250);
      S.ema = S.ema === null ? ft : S.ema + (ft - S.ema) * a;
      const T = S.targetMs, e = S.ema;
      if (now - S.lastDrop > 10000) S.wait = 1500;
      if (e > T * 1.08) {
        S.goodSince = null;
        if (S.scale > S.floor && now - S.lastChange > 250) {
          const est = S.scale * Math.sqrt(T / e);
          want = Math.max(S.floor, Math.max(S.scale * 0.75, Math.floor(est / STEP) * STEP));
          if (want >= S.scale) want = Math.max(S.floor, S.scale - STEP);
          if (now - S.raisedAt < 4000) S.wait = Math.min(12000, S.wait * 2); // the last raise did not hold
          S.lastDrop = now;
        }
      } else if (e < T * 0.8) {
        if (S.goodSince === null) S.goodSince = now;
        if (S.scale < 1 && now - S.goodSince > S.wait && now - S.lastChange > 500) { want = Math.min(1, S.scale + STEP); S.raisedAt = now; S.goodSince = now; }
      } else S.goodSince = null;
    }
    want = Math.round(want * 100) / 100;
    if (want !== S.scale || S.applied === null) {
      if (want !== S.scale) { S.changes++; S.lastChange = now; }
      S.scale = want;
      S.applied = S.base * S.scale;
      r.setPixelRatio(S.applied);
      S.applied = r.getPixelRatio();
      ctx.resize();
    }
    const W = ctx.W.drs;
    W.scale = S.scale; W.base = S.base; W.ratio = S.applied; W.emaMs = S.ema === null ? null : +S.ema.toFixed(1); W.changes = S.changes;
  },
});
