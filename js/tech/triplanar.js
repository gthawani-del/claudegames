// Technique 12: Triplanar mapping on steep sand (group A_terrain).
// The terrain's sand detail texture (ripple slopes in rg, grain height in b) is projected from above only, so on
// slip faces it stretches along the fall line. On steep pixels only (1 - normal.y above 0.07, about 21 degrees,
// full blend at 0.2, about 37 degrees) this blends in X and Z projections weighted by the normal. Flat sand skips the
// branch, so it costs nothing there; steep pixels pay two extra fetches. Under 7 % of the terrain is steeper than
// 25 degrees (splat bake statistics), so the cost is small. The ripple-slope normal from a side projection is
// applied the same way as the top one (in the horizontal plane), which is an approximation, and at 55 % strength,
// since avalanche faces are smoother than the rippled flats.
import { register } from './index.js';

export default register({
  id: 'triplanar', tech: 12, label: 'Triplanar mapping on steep sand', defaults: { low: false, high: true },
  init(ctx) {
    const m = ctx.terrainMat;
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      prev.call(m, sh, r);
      const A = 'vec4 rip = texture2D(uSand, rfp);';
      if (sh.fragmentShader.indexOf(A) < 0) return;
      sh.fragmentShader = sh.fragmentShader.replace(A, A + `
        {
          vec3 tri_n = inverseTransformDirection(normalize(vNormal), viewMatrix);
          float tri_k = smoothstep(0.07, 0.2, 1.0 - tri_n.y) * (1.0 - smoothstep(140.0, 220.0, length(vWp - cameraPosition)));
          if (tri_k > 0.001) {
            vec2 tri_w = abs(tri_n.xz); tri_w = tri_w * tri_w; tri_w /= (tri_w.x + tri_w.y + 1e-5);
            vec4 tri_x = texture2D(uSand, vec2(vWp.z, -vWp.y) * 0.3 + 0.17);
            vec4 tri_z = texture2D(uSand, vec2(vWp.x, -vWp.y) * 0.3 + 0.61);
            vec4 tri_s = tri_x * tri_w.x + tri_z * tri_w.y;
            tri_s.rg = mix(vec2(0.5), tri_s.rg, 0.55);   // slip faces are smoother than the rippled flats
            rip = mix(rip, tri_s, tri_k);
          }
        }`);
    };
    const k0 = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => k0() + '|triplanar';
    m.needsUpdate = true;
  },
});
