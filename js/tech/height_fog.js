// Technique 28: Height-based fog (group A_terrain).
// The scene's FogExp2 (density 0.00042) is uniform and so thin that it barely shows inside 1 km. This patches
// THREE.ShaderChunk (fog_pars_vertex, fog_vertex, fog_pars_fragment, fog_fragment) so every material that uses
// fog also gets a ground haze whose density falls off exponentially with world height:
//   sigma(y) = HF_A * exp(-y / HF_S)      (per metre, y = world height, sea level 0)
// integrated analytically along the straight ray from the camera to the pixel (no ray marching). Transmittance is
// exp(-(fogDensity*d)^2) * exp(-tau_height), so the old exp2 fog is kept and the height term adds to it. The sea,
// the beach and the hollows between dunes get a light haze; dune crests and the high camera views get almost none.
// The colour is still scene.fog.color, set per sun preset by applyTime. Constants are compiled in (no new
// uniforms), so materials need no setup. Cost: one varying and two exp per pixel.
import { register } from './index.js';

const HF = { A: 0.0005, S: 14.0 };

export default register({
  id: 'height_fog', tech: 28, label: 'Height-based fog', defaults: { low: true, high: true },
  early(ctx) {
    const C = ctx.THREE.ShaderChunk, f = v => v.toFixed(6);
    if (C.fog_fragment.indexOf('hfog_') >= 0) return;
    C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth; varying float hfog_y;');
    // world height of the vertex from the view-space position (viewMatrix is rigid)
    C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;',
      'vFogDepth = - mvPosition.z;\n\thfog_y = (transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz)).y;');
    C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', `varying float vFogDepth; varying float hfog_y;
\tfloat hfog_tau(float yc, float yp, float d){
\t\t// optical depth of sigma(y) along a straight ray of length d from height yc to yp
\t\tfloat s = ${f(HF.S)}, a = abs(yp - yc) / s;
\t\tfloat m = a < 1e-3 ? 1.0 - 0.5 * a : (1.0 - exp(-a)) / a;
\t\treturn ${f(HF.A)} * exp(-max(min(yc, yp), -10.0) / s) * m * d;
\t}`);
    C.fog_fragment = C.fog_fragment.replace(
      'float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );',
      'float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth - hfog_tau(cameraPosition.y, hfog_y, vFogDepth) );');
  },
});
