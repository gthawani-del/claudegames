// Technique 31: per-truck dirt accumulation (group C_trucks).
// Before: one shared uniform (shared.uDust) rose with race time and dusted every code-built truck equally; the GLB trucks
// only had the mud line painted into their atlas. Now each truck keeps its own state, driven by what it does:
//   D  dust (0..1): grows with distance driven on the ground, scaled by speed and surface (soft sand 1, wet sand 0.5,
//      packed 0.3, water 0), plus a burst on each landing after more than 0.35 s in the air. The dust line climbs the
//      body from the sills (0.35 m) to the belt line (1.35 m) as D grows, heaviest below 0.75 m, broken into patches by
//      noise (at most ~70 % cover); upward faces (hood, roof, rails) collect a light settled layer once D > 0.3.
//   M  mud (0..1): dust picked up on wet sand; darker, caked.
//   C, Hc  washed band: wading (car.depth) washes everything below the splash height Hc clean (C -> 1) and removes part
//      of the dust; new dust then re-coats the band (C decays with dust gain).
//   W, Hw  wetness: below the splash height the body is darker and glossier; it dries in about 28 s standing, 14 s at
//      25 m/s. Driving on wet sand wets the sills a little.
// Everything resets at race start (G.mode -> 'countdown') and stays clean in the menu. The shader works in each truck's
// body frame (ground at y = 0) on body, cage, racks and wheels; the shared GLB wheel materials get their truck's values
// per draw (onBeforeRender). On the code-built paint the old uDust term is set to 0 for that material.
// Look-dev: ?td_set=D,M,C,Hc,W,Hw forces every truck; window.__game.W.truckDirt holds the live state and set(i, {...}).
// Switch: ?fx=truck_dirt / ?nofx=truck_dirt.
import { register } from './index.js';
import { chainPatch, after, before, truckParts, lookdev } from './rim_light.js';
const q = new URLSearchParams(location.search);
const FORCE = q.get('td_set') ? q.get('td_set').split(',').map(Number) : null;

const VERT_DECL = 'uniform mat4 uTD_Inv; uniform float uTD_Mode; varying vec3 td_lp;';
const VERT = /* glsl */`
  { vec4 td_w = modelMatrix * vec4(transformed, 1.0);
    td_lp = uTD_Mode > 0.5 ? transformed * length(modelMatrix[0].xyz) + vec3(0.0, 0.45, 0.0) : (uTD_Inv * td_w).xyz; }`;
