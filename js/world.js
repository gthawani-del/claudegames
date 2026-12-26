// WORLD: seeded noise, dune heightfield, track spline, sky, sea, props.
// Everything is generated in code from a fixed seed, so the course is the same every load.
import * as THREE from 'three';
import { mergeGeometries } from '../lib/BufferGeometryUtils.js';

// ---------- RNG and noise ----------
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSimplex(seed) {
  const rnd = mulberry32(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  const perm = new Uint8Array(512), pm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm[i] = perm[i] % 12; }
  const g = [1,1,-1,1,1,-1,-1,-1,1,0,-1,0,1,0,-1,0,0,1,0,-1,0,1,0,-1];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  return function (xin, yin) {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t), y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n = 0, tt, gi;
    tt = 0.5 - x0 * x0 - y0 * y0; if (tt > 0) { gi = pm[ii + perm[jj]] * 2; tt *= tt; n += tt * tt * (g[gi] * x0 + g[gi + 1] * y0); }
    tt = 0.5 - x1 * x1 - y1 * y1; if (tt > 0) { gi = pm[ii + i1 + perm[jj + j1]] * 2; tt *= tt; n += tt * tt * (g[gi] * x1 + g[gi + 1] * y1); }
    tt = 0.5 - x2 * x2 - y2 * y2; if (tt > 0) { gi = pm[ii + 1 + perm[jj + 1]] * 2; tt *= tt; n += tt * tt * (g[gi] * x2 + g[gi + 1] * y2); }
    return 70 * n;
  };
}
const N1 = makeSimplex(1201), N2 = makeSimplex(7741), N3 = makeSimplex(3303);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- Natural terrain ----------
export const SEA_LEVEL = 0;
export const shoreZ = x => -300 + 35 * Math.sin(x * 0.006 + 1) + 18 * Math.sin(x * 0.017 + 0.4);

export function naturalHeight(x, z) {
  const d = z - shoreZ(x);
  const base = clamp(d * 0.035, -9, 2.2);
  const ripple = 0.12 * N3(x * 0.045, z * 0.045) * sstep(-25, 15, d);
  if (d < 25) return base + ripple;
  const m = sstep(25, 240, d);
  const wx = x + 70 * N1(x * 0.0028, z * 0.0028), wz = z + 70 * N1(x * 0.0028 + 7.3, z * 0.0028 + 3.1);
  const u = (wx * 0.94 + wz * 0.34) / 88 + 0.9 * N2(wx * 0.0036 + 11, wz * 0.0036);
  const f = u - Math.floor(u);
  // windward slope rises gently, the slip face drops steeply
  const prof = f < 0.78 ? Math.pow(f / 0.78, 1.5) : Math.pow(1 - (f - 0.78) / 0.22, 0.75);
  const amp = 0.55 + 0.45 * N2(wx * 0.0024 + 3, wz * 0.0024 + 9);
  const big = 0.5 + 0.5 * N1(x * 0.0017 + 20, z * 0.0017 - 5);
  const dune = prof * 15 * amp + big * 14 + 2.5 * N3(x * 0.012, z * 0.012) + 0.8 * N3(x * 0.04, z * 0.04);
  return base + ripple + m * dune;
}

// ---------- Track ----------
export const TRACK_SAMPLE = 1; // metres between centreline samples
function buildTrackPoints() {
  const beach = [[-470, 9], [-330, 4], [-170, -2.5], [-20, 1], [130, 6], [235, 18]];
  const pts = beach.map(([x, o]) => new THREE.Vector3(x, 0, shoreZ(x) + o));
  const inland = [
    [330, -200], [380, -110], [350, -10], [255, 60], [270, 165], [190, 265], [60, 250],
    [-20, 150], [-130, 120], [-250, 200], [-390, 215], [-470, 110], [-520, -20], [-610, -150], [-600, shoreZ(-600) + 40]
  ];
  for (const [x, z] of inland) pts.push(new THREE.Vector3(x, 0, z));
  return pts;
}

