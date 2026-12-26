// Technique 33: Impostor rendering (group E_perf).
// Far date palms, crowd and camels are drawn as camera-facing billboards; the real instanced meshes are kept only
// near the camera.
// - Capture at load: each prop's real geometry and texture are rendered with a render-to-texture into an atlas of
//   8 view angles around its vertical axis (orthographic, horizontal view): one albedo atlas (sRGB, mipmapped) and
//   one normal atlas (normals in the capture camera's frame).
// - Billboards: one InstancedMesh per prop with a 2-triangle quad that turns about the vertical axis to face the
//   camera. The two nearest view angles for the camera's direction relative to each instance's own yaw are blended,
//   and lit as a MeshStandardMaterial with the captured normals (so time of day, cascaded shadows and fog still apply).
//   They cast shadows through a matching depth material (the billboard faces the sun in the shadow pass).
// - Crossover: in a band of 20 to 30 m both are drawn with complementary screen-door dithering (the real mesh
//   discards the pixels the impostor keeps), driven by a per-instance fade value, so there is no pop.
// - Instance colours (crowd clothing) carry over, the captures are taken in white.
// Not done: frond translucency (back light through the leaves) is not reproduced on the billboards.
// Options: ?imp_dist=1.5 multiplies the switch distances, ?imp_debug=1 tints impostors magenta.
import { register } from './index.js';
import { findProps, InstRouter } from './distance_cull.js';

const q = new URLSearchParams(location.search);
const DS = parseFloat(q.get('imp_dist')) || 1, DEBUG = q.get('imp_debug') === '1';
const K = 8;
const KINDS = {
  palm: { px: 256, rough: 0.8, low: [60, 80], high: [100, 130] },
  crowd: { px: 128, rough: 0.9, low: [45, 65], high: [70, 95] },
  camels: { px: 128, rough: 0.95, low: [60, 80], high: [90, 120] },
};
const S = { on: false, sets: [] };

const DITHER = `float eimp_dither(){ return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }`;

// screen-door fade on the real meshes: discard where the impostor draws
function patchReal(THREE, mat) {
  if (mat.userData.eImpPatched) return; mat.userData.eImpPatched = true;
  const prev = mat.onBeforeCompile && mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? mat.onBeforeCompile : null;
  mat.onBeforeCompile = function eImpReal(sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float eImpF; varying float vEImpF;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEImpF = eImpF;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEImpF;\n' + DITHER)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vEImpF > 0.0 && eimp_dither() < vEImpF) discard;');
  };
  const k0 = mat.customProgramCacheKey.bind(mat); mat.customProgramCacheKey = () => k0() + '|eimpR';
  mat.needsUpdate = true;
}

const VERT_DECL = `attribute float eImpF; attribute vec2 eImpC; uniform float eImpK;
  varying float vEImpF; varying vec2 vEImpUv0; varying vec2 vEImpUv1; varying float vEImpB; varying vec3 vEImpR; varying vec3 vEImpFw;`;
const VERT_BODY = (depth) => `
  {
    mat4 eM = modelMatrix * instanceMatrix;
    vec3 eC = eM[3].xyz;
    float eSx = length(eM[0].xyz), eSy = length(eM[1].xyz);
    // toward the viewer: the camera position for the main pass; the view direction in the shadow pass (orthographic,
    // and three.js does not set cameraPosition for depth materials)
    ${depth ? 'vec2 eD = vec2(viewMatrix[0][2], viewMatrix[2][2]);' : 'vec2 eD = cameraPosition.xz - eC.xz;'}
    float eL = length(eD);
    vec2 eT = eL > 1e-4 ? eD / eL : vec2(0.0, 1.0);
    vec3 eR = vec3(eT.y, 0.0, -eT.x);
    vec3 eW = eC + eR * (position.x * eSx) + vec3(0.0, position.y * eSy, 0.0);
    mat4 eMi = inverse(eM);
    transformed = (eMi * vec4(eW, 1.0)).xyz;
    vec3 eLc = mat3(eMi) * vec3(eT.x, 0.0, eT.y);
    float eF = mod(atan(eLc.x, eLc.z) / 6.2831853 * eImpK + eImpK, eImpK);
    float eF0 = floor(eF), eF1 = mod(eF0 + 1.0, eImpK);
    vEImpB = eF - eF0;
    vEImpUv0 = vec2((eF0 + eImpC.x) / eImpK, eImpC.y);
    vEImpUv1 = vec2((eF1 + eImpC.x) / eImpK, eImpC.y);
    vEImpR = eR; vEImpFw = vec3(eT.x, 0.0, eT.y); vEImpF = eImpF;
    ${depth ? '#ifdef USE_MAP\n vMapUv = vEImpB < 0.5 ? vEImpUv0 : vEImpUv1;\n #endif' : ''}
  }`;

