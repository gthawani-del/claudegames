import * as THREE from '../vendor/three.module.js';

// A visible light beam here is a soft translucent cone, not a real raymarched-fog
// scattering pass (three.js has no built-in participating-media material, and a
// correct froxel-based volumetric pass is a lot of machinery for one "keep it subtle"
// prompt). The cone's own fragment shader fades it to nothing at its edges and along
// its length using its *local* geometry (not a texture), so it reads as a soft shaft of
// light regardless of how it's scaled or rotated.
function beamMaterial(color, opacity) {
  return new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(color) },
      height: { value: 1 },
      radius: { value: 1 },
      opacity: { value: opacity },
    },
    transparent: true,
    depthWrite: false,
    // This is meant to read as atmospheric haze, not solid geometry, and its base sits
    // right at the road/pavement surface — depth-testing it against that nearly-coplanar
    // ground mesh would just z-fight it into near-invisibility.
    depthTest: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision mediump float;
      varying vec3 vPos;
      uniform vec3 color;
      uniform float height;
      uniform float radius;
      uniform float opacity;
      void main() {
        float yFrac = clamp(vPos.y / (height * 0.5) * 0.5 + 0.5, 0.0, 1.0); // 0 at base, 1 at apex
        float localRadius = max(radius * (1.0 - yFrac), 0.001);
        float r = length(vPos.xz) / localRadius;
        float edgeFade = 1.0 - smoothstep(0.5, 1.0, r);
        float axialFade = smoothstep(0.05, 0.65, yFrac);
        float a = edgeFade * axialFade * opacity;
        gl_FragColor = vec4(color, a);
      }
    `,
  });
}

// A cone mesh whose narrow apex is the light source and whose wide base is where the
// beam fades into the fog. Built along local +Y by default (ConeGeometry's own apex is
// at +height/2); rotate/position the returned mesh so the apex lands on the light.
export function createBeam({ color, opacity = 0.15, length = 3, radius = 1 }) {
  const geo = new THREE.ConeGeometry(radius, length, 20, 1, true);
  const mat = beamMaterial(color, opacity);
  mat.uniforms.height.value = length;
  mat.uniforms.radius.value = radius;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10; // draw after opaque geometry, since depthTest is off
  return mesh;
}
