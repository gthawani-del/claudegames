// POST: the scene is drawn into an off-screen buffer, then one full-screen pass adds
// heat haze (all tiers), god rays and motion blur (PC High), soft lit dust (PC High),
// and finally tone mapping. A velocity pass for the trucks gives per-object motion blur.
import * as THREE from 'three';

export const LAYER_CARS = 2, LAYER_DUST = 3;

export class Post {
  constructor(renderer, scene, camera, high, px = {}) {
    this.px = px; this.pre = px.pre || [];
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.high = high;
    const ext = renderer.extensions;
    const half = ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float');
    this.type = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: this.type, samples: high ? 4 : 0, depthTexture: new THREE.DepthTexture(4, 4) });
    this.rt.depthTexture.type = THREE.UnsignedIntType;
    if (high) {
      this.velRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
      this.dustRT = new THREE.WebGLRenderTarget(4, 4, { type: this.type, depthBuffer: false });
      this.velMat = new THREE.ShaderMaterial({
        uniforms: { prevMVP: { value: new THREE.Matrix4() } },
        vertexShader: `uniform mat4 prevMVP; varying vec4 vCur; varying vec4 vPrev; varying float vZ;
          void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vCur = projectionMatrix * mv; vPrev = prevMVP * vec4(position,1.0); vZ = -mv.z; gl_Position = vCur; }`,
        fragmentShader: `varying vec4 vCur; varying vec4 vPrev; varying float vZ;
          void main(){ vec2 v = (vCur.xy / vCur.w - vPrev.xy / vPrev.w) * 0.5; gl_FragColor = vec4(v, vZ, 1.0); }`,
      });
      this.velCam = new THREE.PerspectiveCamera(); this.dustCam = new THREE.PerspectiveCamera();
    }
    this.uniforms = {
      tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture },
      tVel: { value: high ? this.velRT.texture : null }, tDust: { value: high ? this.dustRT.texture : null },
      uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uNear: { value: 0.1 }, uFar: { value: 4500 },
      uHaze: { value: 1 }, uGod: { value: 0 }, uMB: { value: 0 }, uSunUV: { value: new THREE.Vector2() }, uSunVis: { value: 0 },
      uSunCol: { value: new THREE.Color() }, uPrevVP: { value: new THREE.Matrix4() }, uInvVP: { value: new THREE.Matrix4() },
      ...(px.uniforms || {}),
    };
    this.quadMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false,
      defines: high ? { HIGH: 1 } : {},
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tVel; uniform sampler2D tDust;
        uniform vec2 uRes; uniform float uTime, uNear, uFar, uHaze, uGod, uMB, uSunVis; uniform vec2 uSunUV; uniform vec3 uSunCol;
        uniform mat4 uPrevVP, uInvVP;
        varying vec2 vUv;
        ${px.decl || ''}
        float linZ(float d){ float z = d*2.0 - 1.0; return 2.0*uNear*uFar / (uFar + uNear - z*(uFar - uNear)); }
        void main(){
          vec2 uv = vUv;
          float d = texture2D(tDepth, uv).r;
          float z = linZ(d);
          ${px.uv || ''}
          // heat haze: shimmer over distant sand and along the horizon
          float far = smoothstep(45.0, 420.0, z) * (d < 0.99999 ? 1.0 : 0.35);
          vec2 hz = vec2(sin(uv.y*260.0 + uTime*8.0) + 0.6*sin(uv.y*113.0 - uTime*5.3 + uv.x*40.0),
                         cos(uv.x*170.0 + uTime*6.1) * 0.5) * 0.0011 * uHaze * far;
          vec3 col = texture2D(tColor, uv + hz).rgb;
        #ifdef HIGH
          // motion blur: trucks use their own velocity, everything else is reprojected from depth
          vec2 vel;
          vec4 cv = texture2D(tVel, uv);
          if (cv.a > 0.5 && abs(cv.z - z) < 0.8) vel = cv.xy;
          else {
            vec4 wp = uInvVP * vec4(uv*2.0 - 1.0, d*2.0 - 1.0, 1.0); wp /= wp.w;
            vec4 pp = uPrevVP * wp; vec2 puv = pp.xy / pp.w * 0.5 + 0.5;
            vel = (uv - puv) * (d < 0.99999 ? 1.0 : 0.2);
          }
          vel *= uMB;
          float vl = length(vel); if (vl > 0.035) vel *= 0.035 / vl;
          if (vl > 0.0008) {
            vec3 acc = col; for (int i = 1; i < 8; i++) { float t = float(i)/7.0 - 0.5; acc += texture2D(tColor, uv + vel*t).rgb; }
            col = acc / 8.0;
          }
          // soft lit dust drawn in its own pass
          vec4 du = texture2D(tDust, uv);
          col = col * (1.0 - du.a) + du.rgb;
          // god rays: march toward the sun and gather light from open sky
          if (uGod > 0.0 && uSunVis > 0.0) {
            vec2 dir = (uSunUV - uv) / 28.0; vec2 p = uv; float acc = 0.0, w = 1.0;
            for (int i = 0; i < 28; i++) { p += dir; float sd = texture2D(tDepth, p).r; acc += (sd > 0.99999 ? 1.0 : 0.0) * w; w *= 0.965; }
            float g = acc / 28.0;
            float fall = 1.0 - smoothstep(0.0, 0.9, length((uv - uSunUV) * vec2(uRes.x/uRes.y, 1.0)));
            col += uSunCol * g * fall * uGod * uSunVis * 0.32;
          }
        #endif
          ${px.color || ''}
          float vig = smoothstep(1.25, 0.45, length(uv - 0.5));
          col *= mix(0.86, 1.0, vig);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.quadMat); this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene(); this.quadScene.add(this.quad);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.prevVP = new THREE.Matrix4(); this.vp = new THREE.Matrix4();
    this.carMeshes = [];
  }
  setSize(w, h, dpr) {
    const W = Math.floor(w * dpr), H = Math.floor(h * dpr);
    this.rt.setSize(W, H);
    if (this.high) { this.velRT.setSize(Math.ceil(W / 2), Math.ceil(H / 2)); this.dustRT.setSize(Math.ceil(W / 2), Math.ceil(H / 2)); }
    this.uniforms.uRes.value.set(W, H);
  }
  registerCars(roots) {
    if (!this.high) return;
    this.carMeshes = [];
    for (const r of roots) r.traverse(o => {
      if (!o.isMesh) return;
      o.layers.enable(LAYER_CARS);
      o.userData.prevMVP = new THREE.Matrix4(); o.userData.hasPrev = false;
      o.onBeforeRender = (ren, sc, cam, geo, mat) => {
        if (mat !== this.velMat) return;
        mat.uniforms.prevMVP.value.copy(o.userData.hasPrev ? o.userData.prevMVP : _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(o.matrixWorld));
        mat.uniformsNeedUpdate = true;
      };
      this.carMeshes.push(o);
    });
  }
  render(opts) {
    const { renderer, scene, camera, uniforms: u } = this;
    camera.updateMatrixWorld();
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    u.uNear.value = camera.near; u.uFar.value = camera.far; u.uTime.value = opts.time;
    u.uHaze.value = opts.haze; u.uGod.value = opts.god || 0; u.uMB.value = opts.mb || 0;
    u.uSunCol.value.copy(opts.sunCol);
    // sun position on screen
    _v.copy(opts.sunDir).multiplyScalar(3000).add(camera.position).project(camera);
    u.uSunUV.value.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5);
    const facing = _f.set(0, 0, -1).applyQuaternion(camera.quaternion).dot(opts.sunDir);
    u.uSunVis.value = _v.z < 1 ? THREE.MathUtils.smoothstep(facing, 0.1, 0.6) : 0;
    u.uInvVP.value.copy(this.vp).invert(); u.uPrevVP.value.copy(this.prevVP);
    const layers = camera.layers.mask;
    if (this.high) camera.layers.disable(LAYER_DUST);
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, camera);
    camera.layers.mask = layers;
    if (this.high) {
      // velocity of the trucks
      this.velCam.copy(camera); this.velCam.layers.set(LAYER_CARS);
      const bg = scene.background, ov = scene.overrideMaterial, fog = scene.fog;
      scene.background = null; scene.overrideMaterial = this.velMat; scene.fog = null;
      renderer.setRenderTarget(this.velRT); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, this.velCam);
      scene.overrideMaterial = ov; scene.fog = fog;
      // soft dust against the scene depth
      this.dustCam.copy(camera); this.dustCam.layers.set(LAYER_DUST);
      renderer.setRenderTarget(this.dustRT); renderer.clear(); renderer.render(scene, this.dustCam);
      scene.background = bg; renderer.setClearColor(0x000000, 1);
      for (const o of this.carMeshes) { o.userData.prevMVP.multiplyMatrices(this.vp, o.matrixWorld); o.userData.hasPrev = true; }
    }
    for (const f of this.pre) f(this, opts);
    renderer.setRenderTarget(null); renderer.render(this.quadScene, this.quadCam);
    this.prevVP.copy(this.vp);
  }
}
const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _m = new THREE.Matrix4();
