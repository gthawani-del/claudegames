// Technique 17: Baked reflection probes (group B_water).
// Before: PC high re-rendered a 128 px cube map around the player every 6 frames (the other trucks, and the whole
// Phone tier, reflected only the sky PMREM). Now a row of probes is rendered ONCE along the course (about every
// 200 m, 1.1 m above the track), each cube map is prefiltered with PMREM, and every truck gets an environment that
// blends the two probes either side of it along the track. Trucks reflect sand, dunes and sea on both tiers,
// with no cube rendering per frame. Probes are re-baked when the time of day changes.
//   Probe world: sky + sea + a coarse copy of the terrain (stride 4, ~24k triangles) and the outer terrain, drawn with a cheap
//   lit-sand shader (no shadows, no CSM), on layers 6 (land and sky) and 8 (sea). Trucks are not in the probes.
//   Blending: each truck owns a PMREM-sized render target; the two probes are mixed into it texel for texel
//   (same CubeUV layout) only when the blend weight moves by more than 1/24 or the probe pair changes.
//   Shared materials (the GLB wheel is shared by all four trucks) take the player's blend.
//   Live cube: sets ctx.W.skipLiveCube = true; main.js has to honour it (see docs/phase3/B_water.md).
// Switch: ?fx=reflection_probes / ?nofx=reflection_probes. Options: ?rp_size=64|128, ?rp_step=200 (metres).
import { register } from './index.js';
import { buildTerrainMesh, bakeShadow, SWASH_GLSL } from '../world.js';

export const BW_LAYER_LAND = 6, BW_LAYER_CARS = 7, BW_LAYER_SEA = 8;
const q = new URLSearchParams(location.search);

