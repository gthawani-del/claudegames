import * as THREE from '../vendor/three.module.js';
import { Street, buildRickshaw, buildCarVehicle, refreshMaterials, setAOVisible, setEmissiveVisible, setVolumetricVisible } from './world.js';
import { loadModelAssets } from './modelAssets.js';
import { buildFeaturePanel, featureById, currentFlags, waveReveal } from './features.js';
import { getSkyEnvironment, SUN_DIRECTION } from './sky.js';
import { updateReflection } from './reflections.js';
import { renderWithBloom } from './bloom.js';
import { createRain } from './rain.js';
import { renderWithMotionBlur } from './motionblur.js';
import { renderWithColorGrade } from './colorgrade.js';
import { updatePedestrian, spawnSplash, buildConvoy, updateConvoy, disposeConvoy } from './gameplay.js';
// buildPothole itself is only needed by world.js's segment builder; main.js just reacts
// to the potholes Street already placed.
import { mulberry32 } from './prng.js';

const SPEED_KMH = 60;
const MOTION_BLUR_SPEED_KMH = 100;
const BASE_FOV = 55;
const MOTION_BLUR_FOV = 61; // +6 degrees, widened to sell the higher speed
const STEP = 1 / 60;

// Steering: the rickshaw's x is a lane position, lerped toward whatever the player last
// set (drag anywhere on screen for an absolute position, or hold arrow keys/A-D to nudge
// it), clamped so the body stays clear of the pavement edge (road half-width 3.5m, body
// half-width 0.675m).
const STEER_RANGE = 2.5;
// A cow is instant death, so steering needs to feel crisp enough for a genuine
// emergency dodge, not just a lazy lane change: 6/s (a ~170ms time constant) read as
// sluggish when a cow was already close by the time it became visible. 9/s halves that
// to ~110ms while still reading as momentum rather than a teleport.
const STEER_LERP = 9; // per second, applied as 1 - exp(-STEER_LERP*dt) each tick
const KEY_STEER_SPEED = 3.2; // m/s while a steering key is held

// The "meter" is the score: a fare that only ever climbs, same joke as the real thing.
const FARE_BASE = 25;
const FARE_PER_KM = 15;

// A pedestrian splashed from a puddle flinches and can't be re-triggered for a few
// seconds (otherwise one would re-splash every tick for as long as you drove alongside
// it). The cow has no such cooldown or radius tuning: it's a hard collision, not a gag.
const PEDESTRIAN_Z_WINDOW = 1.0;
const PEDESTRIAN_COOLDOWN = 3;
const COW_RICKSHAW_RADIUS = 0.75;

// A VIP convoy is a scripted, non-procedural event (unlike cows/pedestrians, which are
// baked into segments as they're built): it drives itself, oncoming, through whatever
// segments already exist. It's rarer than a cow and telegraphed well in advance by a
// siren, so being flattened by it is a harsher, more memorable death than a quiet cow,
// not merely a second coat of paint on the same mechanic.
const convoyRng = mulberry32(774411);
const CONVOY_SPAWN_AHEAD = 90; // metres ahead of the rickshaw when it appears
const CONVOY_SPEED = 13; // m/s, closing on top of the rickshaw's own forward speed
const CONVOY_PASS_MARGIN = 5; // metres behind the rickshaw before it's considered clear
let nextConvoyDistance = 260 + convoyRng() * 220;
let convoy = null;

// A pothole is the one gameplay event that rewards instead of punishes: drive into the
// flooded middle of one for a bonus and a comic splash-launch. BOUNCE_DURATION is
// wall-clock, not simTime, same as spawnSplash — it's a one-shot cosmetic reaction to a
// gameplay event, not part of the deterministic simulation.
const POTHOLE_BONUS = 15;
const POTHOLE_Z_WINDOW = 1.2;
const BOUNCE_DURATION = 450;
const BOUNCE_HEIGHT = 0.6;
let bonusFare = 0;
let bounceStart = null;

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

// Both built once the player's vehicle choice and the model assets (cow/pedestrian/taxi,
// loaded async from embedded GLBs — see modelAssets.js) are ready; boot() at the bottom
// of this file assigns them before the frame loop ever starts, so every function below
// that closes over `rickshaw`/`street` can assume they exist by the time it's called.
let rickshaw;
let street;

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

const meterEl = document.getElementById('meter');
const toastEl = document.getElementById('bonus-toast');
const honkBtn = document.getElementById('honk-btn');
const gameoverEl = document.getElementById('gameover');
const gameoverTitleEl = document.getElementById('gameover-title');
const gameoverFareEl = document.getElementById('gameover-fare');
document.getElementById('restart-btn').addEventListener('click', () => location.reload());

const startScreenEl = document.getElementById('start-screen');
const startTitleEl = document.getElementById('start-title');
const vehicleChoicesEl = document.getElementById('vehicle-choices');
const startBtn = document.getElementById('start-btn');
const choiceButtons = { auto: document.getElementById('choice-auto'), car: document.getElementById('choice-car') };
let chosenVehicle = 'auto';
for (const [key, btn] of Object.entries(choiceButtons)) {
  btn.addEventListener('click', () => {
    chosenVehicle = key;
    for (const [k, b] of Object.entries(choiceButtons)) b.classList.toggle('selected', k === key);
  });
}

