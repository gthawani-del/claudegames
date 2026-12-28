import * as THREE from '../vendor/three.module.js';

// A full-screen grade pass, applied last (after bloom/motion blur, whichever ran):
// a filmic tone curve, a teal/orange split-tone, a vignette and grain. "Keep yellow
// hood/pink neon rich" is the one part of this prompt that fights the others — a
// uniform teal/orange push desaturates everything it touches, which would dull the
// rickshaw's yellow and the neon signs along with the dull road/concrete it's meant
// for — so the split-tone's strength is scaled down on already-saturated pixels (by
// their own HSV saturation), leaving vivid colours mostly alone while grey midtones
// get pushed hardest.

const quadScene = new THREE.Scene();
const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
quadScene.add(quadMesh);

const gradeMaterial = new THREE.ShaderMaterial({
  uniforms: {
    tScene: { value: null },
    time: { value: 0 },
    resolution: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D tScene;
    uniform float time;
    uniform vec2 resolution;

    // Narkowicz's ACES fit: a widely-used cheap approximation of the ACES filmic
    // response curve - rolls off highlights instead of clipping them, lifts shadows
    // slightly off pure black. Applied directly to the already-composited SDR frame as
    // a stylistic contrast curve (this game never sets renderer.toneMapping or renders
    // true HDR), which also happens to gently tame the bloom pass's additive hot spots
    // that can otherwise push past 1.0.
    vec3 acesFilm(vec3 x) {
      float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453123);
    }

    void main() {
      vec3 color = texture2D(tScene, vUv).rgb;
      color = acesFilm(color);

      float maxC = max(color.r, max(color.g, color.b));
      float minC = min(color.r, min(color.g, color.b));
      float sat = maxC - minC; // 0 = grey, up to 1 = fully saturated
      float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));

      vec3 teal = vec3(-0.05, 0.03, 0.06);
      vec3 warm = vec3(0.07, 0.03, -0.05);
      float shadowAmt = 1.0 - smoothstep(0.0, 0.55, lum);
      float highlightAmt = smoothstep(0.45, 1.0, lum);
      // The richer a pixel's own colour already is, the less this split-tone pushes
      // it, so the rickshaw's yellow and the neon signs keep their colour.
      float richness = 1.0 - clamp(sat * 1.6, 0.0, 1.0);
      color += (teal * shadowAmt + warm * highlightAmt) * richness;

      vec2 centered = vUv - 0.5;
      float vig = 1.0 - smoothstep(0.35, 0.92, length(centered * vec2(1.0, 1.1)));
      color *= mix(0.55, 1.0, vig);

      float grain = (hash(vUv * resolution + time) - 0.5) * 0.05;
      color += grain;

      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }
  `,
});

let sceneTarget = null;
let currentW = 0;
let currentH = 0;

function ensureTarget(w, h) {
  if (w === currentW && h === currentH && sceneTarget) return;
  currentW = w;
  currentH = h;
  if (sceneTarget) sceneTarget.dispose();
  sceneTarget = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  gradeMaterial.uniforms.resolution.value.set(w, h);
}

// renderPreGrade(target) must render the frame — plain, bloomed and/or motion-blurred,
// whatever this tick's flags call for — into the given render target. time drives the
// grain so it animates frame to frame instead of looking like a static overlay.
export function renderWithColorGrade(renderer, renderPreGrade, time) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  ensureTarget(size.x, size.y);

  renderPreGrade(sceneTarget);

  gradeMaterial.uniforms.tScene.value = sceneTarget.texture;
  gradeMaterial.uniforms.time.value = time;
  quadMesh.material = gradeMaterial;
  renderer.setRenderTarget(null);
  renderer.render(quadScene, quadCamera);
}
