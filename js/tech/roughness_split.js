// Technique LD3: chrome vs dusty metal roughness on the trucks (group C_trucks).
// The GLB atlas swatches already carry per-part roughness/metalness (G/B of the rm map). This module refines them in the
// shader, in each truck's own frame (so the pattern sticks to the truck):
//   - mirror parts (metal, roughness < ~0.15: code-built chrome grille, reflectors, exhaust tips) stay mirror-like (0.04)
//   - bare steel / aluminium: polished (roughness x 0.55) where clean, matte and slightly brown (oxide / caked dust,
//     roughness 0.78, metalness 0.55) in noise-driven patches, more on low parts that get sand-blasted
//   - dark non-metal trim facing up (bumpers, rack bars, flares, sills) gets a thin matte dust film
// Phone ("lite" GLB materials: no roughness/metal maps, roughness 0.5 / metalness 0.1 everywhere) rebuilds the per-part
// values from the atlas swatch colour: bare-metal swatches become metal 1 / roughness 0.32, lamp lenses 0.15, other
// swatches 0.6, paint and livery 0.38. One noise octave on Phone, two on PC high. No texture fetches.
// Switch: ?fx=roughness_split / ?nofx=roughness_split.
import { register } from './index.js';
import { chainPatch, after, before, truckParts, swatchGLSL, lookdev } from './rim_light.js';
const ON = { value: 1 };

const GLSL = /* glsl */`
  uniform float uRS_Atlas, uRS_Lite, uRS_Oct, uRS_On; varying vec3 rs_lp; varying float rs_wheel;
  float rs_h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float rs_n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(rs_h(i), rs_h(i + vec3(1,0,0)), f.x), mix(rs_h(i + vec3(0,1,0)), rs_h(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(rs_h(i + vec3(0,0,1)), rs_h(i + vec3(1,0,1)), f.x), mix(rs_h(i + vec3(0,1,1)), rs_h(i + vec3(1,1,1)), f.x), f.y), f.z); }
  ${swatchGLSL('rs_')}`;
const VERT_DECL = 'uniform mat4 uRS_Inv; uniform float uRS_Mode; varying vec3 rs_lp; varying float rs_wheel;';
const VERT = /* glsl */`
  { // body frame (metres, ground at y = 0) for per-truck materials; object space in metres for shared / wheel materials
    vec4 rs_w = modelMatrix * vec4(transformed, 1.0);
    rs_lp = uRS_Mode > 0.5 ? transformed * length(modelMatrix[0].xyz) + vec3(0.0, 0.45, 0.0) : (uRS_Inv * rs_w).xyz;
    rs_wheel = uRS_Mode;
  }`;
const FRAG = /* glsl */`
  if (uRS_On > 0.5) {
    float rs_r = roughnessFactor, rs_m = metalnessFactor;
    #ifdef USE_MAP
    if (uRS_Atlas > 0.5) {
      float rs_c = rs_swatch(vMapUv, sampledDiffuseColor.rgb);
      vec2 rs_px = vMapUv * vec2(2048.0, 1024.0);
      bool rs_inSw = rs_px.x > 1100.0 && rs_px.y > 710.0 && rs_px.y < 730.0;
      if (uRS_Lite > 0.5) {   // Phone: no rm map, rebuild per-part values from the swatch class
        if (rs_c > 3.5) { rs_m = 1.0; rs_r = 0.32; }
        else if (rs_c > 0.5) { rs_m = 0.0; rs_r = 0.15; }
        else if (rs_inSw) { rs_m = 0.1; rs_r = 0.6; }
        else { rs_m = 0.1; rs_r = 0.38; }
      }
    }
    #endif
    vec3 rs_p = rs_lp;
    float rs_nz = rs_n(rs_p * 3.1);
    if (uRS_Oct > 1.5) rs_nz = rs_nz * 0.62 + rs_n(rs_p * 9.7 + 3.1) * 0.38;
    float rs_isM = smoothstep(0.4, 0.7, rs_m);
    float rs_chrome = smoothstep(0.17, 0.11, rs_r) * rs_isM;
    float rs_low = smoothstep(1.35, 0.45, rs_lp.y);
    float rs_ox = smoothstep(0.52, 0.74, rs_nz + rs_low * 0.12) * rs_isM * (1.0 - rs_chrome);
    float rs_pol = rs_isM * (1.0 - rs_chrome) * (1.0 - rs_ox);
    rs_r = mix(rs_r, rs_r * 0.55, rs_pol);
    rs_r = mix(rs_r, 0.78, rs_ox);
    rs_m = mix(rs_m, 0.55, rs_ox);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.68, 0.54) + vec3(0.035, 0.025, 0.012), rs_ox * 0.85);
    rs_r = mix(rs_r, 0.04, rs_chrome);
    // thin matte dust film on dark non-metal trim that faces up
    vec3 rs_nw = inverseTransformDirection(normal, viewMatrix);
    float rs_dark = smoothstep(0.12, 0.03, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
    float rs_film = smoothstep(0.55, 0.9, rs_nw.y) * rs_dark * (1.0 - rs_isM) * smoothstep(0.35, 0.7, rs_nz) * (1.0 - rs_wheel);
    rs_r = mix(rs_r, 0.92, rs_film);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.24, 0.17), rs_film * 0.35);
    roughnessFactor = rs_r; metalnessFactor = rs_m;
  }`;

export default register({
  id: 'roughness_split', tech: 'LD3', label: 'Chrome vs dusty metal roughness', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, tier } = ctx;
    const oct = tier.high ? 2 : 1;
    this.inv = ctx.cars.map(() => new THREE.Matrix4());   // world -> body frame, one per truck, shared by its materials
    for (const e of truckParts(ctx)) {
      if (!['glbBody', 'wheel', 'paint', 'part'].includes(e.kind)) continue;
      const m = e.m, perTruck = e.cars.size === 1 && e.kind !== 'wheel';
      const u = { uRS_Inv: { value: perTruck ? this.inv[[...e.cars][0]] : new THREE.Matrix4() }, uRS_Mode: { value: perTruck ? 0 : 1 }, uRS_Atlas: { value: e.kind === 'glbBody' ? 1 : 0 },
        uRS_Lite: { value: e.kind === 'glbBody' && !m.roughnessMap ? 1 : 0 }, uRS_Oct: { value: oct }, uRS_On: ON };
      chainPatch(THREE, m, 'roughness_split', (sh) => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = after(sh.vertexShader, '#include <common>', VERT_DECL, 'roughness_split');
        sh.vertexShader = after(sh.vertexShader, '#include <project_vertex>', VERT, 'roughness_split');
        sh.fragmentShader = after(sh.fragmentShader, '#include <common>', GLSL, 'roughness_split');
        sh.fragmentShader = before(sh.fragmentShader, '#include <lights_physical_fragment>', FRAG, 'roughness_split');
      });
    }
    ctx.W.roughnessSplit = { materials: truckParts(ctx).filter(e => ['glbBody', 'wheel', 'paint', 'part'].includes(e.kind)).length };
    lookdev(ctx, 'roughness_split', on => { ON.value = on ? 1 : 0; });
    this.frame(ctx);
  },
  frame(ctx) {
    ctx.cars.forEach((car, i) => { const b = car.model.body; b.updateWorldMatrix(true, false); this.inv[i].copy(b.matrixWorld).invert(); });
  },
});