// ---------- shared "lite world": a cheap stand-in for the terrain in reflection renders ----------
// (planar_reflection.js uses it too). Built once per page, cached on ctx.W.__bwLite.
export function liteWorld(ctx) {
  const { THREE, W } = ctx;
  if (W.__bwLite) return W.__bwLite;
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]);
  Object.assign(uniforms, {
    uSunDir: ctx.skyU.uSunDir, uSunCol: ctx.skyU.uSunCol, uZenith: ctx.skyU.uZenith, uHorizon: ctx.skyU.uHorizon, uGroundCol: ctx.skyU.uGroundCol,
    uTime: ctx.shared.uTime, uSand: { value: ctx.tex.sand }, uLW_SunI: { value: 3.0 }, uLW_EnvI: { value: 0.6 },
  });
  const mat = new THREE.ShaderMaterial({
    uniforms, fog: true,
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute float aShade; varying vec3 lw_wp; varying vec3 lw_n; varying float lw_sh;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0); lw_wp = wp.xyz; lw_n = normalize(mat3(modelMatrix) * normal); lw_sh = aShade;
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uSunDir, uSunCol, uZenith, uHorizon, uGroundCol; uniform float uTime, uLW_SunI, uLW_EnvI; uniform sampler2D uSand;
      varying vec3 lw_wp; varying vec3 lw_n; varying float lw_sh;
      ${SWASH_GLSL}
      void main(){
        vec3 N = normalize(lw_n);
        vec2 tp = lw_wp.xz;
        float m = texture2D(uSand, tp*0.0045).a*0.6 + texture2D(uSand, tp*0.019 + 0.37).a*0.4;
        vec3 sand = mix(vec3(0.61,0.38,0.155), vec3(0.78,0.54,0.28), smoothstep(0.1, 0.9, m));
        sand = mix(sand, sand*vec3(1.05,0.86,0.66), smoothstep(0.12, 0.45, 1.0 - N.y)*0.55);
        float lvl = swashLevel(lw_wp.x, uTime);
        float damp = smoothstep(0.95, 0.18, lw_wp.y), soaked = smoothstep(lvl + 0.2, lvl + 0.02, lw_wp.y);
        sand = mix(sand, vec3(0.37,0.255,0.14), damp*0.55);
        sand = mix(sand, vec3(0.21,0.145,0.085), soaked*0.65);
        float ndl = max(dot(N, uSunDir), 0.0) * (1.0 - lw_sh*0.82);
        vec3 hemi = mix(uGroundCol, mix(uHorizon, uZenith, 0.35), N.y*0.5 + 0.5);
        vec3 col = sand * (uSunCol * uLW_SunI * ndl * RECIPROCAL_PI + hemi * uLW_EnvI);
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }`,
  });
  const terr = buildTerrainMesh(ctx.hf, ctx.track, mat, 4);
  terr.layers.set(BW_LAYER_LAND); terr.castShadow = false; terr.receiveShadow = false; terr.frustumCulled = false;
  const outer = new THREE.Mesh(ctx.outer.geometry, mat); // shares the outer geometry (its aShade is baked by applyTime)
  outer.layers.set(BW_LAYER_LAND); outer.frustumCulled = false;
  terr.name = 'bw_liteTerrain'; outer.name = 'bw_liteOuter';
  ctx.scene.add(terr, outer);
  ctx.sky.layers.enable(BW_LAYER_LAND);
  ctx.sea.layers.enable(BW_LAYER_SEA);
  const L = W.__bwLite = {
    mat, terr, outer, sunDir: null,
    // keep the coarse terrain's baked dune shading and the light levels in step with applyTime
    sync() {
      if (!W.sunDir || L.sunDir === W.sunDir) return false;
      L.sunDir = W.sunDir;
      const g = terr.geometry; bakeShadow(g.attributes.position.array, W.sunDir, ctx.ground.height, g.attributes.aShade.array); g.attributes.aShade.needsUpdate = true;
      uniforms.uLW_EnvI.value = ctx.scene.environmentIntensity;
      let si = 3; for (const l of (ctx.csm?.lights || [])) { si = l.intensity; break; } uniforms.uLW_SunI.value = si;
      return true;
    },
  };
  return L;
}

// ---------- the probes ----------
const BLEND_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BLEND_FS = `uniform sampler2D tA, tB; uniform float uW, uK; varying vec2 vUv;
  void main(){ gl_FragColor = vec4(mix(texture2D(tA, vUv).rgb, texture2D(tB, vUv).rgb, uW) * uK, 1.0); }`;

export default register({
  id: 'reflection_probes', tech: 17, label: 'Baked reflection probes', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, renderer, W, tier } = ctx;
    const S = this.S = {};
    const size = +(q.get('rp_size') || (tier.high ? 128 : 64));
    const cs = Math.pow(2, Math.floor(Math.log2(size)));
    S.cs = cs; S.w = 3 * Math.max(cs, 112); S.h = 4 * cs;
    const step = +(q.get('rp_step') || 200);
    const N = ctx.track.N, P = Math.max(4, Math.round(ctx.track.length / step));
    S.P = P; S.N = N; S.pos = [];
    for (let k = 0; k < P; k++) {
      const i = Math.round(k * N / P) % N, x = ctx.track.x[i], z = ctx.track.z[i];
      S.pos.push(new THREE.Vector3(x, ctx.ground.height(x, z) + 1.1, z));
    }
    liteWorld(ctx);
    S.cubeRT = new THREE.WebGLCubeRenderTarget(cs, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    S.cubeCam = new THREE.CubeCamera(0.5, 3200, S.cubeRT);
    for (const c of S.cubeCam.children) { c.layers.set(BW_LAYER_LAND); c.layers.enable(BW_LAYER_SEA); }
    S.pmrem = new THREE.PMREMGenerator(renderer);
    S.probes = new Array(P).fill(null);
    // per-truck blend targets with the exact PMREM CubeUV layout
    const opt = { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false, type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace, depthBuffer: false };
    S.blendMat = new THREE.ShaderMaterial({ uniforms: { tA: { value: null }, tB: { value: null }, uW: { value: 0 }, uK: { value: 1 } }, vertexShader: BLEND_VS, fragmentShader: BLEND_FS, depthTest: false, depthWrite: false });
    S.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), S.blendMat); S.quad.frustumCulled = false;
    S.qScene = new THREE.Scene(); S.qScene.add(S.quad); S.qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    S.cars = ctx.cars.map(c => {
      const rt = new THREE.WebGLRenderTarget(S.w, S.h, opt); rt.texture.mapping = THREE.CubeUVReflectionMapping; rt.texture.name = 'rp_blend';
      return { car: c, rt, a: -1, b: -1, w: -1, own: [] };
    });
    // materials that belong to one truck only get that truck's blend; shared ones get the player's
    const users = new Map();
    S.cars.forEach((e, ci) => e.car.model.root.traverse(o => {
      if (!o.isMesh) return;
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m && m.isMeshStandardMaterial) { if (!users.has(m)) users.set(m, new Set()); users.get(m).add(ci); }
    }));
    S.shared = [];
    for (const [m, set] of users) { if (set.size === 1) S.cars[[...set][0]].own.push(m); else S.shared.push(m); }
    if (q.get('rp_debug')) { // look-dev aid: a mirror ball and a rough ball above truck 0, lit only by its probe blend
      for (const [r, x] of [[0.02, -1.3], [0.45, 1.3]]) {
        const m = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: r });
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.55, 48, 24), m); ball.position.set(0, 2.9, x);
        S.cars[0].car.model.root.add(ball); S.cars[0].own.push(m);
      }
    }
    W.skipLiveCube = true; W.probes = { count: P, size: cs, bakeMs: 0, bakes: 0, materials: users.size, shared: S.shared.length };
    this.assign(ctx);
    // bake as soon as applyTime has set the sun (still inside the loading screen); frame() is the fallback
    const poll = () => { if (S.baked) return; if (W.sunDir && ctx.scene.environment) this.bake(ctx); else setTimeout(poll, 5); };
    setTimeout(poll, 0);
  },
  assign(ctx) {
    const S = this.S, pl = ctx.player;
    if (q.get('rp_debug') === 'sky') return; // look-dev: balls and trucks keep the old sky-only environment
    for (const e of S.cars) for (const m of e.own) this.setEnv(m, e.rt.texture);
    const pe = S.cars.find(e => e.car === pl) || S.cars[0];
    for (const m of S.shared) this.setEnv(m, pe.rt.texture);
  },
  setEnv(m, t) {
    if (m.envMap === t) return;
    const was = m.envMap; m.envMap = t;
    if (!was || was.mapping !== t.mapping || was.image?.height !== t.image?.height) m.needsUpdate = true;
  },
  bake(ctx) {
    const S = this.S, { renderer, scene, W } = ctx;
    const lite = liteWorld(ctx); lite.sync();
    const t0 = performance.now();
    const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    const rtPrev = renderer.getRenderTarget();
    for (let k = 0; k < S.P; k++) {
      S.cubeCam.position.copy(S.pos[k]); S.cubeCam.updateMatrixWorld();
      S.cubeCam.update(renderer, scene);
      S.probes[k] = S.pmrem.fromCubemap(S.cubeRT.texture, S.probes[k]);
    }
    renderer.setRenderTarget(rtPrev);
    renderer.shadowMap.autoUpdate = au;
    if (S.probes[0].width !== S.w || S.probes[0].height !== S.h) console.warn('[reflection_probes] unexpected PMREM size', S.probes[0].width, S.probes[0].height);
    S.baked = true; S.sunDir = W.sunDir; S.envI = scene.environmentIntensity;
    for (const e of S.cars) e.w = -1;
    this.blendAll(ctx, true);
    W.probes.bakeMs = Math.round(performance.now() - t0); W.probes.bakes++;
    W.probes.bakeAt = Math.round(performance.now());
  },
  blendAll(ctx, force) {
    const S = this.S, { renderer } = ctx;
    let rtPrev = null, did = false;
    for (const e of S.cars) {
      const s = (((e.car.idx % S.N) + S.N) % S.N) * S.P / S.N;
      const a = Math.floor(s) % S.P, b = (a + 1) % S.P, w = s - Math.floor(s);
      if (!force && a === e.a && b === e.b && Math.abs(w - e.w) < 1 / 24) continue;
      if (!did) { rtPrev = renderer.getRenderTarget(); did = true; }
      e.a = a; e.b = b; e.w = w;
      const u = S.blendMat.uniforms; u.tA.value = S.probes[a].texture; u.tB.value = S.probes[b].texture; u.uW.value = w; u.uK.value = S.envI;
      renderer.setRenderTarget(e.rt); renderer.render(S.qScene, S.qCam);
    }
    if (did) renderer.setRenderTarget(rtPrev);
    if (did) ctx.W.probes.blends = (ctx.W.probes.blends || 0) + 1;
  },
  frame(ctx) {
    const S = this.S; if (!S) return;
    if (!S.baked || S.sunDir !== ctx.W.sunDir) { if (ctx.W.sunDir && ctx.scene.environment) this.bake(ctx); else return; }
    this.assign(ctx); // setupGrid (race start, truck pick) may have put the live cube or null back on paint and glass
    this.blendAll(ctx, false);
  },
});