export function buildTrack() {
  const ctrl = buildTrackPoints();
  const curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal', 0.5);
  const length = curve.getLength();
  const n = Math.floor(length / TRACK_SAMPLE);
  const pts = curve.getSpacedPoints(n); pts.pop();
  const N = pts.length;
  const x = new Float32Array(N), z = new Float32Array(N), tx = new Float32Array(N), tz = new Float32Array(N);
  const h = new Float32Array(N), half = new Float32Array(N), curv = new Float32Array(N), beachy = new Float32Array(N);
  for (let i = 0; i < N; i++) { x[i] = pts[i].x; z[i] = pts[i].z; }
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    let dx = x[b] - x[a], dz = z[b] - z[a]; const l = Math.hypot(dx, dz); tx[i] = dx / l; tz[i] = dz / l;
  }
  for (let i = 0; i < N; i++) {
    const a = (i - 6 + N) % N, b = (i + 6) % N;
    const ang = Math.atan2(tz[b], tx[b]) - Math.atan2(tz[a], tx[a]);
    curv[i] = Math.atan2(Math.sin(ang), Math.cos(ang)) / 12; // rad per metre, signed
    const d = z[i] - shoreZ(x[i]);
    beachy[i] = 1 - sstep(30, 90, d);
    half[i] = 10 + 4 * beachy[i];
    h[i] = naturalHeight(x[i], z[i]);
  }
  // smooth the natural profile along the track (two box passes), keep the beach as it is
  const smooth = (arr, r) => {
    const out = new Float32Array(N); let acc = 0;
    for (let k = -r; k <= r; k++) acc += arr[(k + N) % N];
    for (let i = 0; i < N; i++) { out[i] = acc / (2 * r + 1); acc += arr[(i + r + 1) % N] - arr[(i - r + N) % N]; }
    return out;
  };
  let hs = smooth(smooth(h, 32), 16);
  for (let i = 0; i < N; i++) hs[i] = hs[i] * (1 - beachy[i]) + h[i] * beachy[i];
  // limit the grade so every climb is drivable
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < N * 2; i++) { const k = i % N, p = (i - 1) % N; hs[k] = clamp(hs[k], hs[p] - 0.2, hs[p] + 0.2); }
    for (let i = N * 2; i > 0; i--) { const k = i % N, p = (i + 1) % N; hs[k] = clamp(hs[k], hs[p] - 0.2, hs[p] + 0.2); }
  }
  // jumps: pick straight inland stretches, at least 320 m apart
  const jumps = [];
  const cands = [];
  for (let i = 0; i < N; i += 10) {
    if (beachy[i] > 0.01) continue;
    let mx = 0; for (let k = -40; k < 90; k += 2) mx = Math.max(mx, Math.abs(curv[(i + k + N) % N]));
    cands.push([mx, i]);
  }
  cands.sort((a, b) => a[0] - b[0]);
  for (const [, i] of cands) {
    if (jumps.length >= 3) break;
    if (jumps.every(j => Math.min(Math.abs(j - i), N - Math.abs(j - i)) > 320)) jumps.push(i);
  }
  jumps.sort((a, b) => a - b);
  for (const j of jumps) {
    for (let k = -18; k <= 46; k++) {
      const i = (j + k + N) % N; let add = 0;
      if (k <= 0) { const t = (k + 18) / 18; add = 2.4 * Math.sin(t * Math.PI / 2) ** 1.6; }
      else if (k <= 3) add = 2.4 * (1 - k / 3) - 0.5 * (k / 3);
      else add = -0.5 * (1 - (k - 3) / 43);
      hs[i] += add;
    }
  }
  return { N, length: N * TRACK_SAMPLE, x, z, tx, tz, h: hs, half, curv, beachy, jumps, ctrl };
}

// ---------- Heightfield ----------
export const TERRAIN = { SIZE: 1500, N: 440 };
// Offline erosion (tools/erosion/erode.py): a baked height change on the same 441 x 441 vertex grid,
// added to the noise dunes outside the track corridor. null = erosion off (the baseline terrain).
let EROSION = null;
export function setErosion(e) { EROSION = e; }
TERRAIN.HALF = TERRAIN.SIZE / 2; TERRAIN.CELL = TERRAIN.SIZE / TERRAIN.N;

export function buildHeightfield(track) {
  const { N, HALF, CELL } = TERRAIN, V = N + 1;
  const H = new Float32Array(V * V), W = new Float32Array(V * V), U = new Float32Array(V * V);
  // spatial hash of track samples
  const HC = 32, hashN = Math.ceil(TERRAIN.SIZE / HC) + 2, hash = new Map();
  for (let i = 0; i < track.N; i += 2) {
    const cx = Math.floor((track.x[i] + HALF) / HC), cz = Math.floor((track.z[i] + HALF) / HC);
    const key = cz * hashN + cx; let a = hash.get(key); if (!a) hash.set(key, a = []); a.push(i);
  }
  const BLEND = 24;
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const x = -HALF + i * CELL, z = -HALF + j * CELL, k = j * V + i;
    let h = naturalHeight(x, z);
    if (EROSION && EROSION.V === V) h += EROSION.D[k];
    const cx = Math.floor((x + HALF) / HC), cz = Math.floor((z + HALF) / HC);
    let best = 1e9, bi = -1;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const a = hash.get((cz + dz) * hashN + cx + dx); if (!a) continue;
      for (const s of a) { const d = (track.x[s] - x) ** 2 + (track.z[s] - z) ** 2; if (d < best) { best = d; bi = s; } }
    }
    if (bi >= 0) {
      // refine with the neighbouring samples
      let bs = bi, bd = best;
      for (let o = -2; o <= 2; o++) { const s = (bi + o + track.N) % track.N; const d = (track.x[s] - x) ** 2 + (track.z[s] - z) ** 2; if (d < bd) { bd = d; bs = s; } }
      const dist = Math.sqrt(bd), half = track.half[bs];
      const lat = (x - track.x[bs]) * -track.tz[bs] + (z - track.z[bs]) * track.tx[bs];
      if (dist < half + BLEND) {
        const w = 1 - sstep(half * 0.85, half + BLEND, dist);
        const crown = -0.0009 * lat * lat * (1 - track.beachy[bs]);
        h = h * (1 - w) + (track.h[bs] + crown) * w;
        W[k] = 1 - sstep(half * 0.8, half + 3, dist);
        U[k] = lat;
      }
    }
    H[k] = h;
  }
  return { H, W, U, V };
}