let travelled = 0;
let acc = 0;
let lastTime = performance.now();
let simTime = 0; // elapsed sim seconds, advanced only in fixed STEP ticks: every particle
// system is a pure function of this value, so the same simTime always renders identically

let steerTarget = 0;
let keyLeft = false;
let keyRight = false;
let gameOver = false;

function currentFare() {
  return FARE_BASE + FARE_PER_KM * (Math.abs(travelled) / 1000) + bonusFare;
}

let toastTimer = null;
function showToast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1100);
}

function endRun(reason) {
  if (gameOver) return;
  gameOver = true;
  stopSiren();
  const titles = {
    cow: '🐄 Gaay se takra gaye!',
    convoy: '🚨 VIP convoy ne udaa diya!',
  };
  gameoverTitleEl.textContent = titles[reason] || 'Game over';
  gameoverFareEl.textContent = `Meter ruk gaya: ₹${Math.floor(currentFare())}`;
  gameoverEl.classList.add('show');
}

// Web Audio playback a timer triggers on its own (the siren) rather than a direct click
// or keypress can be blocked by the browser's autoplay policy even after the context
// exists, unlike honk() which is always called from a real user gesture. Creating the
// context as soon as the player first touches a control (here, or in honk()) means it's
// already unlocked by the time a convoy's own timer tries to use it.
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { keyLeft = true; ensureAudio(); }
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { keyRight = true; ensureAudio(); }
  if (e.key === ' ' || e.key === 'h' || e.key === 'H') honk();
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keyLeft = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keyRight = false;
});

let dragging = false;
function setSteerFromClientX(clientX) {
  const rect = canvas.getBoundingClientRect();
  const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  steerTarget = (frac * 2 - 1) * STEER_RANGE;
}
canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  setSteerFromClientX(e.clientX);
});
window.addEventListener('pointermove', (e) => {
  if (dragging) setSteerFromClientX(e.clientX);
});
window.addEventListener('pointerup', () => { dragging = false; });

function honk() {
  if (gameOver) return;
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const now = audioCtx.currentTime;
  for (const [freq, start, dur] of [
    [360, 0, 0.18],
    [300, 0.2, 0.22],
  ]) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(0.18, now + start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(now + start);
    osc.stop(now + start + dur + 0.02);
  }
  // Honking is a courtesy warning, not a weapon: it scatters pedestrians standing near
  // the road (same flinch animation a puddle splash uses), but it never does anything
  // to the cow — same as the real thing.
  const radius = 6;
  for (const ped of street.getPedestrians()) {
    const pos = ped.getWorldPosition(tmpVec);
    if (Math.abs(pos.z - rickshaw.position.z) < radius) {
      ped.userData.flinch = 1;
      ped.userData.cooldown = PEDESTRIAN_COOLDOWN;
    }
  }
}
honkBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); honk(); });

// A continuous wailing two-tone siren (one oscillator whose frequency is itself
// modulated by a second, slow oscillator — an LFO — rather than a honk's one-shot
// schedule), so it keeps sounding for as long as the convoy is on screen with no
// per-tick scheduling of its own.
let sirenOsc = null;
let sirenLfo = null;
function playSiren() {
  if (!audioCtx) return; // not yet unlocked by a user gesture; the convoy just stays silent
  sirenOsc = audioCtx.createOscillator();
  sirenOsc.type = 'sine';
  sirenOsc.frequency.value = 640;
  sirenLfo = audioCtx.createOscillator();
  sirenLfo.type = 'sine';
  sirenLfo.frequency.value = 1.1; // wail rate
  const lfoGain = audioCtx.createGain();
  lfoGain.gain.value = 190; // frequency swing
  sirenLfo.connect(lfoGain).connect(sirenOsc.frequency);
  const gain = audioCtx.createGain();
  gain.gain.value = 0.07;
  sirenOsc.connect(gain).connect(audioCtx.destination);
  sirenOsc.start();
  sirenLfo.start();
}
function stopSiren() {
  if (sirenOsc) { sirenOsc.stop(); sirenOsc = null; }
  if (sirenLfo) { sirenLfo.stop(); sirenLfo = null; }
}

const tmpVec = new THREE.Vector3();

function updateSteering() {
  if (keyLeft) steerTarget -= KEY_STEER_SPEED * STEP;
  if (keyRight) steerTarget += KEY_STEER_SPEED * STEP;
  steerTarget = Math.max(-STEER_RANGE, Math.min(STEER_RANGE, steerTarget));
  const lerpT = 1 - Math.exp(-STEER_LERP * STEP);
  rickshaw.position.x += (steerTarget - rickshaw.position.x) * lerpT;
}

