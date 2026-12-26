// Technique LD7: Planar reflection on wet sand and sea (group B_water).
// A second camera, mirrored about the mean water level (y = 0.06 m), renders the world into a small target
// (quarter width and quarter height of the main buffer by default). It sees a reduced layer set: the sky
// (with its clouds), the coarse "lite" terrain and outer dunes from reflection_probes.js (a cheap lit-sand shader),
// and the trucks with their real materials. Everything below y = 0.16 m is cut by an oblique near plane, so the
// seabed and the swash itself never show up in the reflection. No particles, props or flora.
//   Sea: the reflection replaces the analytic sky colour in the existing Fresnel term, distorted by the wave normal.
//   Wet sand: in the swash band (from 0.24 m above the moving swash line to 0.18 m below it) the terrain's
//   indirect specular is replaced by the reflection times a water-film Fresnel (F0 = 0.02); dry sand gets none.
//   The target is looked up through the mirror camera's own view-projection matrix (projective texturing), so when
//   it is refreshed only every Nth frame the reflection stays put in the world instead of swimming on screen.
//   Other cameras (live cube map, probe bakes) more than 3-8 m from the eye that rendered it fade back to the sky term.
// Default: PC high on, refreshed every 2nd frame at 1/4 x 1/4 resolution. Phone off (if forced on: every 3rd frame).
// Switch: ?fx=planar_reflection / ?nofx=planar_reflection. Options: ?pr_scale=0.25, ?pr_every=2.
import { register } from './index.js';
import { liteWorld, BW_LAYER_LAND, BW_LAYER_CARS } from './reflection_probes.js';

const q = new URLSearchParams(location.search);
const MIRROR_Y = 0.06, CLIP_Y = 0.16;
const PR_DECL = /* glsl */`
uniform sampler2D uPR_Tex; uniform mat4 uPR_Mat; uniform vec3 uPR_Eye; uniform vec4 uPR_P;
vec3 pr_fetch(vec3 wp, vec2 dn, out float k){
  vec4 c = uPR_Mat * vec4(wp.x, uPR_P.z, wp.z, 1.0);
  vec2 uv = c.xy / max(c.w, 1e-4) + dn * uPR_P.y;
  vec2 e = min(uv, 1.0 - uv);
  k = uPR_P.x * step(0.0, c.w) * smoothstep(0.0, 0.05, min(e.x, e.y)) * (1.0 - smoothstep(3.0, 8.0, distance(cameraPosition, uPR_Eye)));
  return texture2D(uPR_Tex, clamp(uv, 0.002, 0.998)).rgb;
}`;