const DECL = /* glsl */`
  uniform vec4 uTD_A, uTD_B; uniform float uTD_Oct, uTD_Mode; varying vec3 td_lp;
  float td_h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float td_n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(td_h(i), td_h(i + vec3(1,0,0)), f.x), mix(td_h(i + vec3(0,1,0)), td_h(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(td_h(i + vec3(0,0,1)), td_h(i + vec3(1,0,1)), f.x), mix(td_h(i + vec3(0,1,1)), td_h(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const FRAG = /* glsl */`
  float td_amt = 0.0;
  {
    float td_D = uTD_A.x, td_M = uTD_A.y, td_C = uTD_A.z, td_Hc = uTD_A.w, td_W = uTD_B.x, td_Hw = uTD_B.y;
    vec3 td_p = td_lp;
    float td_n = td_n3(td_p * 2.3 + 0.7);
    if (uTD_Oct > 1.5) td_n = td_n * 0.6 + td_n3(td_p * 7.9 + 2.1) * 0.4;
    float td_y = td_p.y + (td_n - 0.5) * 0.4;
    float td_line = 0.35 + 1.0 * td_D;                        // the dust line climbs from the sills toward the belt line
    float td_cov = smoothstep(td_line + 0.18, td_line - 0.3, td_y);
    float td_heavy = smoothstep(0.75, 0.3, td_p.y);           // sills, arches and wheels take the most
    vec3 td_nw = inverseTransformDirection(normal, viewMatrix);
    float td_top = smoothstep(0.6, 0.95, td_nw.y) * smoothstep(0.3, 1.0, td_D) * 0.35;
    float td_patch = smoothstep(0.2, 0.75, td_n + td_heavy * 0.25);
    td_amt = max(td_cov * (0.2 + 0.45 * td_D + 0.2 * td_heavy * td_D), td_top) * td_patch;
    td_amt *= smoothstep(0.0, 0.08, td_D + td_M) * mix(1.0, 0.65, uTD_Mode);   // wheels: lighter, the tread stays dark
    float td_wash = td_C * smoothstep(td_Hc + 0.04, td_Hc - 0.08, td_p.y + (td_n - 0.5) * 0.1);
    td_amt = clamp(td_amt * (1.0 - td_wash), 0.0, 1.0);
    float td_wet = td_W * smoothstep(td_Hw + 0.05, td_Hw - 0.07, td_p.y + (td_n - 0.5) * 0.08);
    vec3 td_col = mix(vec3(0.56, 0.44, 0.30), mix(vec3(0.42, 0.32, 0.21), vec3(0.22, 0.155, 0.09), td_W), clamp(td_M + td_wet * 0.75, 0.0, 1.0));
    float td_r0 = roughnessFactor;
    diffuseColor.rgb = mix(diffuseColor.rgb, td_col, td_amt * 0.85);
    roughnessFactor = mix(roughnessFactor, 0.93, td_amt);
    metalnessFactor = mix(metalnessFactor, 0.0, td_amt * 0.9);
    // wet: rough surfaces and dust darken, everything gets glossier
    float td_wr = td_wet * max(smoothstep(0.25, 0.7, td_r0), td_amt);
    diffuseColor.rgb *= mix(1.0, 0.82, td_wet) * mix(1.0, 0.7, td_wr);   // the baked mud band in the GLB atlas darkens too
    roughnessFactor = mix(roughnessFactor, max(0.07, roughnessFactor * 0.35), td_wet);
  }`;
const CLEAR = /* glsl */`
  #ifdef USE_CLEARCOAT
    material.clearcoat *= 1.0 - td_amt * 0.9;
  #endif`;

const RATE = { soft: 1.0, wet: 0.5, packed: 0.3, water: 0 };
const fresh = () => ({ D: 0.04, M: 0, C: 0, Hc: 0, W: 0, Hw: 0, air: 0 });

