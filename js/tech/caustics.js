// Technique LD8: Water caustics in the shallows (group B_water).
// Procedural, no textures: two warped sine-cell layers whose zero lines form a moving web of bright filaments.
//   Sand: under the swash (water depth 0 to ~1.4 m over the sand, the part you can see through the sea) the sun's
//   direct diffuse light on the terrain is modulated by the web (shadows kill it, as they should). The web is shifted
//   along the refracted sun ray by depth, scales a little with depth and fades with sun height (weak at golden hour).
//   Trucks: below the water line the hull's direct light is modulated the same way; up to 0.8 m above the water a
//   faint band of light reflected off the ripples plays on the body. Only evaluated while some truck is wading
//   (car.depth > 0); otherwise one uniform switches it off.
// Default: on for both tiers (a few sines per pixel, only in the swash band and on wet truck parts).
// Switch: ?fx=caustics / ?nofx=caustics. Option: ?cz_gain=1.0 (strength).
import { register } from './index.js';

const q = new URLSearchParams(location.search);
const CZ_GLSL = /* glsl */`
uniform vec4 uCZ_P; uniform vec3 uCZ_Sun; uniform vec3 uCZ_SunCol; uniform float uCZ_T;
float cz_swash(float x, float t){ return 0.06 + 0.07*sin(t*0.8 + x*0.013) + 0.03*sin(t*1.9 + x*0.041); }
float cz_layer(vec2 p, float t, float s, float a){
  float c = cos(a), sn = sin(a);
  vec2 qq = vec2(p.x*c - p.y*sn, p.x*sn + p.y*c) * s;
  vec2 w = qq + 0.8*vec2(sin(qq.y*0.9 + t*0.9), sin(qq.x*0.8 - t*0.7)) + 0.35*vec2(sin(qq.y*2.1 - t*1.3), sin(qq.x*1.9 + t*1.1));
  return abs(sin(w.x) * sin(w.y));
}
// 0..1, bright thin filaments; p in metres
float cz_caustic(vec2 p, float t){
  float m = min(cz_layer(p, t, 4.4, 0.3), cz_layer(p, t*1.3 + 5.0, 6.2, 1.1));
  float c = 1.0 - clamp(m*2.6, 0.0, 1.0);
  c *= c; c *= c * c;
  return c;
}`;

export default register({
  id: 'caustics', tech: 'LD8', label: 'Water caustics in the shallows', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, W } = ctx;
    const S = this.S = {};
    const U = S.U = {
      uCZ_P: { value: new THREE.Vector4(1, +(q.get('cz_gain') || 1), 0, 0) }, // x: trucks wading (0/1), y: gain, z: sun factor
      uCZ_Sun: ctx.skyU.uSunDir, uCZ_SunCol: ctx.skyU.uSunCol, uCZ_T: ctx.shared.uTime,
    };
    // terrain: modulate the sun's direct diffuse under shallow water
    const tm = ctx.terrainMat, prevT = tm.onBeforeCompile;
    tm.onBeforeCompile = function czTerrain(sh, r) {
      if (prevT) prevT.call(this, sh, r);
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + CZ_GLSL)
        .replace('#include <aomap_fragment>', `{ // caustics on the sand under the swash
          float czD = cz_swash(vWp.x, uCZ_T) - vWp.y;
          // fade where a filament gets thinner than a pixel (distance), so it never shimmers into moire
          float czFw = length(fwidth(vWp.xz));
          float czK = smoothstep(0.0, 0.05, czD) * (1.0 - smoothstep(0.4, 1.4, czD)) * uCZ_P.z * (1.0 - smoothstep(0.035, 0.11, czFw));
          if (czK > 0.003) {
            vec2 czP = vWp.xz - uCZ_Sun.xz / max(uCZ_Sun.y, 0.2) * czD * 0.75;
            // slow patches: wave groups focus the light more in some places than others
            float czG = 0.5 + 0.5 * sin(czP.x*0.23 + uCZ_T*0.35 + sin(czP.y*0.19 - uCZ_T*0.21)*2.0) * sin(czP.y*0.17 - uCZ_T*0.27);
            czK *= 0.35 + 0.65 * czG;
            float czC = cz_caustic(czP * (1.0 - 0.25*clamp(czD, 0.0, 1.0)), uCZ_T);
            reflectedLight.directDiffuse *= 1.0 + (czC * 1.5 - 0.12) * uCZ_P.y * czK;
          }
        }
        #include <aomap_fragment>`);
    };
    const tk0 = tm.customProgramCacheKey.bind(tm); tm.customProgramCacheKey = () => tk0() + '|caustics';
    tm.needsUpdate = true;
    // trucks: every standard material under the car roots
    const mats = new Set();
    for (const c of ctx.cars) c.model.root.traverse(o => { if (o.isMesh) for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m && m.isMeshStandardMaterial) mats.add(m); });
    for (const m of mats) {
      const prev = m.onBeforeCompile && m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? m.onBeforeCompile : null;
      m.onBeforeCompile = function czTruck(sh, r) {
        if (prev) prev.call(this, sh, r);
        Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 cz_wp;')
          .replace('#include <project_vertex>', `#include <project_vertex>
            { vec4 czp = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              czp = instanceMatrix * czp;
            #endif
              cz_wp = (modelMatrix * czp).xyz; }`);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 cz_wp;\n' + CZ_GLSL)
          .replace('#include <aomap_fragment>', `if (uCZ_P.x > 0.5) { // caustics on wading trucks
            float czD = cz_swash(cz_wp.x, uCZ_T) - cz_wp.y;
            float czBelow = smoothstep(-0.02, 0.06, czD) * (1.0 - smoothstep(0.5, 1.5, czD));
            float czAbove = (1.0 - smoothstep(-0.02, 0.02, czD)) * (1.0 - smoothstep(0.0, 0.8, -czD));
            if (czBelow + czAbove > 0.003) {
              float czC = cz_caustic(cz_wp.xz * 0.8 + vec2(cz_wp.y * 2.0), uCZ_T);
              float czB = cz_caustic(vec2((cz_wp.x + cz_wp.z) * 0.9, cz_wp.y * 7.0 - uCZ_T * 0.6), uCZ_T * 1.4);
              reflectedLight.directDiffuse *= 1.0 + czC * 2.0 * czBelow * uCZ_P.y * uCZ_P.z;
              reflectedLight.indirectDiffuse += diffuseColor.rgb * uCZ_SunCol * czB * czAbove * 0.7 * uCZ_P.y * uCZ_P.z;
            }
          }
          #include <aomap_fragment>`);
      };
      const k0 = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => k0() + '|caustics';
      m.needsUpdate = true;
    }
    S.mats = [tm, ...mats];
    W.caustics = { truckMaterials: mats.size, wading: 0 };
  },
  frame(ctx) {
    const S = this.S; if (!S) return;
    if (!S.keyFixed) { // setupCSM() replaced the cache keys after init; put our suffix back so programs stay distinct
      S.keyFixed = true;
      for (const m of S.mats) { const k = m.customProgramCacheKey.bind(m); if (!k().includes('|caustics')) m.customProgramCacheKey = () => k() + '|caustics'; }
    }
    let wade = 0; for (const c of ctx.cars) if (c.depth > 0) wade++;
    const sd = ctx.W.sunDir ? ctx.W.sunDir.y : 0.6;
    S.U.uCZ_P.value.x = wade > 0 ? 1 : 0;
    S.U.uCZ_P.value.z = THREE_smooth(0.05, 0.55, sd);
    ctx.W.caustics.wading = wade;
  },
});
function THREE_smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
