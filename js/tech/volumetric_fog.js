// Technique LD10: Volumetric haze (group A_terrain).
// A low-resolution pre-pass (a quarter of the width and height) ray-marches 12 steps from the camera to the depth
// buffer (at most 900 m) through a light haze medium:
//   sea haze  thicker over and near the water, falling off with height (14 m scale) and with distance inland
//   dune dust a thin layer that hugs the ground (height texture from the game, 9 m scale) in slow drifting patches
// Each step adds in-scattered light: the fog colour as ambient plus the sun colour with a Henyey-Greenstein phase
// (g 0.55), so the haze glows toward the sun and stays thin away from it. The pass writes in-scatter (rgb) and
// transmittance (a); the post colour hook applies col = col * T + inscatter, faded in over the first 40 m so near
// objects (the trucks) stay crisp and bilinear upsampling does not halo their edges. No shadowing inside the haze.
import { register } from './index.js';
import { TERRAIN } from '../world.js';

const VF = { STEPS: 12, MAXD: 900, DIV: 4 };
const uni = { tVF_tex: { value: null }, uVF_on: { value: 0 } };
let S = null;

function setup(ctx) {
  const { THREE, post, scene } = ctx;
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: post.type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const u = {
    tDepth: { value: post.rt.depthTexture }, uInvVP: post.uniforms.uInvVP, uNear: post.uniforms.uNear, uFar: post.uniforms.uFar,
    uCam: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() },
    uFogC: { value: new THREE.Color() }, uT: { value: 0 }, uHF: { value: ctx.tex.height },
    uHFI: { value: new THREE.Vector4(TERRAIN.HALF, TERRAIN.CELL, TERRAIN.N, 0) }, uDen: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D tDepth; uniform sampler2D uHF; uniform mat4 uInvVP; uniform vec3 uCam, uSun, uSunC, uFogC;
      uniform vec4 uHFI; uniform float uT, uDen; varying vec2 vUv;
      float shoreZ(float x){ return -300.0 + 35.0*sin(x*0.006+1.0) + 18.0*sin(x*0.017+0.4); }
      float gH(vec2 p){
        vec2 f = (p + uHFI.x) / uHFI.y;
        if (f.x < 0.0 || f.y < 0.0 || f.x >= uHFI.z || f.y >= uHFI.z) return clamp((p.y - shoreZ(p.x))*0.035, -9.0, 2.2) - 2.0;
        return texelFetch(uHF, ivec2(f + 0.5), 0).r;
      }
      float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
      float dens(vec3 p){
        float inl = p.z - shoreZ(p.x);                       // metres inland from the shoreline
        float sea = exp(-max(p.y, 0.0) / 14.0) * (0.35 + 0.65 * (1.0 - smoothstep(-60.0, 260.0, inl)));
        float gh = gH(p.xz);
        vec3 q = p * 0.012 + vec3(uT * 0.05, 0.0, uT * 0.02);
        float patchy = smoothstep(0.35, 0.8, n3(q) * 0.65 + n3(q * 2.7) * 0.35);
        float dust = exp(-max(p.y - gh, 0.0) / 9.0) * patchy * smoothstep(0.0, 120.0, inl);
        return (sea * 0.0007 + dust * 0.0016) * uDen;      // extinction per metre
      }
      void main(){
        float d = texture2D(tDepth, vUv).r;
        vec4 wp = uInvVP * vec4(vUv * 2.0 - 1.0, min(d, 0.99999) * 2.0 - 1.0, 1.0); wp /= wp.w;
        vec3 rd = wp.xyz - uCam; float L = length(rd); rd /= L;
        L = d > 0.99999 ? ${VF.MAXD.toFixed(1)} : min(L, ${VF.MAXD.toFixed(1)});
        float mu = dot(rd, uSun), g = 0.55;
        float ph = (1.0 - g*g) / (12.566 * pow(1.0 + g*g - 2.0*g*mu, 1.5));
        vec3 lit = uFogC * 0.9 + uSunC * ph * 2.5;
        // steps grow with distance; a small per-pixel offset hides banding
        float j = fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00583)) * 52.98);
        float T = 1.0; vec3 S = vec3(0.0); float t0 = 0.0;
        for (int i = 0; i < ${VF.STEPS}; i++) {
          float a = (float(i) + 1.0) / ${VF.STEPS.toFixed(1)}; float t1 = L * a * a;
          float ds = t1 - t0; vec3 p = uCam + rd * mix(t0, t1, j);
          float s = dens(p) * ds;
          float e = exp(-s);
          S += T * (1.0 - e) * lit; T *= e; t0 = t1;
        }
        gl_FragColor = vec4(S, T);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); quad.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(quad);
  S = { rt, u, mat, sc, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene, camera: ctx.camera, W: ctx.W, sun: ctx.sun, shared: ctx.shared };
  uni.tVF_tex.value = rt.texture;
}

export default register({
  id: 'volumetric_fog', tech: 'LD10', label: 'Volumetric haze', defaults: { low: false, high: true },
  post: {
    uniforms: uni,
    decl: 'uniform sampler2D tVF_tex; uniform float uVF_on;',
    color: `if (uVF_on > 0.5) { vec4 vf = texture2D(tVF_tex, uv); float k = smoothstep(0.0, 40.0, z); col = mix(col, col * vf.a + vf.rgb, k); }`,
    pre(post, opts) {
      if (!S) return;
      const W = Math.max(1, Math.ceil(post.rt.width / VF.DIV)), H = Math.max(1, Math.ceil(post.rt.height / VF.DIV));
      if (S.rt.width !== W || S.rt.height !== H) S.rt.setSize(W, H);
      const u = S.u;
      u.tDepth.value = post.rt.depthTexture;
      u.uCam.value.copy(post.camera.position); u.uSun.value.copy(opts.sunDir || S.W.sunDir);
      u.uSunC.value.copy(opts.sunCol || S.sun.color);
      if (S.scene.fog) u.uFogC.value.copy(S.scene.fog.color);
      u.uT.value = opts.time || 0;
      // golden hour: the sun is low and right in the haze, keep it a touch thinner
      u.uDen.value = (S.W.sunDir && S.W.sunDir.y < 0.4) ? 0.8 : 1.0;
      post.renderer.setRenderTarget(S.rt); post.renderer.render(S.sc, S.cam);
      uni.uVF_on.value = 1;
    },
  },
  init(ctx) { setup(ctx); },
});