function impostorMaterial(THREE, alb, nrm, kind) {
  const m = new THREE.MeshStandardMaterial({ color: DEBUG ? 0xff60ff : 0xffffff, roughness: kind.rough, metalness: 0 });
  m.shadowSide = THREE.DoubleSide; // the shadow pass would otherwise draw only back faces of the quad
  // three.js copies map and alphaTest from this material onto the custom depth material in the shadow pass,
  // so they are set here too (the colour pass replaces map_fragment and does not use them)
  m.map = alb; m.alphaTest = 0.5;
  const U = { eImpAlb: { value: alb }, eImpNrm: { value: nrm }, eImpK: { value: K } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_DECL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT_BODY(false));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D eImpAlb; uniform sampler2D eImpNrm;
      varying float vEImpF; varying vec2 vEImpUv0; varying vec2 vEImpUv1; varying float vEImpB; varying vec3 vEImpR; varying vec3 vEImpFw;
      ${DITHER}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vEImpF < 1.0 && eimp_dither() >= vEImpF) discard;')
      .replace('#include <map_fragment>', `
      vec4 eAl = mix(texture2D(eImpAlb, vEImpUv0), texture2D(eImpAlb, vEImpUv1), vEImpB);
      if (eAl.a < 0.4) discard;
      diffuseColor.rgb *= eAl.rgb / max(eAl.a, 0.4);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec3 eN = mix(texture2D(eImpNrm, vEImpUv0).xyz, texture2D(eImpNrm, vEImpUv1).xyz, vEImpB) * 2.0 - 1.0;
        eN = normalize(eN + vec3(0.0, 0.0, 1e-3));
        vec3 eNw = normalize(vEImpR * eN.x + vec3(0.0, 1.0, 0.0) * eN.y + vEImpFw * eN.z);
        normal = normalize((viewMatrix * vec4(eNw, 0.0)).xyz);
      }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      { // leaf translucency as in flora.js, weighted by the mask captured in the normal atlas alpha
        float eTr = mix(texture2D(eImpNrm, vEImpUv0).a, texture2D(eImpNrm, vEImpUv1).a, vEImpB);
        vec3 Ld = directionalLights[0].direction;
        float back = pow(saturate(dot(-geometryViewDir, Ld)), 3.0);
        float wrap = saturate(dot(-normal, Ld)) * 0.5;
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.95, 0.6) * directionalLights[0].color * (back + wrap) * eTr;
      }
      #endif`);
  };
  m.customProgramCacheKey = () => 'eimp';
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: alb, alphaTest: 0.5 });
  d.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_DECL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT_BODY(true));
  };
  d.customProgramCacheKey = () => 'eimpD';
  return { m, d };
}

// render the parts from K directions into an albedo atlas and a normal atlas
function capture(THREE, renderer, parts, px) {
  const box = new THREE.Box3(), v = new THREE.Vector3();
  let r = 0;
  for (const p of parts) {
    const pa = p.geo.attributes.position;
    for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); box.expandByPoint(v); r = Math.max(r, Math.hypot(v.x, v.z)); }
  }
  r *= 1.04; const y0 = box.min.y - 0.02, y1 = box.max.y + 0.05, h = y1 - y0;
  const fh = px, fw = Math.max(16, Math.ceil(px * 2 * r / h / 4) * 4);
  const mk = (srgb) => {
    const t = new THREE.WebGLRenderTarget(fw * K, fh, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    if (srgb) t.texture.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const rtA = mk(true), rtN = mk(false);
  const scA = new THREE.Scene(), scN = new THREE.Scene();
  for (const p of parts) {
    const map = p.mat.map || null, at = p.mat.alphaTest || 0;
    const common = { side: THREE.DoubleSide, uniforms: { map: { value: map }, uColor: { value: p.mat.color.clone() }, uAT: { value: at }, uHas: { value: map ? 1 : 0 }, uTr: { value: p.tr || 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }' };
    const head = 'uniform sampler2D map; uniform vec3 uColor; uniform float uAT; uniform float uHas; uniform float uTr; varying vec2 vUv; varying vec3 vN;\n';
    const alpha = 'vec4 c = vec4(uColor, 1.0); if (uHas > 0.5) c *= texture2D(map, vUv); if (c.a < max(uAT, 0.02)) discard;';
    const mA = new THREE.ShaderMaterial({ ...common, fragmentShader: head + `void main(){ ${alpha} gl_FragColor = vec4(c.rgb, 1.0); }` });
    const mN = new THREE.ShaderMaterial({ ...common, fragmentShader: head + `void main(){ ${alpha} vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; if (n.z < 0.0) n.z = -n.z * 0.3; gl_FragColor = vec4(normalize(n) * 0.5 + 0.5, uTr); }` });
    if (!p.geo.attributes.uv) p.geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.geo.attributes.position.count * 2), 2));
    scA.add(new THREE.Mesh(p.geo, mA)); scN.add(new THREE.Mesh(p.geo, mN));
  }
  const cam = new THREE.OrthographicCamera(-r, r, y1, y0, 0.05, r * 6 + 10);
  const prevRT = renderer.getRenderTarget(), prevAuto = renderer.autoClear, prevCol = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
  const prevTM = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = true;
  for (const [rt, sc, clear] of [[rtA, scA, 0x806a4c], [rtN, scN, 0x8080ff]]) {
    renderer.setClearColor(clear, 0);
    rt.scissorTest = false; rt.viewport.set(0, 0, fw * K, fh); renderer.setRenderTarget(rt); renderer.clear();
    for (let k = 0; k < K; k++) {
      const th = k / K * Math.PI * 2, D = r * 3 + 5;
      cam.position.set(Math.sin(th) * D, 0, Math.cos(th) * D); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      rt.viewport.set(k * fw, 0, fw, fh); rt.scissor.set(k * fw, 0, fw, fh); rt.scissorTest = true;
      renderer.setRenderTarget(rt); renderer.render(sc, cam);
    }
    rt.scissorTest = false; rt.viewport.set(0, 0, fw * K, fh);
  }
  renderer.setRenderTarget(prevRT); renderer.autoClear = prevAuto; renderer.setClearColor(prevCol, prevA); renderer.toneMapping = prevTM;
  for (const sc of [scA, scN]) sc.traverse(o => { if (o.isMesh) o.material.dispose(); });
  // billboard quad: x in [-r, r], y in [y0, y1], corner coordinates in eImpC
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-r, y0, 0, r, y0, 0, -r, y1, 0, r, y1, 0]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.setAttribute('eImpC', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (y0 + y1) / 2, 0), Math.hypot(r, h / 2));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-r, y0, -r), new THREE.Vector3(r, y1, r));
  return { alb: rtA.texture, nrm: rtN.texture, quad: g, size: [fw * K, fh], r, h, rts: [rtA, rtN] };
}

