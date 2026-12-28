import * as THREE from '../vendor/three.module.js';

// A small hand-rolled bloom, not three.js's EffectComposer/UnrealBloomPass (those live in
// examples/jsm, which would mean vendoring and rewiring several more files for one
// effect) — bright-pass threshold -> separable blur -> additive composite, the same shape
// every "add a little bloom" implementation takes under the hood.

const quadScene = new THREE.Scene();
const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quadGeo = new THREE.PlaneGeometry(2, 2);
const quadMesh = new THREE.Mesh(quadGeo, null);
quadScene.add(quadMesh);

function runPass(renderer, material, target) {
  quadMesh.material = material;
  renderer.setRenderTarget(target);
  renderer.render(quadScene, quadCamera);
}

const brightMaterial = new THREE.ShaderMaterial({
  uniforms: { tScene: { value: null }, threshold: { value: 0.65 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tScene;
    uniform float threshold;
    void main() {
      vec3 c = texture2D(tScene, vUv).rgb;
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float knee = smoothstep(threshold, threshold + 0.2, lum);
      gl_FragColor = vec4(c * knee, 1.0);
    }
  `,
});

function makeBlurMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { tInput: { value: null }, direction: { value: new THREE.Vector2(1, 0) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D tInput;
      uniform vec2 direction;
      void main() {
        vec4 sum = texture2D(tInput, vUv) * 0.227027;
        sum += texture2D(tInput, vUv + direction * 1.3846) * 0.3162162;
        sum += texture2D(tInput, vUv - direction * 1.3846) * 0.3162162;
        sum += texture2D(tInput, vUv + direction * 3.2308) * 0.0702703;
        sum += texture2D(tInput, vUv - direction * 3.2308) * 0.0702703;
        gl_FragColor = vec4(sum.rgb, 1.0);
      }
    `,
  });
}
const blurMaterialH = makeBlurMaterial();
const blurMaterialV = makeBlurMaterial();

const compositeMaterial = new THREE.ShaderMaterial({
  uniforms: { tScene: { value: null }, tBloom: { value: null }, strength: { value: 0.6 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tScene;
    uniform sampler2D tBloom;
    uniform float strength;
    void main() {
      vec3 base = texture2D(tScene, vUv).rgb;
      vec3 bloom = texture2D(tBloom, vUv).rgb;
      gl_FragColor = vec4(base + bloom * strength, 1.0);
    }
  `,
});

let sceneTarget = null;
let brightTarget = null;
let blurTargetA = null;
let blurTargetB = null;
let currentW = 0;
let currentH = 0;

function ensureTargets(w, h) {
  if (w === currentW && h === currentH && sceneTarget) return;
  currentW = w;
  currentH = h;
  [sceneTarget, brightTarget, blurTargetA, blurTargetB].forEach((t) => t && t.dispose());
  sceneTarget = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  // Without this, the base scene read back out of this target for the final composite
  // comes out darker than a direct renderer.render(scene, camera) would (a custom render
  // target skips the sRGB encode three.js applies for the canvas) — caught while
  // building prompt 11's motion blur, which does the same render-to-target round trip
  // and made the mismatch obvious next to a direct-render screenshot.
  sceneTarget.texture.colorSpace = THREE.SRGBColorSpace;
  const bw = Math.max(1, Math.round(w / 2));
  const bh = Math.max(1, Math.round(h / 2));
  brightTarget = new THREE.WebGLRenderTarget(bw, bh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  blurTargetA = new THREE.WebGLRenderTarget(bw, bh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  blurTargetB = new THREE.WebGLRenderTarget(bw, bh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  blurMaterialH.uniforms.direction.value.set(1 / bw, 0);
  blurMaterialV.uniforms.direction.value.set(0, 1 / bh);
}

// Renders the scene with a little bloom to outputTarget (the canvas, by default).
// Call this instead of renderer.render(scene, camera) while the emissive-lights toggle
// is on. Pass a WebGLRenderTarget instead of the default null to composite into it
// rather than straight onto the screen, e.g. for the motion-blur pass to read back.
export function renderWithBloom(renderer, scene, camera, outputTarget = null) {
  // The real framebuffer size (css size * devicePixelRatio), not renderer.getSize()'s
  // css-pixel size, or the scene pass would render at a lower resolution than the
  // canvas and the whole frame — not just the bloom — would come out soft.
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  ensureTargets(size.x, size.y);

  renderer.setRenderTarget(sceneTarget);
  renderer.render(scene, camera);

  brightMaterial.uniforms.tScene.value = sceneTarget.texture;
  runPass(renderer, brightMaterial, brightTarget);

  blurMaterialH.uniforms.tInput.value = brightTarget.texture;
  runPass(renderer, blurMaterialH, blurTargetA);

  blurMaterialV.uniforms.tInput.value = blurTargetA.texture;
  runPass(renderer, blurMaterialV, blurTargetB);

  compositeMaterial.uniforms.tScene.value = sceneTarget.texture;
  compositeMaterial.uniforms.tBloom.value = blurTargetB.texture;
  renderer.setRenderTarget(outputTarget);
  quadMesh.material = compositeMaterial;
  renderer.render(quadScene, quadCamera);
}