// triangle-exact height lookup that matches the rendered mesh
export function makeGround(hf) {
  const { N, HALF, CELL } = TERRAIN, V = hf.V, H = hf.H, Wt = hf.W;
  function height(x, z) {
    const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    if (fx < 0 || fz < 0 || fx >= N || fz >= N) return naturalHeight(x, z) - 2;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * V + i;
    const a = H[k], b = H[k + 1], c = H[k + V], d = H[k + V + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  function trackWeight(x, z) {
    const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL;
    if (fx < 0 || fz < 0 || fx >= N || fz >= N) return 0;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * V + i;
    return (Wt[k] * (1 - u) + Wt[k + 1] * u) * (1 - v) + (Wt[k + V] * (1 - u) + Wt[k + V + 1] * u) * v;
  }
  return { height, trackWeight };
}

// ---------- Sun shadow bake (soft dune self-shadowing, per vertex) ----------
export function bakeShadow(posArr, sunDir, heightFn, out) {
  const L = Math.hypot(sunDir.x, sunDir.z) || 1, lx = sunDir.x / L, lz = sunDir.z / L, tanE = sunDir.y / L;
  const n = posArr.length / 3;
  for (let i = 0; i < n; i++) {
    const x = posArr[i * 3], y = posArr[i * 3 + 1] + 0.25, z = posArr[i * 3 + 2];
    let occ = 0, t = 2;
    while (t < 420) {
      const ry = y + t * tanE;
      if (ry > 60) break;
      const hs = heightFn(x + lx * t, z + lz * t);
      const o = (hs - ry) / (0.05 * t + 0.6);
      if (o > occ) { occ = o; if (occ >= 1) break; }
      t *= 1.08; t += 0.5;
    }
    out[i] = Math.min(1, occ);
  }
}

// ---------- Shared GLSL: sky colour ----------
export const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunCol; uniform vec3 uGroundCol;
vec3 skyColor(vec3 d){
  float y = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(y,0.0,1.0), 0.55));
  col = mix(col, uGroundCol, smoothstep(0.0,-0.15,y));
  float s = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(s, 8.0)*0.18 + pow(s, 64.0)*0.35);
  col += uSunCol * smoothstep(0.99965, 0.99985, s) * 14.0;
  return col;
}`;

export const SUN_PRESETS = {
  midday: { elev: 42, azim: 215, sun: [1.0, 0.95, 0.88], sunI: 3.0, zenith: [0.05, 0.17, 0.52], horizon: [0.40, 0.53, 0.70], ground: [0.38, 0.28, 0.17], fog: [0.50, 0.58, 0.68], exposure: 0.9, env: 0.6 },
  golden: { elev: 11, azim: 245, sun: [1.0, 0.62, 0.32], sunI: 3.0, zenith: [0.04, 0.09, 0.26], horizon: [0.86, 0.45, 0.2], ground: [0.33, 0.21, 0.12], fog: [0.72, 0.44, 0.27], exposure: 1.0, env: 0.7 },
};
export function sunVector(p) {
  const e = THREE.MathUtils.degToRad(p.elev), a = THREE.MathUtils.degToRad(p.azim);
  return new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)).normalize();
}

export function makeSkyUniforms() {
  return {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
    uSunCol: { value: new THREE.Color() }, uGroundCol: { value: new THREE.Color() }, uTime: { value: 0 },
  };
}

export function makeSky(skyU) {
  const mat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: SKY_GLSL + `
      uniform float uTime; varying vec3 vDir;
      float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x), mix(hsh(i+vec2(0,1)),hsh(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = skyColor(d);
        if (d.y > 0.01) {
          vec2 uv = d.xz / (d.y + 0.08) * 1.6 + vec2(uTime*0.004, 0.0);
          float c = smoothstep(0.55, 0.85, fbm(uv));
          float fade = smoothstep(0.01, 0.25, d.y);
          vec3 cc = mix(vec3(1.0), uSunCol, 0.25) * (0.85 + 0.25*max(dot(d,uSunDir),0.0));
          col = mix(col, cc, c * 0.75 * fade);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

// ---------- Terrain material ----------
export const SWASH_GLSL = /* glsl */`
float swashLevel(float x, float t){ return 0.06 + 0.07*sin(t*0.8 + x*0.013) + 0.03*sin(t*1.9 + x*0.041); }`;
export const swashLevel = (x, t) => 0.06 + 0.07 * Math.sin(t * 0.8 + x * 0.013) + 0.03 * Math.sin(t * 1.9 + x * 0.041);

export function makeTerrainMaterial(shared, tex, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0 });
  if (opts.pom) mat.defines = { USE_POM: '' };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime; sh.uniforms.uSand = { value: tex.sand };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aShade; attribute float aTrack; attribute float aLat; attribute float aCurv;
        varying vec3 vWp; varying float vShade; varying float vTrack; varying float vLat; varying float vCurv;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWp = (modelMatrix * vec4(position,1.0)).xyz; vShade = aShade; vTrack = aTrack; vLat = aLat; vCurv = aCurv;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWp; varying float vShade; varying float vTrack; varying float vLat; varying float vCurv;
        uniform float uTime; uniform sampler2D uSand;
        float th(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float tn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(th(i),th(i+vec2(1,0)),f.x), mix(th(i+vec2(0,1)),th(i+vec2(1,1)),f.x), f.y); }
        ` + SWASH_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 tp = vWp.xz;
        vec2 wdir = vec2(0.94, 0.34), wper = vec2(-0.34, 0.94);
        vec2 rf = vec2(dot(tp, wdir), dot(tp, wper));
        vec2 rfp = rf*0.3;
      #ifdef USE_POM
        {
          // parallax occlusion: march the view ray through the ripple height so close sand has real depth
          float distP = length(vWp - cameraPosition);
          if (distP < 32.0) {
            vec3 Vw = normalize(cameraPosition - vWp);
            vec2 Vt = vec2(dot(Vw.xz, wdir), dot(Vw.xz, wper)) / max(Vw.y, 0.12);
            float scale = 0.05 * 0.3 * (1.0 - smoothstep(20.0, 32.0, distP)) * (1.0 - vTrack*0.6);
            vec2 duv = -Vt * scale / 14.0;
            float layer = 1.0; vec2 uvp = rfp; float hcur = textureLod(uSand, uvp, 0.0).b;
            for (int i = 0; i < 14; i++) { if (layer <= hcur) break; layer -= 1.0/14.0; uvp += duv; hcur = textureLod(uSand, uvp, 0.0).b; }
            rfp = uvp;
          }
        }
      #endif
        vec4 rip = texture2D(uSand, rfp);
        vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix);
        float slope = 1.0 - wn.y;
        float m = texture2D(uSand, tp*0.0045).a*0.6 + texture2D(uSand, tp*0.019 + 0.37).a*0.4;
        vec3 sand = mix(vec3(0.61,0.38,0.155), vec3(0.78,0.54,0.28), smoothstep(0.1, 0.9, m));
        sand = mix(sand, sand*vec3(1.05,0.86,0.66), smoothstep(0.12, 0.45, slope)*0.55);
        float crest = clamp(-vCurv, 0.0, 1.0), hollow = clamp(vCurv, 0.0, 1.0);
        sand = mix(sand, vec3(0.84,0.64,0.38), crest*0.45);
        sand *= mix(vec3(1.0), vec3(0.97,0.84,0.7), hollow*0.6);
        float ripK = (1.0 - vTrack*0.8) * smoothstep(0.3, 1.0, vWp.y);
        // wind ripples: warped bands with a gentle windward face and a steep lee face
        float rWarp = texture2D(uSand, tp*0.011).a*7.0 + texture2D(uSand, tp*0.037 + 0.21).a*2.0;
        float rPh = rf.x*2.3 + rWarp;
        float rS = sin(rPh) + 0.35*sin(2.0*rPh);
        float rG = cos(rPh) + 0.7*cos(2.0*rPh);
        sand *= (0.95 + 0.1*rip.b) * mix(1.0, 0.93 + 0.07*rS, ripK);
        float lvl = swashLevel(vWp.x, uTime);
        float damp = smoothstep(0.95, 0.18, vWp.y);
        float soaked = smoothstep(lvl + 0.2, lvl + 0.02, vWp.y);
        sand = mix(sand, vec3(0.37,0.255,0.14), damp*0.55);
        sand = mix(sand, vec3(0.21,0.145,0.085), soaked*0.65);
        float lane = smoothstep(0.6,0.1, abs(abs(vLat)-1.9)) * vTrack;
        float groove = lane * (0.6 + 0.4*tn(vec2(vLat*3.0, vWp.x*0.08+vWp.z*0.08)));
        sand = mix(sand, sand*vec3(0.86,0.82,0.78), vTrack*0.55);
        sand *= 1.0 - groove*0.15;
        diffuseColor.rgb = sand;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.62, damp*0.6);
        roughnessFactor = mix(roughnessFactor, 0.22, soaked);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float dist = length(vWp - cameraPosition);
          float k = (1.0 - vTrack*0.7) * smoothstep(0.05, 0.6, vWp.y - lvl);
          vec2 s1 = rip.rg*2.0 - 1.0;
          float nearF = 1.0 - smoothstep(20.0, 70.0, dist), midF = 1.0 - smoothstep(110.0, 380.0, dist);
          vec2 sl = s1*0.45*nearF + vec2(-rG*0.17, 0.0)*midF;
          vec2 g = (wdir*sl.x + wper*sl.y) * k;
          normal = normalize(normal + mat3(viewMatrix) * vec3(g.x, 0.0, g.y));
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= (1.0 - vShade*0.82) * (1.0 - hollow*0.15);
        reflectedLight.directSpecular *= (1.0 - vShade);
        reflectedLight.indirectDiffuse *= 1.0 - hollow*0.5;`);
  };
  return mat;
}

