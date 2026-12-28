import * as THREE from '../vendor/three.module.js';

// True per-pixel motion blur needs a velocity buffer (each pixel's own screen-space
// motion vector from the previous frame) and a directional smear along it — a lot of
// extra render passes and per-material plumbing for one toggle. This gets the same
// *result* a much simpler way: blend each frame with an exponentially-decaying history
// of the previous ones (a feedback/accumulation buffer). It is still genuinely
// per-pixel — every pixel's blur amount depends only on how much *that pixel's own
// content* changed between frames, which is what motion blur actually is — and it gets
// "the auto stays sharp, the road streaks" for free with no special-casing: the chase
// camera holds the rickshaw at the same screen position every frame, so its pixels
// align perfectly across history frames and blending introduces no blur there, while
// the road and buildings move across the screen every frame and smear out.

const quadScene = new THREE.Scene();
const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
quadScene.add(quadMesh);

const passthroughMaterial = new THREE.ShaderMaterial({
  uniforms: { tInput: { value: null } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tInput;
    void main() { gl_FragColor = texture2D(tInput, vUv); }
  `,
});

const blendMaterial = new THREE.ShaderMaterial({
  uniforms: { tCurrent: { value: null }, tHistory: { value: null }, decay: { value: 0.55 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tCurrent;
    uniform sampler2D tHistory;
    uniform float decay;
    void main() {
      vec3 cur = texture2D(tCurrent, vUv).rgb;
      vec3 hist = texture2D(tHistory, vUv).rgb;
      gl_FragColor = vec4(mix(cur, hist, decay), 1.0);
    }
  `,
});

let sceneTarget = null;
let historyA = null;
let historyB = null;
let currentW = 0;
let currentH = 0;
let primed = false;

function ensureTargets(w, h) {
  if (w === currentW && h === currentH && sceneTarget) return;
  currentW = w;
  currentH = h;
  [sceneTarget, historyA, historyB].forEach((t) => t && t.dispose());
  const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  sceneTarget = new THREE.WebGLRenderTarget(w, h, opts);
  historyA = new THREE.WebGLRenderTarget(w, h, opts);
  historyB = new THREE.WebGLRenderTarget(w, h, opts);
  // Rendering into a custom render target skips the sRGB encode three.js applies when
  // the target is the canvas, so without this every one of these passes came out
  // visibly darker than a direct renderer.render(scene, camera) — confirmed by
  // screenshotting with decay forced to 0 (a pure passthrough) and seeing it was still
  // darker than the toggle-off frame, which ruled out the accumulation math itself.
  [sceneTarget, historyA, historyB].forEach((t) => { t.texture.colorSpace = THREE.SRGBColorSpace; });
  primed = false;
}

function runPass(renderer, material, target) {
  quadMesh.material = material;
  renderer.setRenderTarget(target);
  renderer.render(quadScene, quadCamera);
}

// renderCurrentFrame(target) must render this tick's frame into the given render
// target (never straight to the canvas) — whatever that frame normally is, plain or
// bloomed. decay is roughly "how much of a ~0.6-frame shutter's worth of trailing
// history survives into this frame"; tuned by eye against the actual screenshots
// rather than derived from the shutter fraction algebraically.
export function renderWithMotionBlur(renderer, renderCurrentFrame, decay = 0.55, outputTarget = null) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  ensureTargets(size.x, size.y);

  renderCurrentFrame(sceneTarget);

  if (!primed) {
    // No history yet: seed it with this frame so there's no black-history flash
    // while the feedback buffer fills in over the first few frames.
    passthroughMaterial.uniforms.tInput.value = sceneTarget.texture;
    runPass(renderer, passthroughMaterial, historyA);
    runPass(renderer, passthroughMaterial, outputTarget);
    primed = true;
    return;
  }

  blendMaterial.uniforms.tCurrent.value = sceneTarget.texture;
  blendMaterial.uniforms.tHistory.value = historyA.texture;
  blendMaterial.uniforms.decay.value = decay;
  runPass(renderer, blendMaterial, historyB);
  runPass(renderer, blendMaterial, outputTarget);

  const swap = historyA;
  historyA = historyB;
  historyB = swap;
}