export default register({
  id: 'truck_dirt', tech: 31, label: 'Per-truck dirt accumulation', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, tier, cars } = ctx;
    const S = this.S = {
      st: cars.map(fresh), inv: cars.map(() => new THREE.Matrix4()),
      A: cars.map(() => new THREE.Vector4()), B: cars.map(() => new THREE.Vector4()), mode: null,
    };
    const oct = tier.high ? 2 : 1;
    let n = 0;
    for (const e of truckParts(ctx)) {
      if (!['glbBody', 'wheel', 'paint', 'part'].includes(e.kind)) continue;
      const m = e.m, perTruck = e.cars.size === 1 && e.kind !== 'wheel', ci = [...e.cars][0];
      const u = perTruck
        ? { uTD_Inv: { value: S.inv[ci] }, uTD_Mode: { value: 0 }, uTD_A: { value: S.A[ci] }, uTD_B: { value: S.B[ci] }, uTD_Oct: { value: oct } }
        : { uTD_Inv: { value: new THREE.Matrix4() }, uTD_Mode: { value: 1 }, uTD_A: { value: new THREE.Vector4() }, uTD_B: { value: new THREE.Vector4() }, uTD_Oct: { value: oct } };
      chainPatch(THREE, m, 'truck_dirt', (sh) => {
        Object.assign(sh.uniforms, u);
        if (e.kind === 'paint' && sh.uniforms.uDust) sh.uniforms.uDust = { value: 0 }; // the old shared dust term, off for this material
        sh.vertexShader = after(sh.vertexShader, '#include <common>', VERT_DECL, 'truck_dirt');
        sh.vertexShader = after(sh.vertexShader, '#include <project_vertex>', VERT, 'truck_dirt');
        sh.fragmentShader = after(sh.fragmentShader, '#include <common>', DECL, 'truck_dirt');
        sh.fragmentShader = before(sh.fragmentShader, '#include <lights_physical_fragment>', FRAG, 'truck_dirt');
        sh.fragmentShader = after(sh.fragmentShader, '#include <lights_physical_fragment>', CLEAR, 'truck_dirt');
      });
      if (!perTruck) for (const { mesh, car } of e.meshes) {   // shared material: write this truck's values before each draw
        const prev = mesh.onBeforeRender;
        mesh.onBeforeRender = function (r, sc, cam, geo, mat, grp) {
          prev.call(this, r, sc, cam, geo, mat, grp);
          if (mat !== m) return;
          u.uTD_A.value.copy(S.A[car]); u.uTD_B.value.copy(S.B[car]); mat.uniformsNeedUpdate = true;
        };
      }
      n++;
    }
    const self = this;
    ctx.W.truckDirt = { state: S.st, materials: n, set(i, o) { Object.assign(S.st[i], o); self.push(ctx); } };
    lookdev(ctx, 'truck_dirt', on => { this.off = !on; this.push(ctx); });
    this.push(ctx);
  },
  push(ctx) {
    const S = this.S;
    ctx.cars.forEach((car, i) => {
      const s = S.st[i];
      if (FORCE) [s.D, s.M, s.C, s.Hc, s.W, s.Hw] = FORCE;
      if (this.off) { S.A[i].set(0, 0, 0, 0); S.B[i].set(0, 0, 0, 0); } else { S.A[i].set(s.D, s.M, s.C, s.Hc); S.B[i].set(s.W, s.Hw, 0, 0); }
      const b = car.model.body; b.updateWorldMatrix(true, false); S.inv[i].copy(b.matrixWorld).invert();
    });
  },
  frame(ctx, dt) {
    const S = this.S; if (!S) return;
    const mode = ctx.G.mode;
    if (mode === 'menu' || (mode === 'countdown' && S.mode !== 'countdown')) S.st.forEach((s, i) => { S.st[i] = fresh(); });
    ctx.W.truckDirt.state = S.st;
    S.mode = mode;
    if (mode !== 'menu') ctx.cars.forEach((c, i) => this.step(S.st[i], c, dt));
    this.push(ctx);
  },
  step(s, c, dt) {
    const v = c.speed || 0, depth = c.depth || 0, key = c.surfaceKey;
    const lift = Math.min(1.3, 0.3 + depth * 1.2 + v * 0.022);   // splash height on the body (m)
    let gain = 0;
    if (c.grounded > 0) {
      if (s.air > 0.35 && depth < 0.03) { const p = Math.min(1, s.air / 1.5); s.D += (1 - s.D) * 0.15 * p; }
      s.air = 0;
      gain = (RATE[key] ?? 0.3) * Math.min(1.6, v / 25) * dt / 35;
      s.D += (1 - s.D) * gain;
      if (key === 'wet') { s.M += (1 - s.M) * gain * 1.6; if (v > 3) { if (s.W < 0.05) s.Hw = 0.55; s.W = Math.max(s.W, 0.35); s.Hw = Math.max(s.Hw, 0.55); } }
      s.C *= 1 - Math.min(1, gain * 6);
    } else s.air += dt;
    if (depth > 0.03) {
      const line = 0.35 + 1.0 * s.D, frac = Math.min(1, Math.max(0, (lift - 0.2) / Math.max(0.2, line - 0.2)));
      const k = dt * 0.6 * frac * (0.3 + v / 20);
      s.D -= s.D * Math.min(1, k); s.M -= s.M * Math.min(1, k * 1.5);
      s.Hc = s.C < 0.05 ? lift : Math.max(s.Hc, lift);
      s.C += (1 - s.C) * Math.min(1, dt * 3 * (0.3 + v / 15));
      s.Hw = s.W < 0.05 ? lift : Math.max(s.Hw, lift);
      s.W += (1 - s.W) * Math.min(1, dt * 4);
    } else {
      s.W = Math.max(0, s.W - dt * (1 + v / 25) / 28);
      if (s.W === 0) s.Hw = 0;
    }
  },
});