export default register({
  id: 'planar_reflection', tech: 'LD7', label: 'Planar reflection on wet sand and sea', defaults: { low: false, high: true },
  init(ctx) {
    const { THREE, W, tier } = ctx;
    const S = this.S = { n: 0 };
    S.scale = +(q.get('pr_scale') || 0.25);
    S.every = Math.max(1, +(q.get('pr_every') || (tier.high ? 2 : 3)));
    liteWorld(ctx);
    S.rt = new THREE.WebGLRenderTarget(4, 4, { type: ctx.post.type, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    S.cam = new THREE.PerspectiveCamera(); S.cam.layers.set(BW_LAYER_LAND); S.cam.layers.enable(BW_LAYER_CARS);
    for (const c of ctx.cars) c.model.root.traverse(o => o.layers.enable(BW_LAYER_CARS));
    S.U = {
      uPR_Tex: { value: S.rt.texture }, uPR_Mat: { value: new THREE.Matrix4() }, uPR_Eye: { value: new THREE.Vector3(1e9, 0, 0) },
      uPR_P: { value: new THREE.Vector4(0, 0.35, MIRROR_Y, q.get('pr_debug') ? 1 : 0) },
    };
    S.v = { n: new THREE.Vector3(0, 1, 0), rp: new THREE.Vector3(0, MIRROR_Y, 0), cp: new THREE.Vector3(), rot: new THREE.Matrix4(), view: new THREE.Vector3(), look: new THREE.Vector3(), target: new THREE.Vector3(), plane: new THREE.Plane(), clip: new THREE.Vector4(), qv: new THREE.Vector4() };
    W.planar = { scale: S.scale, every: S.every, renders: 0, size: [0, 0] };
    const U = S.U;
    // sea (ShaderMaterial): swap the analytic sky colour in the Fresnel term for the reflection
    const sm = ctx.sea.material, prevS = sm.onBeforeCompile;
    sm.onBeforeCompile = function prSea(sh, r) {
      if (prevS) prevS.call(this, sh, r);
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader
        .replace('void main(){', PR_DECL + '\nvoid main(){')
        .replace('float sr = max(dot(R, uSunDir), 0.0);', `vec3 prDelta = vec3(0.0); { // planar_reflection
          float prK; vec3 prC = pr_fetch(vWp, N.xz, prK);
          prDelta = (prC - skyColor(R)) * vec3(0.85,0.95,1.08) * fres * 0.55 * prK;
          col += prDelta;
          if (uPR_P.w > 0.5) col = mix(vec3(1.0,0.0,1.0), prC, prK); // ?pr_debug=1: show the raw reflection
        }
        float sr = max(dot(R, uSunDir), 0.0);`)
        // a reflection sits on the surface, so it should not fade with the water's transparency: give back part of
        // what the alpha blend takes away in the very shallow, see-through water
        .replace('gl_FragColor = vec4(col, alpha);', `col += prDelta * (1.0 / max(alpha, 0.3) - 1.0) * 0.6;
        gl_FragColor = vec4(col, alpha);`);
    };
    const sk0 = sm.customProgramCacheKey.bind(sm); sm.customProgramCacheKey = () => sk0() + '|planar_reflection';
    sm.needsUpdate = true;
    // terrain (MeshStandardMaterial, shared by the main terrain and the outer ring): wet-film reflection
    const tm = ctx.terrainMat, prevT = tm.onBeforeCompile;
    tm.onBeforeCompile = function prTerrain(sh, r) {
      if (prevT) prevT.call(this, sh, r);
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + PR_DECL)
        .replace('#include <aomap_fragment>', `{ // planar_reflection: wet sand in the swash band mirrors the world
          float prL = swashLevel(vWp.x, uTime);
          float prW = smoothstep(prL + 0.24, prL + 0.03, vWp.y) * (1.0 - smoothstep(prL - 0.03, prL - 0.18, vWp.y));
          if (prW > 0.002) {
            vec3 prV = normalize(cameraPosition - vWp);
            float prF = 0.02 + 0.98 * pow(1.0 - clamp(prV.y, 0.0, 1.0), 5.0);
            float prK; vec3 prC = pr_fetch(vWp, vec2(0.0), prK);
            reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, prC * prF, prW * prK);
          }
        }
        #include <aomap_fragment>`);
    };
    const tk0 = tm.customProgramCacheKey.bind(tm); tm.customProgramCacheKey = () => tk0() + '|planar_reflection';
    tm.needsUpdate = true;
    S.mats = [sm, tm];
  },
  frame(ctx) {
    const S = this.S; if (!S) return;
    if (!S.keyFixed) { // setupCSM() replaced the terrain material's cache key after init; put our suffix back
      S.keyFixed = true;
      for (const m of S.mats) { const k = m.customProgramCacheKey.bind(m); if (!k().includes('|planar_reflection')) m.customProgramCacheKey = () => k() + '|planar_reflection'; }
    }
    if ((S.n++ % S.every) !== 0) return;
    const { renderer, scene, camera, post, THREE } = ctx, v = S.v, U = S.U;
    const w = Math.max(16, Math.round(post.rt.width * S.scale)), h = Math.max(16, Math.round(post.rt.height * S.scale));
    if (S.rt.width !== w || S.rt.height !== h) { S.rt.setSize(w, h); ctx.W.planar.size = [w, h]; }
    camera.updateMatrixWorld();
    v.cp.setFromMatrixPosition(camera.matrixWorld);
    if (v.cp.y < CLIP_Y + 0.05) { U.uPR_P.value.x = 0; return; }
    v.rot.extractRotation(camera.matrixWorld);
    // mirror the eye and the look target about the plane y = MIRROR_Y (as three.js Reflector does)
    v.view.subVectors(v.rp, v.cp).reflect(v.n).negate().add(v.rp);
    v.look.set(0, 0, -1).applyMatrix4(v.rot).add(v.cp);
    v.target.subVectors(v.rp, v.look).reflect(v.n).negate().add(v.rp);
    const c = S.cam;
    c.position.copy(v.view); c.up.set(0, 1, 0).applyMatrix4(v.rot).reflect(v.n); c.lookAt(v.target);
    c.near = camera.near; c.far = camera.far; c.updateMatrixWorld();
    c.projectionMatrix.copy(camera.projectionMatrix);
    // the lookup matrix (before the oblique clip changes the projection)
    U.uPR_Mat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // oblique near plane: cut everything below y = CLIP_Y
    v.plane.setFromNormalAndCoplanarPoint(v.n, v.rp.set(0, CLIP_Y, 0)); v.rp.set(0, MIRROR_Y, 0);
    v.plane.applyMatrix4(c.matrixWorldInverse);
    v.clip.set(v.plane.normal.x, v.plane.normal.y, v.plane.normal.z, v.plane.constant);
    const e = c.projectionMatrix.elements;
    v.qv.set((Math.sign(v.clip.x) + e[8]) / e[0], (Math.sign(v.clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    v.clip.multiplyScalar(2 / v.clip.dot(v.qv));
    e[2] = v.clip.x; e[6] = v.clip.y; e[10] = v.clip.z + 1; e[14] = v.clip.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const au = renderer.shadowMap.autoUpdate, prev = renderer.getRenderTarget();
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(S.rt); renderer.clear(); renderer.render(scene, c);
    renderer.setRenderTarget(prev); renderer.shadowMap.autoUpdate = au;
    U.uPR_Eye.value.copy(v.cp); U.uPR_P.value.x = 1;
    ctx.W.planar.renders++;
    void THREE;
  },
});
