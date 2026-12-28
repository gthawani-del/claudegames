import * as THREE from '../vendor/three.module.js';
import { Street, buildRickshaw, refreshMaterials, setAOVisible, setEmissiveVisible, setVolumetricVisible } from './world.js';
import { buildFeaturePanel, featureById, currentFlags, waveReveal } from './features.js';
import { getSkyEnvironment, SUN_DIRECTION } from './sky.js';
import { updateReflection } from './reflections.js';
import { renderWithBloom } from './bloom.js';
import { createRain } from './rain.js';
import { renderWithMotionBlur } from './motionblur.js';
import { renderWithColorGrade } from './colorgrade.js';

const SPEED_KMH = 60;
const MOTION_BLUR_SPEED_KMH = 100;
const BASE_FOV = 55;
const MOTION_BLUR_FOV = 61; // +6 degrees, widened to sell the higher speed
const STEP = 1 / 60;

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
// Always on: cheap when no light has castShadow set, which is the case until the
// soft-shadows toggle (prompt 6) turns it on for whichever sun is currently active.
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x202024);

const camera = new THREE.PerspectiveCamera(BASE_FOV, 9 / 16, 0.1, 300);

const rickshaw = buildRickshaw(currentFlags());
scene.add(rickshaw);

const street = new Street(scene, currentFlags);

const rain = createRain();
rain.group.visible = !!currentFlags().particles;
scene.add(rain.group);

// Normal maps and roughness maps only matter once something is lighting the scene. Below
// the HDRI sky (prompt 5) this is just a flat placeholder ambient+sun; once the sky is on,
// it replaces the placeholder as the scene's actual light source (image-based lighting).
const sunTarget = new THREE.Object3D();
scene.add(sunTarget);

function configureSunShadow(light) {
  light.target = sunTarget;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.camera.near = 1;
  light.shadow.camera.far = 70;
  light.shadow.camera.left = -22;
  light.shadow.camera.right = 22;
  light.shadow.camera.top = 22;
  light.shadow.camera.bottom = -22;
  light.shadow.camera.updateProjectionMatrix();
  // A single uniform PCF-soft blur, not true contact-hardening (sharp near the object,
  // blurrier far from it needs variable-penumbra shadows, which three.js has no built-in
  // support for): see the note in CLAUDE.md.
  light.shadow.radius = 3.5;
  light.shadow.bias = -0.0015;
}

const placeholderAmbient = new THREE.AmbientLight(0xffffff, 0.55);
const placeholderSun = new THREE.DirectionalLight(0xfff2d9, 0.9);
configureSunShadow(placeholderSun);
const skySun = new THREE.DirectionalLight(0xffdcb0, 1.1);
configureSunShadow(skySun);

let lightRig = 'none'; // 'none' | 'placeholder' | 'sky'
let skyVariant = null;
function applySky(variant) {
  const sky = getSkyEnvironment(renderer, variant);
  scene.environment = sky.envMap;
  scene.background = sky.background;
  skyVariant = variant;
}

const DUSK_BG = new THREE.Color(0x0a0e1a);
const PLACEHOLDER_BG = new THREE.Color(0x202024);

function updateLighting(flags) {
  const wantRig = flags.hdriSky
    ? 'sky'
    : flags.normalMap || flags.roughnessMap || flags.softShadows || flags.rayTracing || flags.emissive
      ? 'placeholder'
      : 'none';
  if (wantRig !== lightRig) {
    if (lightRig === 'placeholder') scene.remove(placeholderAmbient, placeholderSun);
    else if (lightRig === 'sky') {
      scene.remove(skySun);
      scene.environment = null;
    }

    if (wantRig === 'placeholder') scene.add(placeholderAmbient, placeholderSun);
    else if (wantRig === 'sky') scene.add(skySun);
    lightRig = wantRig;
  }

  // Prompt 8 (emissiveLights) drops the sky to blue hour: a dim, deep-blue dusk so shop
  // signs, lamps and tail lights read as the scene's own light sources. Applies whichever
  // rig is active (a second HDRI variant for 'sky', a flat tint for 'placeholder'/'none').
  if (lightRig === 'sky') {
    const wantVariant = flags.emissive ? 'blueHour' : 'sunset';
    if (wantVariant !== skyVariant) applySky(wantVariant);
  } else {
    scene.background = flags.emissive ? DUSK_BG : PLACEHOLDER_BG;
  }

  placeholderSun.castShadow = flags.softShadows;
  skySun.castShadow = flags.softShadows;
}

function updateSunPosition() {
  sunTarget.position.set(0, rickshaw.position.y, rickshaw.position.z);
  const offset = SUN_DIRECTION.clone().multiplyScalar(30);
  placeholderSun.position.copy(sunTarget.position).add(offset);
  skySun.position.copy(sunTarget.position).add(offset);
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
featureById('hdriSky').apply = applyVisualFeature;
featureById('softShadows').apply = applyVisualFeature;
featureById('rayTracing').apply = applyVisualFeature;

featureById('ao').apply = (on) => {
  setAOVisible(scene, on);
  if (on) triggerWaveReveal();
};

featureById('emissive').apply = (on) => {
  setEmissiveVisible(scene, on);
  applyVisualFeature(on);
};

featureById('particles').apply = (on) => {
  rain.group.visible = on;
  if (on) triggerWaveReveal();
};

featureById('motionBlur').apply = (on) => {
  camera.fov = on ? MOTION_BLUR_FOV : BASE_FOV;
  camera.updateProjectionMatrix();
  if (on) triggerWaveReveal();
};

featureById('colorGrade').apply = (on) => {
  if (on) triggerWaveReveal();
};

const VOLUMETRIC_FOG = new THREE.FogExp2(0x15181f, 0.022);
featureById('volumetricLight').apply = (on) => {
  setVolumetricVisible(scene, on);
  scene.fog = on ? VOLUMETRIC_FOG : null;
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
let simTime = 0; // elapsed sim seconds, advanced only in fixed STEP ticks: every particle
// system is a pure function of this value, so the same simTime always renders identically

function tick() {
  const speedKmh = currentFlags().motionBlur ? MOTION_BLUR_SPEED_KMH : SPEED_KMH;
  travelled -= (speedKmh / 3.6) * STEP;
  simTime += STEP;
  rickshaw.position.z = travelled;
  street.update(travelled);
  updateSunPosition();
  if (currentFlags().particles) rain.update(simTime, rickshaw.position);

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
  const flags = currentFlags();
  if (flags.rayTracing) updateReflection(renderer, scene, camera);

  function renderCurrent(target) {
    if (flags.emissive) renderWithBloom(renderer, scene, camera, target);
    else {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    }
  }

  function renderPreGrade(target) {
    if (flags.motionBlur) renderWithMotionBlur(renderer, renderCurrent, undefined, target);
    else renderCurrent(target);
  }

  if (flags.colorGrade) renderWithColorGrade(renderer, renderPreGrade, simTime);
  else renderPreGrade(null);
}
requestAnimationFrame(frame);
