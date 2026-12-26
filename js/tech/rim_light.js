// Technique LD9: Fresnel rim light on trucks (group C_trucks).
// A thin sun-and-sky-tinted rim on truck bodies, cages, racks and wheels, so their silhouettes separate from the bright
// sand. Rim = (1 - N.V)^3, tinted by the sun colour where the surface faces the sun (stronger when the sun is behind the
// truck as seen from the camera, i.e. a back light) plus the sky colour on upward-facing edges. Scaled by the baked AO
// where the material has one (PC high GLB trucks), so concave parts stay dark. Wheels get 0.4 of the strength. About 25 ALU per truck pixel, no fetches.
// Applies to GLB trucks (default) and the code-built trucks (?glbtrucks=0). Glass, flags, cockpit, crew and seats are
// left alone. Switch: ?fx=rim_light / ?nofx=rim_light. Option: ?rl_i=<strength> (default 0.32).
// This file also exports the truck-material helpers used by the other C_trucks modules.
import { register } from './index.js';
const q = new URLSearchParams(location.search);

// ---------- shared helpers for group C_trucks ----------
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
// Chain a shader patch onto a material without losing earlier patches (see docs/phase3/BRIEF.md).
// The cache key includes a hash of the previous callback, so materials with different earlier patches never share a program.
export function chainPatch(THREE, m, id, cb) {
  const prev = m.onBeforeCompile, has = prev && prev !== THREE.Material.prototype.onBeforeCompile;
  const prevKey = has ? hashStr(prev.toString()) : 'none';
  m.onBeforeCompile = function (sh, r) { if (has) prev.call(this, sh, r); cb(sh, r, this); };
  const k0 = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => k0() + '|' + id + ':' + prevKey;
  m.needsUpdate = true;
}
// insert code after / before an anchor, keeping the anchor; logs an info line if the anchor is missing
export function after(src, anchor, code, id) { if (!src.includes(anchor)) { console.info(`[${id}] anchor missing: ${anchor}`); return src; } return src.replace(anchor, anchor + '\n' + code); }
export function before(src, anchor, code, id) { if (!src.includes(anchor)) { console.info(`[${id}] anchor missing: ${anchor}`); return src; } return src.replace(anchor, code + '\n' + anchor); }

// Every lit material on the trucks, classified once per page (before any C_trucks patch):
//   kind: 'glbBody' (the one atlas material of a GLB truck body), 'wheel', 'flag', 'glass', 'decal', 'paint' (code-built paint), 'part'
//   cars: indices of the trucks that use it (the GLB wheel materials are shared by all four)
//   meshes: [{ mesh, car }]
export function truckParts(ctx) {
  const W = ctx.W; if (W.__ctParts) return W.__ctParts;
  const map = new Map();
  ctx.cars.forEach((car, ci) => {
    const md = car.model, skip = new Set([md.cockpit, md.driver?.parent].filter(Boolean));
    const wheelRoots = new Set(md.wheels.map(w => w.spin));
    const walk = (o, inWheel) => {
      if (skip.has(o)) return;
      const wh = inWheel || wheelRoots.has(o);
      if (o.isMesh) for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
        if (!m || !m.isMeshStandardMaterial) continue;
        let e = map.get(m);
        if (!e) {
          const src = m.onBeforeCompile ? m.onBeforeCompile.toString() : '';
          let kind = 'part';
          if (src.includes('uSpd')) kind = 'flag';
          else if (m === md.paintMat) kind = 'paint';
          else if (m.transparent && m.map) kind = 'decal';
          else if (m.transparent) kind = 'glass';
          else if (wh) kind = 'wheel';
          else if (m.map && m.name === 'paint') kind = 'glbBody';
          e = { m, kind, cars: new Set(), meshes: [] }; map.set(m, e);
        }
        e.cars.add(ci); e.meshes.push({ mesh: o, car: ci });
      }
      for (const c of o.children) walk(c, wh);
    };
    walk(md.root, false);
  });
  return (W.__ctParts = [...map.values()]);
}
// Atlas swatch classes on the GLB body. tools/blender/truck.py puts every flat-colour part in a 16 px swatch at
// x = 1104 + 18 k, y = 712..728 of the 2048 x 1024 atlas (glTF uv, v down). c = linear colour of the atlas texel.
// Returns 0 none, 1 head lamp lens, 2 tail lamp, 3 amber marker, 4 bare steel / aluminium.
export const swatchGLSL = (p) => /* glsl */`
  float ${p}swatch(vec2 uv, vec3 c){
    vec2 px = uv * vec2(2048.0, 1024.0);
    if (px.x < 1100.0 || px.x > 2010.0 || px.y < 710.0 || px.y > 730.0) return 0.0;
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
    if (mn > 0.85) return 1.0;
    if (c.r > 0.8 && c.g < 0.12) return 2.0;
    if (c.r > 0.5 && c.r < 0.7 && c.g > 0.2 && c.g < 0.42 && c.b < 0.06) return 3.0;
    if (mn > 0.4 && mx < 0.75 && mx - mn < 0.06) return 4.0;
    return 0.0;
  }`;

