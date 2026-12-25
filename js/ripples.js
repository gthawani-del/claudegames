// RIPPLES (PC High): a small wave-equation simulation on the GPU that follows the player.
// Trucks driving through the shallows push the water; rings spread out and fade.
import * as THREE from 'three';

export class Ripples {
  constructor(renderer, size = 256, extent = 96) {
    this.renderer = renderer; this.size = size; this.extent = extent;
    const opt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping };
    this.a = new THREE.WebGLRenderTarget(size, size, opt); this.b = new THREE.WebGLRenderTarget(size, size, opt);
    this.center = new THREE.Vector2(0, 0);
    this.drops = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tPrev: { value: null }, uShift: { value: new THREE.Vector2() }, uTexel: { value: 1 / size }, uDrops: { value: this.drops } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tPrev; uniform vec2 uShift; uniform float uTexel; uniform vec4 uDrops[8]; varying vec2 vUv;
        void main(){
          vec2 uv = vUv + uShift;
          if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0); return; }
          vec4 c = texture2D(tPrev, uv);
          float n = texture2D(tPrev, uv + vec2(uTexel, 0.0)).r + texture2D(tPrev, uv - vec2(uTexel, 0.0)).r
                  + texture2D(tPrev, uv + vec2(0.0, uTexel)).r + texture2D(tPrev, uv - vec2(0.0, uTexel)).r;
          float h = (n * 0.5 - c.g) * 0.985;
          for (int i = 0; i < 8; i++) { vec4 d = uDrops[i]; if (d.z > 0.0) { float r = length((vUv - d.xy) / uTexel); h += d.z * exp(-r*r / (d.w*d.w)); } }
          float edge = smoothstep(0.0, 0.06, min(min(vUv.x, vUv.y), min(1.0 - vUv.x, 1.0 - vUv.y)));
          gl_FragColor = vec4(h * edge, c.r * edge, 0.0, 1.0);
        }`,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
    this.sc = new THREE.Scene(); this.sc.add(this.quad); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.uniforms = { tRipple: { value: this.a.texture }, uRipple: { value: new THREE.Vector4(0, 0, extent, 1) } };
  }
  // cars: list of {x, z, speed, depth}
  step(cx, cz, cars) {
    const cell = this.extent / this.size;
    const nx = Math.round(cx / cell) * cell, nz = Math.round(cz / cell) * cell;
    const sx = (nx - this.center.x) / this.extent, sz = (nz - this.center.y) / this.extent;
    this.center.set(nx, nz);
    let k = 0;
    for (const d of this.drops) d.z = 0;
    for (const c of cars) {
      if (k >= 8 || c.depth < 0.02 || c.speed < 1) continue;
      const u = (c.x - nx) / this.extent + 0.5, v = (c.z - nz) / this.extent + 0.5;
      if (u < 0.05 || v < 0.05 || u > 0.95 || v > 0.95) continue;
      this.drops[k++].set(u, v, Math.min(0.25, c.speed * 0.012) * Math.min(1, c.depth * 4), 2.2);
    }
    this.mat.uniforms.tPrev.value = this.a.texture; this.mat.uniforms.uShift.value.set(sx, sz);
    const r = this.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(this.b); r.render(this.sc, this.cam); r.setRenderTarget(prev);
    const t = this.a; this.a = this.b; this.b = t;
    this.uniforms.tRipple.value = this.a.texture;
    this.uniforms.uRipple.value.set(nx, nz, this.extent, 1);
  }
}