function checkCowCollisions() {
  for (const cow of street.getCows()) {
    const pos = cow.getWorldPosition(tmpVec);
    const dx = pos.x - rickshaw.position.x;
    const dz = pos.z - rickshaw.position.z;
    if (Math.hypot(dx, dz) < cow.userData.hitRadius + COW_RICKSHAW_RADIUS) {
      endRun('cow');
      return;
    }
  }
}

function checkPedestrianSplashes() {
  for (const ped of street.getPedestrians()) {
    updatePedestrian(ped, STEP);
    if (ped.userData.cooldown > 0) continue;
    const pos = ped.getWorldPosition(tmpVec);
    const dz = pos.z - rickshaw.position.z;
    const dx = pos.x - rickshaw.position.x;
    if (Math.abs(dz) < PEDESTRIAN_Z_WINDOW && Math.abs(dx) < ped.userData.splashRadius) {
      spawnSplash(scene, pos);
      ped.userData.flinch = 1;
      ped.userData.cooldown = PEDESTRIAN_COOLDOWN;
    }
  }
}

function checkPotholeHits() {
  for (const pothole of street.getPotholes()) {
    if (pothole.userData.hit) continue;
    const pos = pothole.getWorldPosition(tmpVec);
    const dz = pos.z - rickshaw.position.z;
    const dx = pos.x - rickshaw.position.x;
    if (Math.abs(dz) < POTHOLE_Z_WINDOW && Math.abs(dx) < pothole.userData.hitRadius) {
      pothole.userData.hit = true;
      bonusFare += POTHOLE_BONUS;
      bounceStart = performance.now();
      spawnSplash(scene, pos, 1.8);
      showToast(`Garhha jump! +₹${POTHOLE_BONUS}`);
    }
  }
}

function updateConvoyState() {
  if (!convoy && Math.abs(travelled) > nextConvoyDistance) {
    const group = buildConvoy(convoyRng);
    group.position.z = rickshaw.position.z - CONVOY_SPAWN_AHEAD;
    scene.add(group);
    convoy = group;
    playSiren();
  }
  if (!convoy) return;
  // Oncoming: the group drives toward the rickshaw on its own, on top of however fast
  // the rickshaw itself is closing the gap by moving forward.
  convoy.position.z += CONVOY_SPEED * STEP;
  updateConvoy(convoy, simTime);
  const dz = convoy.position.z - rickshaw.position.z;
  if (Math.abs(dz) < 2.2 && Math.abs(rickshaw.position.x) < convoy.userData.halfWidth + COW_RICKSHAW_RADIUS) {
    endRun('convoy');
    return;
  }
  if (dz > CONVOY_PASS_MARGIN) {
    scene.remove(convoy);
    disposeConvoy(convoy);
    stopSiren();
    convoy = null;
    nextConvoyDistance = Math.abs(travelled) + 260 + convoyRng() * 220;
  }
}

function tick() {
  if (gameOver) return;
  const speedKmh = currentFlags().motionBlur ? MOTION_BLUR_SPEED_KMH : SPEED_KMH;
  travelled -= (speedKmh / 3.6) * STEP;
  simTime += STEP;
  updateSteering();
  rickshaw.position.z = travelled;
  street.update(travelled);
  updateSunPosition();
  if (currentFlags().particles) rain.update(simTime, rickshaw.position);
  checkCowCollisions();
  checkPedestrianSplashes();
  checkPotholeHits();
  updateConvoyState();
  meterEl.textContent = `₹${Math.floor(currentFare())}`;

  // Wall-clock, not simTime: a one-shot cosmetic reaction to a gameplay event, same as
  // the splash it accompanies, not part of the deterministic simulation.
  if (bounceStart !== null) {
    const t = (performance.now() - bounceStart) / BOUNCE_DURATION;
    if (t >= 1) {
      rickshaw.position.y = 0;
      bounceStart = null;
    } else {
      rickshaw.position.y = Math.sin(t * Math.PI) * BOUNCE_HEIGHT;
    }
  }

  camera.position.set(rickshaw.position.x, rickshaw.position.y + 2.5, rickshaw.position.z + 5.5);
  camera.lookAt(rickshaw.position.x, rickshaw.position.y + 0.9, rickshaw.position.z - 8);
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

// esbuild's --format=iife (needed since type="module" is blocked by CORS under file://)
// has no top-level await, so the async asset load is an IIFE instead of a module-level
// await. Everything above this point (constants, function definitions, event listener
// registrations) is safe to run immediately: none of it executes before boot() assigns
// rickshaw/street, since nothing above is a top-level statement that reads either.
(async () => {
  await loadModelAssets();
  startTitleEl.textContent = 'Pick your ride';
  vehicleChoicesEl.style.display = '';
  startBtn.style.display = '';
  startBtn.disabled = false;
  startBtn.addEventListener('click', () => {
    rickshaw = chosenVehicle === 'car' ? buildCarVehicle() : buildRickshaw(currentFlags());
    scene.add(rickshaw);
    street = new Street(scene, currentFlags);
    startScreenEl.classList.add('hide');
    lastTime = performance.now();
    requestAnimationFrame(frame);
  });
})();