export function buildTerrainMesh(hf, track, mat, stride = 1) {
  const { N, HALF, CELL } = TERRAIN, V = N + 1;
  const n = Math.floor(N / stride), v = n + 1;
  const pos = new Float32Array(v * v * 3), W = new Float32Array(v * v), U = new Float32Array(v * v), C = new Float32Array(v * v);
  for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) {
    const si = Math.min(N, i * stride), sj = Math.min(N, j * stride), k = sj * V + si, o = j * v + i;
    pos[o * 3] = -HALF + si * CELL; pos[o * 3 + 1] = hf.H[k]; pos[o * 3 + 2] = -HALF + sj * CELL;
    W[o] = hf.W[k]; U[o] = hf.U[k]; C[o] = hf.C ? hf.C[k] : 0;
  }
  const idx = new Uint32Array(n * n * 6); let p = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * v + i, b = a + 1, c = a + v, d = c + 1;
    idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.setAttribute('aShade', new THREE.BufferAttribute(new Float32Array(v * v), 1));
  g.setAttribute('aTrack', new THREE.BufferAttribute(W, 1));
  g.setAttribute('aLat', new THREE.BufferAttribute(U, 1));
  g.setAttribute('aCurv', new THREE.BufferAttribute(C, 1));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true;
  return m;
}

