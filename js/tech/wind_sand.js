// Technique 32: Wind-driven sand (group D_groundfx).
// Thin sand streamers that blow downwind (the dunes' own wind: windward faces rise toward +(0.94, 0.34), the slip faces
// drop on that side) from dune crests and across the dry beach, within about 45 m of a point 22 m ahead of the camera.
// A fixed pool of particles (PC high 400, Phone 140), each drawn as one thin camera-facing ribbon stretched along its
// velocity (one instanced draw call, 2 triangles each), with soft ends and faint lengthwise filaments.
// Spawns are deterministic (seeded PRNG, rejection sampling against an emission weight from the baked curvature, the
// height and the beach band): crests emit low plumes that lift a little and keep their height as the ground drops away
// on the slip face, so the sand visibly leaves the crest; on the beach and the flats, streamers skim 5 to 25 cm above
// the sand (3 to 15 cm). Plumes rise less than a metre, so nothing veils the view at eye height. Nothing spawns on wet sand or in the swash. Gusts vary the wind speed slowly. No dust storm: each ribbon is
// at most 26 % opaque at its densest filament, none within 5 m of the eye, and they thin out from 35 m (gone by 60 m).
// Lit with the dust particles' sun colour (fx.uniforms.uLight), with the scene fog (and the height_fog chunk, if on).
// Default: both tiers (one draw call; Phone gets 140 ribbons). Switch: ?fx=wind_sand / ?nofx=wind_sand.
// Options: ?ws_n=400 ?ws_wind=7 (m/s) ?ws_alpha=1 (opacity scale).
import { register } from './index.js';
import { mulberry32, swashLevel, TERRAIN } from '../world.js';

