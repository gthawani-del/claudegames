// Technique 13: Baked terrain splat map (group A_terrain).
// assets/terrain/splat_1024.png (tools/bake/splatmap/bake_splatmap.py, from the game's exact heights and track)
// holds layer weights at 1.46 m per texel: R slope, G damp sand (noise-broken edge plus a faint high-water line),
// B track wear (same formula as the heightfield's track weight, slightly sand-drifted outer edge),
// A crest/hollow (two scales). When on, these replace the analytic masks in the terrain shader, which come from
// per-vertex attributes (3.4 m PC high, 6.8 m Phone) and the vertex normal. The soaked band stays analytic because
// it follows the animated swash. One extra texture fetch per terrain pixel. Falls back to the analytic masks while
// the texture loads, outside the 1500 m square, and without baked erosion (?erosion=0).
import { register } from './index.js';
import { loadDataTex } from './lightmap.js';

const FILE = 'assets/terrain/splat_1024.png';
const U = { uSP_tex: { value: null }, uSP_on: { value: 0 } };

export default register({
  id: 'splatmap', tech: 13, label: 'Baked terrain splat map', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, terrainMat: m, W } = ctx;
    if (!W.erosion) { console.info('[splatmap] baked for the eroded terrain; erosion is off, keeping the analytic masks'); return; }
    loadDataTex(THREE, FILE).then(t => { U.uSP_tex.value = t; U.uSP_on.value = 1; }).catch(e => console.info('[splatmap] not loaded:', e.message));
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      prev.call(m, sh, r);
      let fs = sh.fragmentShader;
      const R = [
        ['float slope = 1.0 - wn.y;', 'float slope = mix(1.0 - wn.y, sp_s.r * 0.5, sp_in);'],
        ['float crest = clamp(-vCurv, 0.0, 1.0), hollow = clamp(vCurv, 0.0, 1.0);',
          'float sp_c = mix(vCurv, sp_s.a * 2.0 - 1.0, sp_in); float crest = clamp(-sp_c, 0.0, 1.0), hollow = clamp(sp_c, 0.0, 1.0);'],
        ['float damp = smoothstep(0.95, 0.18, vWp.y);', 'float damp = mix(smoothstep(0.95, 0.18, vWp.y), sp_s.g, sp_in);'],
      ];
      for (const [a, b] of R) if (fs.indexOf(a) < 0) { console.info('[splatmap] anchor missing, not patched'); return; }
      for (const [a, b] of R) fs = fs.replace(a, b);
      sh.uniforms.uSP_tex = U.uSP_tex; sh.uniforms.uSP_on = U.uSP_on;
      fs = fs.replace('#include <common>', `#include <common>
        uniform sampler2D uSP_tex; uniform float uSP_on; float sp_trk;`);
      // sample once at the top of the colour code; every later use of vTrack (ripples, lanes, POM, normals) reads sp_trk
      fs = fs.replace('#include <color_fragment>', `#include <color_fragment>
        float sp_in = uSP_on * step(abs(vWp.x), 749.0) * step(abs(vWp.z), 749.0);
        vec4 sp_s = sp_in > 0.5 ? texture2D(uSP_tex, (vWp.xz + 750.0) / 1500.0) : vec4(0.0);
        sp_trk = mix(vTrack, sp_s.b, sp_in);
#define vTrack sp_trk
`);
      sh.fragmentShader = fs;
    };
    const k0 = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => k0() + '|splatmap';
    m.needsUpdate = true;
  },
});
