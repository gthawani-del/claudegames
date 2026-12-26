// Technique 9: Baked terrain lightmap (group A_terrain).
// assets/terrain/lightmap_1024.png (tools/bake/lightmap/bake_lightmap.py, from the game's exact heights) holds
//   R sky visibility (ambient occlusion), G sun shadow for SUN_PRESETS.midday, B sun shadow for SUN_PRESETS.golden
// at 1.46 m per texel over the 1500 m terrain (the per-vertex bake is 3.4 m on PC high, 6.8 m on Phone).
// In the terrain material the per-vertex dune shadow (vShade) is replaced by the texture's shadow for the active
// preset, and the indirect light is multiplied by the sky visibility. One extra texture fetch per terrain pixel.
// Falls back to the per-vertex term while the texture loads, outside the 1500 m square, for an unknown sun
// direction, and when the game runs without baked erosion (?erosion=0), since the bake used the eroded heights.
import { register } from './index.js';
import { SUN_PRESETS, sunVector } from '../world.js';

const FILE = 'assets/terrain/lightmap_1024.png';
const U = { uLM_tex: { value: null }, uLM_sel: { value: null } };
let ready = false, presets = null;

export async function loadDataTex(THREE, url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' });
  const t = new THREE.Texture(bmp);
  t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.premultiplyAlpha = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export default register({
  id: 'lightmap', tech: 9, label: 'Baked terrain lightmap', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, terrainMat: m, W } = ctx;
    U.uLM_sel.value = new THREE.Vector3(0, 0, 0);
    presets = Object.keys(SUN_PRESETS).map(k => ({ k, d: sunVector(SUN_PRESETS[k]) }));
    if (!W.erosion) { console.info('[lightmap] baked for the eroded terrain; erosion is off, keeping the per-vertex shadow'); return; }
    loadDataTex(THREE, FILE).then(t => { U.uLM_tex.value = t; ready = true; }).catch(e => console.info('[lightmap] not loaded:', e.message));
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      prev.call(m, sh, r);
      sh.uniforms.uLM_tex = U.uLM_tex; sh.uniforms.uLM_sel = U.uLM_sel;
      let fs = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uLM_tex; uniform vec3 uLM_sel;`);
      const A = '#include <lights_fragment_end>', i = fs.indexOf(A);
      if (i < 0 || fs.indexOf('vShade', i) < 0) { sh.fragmentShader = fs; return; }
      // world.js applies the per-vertex shadow after the anchor; route it through lm_sh instead
      const head = fs.slice(0, i), tail = fs.slice(i + A.length).replace(/\bvShade\b/g, 'lm_sh');
      sh.fragmentShader = head + `float lm_sh = vShade, lm_ao = 1.0;
        {
          float lm_in = uLM_sel.z * step(abs(vWp.x), 749.0) * step(abs(vWp.z), 749.0);
          if (lm_in > 0.5) {
            vec3 lm_t = texture2D(uLM_tex, (vWp.xz + 750.0) / 1500.0).rgb;
            lm_sh = dot(lm_t.gb, uLM_sel.xy);
            lm_ao = lm_t.r * lm_t.r;
          }
        }
        ` + A + `
        reflectedLight.indirectDiffuse *= lm_ao;
        reflectedLight.indirectSpecular *= mix(1.0, lm_ao, 0.7);` + tail;
    };
    const k0 = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => k0() + '|lightmap';
    m.needsUpdate = true;
  },
  frame(ctx) {
    const s = U.uLM_sel.value; if (!s) return;
    const d = ctx.W.sunDir;
    let x = 0, y = 0;
    if (ready && d) for (const p of presets) if (p.d.dot(d) > 0.9999) { if (p.k === 'midday') x = 1; else if (p.k === 'golden') y = 1; }
    s.set(x, y, x + y > 0 ? 1 : 0);
  },
});