export function buildOuterTerrain(mat) {
  const S = 7000, n = 120;
  const g = new THREE.PlaneGeometry(S, S, n, n); g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position.array;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], z = pos[i + 2];
    const inside = Math.abs(x) < TERRAIN.HALF - 5 && Math.abs(z) < TERRAIN.HALF - 5;
    pos[i + 1] = naturalHeight(x, z) - (inside ? 6 : 2);
  }
  const cnt = pos.length / 3;
  g.setAttribute('aShade', new THREE.BufferAttribute(new Float32Array(cnt), 1));
  g.setAttribute('aTrack', new THREE.BufferAttribute(new Float32Array(cnt), 1));
  g.setAttribute('aLat', new THREE.BufferAttribute(new Float32Array(cnt), 1));
  g.setAttribute('aCurv', new THREE.BufferAttribute(new Float32Array(cnt), 1));
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

// ---------- Sea ----------
export function makeSea(skyU, shared, tex, ripples = null) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]);
  Object.assign(uniforms, ripples ? ripples.uniforms : { tRipple: { value: null }, uRipple: { value: new THREE.Vector4() } });
  Object.assign(uniforms, skyU, { uTime: shared.uTime, uWater: { value: tex.water }, uHF: { value: tex.height }, uHFI: { value: new THREE.Vector4(TERRAIN.HALF, TERRAIN.CELL, TERRAIN.N, 0) } });
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, fog: true, depthWrite: false, defines: ripples ? { RIPPLES: 1 } : {},
    vertexShader: `#include <fog_pars_vertex>
      varying vec3 vWp;
      void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWp = wp.xyz;
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: SKY_GLSL + SWASH_GLSL + `
      #include <fog_pars_fragment>
      uniform float uTime; uniform sampler2D uWater; uniform sampler2D uHF; uniform vec4 uHFI; varying vec3 vWp;
      uniform sampler2D tRipple; uniform vec4 uRipple;
      float shoreZ(float x){ return -300.0 + 35.0*sin(x*0.006+1.0) + 18.0*sin(x*0.017+0.4); }
      float groundH(vec2 p){
        vec2 f = (p + uHFI.x) / uHFI.y;
        if (f.x < 0.0 || f.y < 0.0 || f.x >= uHFI.z || f.y >= uHFI.z) return clamp((p.y - shoreZ(p.x))*0.035, -9.0, 2.2) - 2.0;
        ivec2 i = ivec2(floor(f)); vec2 u = fract(f);
        float a = texelFetch(uHF, i, 0).r, b = texelFetch(uHF, i + ivec2(1,0), 0).r;
        float c = texelFetch(uHF, i + ivec2(0,1), 0).r, d = texelFetch(uHF, i + ivec2(1,1), 0).r;
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
      void main(){
        float t = uTime; vec2 p = vWp.xz;
        float lvl = swashLevel(p.x, t);
        float depth = lvl - groundH(p);
        if (depth < 0.0) discard;
        float dist = length(cameraPosition - vWp);
        float det = 1.0 - smoothstep(60.0, 700.0, dist)*0.75;
        vec4 w1 = texture2D(uWater, p*0.045 + vec2(t*0.018, t*0.011));
        vec4 w2 = texture2D(uWater, p*0.11 + vec2(-t*0.026, t*0.019));
        vec2 sw = vec2(cos(p.x*0.21 + t*1.3)*0.05 + cos((p.x+p.y)*0.53 + t*2.1)*0.02,
                       cos(p.y*0.17 - t*1.1)*0.05 + cos((p.x-p.y)*0.61 - t*1.7)*0.02);
        vec2 sl = (w1.rg*2.0 - 1.0)*0.6 + (w2.rg*2.0 - 1.0)*0.4;
        float calm = smoothstep(0.0, 0.6, depth);
        vec3 N = normalize(vec3(sw.x + sl.x*0.32*det*calm, 1.0, sw.y + sl.y*0.32*det*calm));
        float wake = 0.0;
      #ifdef RIPPLES
        {
          vec2 ru = (p - uRipple.xy) / uRipple.z + 0.5;
          if (ru.x > 0.0 && ru.y > 0.0 && ru.x < 1.0 && ru.y < 1.0) {
            float e = 1.0/256.0;
            float hc = texture2D(tRipple, ru).r;
            vec2 rg = vec2(texture2D(tRipple, ru + vec2(e,0.0)).r - texture2D(tRipple, ru - vec2(e,0.0)).r,
                           texture2D(tRipple, ru + vec2(0.0,e)).r - texture2D(tRipple, ru - vec2(0.0,e)).r);
            N = normalize(N + vec3(-rg.x, 0.0, -rg.y) * 4.0);
            wake = smoothstep(0.02, 0.1, abs(hc));
          }
        }
      #endif
        vec3 V = normalize(cameraPosition - vWp);
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        float fres = 0.02 + 0.98*pow(1.0 - max(dot(N,V), 0.0), 5.0);
        vec3 body = mix(vec3(0.08,0.66,0.58), vec3(0.015,0.38,0.46), smoothstep(0.25, 2.2, depth));
        body = mix(body, vec3(0.004,0.08,0.19), smoothstep(2.0, 8.0, depth));
        body *= 0.45 + 0.7*max(dot(N, uSunDir), 0.0);
        float cau = smoothstep(0.32, 0.72, w1.a*w2.a*1.6);
        body += uSunCol * cau * 0.2 * (1.0 - smoothstep(0.15, 1.8, depth));
        vec3 col = mix(body, skyColor(R)*vec3(0.85,0.95,1.08), fres*0.55);
        float sr = max(dot(R, uSunDir), 0.0);
        col += uSunCol * (pow(sr, 700.0)*14.0 + pow(sr, 90.0)*0.35) * det;
        float d = p.y - shoreZ(p.x);
        float band = sin(d*0.33 + t*1.25 + w1.a*1.6);
        float breakers = smoothstep(0.8, 0.97, band) * smoothstep(4.0, 0.7, depth) * smoothstep(0.25, 0.62, w2.a + 0.2*band);
        float edge = smoothstep(0.09, 0.0, depth - 0.03*w1.a);
        float lace = smoothstep(0.22, 0.0, depth) * smoothstep(0.55, 0.78, w2.a);
        float foam = clamp(breakers + edge*0.9 + lace*0.6 + wake*0.45, 0.0, 1.0);
        col = mix(col, vec3(0.92), foam*0.88);
        float alpha = clamp(smoothstep(0.0, 0.7, depth)*0.88 + 0.1 + foam*0.7 + fres*0.25, 0.0, 0.97);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const g = new THREE.PlaneGeometry(7000, 7000, 1, 1); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, mat); m.position.y = 0.17; m.renderOrder = 2;
  return m;
}

