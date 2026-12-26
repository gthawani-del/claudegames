// Technique 26: localised heat haze at the exhausts and engines (group C_trucks).
// The post shader's existing full-screen, depth-weighted shimmer stays as it is. This adds small local shimmers:
// every frame (post.pre, after the scene render) two hot spots per truck are projected to the screen:
//   exhaust: just behind the tailpipe (the Saqr's twin pipes are one spot between them), trailing back with speed
//   engine:  above the hood, or above the Saqr's open V8 in the bed, drifting back and up with speed
// Strength rises with speed (from about 1 to 8 m/s) and, for the exhaust, with throttle; spots fade out from 40 to 80 m
// away and behind the camera. Up to 8 spots go to the post shader as uniforms (uv centre, radius, strength; depth).
// The post uv hook offsets uv inside each screen-space ellipse (1.4 x taller than wide, radius = world radius / depth,
// so it scales with distance), with a ripple pattern that runs upward. Pixels nearer than the hot spot are not
// distorted, so the truck's own body in front of its engine heat stays sharp.
// Cost: up to 8 ellipse tests per pixel in the final pass (ALU only, no fetches). Default: PC high on, Phone off.
// Switch: ?fx=exhaust_haze / ?nofx=exhaust_haze. Options: ?eh_k=<strength> (default 1), ?eh_debug=1 (tints the ellipses).
import { register } from './index.js';
import { lookdev } from './rim_light.js';
const q = new URLSearchParams(location.search);
const N = 8, K0 = +(q.get('eh_k') || 1), DEBUG = q.get('eh_debug') === '1';
const S = { ctx: null, k: K0 };
const U = { uEH_P: { value: null }, uEH_Q: { value: null } };

// hot spots in each truck's body frame (x left, y up from the ground, z forward, metres): [x, y, z, radius]
function spots(spec, glb) {
  const suv = spec.type === 'suv', front = suv ? 2.42 : 2.62, rear = front;
  const exh = glb && spec.id === 'saqr' ? [0, 0.68, -rear - 0.32, 0.42] : (glb ? [-0.5, 0.5, -rear - 0.2, 0.32] : [-0.55, 0.52, -rear - 0.2, 0.32]);
  const eng = spec.id === 'saqr' && glb ? [0, 1.78, -1.85, 0.55] : [0, 1.42, front - 0.85, 0.6];
  return { exh, eng };
}

export default register({
  id: 'exhaust_haze', tech: 26, label: 'Localised heat haze at exhausts', defaults: { low: false, high: true },
  post: {
    uniforms: U,
    decl: `uniform vec4 uEH_P[${N}]; uniform vec4 uEH_Q[${N}];` + (DEBUG ? '\nfloat eh_dbgv;' : ''),
    uv: /* glsl */`
      float eh_asp = uRes.x / uRes.y; vec2 eh_o = vec2(0.0); float eh_dbg = 0.0;
      for (int i = 0; i < ${N}; i++) {
        vec4 P = uEH_P[i];
        if (P.w <= 0.0) continue;
        vec2 dv = (vUv - P.xy) * vec2(eh_asp, 1.0) / (P.z * vec2(1.0, 1.4));
        float r2 = dot(dv, dv);
        if (r2 >= 1.0 || z < uEH_Q[i].x - 0.5) continue;
        float fall = 1.0 - r2; fall *= fall;
        float t = uTime;
        vec2 w = vec2(sin(dv.y * 11.0 - t * 17.0 + dv.x * 3.0) * 0.6 + sin(dv.y * 23.0 - t * 29.0 + dv.x * 7.0) * 0.4,
                      cos(dv.x * 13.0 - t * 11.0 + dv.y * 5.0) * 0.5);
        eh_o += w * min(P.z * 0.05, 0.006) * P.w * fall;
        eh_dbg += fall * P.w;
      }
      uv += eh_o;
      ${DEBUG ? 'eh_dbgv = eh_dbg;' : ''}`,
    color: DEBUG ? 'col = mix(col, vec3(4.0, 0.2, 0.2), clamp(eh_dbgv, 0.0, 1.0) * 0.5);' : '',
    pre(post) { if (S.ctx) update(S.ctx, post); },
  },
  init(ctx) {
    const { THREE } = ctx;
    S.ctx = ctx;
    U.uEH_P.value = Array.from({ length: N }, () => new THREE.Vector4());
    U.uEH_Q.value = Array.from({ length: N }, () => new THREE.Vector4());
    S.v = new THREE.Vector3(); S.list = [];
    S.trucks = ctx.cars.map(c => ({ car: c, ...spots(c.spec, ctx.W.glbTrucks) }));
    ctx.W.exhaustHaze = { spots: 0 };
    lookdev(ctx, 'exhaust_haze', on => { S.k = on ? K0 : 0; });
  },
});
function update(ctx, post) {
  const cam = post.camera, v = S.v, list = S.list; list.length = 0;
  const tanH = Math.tan((cam.fov * Math.PI / 180) / 2);
  for (const t of S.trucks) {
    const c = t.car, sp = c.speed || 0, b = c.model.body;
    if (!c.model.root.visible) continue;
    const move = Math.min(1, Math.max(0, (sp - 1) / 7));
    if (move <= 0) continue;
    const thr = Math.max(0, Math.min(1, c.input?.throttle ?? 0));
    for (const [p, k, back, up] of [[t.exh, (0.45 + 0.55 * thr) * move, 0.6 + sp * 0.025, 0.1], [t.eng, 0.75 * move, Math.min(1.2, sp * 0.03), 0.15 + Math.min(0.3, sp * 0.008)]]) {
      v.set(p[0], p[1] + up, p[2] - back).applyMatrix4(b.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
      const z = -v.z; if (z < 0.4) continue;
      const fade = 1 - Math.min(1, Math.max(0, (z - 40) / 40)); if (fade <= 0) continue;
      v.applyMatrix4(cam.projectionMatrix);
      const x = v.x * 0.5 + 0.5, y = v.y * 0.5 + 0.5, r = p[3] / (z * tanH) * 0.5;
      if (x < -r * 2 || x > 1 + r * 2 || y < -r * 2 || y > 1 + r * 2) continue;
      list.push([x, y, r, k * fade * S.k, z]);
    }
  }
  list.sort((a, b) => a[4] - b[4]);
  for (let i = 0; i < N; i++) {
    const e = list[i];
    if (e) { U.uEH_P.value[i].set(e[0], e[1], e[2], e[3]); U.uEH_Q.value[i].set(e[4], 0, 0, 0); } else U.uEH_P.value[i].w = 0;
  }
  ctx.W.exhaustHaze.spots = Math.min(N, list.length);
}
