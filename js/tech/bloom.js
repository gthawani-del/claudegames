// Technique LD11: cheap HDR emissive bloom (group C_trucks).
// Pre-pass (post.pre, after the scene is in post.rt, linear HDR before exposure and ACES):
//   1. prefilter into a quarter-resolution target: 4 bilinear taps (a 4 x 4 box), each thresholded with a soft knee
//      (threshold uBL_T = 1.0, knee 0.5, on brightness = (luminance + max channel) / 2) and Karis-weighted so single hot pixels do not flicker
//   2. downsample to eighth resolution (4 bilinear taps over 4 x 4 quarter texels)
//   3. 3 x 3 tent blur of each level (quarter and eighth)
//   The post colour hook adds quarter x 0.55 + eighth x 0.45, times uBL_I (0.22), before vignette and tone mapping.
// Sources: anything above 1.0 in linear HDR: the sun disc, sun glints on the sea and on chrome/steel, and the truck
// lamps. The GLB trucks carry their lamps only as atlas swatch colours, so this module adds emission on the head-lamp,
// tail-lamp and amber swatches (2.0 / 1.6 / 1.0 x the swatch colour); on the code-built trucks the existing emissive
// lamp materials get emissiveIntensity 2.0 / 1.6 / 1.0. Lit sand stays below the threshold (see docs/phase3/C_trucks.md).
// Cost: four small passes (1/16 and 1/64 of the pixels, 4 to 9 taps) plus two fetches per pixel in the final pass.
// PC high on, Phone off by default. Switch: ?fx=bloom / ?nofx=bloom. Options: ?bl_t=1.0 ?bl_i=0.22 ?bl_debug=1 (shows
// the bloom only). window.__game.W.bloom.measure() returns luminance quantiles of the current frame (look-dev aid).
import { register } from './index.js';
import { chainPatch, after, truckParts, swatchGLSL, lookdev } from './rim_light.js';
const q = new URLSearchParams(location.search);
const DEBUG = q.get('bl_debug') === '1';
const U = { tBL_A: { value: null }, tBL_B: { value: null }, uBL_I: { value: +(q.get('bl_i') || 0.22) } };
const EMIT = { head: 2.0, tail: 1.6, amber: 1.0 };
const S = {};

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FS_PRE = /* glsl */`
  uniform sampler2D tSrc; uniform vec2 uTx; uniform float uT, uK; varying vec2 vUv;
  vec3 bright(vec3 c){
    c = min(c, vec3(64.0));
    // brightness: halfway between luminance and the largest channel, so saturated albedo (the red flags, red paint) under
    // full sun does not pass the threshold while lamps, glints and the sun do
    float l = 0.5 * (dot(c, vec3(0.2126, 0.7152, 0.0722)) + max(c.r, max(c.g, c.b)));
    float s = clamp(l - uT + uK, 0.0, 2.0 * uK); s = s * s / (4.0 * uK + 1e-5);
    float w = max(s, l - uT) / max(l, 1e-4);
    return c * w / (1.0 + l * 0.25);   // soft Karis weight against fireflies
  }
  void main(){
    vec3 a = bright(texture2D(tSrc, vUv + uTx * vec2(-1.0, -1.0)).rgb) + bright(texture2D(tSrc, vUv + uTx * vec2(1.0, -1.0)).rgb)
           + bright(texture2D(tSrc, vUv + uTx * vec2(-1.0, 1.0)).rgb) + bright(texture2D(tSrc, vUv + uTx * vec2(1.0, 1.0)).rgb);
    gl_FragColor = vec4(a * 0.25, 1.0);
  }`;
const FS_DOWN = /* glsl */`
  uniform sampler2D tSrc; uniform vec2 uTx; varying vec2 vUv;
  void main(){
    vec3 a = texture2D(tSrc, vUv + uTx * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTx * vec2(1.0, -1.0)).rgb
           + texture2D(tSrc, vUv + uTx * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTx * vec2(1.0, 1.0)).rgb;
    gl_FragColor = vec4(a * 0.25, 1.0);
  }`;