// ---------- Canvas helpers ----------
export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; return t;
}

function flagTexture(bg, fg, text, sub) {
  return canvasTex(128, 512, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.fillRect(0, h - 60, w, 60);
    g.save(); g.translate(w / 2 + 18, h * 0.43); g.rotate(-Math.PI / 2);
    g.font = '900 64px "Archivo Black", Impact, sans-serif'; g.textAlign = 'center'; g.fillStyle = fg; g.fillText(text, 0, 0);
    g.font = '700 26px sans-serif'; g.fillText(sub, 0, 40); g.restore();
  });
}

// ---------- Props: course flags, tyre barriers, gantry, crowd, tents, camels ----------
export function buildProps(scene, track, ground, tier, rnd) {
  const colliders = [];
  const props = new THREE.Group(); scene.add(props);
  const matPole = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 0.6, roughness: 0.4 });
  // feather flags along the course
  const designs = [
    ['#1d4fa8', '#ffffff', 'SAFINA', 'DUNE RALLY'], ['#c8102e', '#ffffff', 'KHOR', 'RUN 26'],
    ['#f5b400', '#1a1a1a', 'SAFINA', 'DUNE RALLY'], ['#ffffff', '#7a1f3d', 'TIDE', 'BEACH STAGE'],
  ];
  const bannerGeo = (() => {
    const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0, 3.2); s.quadraticCurveTo(0.6, 3.25, 0.9, 2.6); s.lineTo(0.75, 0.2); s.lineTo(0, 0);
    const g = new THREE.ShapeGeometry(s, 8);
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) { uv.setXY(i, pos.getX(i) / 0.9, pos.getY(i) / 3.25); pos.setZ(i, Math.sin(pos.getX(i) * 2.2) * 0.12); }
    g.translate(0.03, 0.4, 0); g.computeVertexNormals(); return g;
  })();
  const poleGeo = new THREE.CylinderGeometry(0.03, 0.04, 3.8, 6); poleGeo.translate(0, 1.9, 0);
  const flagSpots = designs.map(() => []);
  let di = 0;
  for (let s = 30; s < track.N - 10; s += 42) {
    for (const side of [1, -1]) {
      if (track.beachy[s] > 0.5 && side === -1 && (track.z[s] - shoreZ(track.x[s])) < 20) continue; // keep the sea side open
      if ((s / 42 + (side > 0 ? 0 : 1)) % 2 !== 0) continue;
      const off = track.half[s] + 3.5;
      const x = track.x[s] + -track.tz[s] * off * side, z = track.z[s] + track.tx[s] * off * side;
      flagSpots[di++ % designs.length].push([x, ground.height(x, z), z, Math.atan2(track.tx[s], track.tz[s]) + Math.PI / 2 + (rnd() - 0.5) * 0.6]);
    }
  }
  const dummy = new THREE.Object3D();
  const totalFlags = flagSpots.reduce((a, b) => a + b.length, 0);
  const poles = new THREE.InstancedMesh(poleGeo, matPole, totalFlags); let pi = 0;
  designs.forEach((d, k) => {
    const mat = new THREE.MeshStandardMaterial({ map: flagTexture(...d), side: THREE.DoubleSide, roughness: 0.8 });
    const im = new THREE.InstancedMesh(bannerGeo, mat, flagSpots[k].length);
    flagSpots[k].forEach(([x, y, z, r], i) => {
      dummy.position.set(x, y - 0.1, z); dummy.rotation.set(0, r, 0); dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix); poles.setMatrixAt(pi++, dummy.matrix);
      colliders.push({ x, z, r: 0.35, soft: true });
    });
    im.castShadow = tier.high; props.add(im);
  });
  poles.castShadow = tier.high; props.add(poles);

  // tyre barriers: start area (inland side) and outside of the tightest corners
  const tyreGeo = tier.high ? new THREE.TorusGeometry(0.34, 0.15, 6, 12) : new THREE.TorusGeometry(0.34, 0.15, 4, 9); tyreGeo.rotateX(Math.PI / 2);
  const stackGeo = mergeGeometries([0, 1, 2].map(k => tyreGeo.clone().translate(0, 0.15 + k * 0.3, 0)));
  const spots = [];
  const addRow = (s0, s1, side, off) => {
    for (let s = s0; s < s1; s += 1.6) {
      const i = ((Math.round(s) % track.N) + track.N) % track.N, o = track.half[i] + off;
      const x = track.x[i] + -track.tz[i] * o * side, z = track.z[i] + track.tx[i] * o * side;
      spots.push([x, ground.height(x, z), z]);
    }
  };
  addRow(-140, 260, 1, 2.2);
  const corners = [];
  for (let i = 0; i < track.N; i += 5) if (Math.abs(track.curv[i]) > 0.016 && track.beachy[i] < 0.5) corners.push(i);
  let last = -999;
  for (const c of corners) { if (c - last < (tier.high ? 60 : 140)) continue; last = c; addRow(c - 25, c + 25, track.curv[c] > 0 ? -1 : 1, 2.5); }
  const red = new THREE.MeshStandardMaterial({ color: 0xb3121c, roughness: 0.85 });
  const white = new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.85 });
  const imR = new THREE.InstancedMesh(stackGeo, red, Math.ceil(spots.length / 2));
  const imW = new THREE.InstancedMesh(stackGeo, white, Math.ceil(spots.length / 2));
  let nr = 0, nw = 0;
  spots.forEach(([x, y, z], i) => {
    dummy.position.set(x, y - 0.05, z); dummy.rotation.set(0, i * 0.7, 0); dummy.updateMatrix();
    if (i % 2) imW.setMatrixAt(nw++, dummy.matrix); else imR.setMatrixAt(nr++, dummy.matrix);
    colliders.push({ x, z, r: 0.5, soft: false });
  });
  imR.count = nr; imW.count = nw;
  for (const m of [imR, imW]) { m.castShadow = tier.high; m.receiveShadow = true; props.add(m); }

  // start / finish gantry at sample 0
  const g0 = buildGantry(track, ground, matPole); props.add(g0.group); colliders.push(...g0.colliders);

  // crowd and tents behind the start barrier
  const crowd = buildCrowd(track, ground, tier, rnd); props.add(crowd);
  const camels = buildCamels(ground, rnd, track); props.add(camels);
  return { props, colliders };
}

