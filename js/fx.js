// EFFECTS: pooled dust and spray particles, and tyre tracks pressed into the sand.
import * as THREE from 'three';
import { LAYER_DUST } from './post.js';

function puffTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  for (let k = 0; k < 9; k++) {
    const x = 32 + Math.cos(k * 2.4) * 9 * (k % 3) / 2, y = 32 + Math.sin(k * 2.4) * 9 * (k % 3) / 2, r = 18 - (k % 3) * 3;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c); return t;
}

export class Particles {
  constructor(scene, max, opts = {}) {
    this.max = max; this.head = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max).fill(1);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.a0 = new Float32Array(max);
    this.grav = new Float32Array(max); this.drag = new Float32Array(max);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max); this.col = new Float32Array(max * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const seed = new Float32Array(max); for (let i = 0; i < max; i++) seed[i] = (i * 0.6180339) % 1;
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.geo = g;
    const soft = !!opts.soft;
    this.uniforms = {
      uTex: { value: puffTexture() }, uNoise: { value: opts.noise || null }, uScale: { value: 600 }, uLight: { value: new THREE.Color(1, 1, 1) },
      uSunV: { value: new THREE.Vector3(0, 1, 0) }, uTime: opts.uTime || { value: 0 },
      tDepth: { value: opts.depth || null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 4500 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), transparent: true, depthWrite: false, depthTest: !soft, fog: true,
      defines: soft ? { SOFT: 1 } : {},
      ...(soft ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } : {}),
      vertexShader: `#include <fog_pars_vertex>
        attribute float aSize; attribute float aAlpha; attribute vec3 aCol; attribute float aSeed; uniform float uScale;
        varying float vA; varying vec3 vC; varying float vSeed; varying float vZ;
        void main(){ vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = min(aSize * uScale / max(-mvPosition.z, 0.5), 512.0); vA = aAlpha; vC = aCol; vSeed = aSeed; vZ = -mvPosition.z;
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <fog_pars_fragment>
        uniform sampler2D uTex; uniform sampler2D uNoise; uniform vec3 uLight; uniform vec3 uSunV; uniform float uTime;
        uniform sampler2D tDepth; uniform vec2 uRes; uniform float uNear, uFar;
        varying float vA; varying vec3 vC; varying float vSeed; varying float vZ;
        float linZ(float d){ float z = d*2.0 - 1.0; return 2.0*uNear*uFar / (uFar + uNear - z*(uFar - uNear)); }
        void main(){
          vec2 pc = gl_PointCoord;
          float a = texture2D(uTex, pc).a * vA;
          float n = texture2D(uNoise, pc*0.55 + vec2(vSeed*7.0, vSeed*3.0) + uTime*0.025).a;
          a *= 0.45 + 1.1*n;
          if (a < 0.004) discard;
          // light the puff from the sun side, and let it glow when the camera looks toward the sun
          vec2 q = pc*2.0 - 1.0; q.y = -q.y;
          vec3 L = normalize(uSunV);
          float lit = 0.72 + 0.38*dot(normalize(vec3(q, 0.7)), L);
          float fwd = pow(max(-L.z, 0.0), 5.0);
          vec3 c = vC * uLight * (lit + fwd*0.9*(1.0 - n*0.5));
        #ifdef SOFT
          float sz = linZ(texture2D(tDepth, gl_FragCoord.xy / uRes).r);
          if (vZ > sz) discard;
          a *= clamp((sz - vZ) / 1.6, 0.0, 1.0);
        #endif
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
          #include <fog_fragment>
        #ifdef SOFT
          gl_FragColor.rgb *= gl_FragColor.a;
        #endif
        }`,
    });
    Object.assign(mat.uniforms, this.uniforms);
    this.points = new THREE.Points(g, mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
    if (soft) this.points.layers.set(LAYER_DUST);
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 1.2) {
    const i = this.head; this.head = (this.head + 1) % this.max;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b; this.grav[i] = grav; this.drag[i] = drag;
  }
  update(dt) {
    const P = this.pos, V = this.vel;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const t = 1 - this.life[i] / this.maxLife[i];
      const dr = Math.exp(-this.drag[i] * dt);
      V[i * 3] *= dr; V[i * 3 + 2] *= dr; V[i * 3 + 1] = V[i * 3 + 1] * dr - this.grav[i] * dt;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(t);
      this.alpha[i] = this.a0[i] * Math.min(1, t * 6) * (1 - t) * (1 - t);
    }
    for (const k of ['position', 'aSize', 'aAlpha', 'aCol']) this.geo.attributes[k].needsUpdate = true;
  }
  clear() { this.life.fill(0); }
}

export class TyreTracks {
  constructor(scene, strips, segs, ground) {
    this.strips = strips; this.segs = segs; this.ground = ground;
    const nv = strips * segs * 6;
    this.pos = new Float32Array(nv * 3); this.birth = new Float32Array(nv).fill(-1e4); this.str = new Float32Array(nv);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aBirth', new THREE.BufferAttribute(this.birth, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aStr', new THREE.BufferAttribute(this.str, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.uTime = { value: 0 };
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), transparent: true, depthWrite: false, fog: true,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: `#include <fog_pars_vertex>
        attribute float aBirth; attribute float aStr; uniform float uTime; varying float vA;
        void main(){ vec4 mvPosition = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mvPosition;
          vA = aStr * clamp(1.0 - (uTime - aBirth)/70.0, 0.0, 1.0);
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <fog_pars_fragment>
        varying float vA;
        void main(){ gl_FragColor = vec4(0.36, 0.27, 0.18, vA * 0.42);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    mat.uniforms.uTime = this.uTime;
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.state = Array.from({ length: strips }, () => ({ head: 0, last: null }));
  }
  // add a point for one strip; breaks the strip when the wheel is off the ground
  add(strip, x, z, dirx, dirz, onGround, strength, now) {
    const st = this.state[strip];
    if (!onGround || strength < 0.03) { st.last = null; return; }
    const y = this.ground.height(x, z) + 0.035;
    const w = 0.17, lx = -dirz * w, lz = dirx * w;
    const cur = [x + lx, y, z + lz, x - lx, y, z - lz];
    if (!st.last) { st.last = cur; st.lx = x; st.lz = z; return; }
    if ((x - st.lx) ** 2 + (z - st.lz) ** 2 < 0.55 * 0.55) return;
    const L = st.last, base = (strip * this.segs + st.head) * 6;
    const quad = [L[0], L[1], L[2], L[3], L[4], L[5], cur[0], cur[1], cur[2], L[3], L[4], L[5], cur[3], cur[4], cur[5], cur[0], cur[1], cur[2]];
    this.pos.set(quad, base * 3);
    for (let k = 0; k < 6; k++) { this.birth[base + k] = now; this.str[base + k] = strength; }
    const ap = this.geo.attributes;
    ap.position.addUpdateRange(base * 3, 18); ap.position.needsUpdate = true;
    ap.aBirth.addUpdateRange(base, 6); ap.aBirth.needsUpdate = true;
    ap.aStr.addUpdateRange(base, 6); ap.aStr.needsUpdate = true;
    st.head = (st.head + 1) % this.segs; st.last = cur; st.lx = x; st.lz = z;
  }
  clear() { this.birth.fill(-1e4); this.geo.attributes.aBirth.needsUpdate = true; for (const s of this.state) s.last = null; }
}
