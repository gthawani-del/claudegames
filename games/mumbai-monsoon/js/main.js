import * as THREE from '../vendor/three.module.js';
import { Street, buildRickshaw, refreshMaterials, setAOVisible } from './world.js';
import { buildFeaturePanel, featureById, currentFlags, waveReveal } from './features.js';

const SPEED_KMH = 60;
const SPEED_MPS = SPEED_KMH / 3.6;
const STEP = 1 / 60;

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x202024);

const camera = new THREE.PerspectiveCamera(55, 9 / 16, 0.1, 300);

const rickshaw = buildRickshaw(currentFlags());
scene.add(rickshaw);

const street = new Street(scene, currentFlags);

// Normal maps and roughness maps only matter once something is lighting the scene; the
// placeholder sun is replaced by the real sky once prompt 5 (HDRI sky) is built.
const ambient = new THREE.AmbientLight(0xffffff, 0.55);
const sun = new THREE.DirectionalLight(0xfff2d9, 0.9);
sun.position.set(-6, 10, 6);
let lightsOn = false;
function updateLighting(flags) {
  const needed = flags.normalMap || flags.roughnessMap;
  if (needed && !lightsOn) {
    scene.add(ambient, sun);
    lightsOn = true;
  } else if (!needed && lightsOn) {
    scene.remove(ambient, sun);
    lightsOn = false;
  }
}

function triggerWaveReveal() {
  const originZ = rickshaw.position.z;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.01, 0.5, 64),
    new THREE.MeshBasicMaterial({
      color: 0x8fe8ff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.03, originZ);
  scene.add(ring);
  waveReveal(scene, () => originZ, (t) => {
    ring.scale.setScalar(Math.max(0.001, t * 40));
    ring.material.opacity = 0.9 * (1 - t);
    if (t >= 1) {
      scene.remove(ring);
      ring.geometry.dispose();
      ring.material.dispose();
    }
  });
}

function applyVisualFeature(on) {
  const flags = currentFlags();
  refreshMaterials(scene, flags);
  updateLighting(flags);
  if (on) triggerWaveReveal();
}
featureById('noise').apply = applyVisualFeature;
featureById('normalMap').apply = applyVisualFeature;
featureById('roughnessMap').apply = applyVisualFeature;

featureById('ao').apply = (on) => {
  setAOVisible(scene, on);
  if (on) triggerWaveReveal();
};

function resize() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let w, h;
  if (vw / vh > 9 / 16) {
    h = vh;
    w = Math.round(h * (9 / 16));
  } else {
    w = vw;
    h = Math.round(w * (16 / 9));
  }
  renderer.setSize(w, h, true);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

buildFeaturePanel(document.getElementById('hud'));

let travelled = 0;
let acc = 0;
let lastTime = performance.now();

function tick() {
  travelled -= SPEED_MPS * STEP;
  rickshaw.position.z = travelled;
  street.update(travelled);

  camera.position.set(0, rickshaw.position.y + 2.5, rickshaw.position.z + 5.5);
  camera.lookAt(0, rickshaw.position.y + 0.9, rickshaw.position.z - 8);
}

function frame(now) {
  requestAnimationFrame(frame);
  acc += Math.min(now - lastTime, 250);
  lastTime = now;
  while (acc >= STEP * 1000) {
    tick();
    acc -= STEP * 1000;
  }
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