function buildGantry(track, ground, matPole) {
  const group = new THREE.Group(), colliders = [];
  const i = 8, half = track.half[i] + 1.5;
  const cx = track.x[i], cz = track.z[i], ang = Math.atan2(track.tx[i], track.tz[i]);
  const y = ground.height(cx, cz);
  group.position.set(cx, y, cz); group.rotation.y = ang;
  const tower = new THREE.BoxGeometry(0.6, 7.5, 0.6); tower.translate(0, 3.75, 0);
  const truss = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, metalness: 0.7, roughness: 0.35 });
  for (const s of [1, -1]) {
    const t = new THREE.Mesh(tower, truss); t.position.x = s * half; t.castShadow = true; group.add(t);
    const wx = cx + Math.cos(ang) * s * half, wz = cz - Math.sin(ang) * s * half;
    colliders.push({ x: wx, z: wz, r: 0.7, soft: false });
  }
  const tex = canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = '#111'; g.fillRect(0, 0, w, h);
    const sq = 16; for (let yy = 0; yy < h; yy += sq) for (let xx = 0; xx < 160; xx += sq) { g.fillStyle = ((xx + yy) / sq) % 2 ? '#fff' : '#111'; g.fillRect(xx, yy, sq, sq); g.fillRect(w - 160 + xx, yy, sq, sq); }
    g.fillStyle = '#f5b400'; g.font = '900 64px "Archivo Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('SAFINA DUNE RALLY', w / 2, h / 2 - 4);
  });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.6, 1.4, 0.4), [truss, truss, truss, truss, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })]);
  beam.position.y = 7.0; beam.castShadow = true; group.add(beam);
  // checkered line painted on the sand
  const line = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, 1.2), new THREE.MeshStandardMaterial({
    map: canvasTex(256, 16, (g, w, h) => { for (let x = 0; x < w; x += 8) for (let yy = 0; yy < h; yy += 8) { g.fillStyle = ((x + yy) / 8) % 2 ? '#f2f2f2' : '#202020'; g.fillRect(x, yy, 8, 8); } }),
    transparent: true, opacity: 0.85, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  line.rotation.x = -Math.PI / 2; line.position.y = 0.06; group.add(line);
  return { group, colliders };
}

function buildCrowd(track, ground, tier, rnd) {
  const group = new THREE.Group();
  const body = new THREE.CylinderGeometry(0.2, 0.3, 1.45, 7); body.translate(0, 0.72, 0);
  const head = new THREE.SphereGeometry(0.13, 8, 6); head.translate(0, 1.6, 0);
  const cloth = new THREE.CylinderGeometry(0.16, 0.16, 0.06, 7); cloth.translate(0, 1.73, 0);
  const person = mergeGeometries([body, head, cloth]);
  const count = tier.high ? 320 : 130;
  const im = new THREE.InstancedMesh(person, new THREE.MeshStandardMaterial({ roughness: 0.9 }), count);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const palette = ['#f4f1ea', '#f4f1ea', '#f4f1ea', '#ebe6da', '#1f1f22', '#7b5b3a', '#c8102e', '#26457d'];
  for (let k = 0; k < count; k++) {
    const s = Math.floor(-120 + rnd() * 360);
    const i = ((s % track.N) + track.N) % track.N;
    const o = track.half[i] + 4.5 + rnd() * 9;
    const x = track.x[i] - track.tz[i] * o, z = track.z[i] + track.tx[i] * o;
    dummy.position.set(x, ground.height(x, z), z); dummy.rotation.set(0, rnd() * 6.28, 0);
    const sc = 0.9 + rnd() * 0.2; dummy.scale.set(sc, sc, sc); dummy.updateMatrix(); im.setMatrixAt(k, dummy.matrix);
    im.setColorAt(k, col.set(palette[Math.floor(rnd() * palette.length)]));
  }
  im.castShadow = true; group.add(im);
  // shade tents
  const tentMat = new THREE.MeshStandardMaterial({ color: 0xf6efe0, roughness: 0.8, side: THREE.DoubleSide });
  const stripe = new THREE.MeshStandardMaterial({ color: 0x8a1538, roughness: 0.8 });
  for (let k = 0; k < 7; k++) {
    const i = ((Math.floor(-90 + k * 50) % track.N) + track.N) % track.N, o = track.half[i] + 18 + (k % 2) * 6;
    const x = track.x[i] - track.tz[i] * o, z = track.z[i] + track.tx[i] * o, y = ground.height(x, z);
    const t = new THREE.Group(); t.position.set(x, y, z); t.rotation.y = Math.atan2(track.tx[i], track.tz[i]);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 1.6, 4, 1, true), tentMat); roof.position.y = 3.3; roof.rotation.y = Math.PI / 4; roof.castShadow = true;
    const val = new THREE.Mesh(new THREE.CylinderGeometry(2.97, 2.97, 0.4, 4, 1, true), stripe); val.position.y = 2.35; val.rotation.y = Math.PI / 4;
    t.add(roof, val);
    for (const [px, pz] of [[2.1, 2.1], [-2.1, 2.1], [2.1, -2.1], [-2.1, -2.1]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 5), stripe); p.position.set(px, 1.3, pz); t.add(p); }
    group.add(t);
  }
  return group;
}

