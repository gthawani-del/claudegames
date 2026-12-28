import * as THREE from '../vendor/three.module.js';

// A real, live planar-mirror reflection for puddles: once a frame we render the whole
// scene a second time from a camera reflected across the road plane (y = 0) into
// reflectionUniforms.tReflection, then the road's puddle shader (materials.js) projects
// each fragment into that texture. This genuinely reflects whatever is in the scene that
// frame — the auto, the buildings, the sky — not a baked or faked cubemap. It is one
// bounce only (no reflections-of-reflections), and during that second pass the puddle
// shader reads a harmless 1x1 dummy texture instead of the render target it is currently
// writing to, to avoid the read/write hazard of a texture sampling itself mid-render.

const dummyTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
dummyTex.needsUpdate = true;

export const reflectionUniforms = {
  tReflection: { value: dummyTex },
  reflectionMatrix: { value: new THREE.Matrix4() },
};

let target = null;
let reflectionCamera = null;

function getTarget() {
  if (!target) {
    target = new THREE.WebGLRenderTarget(512, 910, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
  }
  return target;
}

function getReflectionCamera() {
  if (!reflectionCamera) reflectionCamera = new THREE.PerspectiveCamera();
  return reflectionCamera;
}

const _forward = new THREE.Vector3();
const _target = new THREE.Vector3();
const _reflectedTarget = new THREE.Vector3();

// Renders the mirror pass and leaves reflectionUniforms pointing at the fresh texture.
// Call once per frame, before the main render, only while the ray-tracing toggle is on.
export function updateReflection(renderer, scene, mainCamera) {
  const rt = getTarget();
  const reflCam = getReflectionCamera();

  reflCam.position.set(mainCamera.position.x, -mainCamera.position.y, mainCamera.position.z);
  mainCamera.getWorldDirection(_forward);
  _target.copy(mainCamera.position).add(_forward);
  _reflectedTarget.set(_target.x, -_target.y, _target.z);
  reflCam.up.set(mainCamera.up.x, -mainCamera.up.y, mainCamera.up.z);
  reflCam.lookAt(_reflectedTarget);
  reflCam.fov = mainCamera.fov;
  reflCam.aspect = mainCamera.aspect;
  reflCam.near = mainCamera.near;
  reflCam.far = mainCamera.far;
  reflCam.updateProjectionMatrix();
  reflCam.updateMatrixWorld();

  reflectionUniforms.tReflection.value = dummyTex;

  const prevTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(scene, reflCam);
  renderer.setRenderTarget(prevTarget);

  reflectionUniforms.tReflection.value = rt.texture;
  reflectionUniforms.reflectionMatrix.value.multiplyMatrices(reflCam.projectionMatrix, reflCam.matrixWorldInverse);
}