const Q = new URLSearchParams(location.search);
const qn = (k, d) => { const v = parseFloat(Q.get(k)); return isFinite(v) && v > 0 ? v : d; };
const WX = 0.94 / Math.hypot(0.94, 0.34), WZ = 0.34 / Math.hypot(0.94, 0.34);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const VS = /* glsl */`
#include <fog_pars_vertex>
attribute vec2 corner; attribute vec3 iPos; attribute vec3 iDir; attribute vec4 iP;
varying vec2 vC; varying float vA; varying float vSeed;
void main(){
  vec3 d = normalize(iDir + vec3(0.0, 1e-4, 0.0));
  vec3 toCam = normalize(cameraPosition - iPos);
  vec3 side = cross(d, toCam);
  side = length(side) > 1e-3 ? normalize(side) : vec3(0.0, 1.0, 0.0);
  vec3 wp = iPos + d * (corner.x * iP.z * 0.5) + side * (corner.y * iP.y * 0.5);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float dist = length(cameraPosition - iPos);
  vA = iP.w * smoothstep(5.0, 12.0, dist) * (1.0 - smoothstep(35.0, 60.0, dist));   // none close to the eye: no haze over the view
  vC = corner; vSeed = iP.x;
  #include <fog_vertex>
}`;
const FS = /* glsl */`
#include <fog_pars_fragment>
uniform vec3 uWS_light; uniform float uWS_t;
varying vec2 vC; varying float vA; varying float vSeed;
void main(){
  float al = vC.x, ac = vC.y;
  float a = 1.0 - al * al; a *= a;                       // soft head and tail
  a *= 1.0 - ac * ac;                                    // soft sides
  a *= 0.55 + 0.45 * sin(ac * 8.0 + vSeed * 40.0 + al * 1.7 - uWS_t * 0.8);   // lengthwise filaments
  a *= 0.6 + 0.4 * smoothstep(-1.0, 0.7, al);            // denser toward the leading edge
  a *= vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(0.74, 0.58, 0.40) * uWS_light, a);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export default register({
  id: 'wind_sand', tech: 32, label: 'Wind-driven sand', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, tier, W } = ctx;
    const N = Math.round(qn('ws_n', tier.high ? 400 : 140));
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('corner', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); // unused, keeps three.js happy
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const ia = (k, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * s), s).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    const A = { iPos: ia('iPos', 3), iDir: ia('iDir', 3), iP: ia('iP', 4) };
    g.instanceCount = N;
    const light = ctx.fx && ctx.fx.uniforms && ctx.fx.uniforms.uLight ? ctx.fx.uniforms.uLight : { value: new THREE.Color(1, 1, 1) };
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    });
    mat.uniforms.uWS_light = light; mat.uniforms.uWS_t = ctx.shared.uTime;
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.name = 'wind_sand';
    ctx.scene.add(mesh);
    const P = { x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N), vx: new Float32Array(N), vy: new Float32Array(N), vz: new Float32Array(N),
      age: new Float32Array(N), life: new Float32Array(N), w0: new Float32Array(N), w1: new Float32Array(N), len: new Float32Array(N), a: new Float32Array(N),
      h0: new Float32Array(N), kind: new Uint8Array(N), seed: new Float32Array(N), ph: new Float32Array(N) };
    this.S = { N, A, P, mesh, rnd: mulberry32(3232), first: true, wind: qn('ws_wind', 7), alpha: qn('ws_alpha', 1), stats: { alive: 0, spawns: 0, rejects: 0, plumes: 0 } };
    W.windSand = { stats: this.S.stats, count: N };
  },
  // emission weight: crests (baked curvature, high ground), dry beach band, a little everywhere dry
  weight(ctx, x, z, y) {
    if (y < 0.38) return [0, 0];
    const hf = ctx.hf, V = hf.V, HALF = TERRAIN.HALF, CELL = TERRAIN.CELL;
    let crest = 0;
    const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    if (hf.C && fx >= 0 && fz >= 0 && fx < V - 1 && fz < V - 1) {
      const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * V + i, C = hf.C;
      const c = (C[k] * (1 - u) + C[k + 1] * u) * (1 - v) + (C[k + V] * (1 - u) + C[k + V + 1] * u) * v;
      crest = sstep(0.06, 0.3, -c) * sstep(2, 7, y);
    }
    const beach = sstep(0.4, 0.8, y) * (1 - sstep(1.8, 3.2, y));
    const flat = 0.1 * sstep(0.8, 1.5, y);
    // only sharp, high crests send up plumes; elsewhere a crest gives ground streamers
    return [Math.max(crest, beach * 0.8, flat), crest > 0.5 && crest > beach * 0.8 ? 1 : 0];
  },
  spawn(ctx, i, fx, fz, R, now, randomAge) {
    const S = this.S, P = S.P, rnd = S.rnd, ground = ctx.ground;
    for (let tries = 0; tries < 8; tries++) {
      const a = rnd() * Math.PI * 2, r = R * Math.sqrt(rnd());
      const x = fx + Math.cos(a) * r, z = fz + Math.sin(a) * r;
      if (Math.abs(x) > TERRAIN.HALF - 2 || Math.abs(z) > TERRAIN.HALF - 2) continue;
      const y = ground.height(x, z);
      const [w, plume] = this.weight(ctx, x, z, y);
      if (y < swashLevel(x, now) + 0.25 || rnd() > w) { S.stats.rejects++; continue; }
      const sp = S.wind * (0.8 + 0.4 * rnd());
      P.kind[i] = plume; P.seed[i] = rnd(); P.ph[i] = rnd() * 6.283;
      P.x[i] = x; P.z[i] = z;
      if (plume) {
        P.h0[i] = 0.08; P.y[i] = y + 0.1; P.vy[i] = 0.2 + 0.25 * rnd();
        P.life[i] = 2.5 + 2.0 * rnd(); P.w0[i] = 0.3; P.w1[i] = 0.55 + 0.3 * rnd(); P.len[i] = 3.0 + 2.5 * rnd(); P.a[i] = 0.18;
        S.stats.plumes++;
      } else {
        P.h0[i] = 0.03 + 0.12 * rnd(); P.y[i] = y + P.h0[i]; P.vy[i] = 0;
        P.life[i] = 1.4 + 1.8 * rnd(); P.w0[i] = 0.14 + 0.12 * rnd(); P.w1[i] = P.w0[i] * 1.5; P.len[i] = 2.5 + 3.0 * rnd(); P.a[i] = 0.26;
      }
      P.vx[i] = WX * sp; P.vz[i] = WZ * sp;
      P.age[i] = randomAge ? rnd() * P.life[i] : 0;
      S.stats.spawns++;
      return true;
    }
    P.life[i] = 0; P.age[i] = 1; // try again next frame
    return false;
  },
  frame(ctx, dt) {
    const S = this.S; if (!S) return;
    const cam = ctx.camera, P = S.P, N = S.N, now = ctx.G.t, ground = ctx.ground;
    cam.getWorldDirection(this._d || (this._d = new ctx.THREE.Vector3()));
    const dl = Math.hypot(this._d.x, this._d.z) || 1;
    const R = 45, fx = cam.position.x + this._d.x / dl * 22, fz = cam.position.z + this._d.z / dl * 22;
    const gust = 1 + 0.22 * Math.sin(now * 0.37) + 0.12 * Math.sin(now * 1.31 + 1.7);
    const iPos = S.A.iPos.array, iDir = S.A.iDir.array, iP = S.A.iP.array;
    let alive = 0;
    for (let i = 0; i < N; i++) {
      let dead = P.age[i] >= P.life[i];
      if (!dead) { const ex = P.x[i] - fx, ez = P.z[i] - fz; if (ex * ex + ez * ez > (R * 1.6) ** 2) dead = true; }
      if (dead && !this.spawn(ctx, i, fx, fz, R, now, S.first)) { iP[i * 4 + 3] = 0; continue; }
      P.age[i] += dt;
      const t = Math.min(1, P.age[i] / P.life[i]);
      const wob = 0.25 * Math.sin(now * 2.1 + P.ph[i]);
      const vx = P.vx[i] * gust - WZ * wob, vz = P.vz[i] * gust + WX * wob;
      P.x[i] += vx * dt; P.z[i] += vz * dt;
      const gy = ground.height(P.x[i], P.z[i]);
      if (P.kind[i]) { // plume: lifts, settles slowly, keeps its height where the slip face drops away
        P.vy[i] -= 0.25 * dt; P.y[i] = Math.max(P.y[i] + P.vy[i] * dt, gy + 0.08);
      } else {         // streamer: skims the sand, floats a moment over a drop
        P.y[i] = Math.max(P.y[i] - 0.9 * dt, gy + P.h0[i]);
      }
      const w = P.w0[i] + (P.w1[i] - P.w0[i]) * t;
      const fade = Math.sin(Math.PI * t);
      iPos[i * 3] = P.x[i]; iPos[i * 3 + 1] = P.y[i] + w * 0.35; iPos[i * 3 + 2] = P.z[i];
      iDir[i * 3] = vx; iDir[i * 3 + 1] = P.kind[i] ? P.vy[i] : 0; iDir[i * 3 + 2] = vz;
      iP[i * 4] = P.seed[i]; iP[i * 4 + 1] = w; iP[i * 4 + 2] = P.len[i] * (0.8 + 0.25 * gust); iP[i * 4 + 3] = P.a[i] * fade * S.alpha;
      alive++;
    }
    S.first = false; S.stats.alive = alive;
    S.A.iPos.needsUpdate = true; S.A.iDir.needsUpdate = true; S.A.iP.needsUpdate = true;
  },
});