function buildCamels(ground, rnd, track) {
  const parts = [];
  const box = (w, h, d, x, y, z, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateX(rx); g.translate(x, y, z); parts.push(g); };
  box(0.7, 0.75, 1.7, 0, 1.75, 0); box(0.55, 0.5, 0.7, 0, 2.25, -0.1);
  box(0.28, 1.0, 0.3, 0, 2.2, 1.05, -0.6); box(0.3, 0.3, 0.55, 0, 2.7, 1.45);
  for (const [x, z] of [[0.22, 0.6], [-0.22, 0.6], [0.22, -0.6], [-0.22, -0.6]]) box(0.16, 1.4, 0.16, x, 0.7, z);
  const geo = mergeGeometries(parts);
  const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x9a6b3f, roughness: 0.95 }), 14);
  const d = new THREE.Object3D(); let n = 0, tries = 0;
  while (n < 14 && tries++ < 500) {
    const ang = rnd() * 6.28, r = 200 + rnd() * 450;
    const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
    if (z - shoreZ(x) < 120) continue;
    let near = false; for (let i = 0; i < track.N; i += 20) if ((track.x[i] - x) ** 2 + (track.z[i] - z) ** 2 < 70 * 70) { near = true; break; }
    if (near) continue;
    const cx = x + (n % 3) * 4, cz = z + (n % 3) * 3;
    d.position.set(cx, ground.height(cx, cz), cz); d.rotation.set(0, ang, 0); d.updateMatrix(); im.setMatrixAt(n++, d.matrix);
  }
  im.count = n; im.castShadow = true; return im;
}