const FS_BLUR = /* glsl */`
  uniform sampler2D tSrc; uniform vec2 uTx; varying vec2 vUv;
  void main(){
    vec3 a = vec3(0.0); float ws = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      float w = (2.0 - abs(float(i))) * (2.0 - abs(float(j)));
      a += texture2D(tSrc, vUv + uTx * vec2(float(i), float(j)) * 1.3).rgb * w; ws += w;
    }
    gl_FragColor = vec4(a / ws, 1.0);
  }`;
const FS_LUM = /* glsl */`
  uniform sampler2D tSrc; varying vec2 vUv;
  void main(){ vec3 c = texture2D(tSrc, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(clamp(l / 8.0, 0.0, 1.0), 0.0, 0.0, 1.0); }`;

function quad(THREE, fs, uniforms) {
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); mesh.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(mesh); return { m, sc };
}

function setup(ctx, post) {
  const { THREE } = ctx;
  const opt = { type: post.type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
  S.q = new THREE.WebGLRenderTarget(4, 4, opt); S.q2 = new THREE.WebGLRenderTarget(4, 4, opt);
  S.e = new THREE.WebGLRenderTarget(4, 4, opt); S.e2 = new THREE.WebGLRenderTarget(4, 4, opt);
  S.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tx = () => ({ value: new THREE.Vector2() });
  S.pre = quad(THREE, FS_PRE, { tSrc: { value: null }, uTx: tx(), uT: { value: +(q.get('bl_t') || 1.0) }, uK: { value: 0.5 } });
  S.down = quad(THREE, FS_DOWN, { tSrc: { value: null }, uTx: tx() });
  S.blurQ = quad(THREE, FS_BLUR, { tSrc: { value: null }, uTx: tx() });
  S.blurE = quad(THREE, FS_BLUR, { tSrc: { value: null }, uTx: tx() });
  S.w = S.h = 0;
  U.tBL_A.value = S.q2.texture; U.tBL_B.value = S.e2.texture;
}
function pass(r, p, src, dst, tx) { p.m.uniforms.tSrc.value = src; if (tx) p.m.uniforms.uTx.value.copy(tx); r.setRenderTarget(dst); r.render(p.sc, S.cam); }

export default register({
  id: 'bloom', tech: 'LD11', label: 'Emissive bloom', defaults: { low: false, high: true },
  post: {
    uniforms: U,
    decl: 'uniform sampler2D tBL_A, tBL_B; uniform float uBL_I;',
    color: DEBUG
      ? 'col = col * 0.15 + (texture2D(tBL_A, vUv).rgb * 0.55 + texture2D(tBL_B, vUv).rgb * 0.45) * 4.0;'
      : 'col += (texture2D(tBL_A, vUv).rgb * 0.55 + texture2D(tBL_B, vUv).rgb * 0.45) * uBL_I;',
    pre(post) {
      if (!S.ctx) return;
      if (!S.q) setup(S.ctx, post);
      const r = post.renderer, W = post.rt.width, H = post.rt.height;
      if (W !== S.w || H !== S.h) {
        S.w = W; S.h = H;
        const qw = Math.max(1, Math.ceil(W / 4)), qh = Math.max(1, Math.ceil(H / 4)), ew = Math.max(1, Math.ceil(W / 8)), eh = Math.max(1, Math.ceil(H / 8));
        S.q.setSize(qw, qh); S.q2.setSize(qw, qh); S.e.setSize(ew, eh); S.e2.setSize(ew, eh);
        S.txF = new S.ctx.THREE.Vector2(1 / W, 1 / H); S.txQ = new S.ctx.THREE.Vector2(1 / qw, 1 / qh); S.txE = new S.ctx.THREE.Vector2(1 / ew, 1 / eh);
      }
      const prev = r.getRenderTarget();
      pass(r, S.pre, post.rt.texture, S.q, S.txF);
      pass(r, S.down, S.q.texture, S.e, S.txQ);
      pass(r, S.blurQ, S.q.texture, S.q2, S.txQ);
      pass(r, S.blurE, S.e.texture, S.e2, S.txE);
      r.setRenderTarget(prev);
      S.post = post;
    },
  },
  init(ctx) {
    S.ctx = ctx;
    const { THREE } = ctx;
    const BU = { uBL_Head: { value: EMIT.head }, uBL_Tail: { value: EMIT.tail }, uBL_Amber: { value: EMIT.amber } };
    let glb = 0, code = 0;
    for (const e of truckParts(ctx)) {
      const m = e.m;
      if (e.kind === 'glbBody') {
        chainPatch(THREE, m, 'bloom', (sh) => {
          Object.assign(sh.uniforms, BU);
          sh.fragmentShader = after(sh.fragmentShader, '#include <common>', 'uniform float uBL_Head, uBL_Tail, uBL_Amber;\n' + swatchGLSL('bl_'), 'bloom');
          sh.fragmentShader = after(sh.fragmentShader, '#include <emissivemap_fragment>', /* glsl */`
            #ifdef USE_MAP
            {
              float bl_c = bl_swatch(vMapUv, sampledDiffuseColor.rgb);
              if (bl_c > 0.5 && bl_c < 3.5) totalEmissiveRadiance += sampledDiffuseColor.rgb * (bl_c < 1.5 ? uBL_Head : (bl_c < 2.5 ? uBL_Tail : uBL_Amber));
            }
            #endif`, 'bloom');
        });
        glb++;
      } else if (m.emissive && m.emissiveIntensity > 0 && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.3) {
        const c = m.emissive;
        m.userData.bl_i0 = m.emissiveIntensity;
        m.emissiveIntensity = m.userData.bl_i1 = c.g > 0.8 ? EMIT.head : c.g < 0.2 ? EMIT.tail : EMIT.amber;
        code++;
      }
    }
    const i0 = U.uBL_I.value, codeLamps = [];
    for (const e of truckParts(ctx)) if (e.kind !== 'glbBody' && e.m.emissive && e.m.userData.bl_i0 !== undefined) codeLamps.push(e.m);
    lookdev(ctx, 'bloom', on => { U.uBL_I.value = on ? i0 : 0; BU.uBL_Head.value = on ? EMIT.head : 0; BU.uBL_Tail.value = on ? EMIT.tail : 0; BU.uBL_Amber.value = on ? EMIT.amber : 0;
      for (const m of codeLamps) m.emissiveIntensity = on ? m.userData.bl_i1 : m.userData.bl_i0; });
    ctx.W.bloom = { glbMaterials: glb, codeLamps: code, measure: () => this.measure(ctx) };
  },
  // look-dev: luminance (max of r, g, b, linear HDR before exposure) quantiles of the current frame at quarter resolution
  measure(ctx) {
    const { THREE, renderer } = ctx; if (!S.post) return null;
    const w = S.q.width, h = S.q.height;
    if (!S.lum) { S.lum = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); S.lumP = quad(THREE, FS_LUM, { tSrc: { value: null } }); }
    S.lum.setSize(w, h);
    const prev = renderer.getRenderTarget();
    pass(renderer, S.lumP, S.post.rt.texture, S.lum);
    const px = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(S.lum, 0, 0, w, h, px);
    renderer.setRenderTarget(prev);
    const v = []; for (let i = 0; i < w * h; i++) v.push(px[i * 4] / 255 * 8);
    v.sort((a, b) => a - b);
    const at = (f) => +v[Math.min(v.length - 1, Math.floor(f * v.length))].toFixed(2);
    return { p50: at(0.5), p90: at(0.9), p99: at(0.99), p999: at(0.999), max: +v[v.length - 1].toFixed(2), over1: +(v.filter(x => x > 1).length / v.length * 100).toFixed(3) };
  },
});