// Look-dev on/off switches (same frame with and without a technique): window.__game.W.ctToggle(id, on)
export function lookdev(ctx, id, fn) {
  const W = ctx.W; W.__ctT = W.__ctT || {}; W.__ctT[id] = fn;
  W.ctToggle = (k, on) => { if (W.__ctT[k]) W.__ctT[k](on); };
}

// ---------- the rim light ----------
const U = { uRL_Sun: { value: null }, uRL_Sky: { value: null }, uRL_Dir: null, uRL_I: { value: +(q.get('rl_i') || 0.32) } };
export default register({
  id: 'rim_light', tech: 'LD9', label: 'Fresnel rim light on trucks', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE } = ctx;
    U.uRL_Sun.value = new THREE.Color(); U.uRL_Sky.value = new THREE.Color(); U.uRL_Dir = ctx.skyU.uSunDir;
    let n = 0;
    for (const e of truckParts(ctx)) {
      if (!['glbBody', 'wheel', 'paint', 'part'].includes(e.kind)) continue;
      const k = { value: e.kind === 'wheel' ? 0.4 : 1.0 };   // tyre lugs show many grazing faces: keep them quieter
      chainPatch(THREE, e.m, 'rim_light', (sh) => {
        sh.uniforms.uRL_K = k; sh.uniforms.uRL_Sun = U.uRL_Sun; sh.uniforms.uRL_Sky = U.uRL_Sky; sh.uniforms.uRL_I = U.uRL_I; sh.uniforms.uRL_Dir = U.uRL_Dir;
        sh.fragmentShader = after(sh.fragmentShader, '#include <common>', 'uniform vec3 uRL_Sun, uRL_Sky, uRL_Dir; uniform float uRL_I, uRL_K;', 'rim_light');
        sh.fragmentShader = before(sh.fragmentShader, '#include <opaque_fragment>', /* glsl */`
          {
            vec3 rl_N = normalize(normal), rl_V = normalize(vViewPosition);
            float rl_f = 1.0 - saturate(dot(rl_N, rl_V)); rl_f = rl_f * rl_f * rl_f;
            vec3 rl_L = normalize((viewMatrix * vec4(uRL_Dir, 0.0)).xyz);
            vec3 rl_up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
            float rl_back = saturate(dot(-rl_V, rl_L));            // sun behind the truck: a back light
            float rl_side = saturate(dot(rl_N, rl_L) * 0.6 + 0.4); // edges that face the sun
            float rl_sky = saturate(dot(rl_N, rl_up) * 0.5 + 0.5);
            vec3 rl_c = uRL_Sun * (0.3 + 0.7 * rl_back * rl_back) * rl_side + uRL_Sky * rl_sky * 0.5;
            float rl_k = uRL_I * uRL_K * rl_f * (1.0 - 0.8 * roughnessFactor);   // rough tyres and trim get much less
            #ifdef USE_AOMAP
              rl_k *= ambientOcclusion;
            #endif
            outgoingLight += rl_c * rl_k;
          }`, 'rim_light');
      });
      n++;
    }
    ctx.W.rimLight = { materials: n };
    const i0 = U.uRL_I.value; lookdev(ctx, 'rim_light', on => { U.uRL_I.value = on ? i0 : 0; });
    this.frame(ctx);
  },
  frame(ctx) {
    if (!U.uRL_Sun.value) return;
    const p = ctx.skyU;
    U.uRL_Sun.value.copy(p.uSunCol.value).multiplyScalar(ctx.sun ? ctx.sun.intensity / 3 : 1);
    U.uRL_Sky.value.copy(p.uHorizon.value).lerp(p.uZenith.value, 0.4).multiplyScalar((ctx.scene.environmentIntensity ?? 0.6) / 0.6);
  },
});