export default register({
  id: 'impostors', tech: 33, label: 'Impostor rendering', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, renderer, scene, W } = ctx;
    const P = findProps(scene);
    const hi = ctx.tier.high;
    W.ePerf = W.ePerf || {}; W.ePerf.impostors = {};
    const groups = [];
    if (P.palmTrunk && P.palmFrond) groups.push({ name: 'palm', srcs: [P.palmTrunk, P.palmFrond] });
    if (P.crowd) groups.push({ name: 'crowd', srcs: [P.crowd] });
    if (P.camels) groups.push({ name: 'camels', srcs: [P.camels] });
    for (const gdef of groups) {
      const kind = KINDS[gdef.name];
      if (gdef.srcs.some(s => s.userData.ePerfOwner)) continue;
      try {
        const cap = capture(THREE, renderer, gdef.srcs.map(s => ({ geo: s.geometry, mat: s.material, tr: s === P.palmFrond ? 0.75 : 0 })), kind.px);
        const { m, d } = impostorMaterial(THREE, cap.alb, cap.nrm, kind);
        const src0 = gdef.srcs[0], n = src0.count;
        const qg = cap.quad.clone();
        qg.setAttribute('eImpF', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
        const imp = new THREE.InstancedMesh(qg, m, n);
        imp.customDepthMaterial = d; imp.castShadow = src0.castShadow; imp.receiveShadow = true; imp.name = 'eimp_' + gdef.name; imp.userData.ePerfMade = true;
        if (src0.instanceColor) imp.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
        src0.parent.add(imp);
        const reals = gdef.srcs.map(s => {
          s.userData.ePerfOwner = 'impostors';
          s.geometry.setAttribute('eImpF', new THREE.InstancedBufferAttribute(new Float32Array(s.instanceMatrix.count), 1).setUsage(THREE.DynamicDrawUsage));
          patchReal(THREE, s.material);
          return new InstRouter(THREE, s, [s]);
        });
        const rImp = new InstRouter(THREE, src0, [imp]);
        const [a, b] = (hi ? kind.high : kind.low).map(v => v * DS);
        S.sets.push({ name: gdef.name, reals, rImp, imp, a, b });
        W.ePerf.impostors[gdef.name] = { atlas: cap.size, instances: n, band: [a, b] };
      } catch (e) { console.info('[impostors] ' + gdef.name + ' skipped:', e.message); }
    }
    S.on = S.sets.length > 0;
  },
  frame(ctx) {
    if (!S.on) return;
    const cam = ctx.camera.position;
    if (S.last && S.last.distanceToSquared(cam) < 0.06) return;
    S.last = (S.last || cam.clone()).copy(cam);
    for (const s of S.sets) {
      const { a, b } = s, r0 = s.rImp, f = new Float32Array(r0.n);
      for (let i = 0; i < r0.n; i++) { const d = Math.sqrt(r0.dist2(i, cam)); f[i] = d <= a ? 0 : d >= b ? 1 : (d - a) / (b - a); }
      const fa = s.imp.geometry.attributes.eImpF;
      const w = r0.route((i) => f[i] > 0 ? 0 : -1, (t, k, i) => { fa.array[k] = f[i]; });
      fa.needsUpdate = true;
      let nr = 0;
      for (const r of s.reals) {
        const ra = r.src.geometry.attributes.eImpF;
        nr = r.route((i) => f[i] < 1 ? 0 : -1, (t, k, i) => { ra.array[k] = f[i]; })[0];
        ra.needsUpdate = true;
      }
      ctx.W.ePerf.impostors[s.name].drawn = { real: nr, impostor: w[0] };
    }
  },
});
