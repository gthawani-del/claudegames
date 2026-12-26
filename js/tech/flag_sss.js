// Technique LD6: flag translucency (group C_trucks).
// The orange whip flags on the trucks' poles (js/trucks.js flagMat, kept on the GLB trucks too) let the low sun shine
// through them, like the palm leaves in js/flora.js: a thin-sheet transmission term toward the sun direction
//   thru = saturate(dot(-N, L))         the sun is on the far side of the cloth (N is flipped toward the viewer)
//   fwd  = saturate(dot(-V, L))^4       looking toward the sun through the cloth
// added to the direct diffuse light, tinted by the cloth colour pushed toward its saturated (squared) colour.
// The flag's existing wave vertex shader is kept (patch chained). Only flag pixels pay; a handful of ALU.
// Switch: ?fx=flag_sss / ?nofx=flag_sss. Option: ?fs_i=<strength> (default 0.5).
import { register } from './index.js';
import { chainPatch, after, truckParts, lookdev } from './rim_light.js';
const q = new URLSearchParams(location.search);
const U = { uFS_I: { value: +(q.get('fs_i') || 0.5) } };

export default register({
  id: 'flag_sss', tech: 'LD6', label: 'Flag translucency', defaults: { low: true, high: true },
  init(ctx) {
    let n = 0;
    for (const e of truckParts(ctx)) {
      if (e.kind !== 'flag') continue;
      chainPatch(ctx.THREE, e.m, 'flag_sss', (sh) => {
        sh.uniforms.uFS_I = U.uFS_I;
        sh.fragmentShader = after(sh.fragmentShader, '#include <common>', 'uniform float uFS_I;', 'flag_sss');
        sh.fragmentShader = after(sh.fragmentShader, '#include <lights_fragment_end>', /* glsl */`
          #if NUM_DIR_LIGHTS > 0
          {
            vec3 fs_L = directionalLights[0].direction, fs_V = normalize(vViewPosition);
            float fs_thru = saturate(dot(-normal, fs_L));
            float fs_fwd = pow(saturate(dot(-fs_V, fs_L)), 4.0);
            vec3 fs_tint = mix(diffuseColor.rgb, diffuseColor.rgb * diffuseColor.rgb, 0.6);
            reflectedLight.directDiffuse += fs_tint * directionalLights[0].color * (fs_thru * 0.35 + fs_fwd * fs_thru * 0.6 + fs_fwd * 0.08) * uFS_I;
          }
          #endif`, 'flag_sss');
      });
      n++;
    }
    ctx.W.flagSSS = { materials: n };
    const i0 = U.uFS_I.value; lookdev(ctx, 'flag_sss', on => { U.uFS_I.value = on ? i0 : 0; });
  },
});
