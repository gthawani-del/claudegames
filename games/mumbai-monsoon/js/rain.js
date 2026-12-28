import * as THREE from '../vendor/three.module.js';
import { mulberry32 } from './prng.js';

// Everything here is a pure function of elapsed sim time: update(t, ...) recomputes every
// particle's position/opacity from scratch from t, rather than stepping state forward
// incrementally, so the same t always renders the same frame, whatever the display rate
// or how that t was reached.

const RAIN_SEED = 20261228 + 90001;
const RAIN_COUNT = 1800;
const RAIN_HALF_W = 13; // particles live in a box this wide/deep around the rickshaw
const RAIN_HALF_D = 15;
const RAIN_TOP = 9;
const RAIN_BAND = 8.5; // particles fall through this much height before looping
const FALL_SPEED = 11; // m/s

const RIPPLE_SLOTS = 10;
const RIPPLE_CYCLE = 2.3; // seconds per loop, staggered per slot
const SPLASH_PER_SLOT = 4;

const WHEEL_LOCAL = [
  [-0.68, 0.33, -0.85],
  [0.68, 0.33, -0.85],
];
const SPRAY_PER_WHEEL = 22;
const GRAVITY = 9.8;

// A Points sprite is always drawn over a square footprint, so a plain vertical gradient
// alone reads as a soft blob, not a streak. Narrowing the alpha toward the horizontal
// edges too (via 'destination-in') carves a thin vertical bar out of that square, which
// is what actually looks like a falling streak once many are layered and moving.
function streakTexture() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 64;
  const ctx = c.getContext('2d');
  const vGrad = ctx.createLinearGradient(0, 0, 0, 64);
  vGrad.addColorStop(0, 'rgba(200,220,235,0)');
  vGrad.addColorStop(0.5, 'rgba(200,220,235,0.95)');
  vGrad.addColorStop(1, 'rgba(200,220,235,0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, 16, 64);

  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, 16, 0);
  hGrad.addColorStop(0, 'rgba(255,255,255,0)');
  hGrad.addColorStop(0.42, 'rgba(255,255,255,1)');
  hGrad.addColorStop(0.58, 'rgba(255,255,255,1)');
  hGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 16, 64);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

// PointsMaterial only reads a single uniform size; this patches in a per-vertex
// multiplier (via an `aSize` attribute the caller must add to the geometry) so each
// point can vary in size, or be hidden entirely by setting its size to 0 for a frame.
function withPerVertexSize(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('uniform float size;', 'uniform float size;\nattribute float aSize;')
      .replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;')
      .replace(
        'gl_PointSize = size * ( scale / - mvPosition.z );',
        // Clamped: a particle that happens to fall very close to the camera would
        // otherwise balloon into a giant blurry disc covering half the screen.
        'gl_PointSize = min( size * aSize * ( scale / - mvPosition.z ), 42.0 );',
      );
  };
  return mat;
}

function dropTexture() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(8, 8, 0, 8, 8, 8);
  grad.addColorStop(0, 'rgba(220,235,245,0.95)');
  grad.addColorStop(1, 'rgba(220,235,245,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createRain() {
  const group = new THREE.Group();
  group.userData.isEmissive = false;

  // --- rain streaks --------------------------------------------------------
  const rng = mulberry32(RAIN_SEED);
  const rainLocalX = new Float32Array(RAIN_COUNT);
  const rainLocalZ = new Float32Array(RAIN_COUNT);
  const rainPhase = new Float32Array(RAIN_COUNT);
  const rainSpeedMul = new Float32Array(RAIN_COUNT);
  const rainSize = new Float32Array(RAIN_COUNT);
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainLocalX[i] = (rng() * 2 - 1) * RAIN_HALF_W;
    rainLocalZ[i] = (rng() * 2 - 1) * RAIN_HALF_D - 3;
    rainPhase[i] = rng();
    rainSpeedMul[i] = 0.85 + rng() * 0.3;
    rainSize[i] = 0.75 + rng() * 0.5;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RAIN_COUNT * 3), 3));
  rainGeo.setAttribute('size', new THREE.BufferAttribute(rainSize, 1));
  const rainMat = new THREE.PointsMaterial({
    size: 0.3,
    map: streakTexture(),
    transparent: true,
    depthWrite: false,
    sizeAttenuation: true,
    color: 0xcfe0eb,
  });
  withPerVertexSize(rainMat); // each raindrop gets its own streak length
  rainGeo.setAttribute('aSize', new THREE.BufferAttribute(rainSize, 1));
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  rainPoints.frustumCulled = false;
  group.add(rainPoints);

  // --- puddle ripples (rings) + splash points -------------------------------
  const rippleRng = mulberry32(RAIN_SEED + 777);
  const rippleLocalX = [];
  const rippleLocalZ = [];
  const ripplePhase = [];
  for (let i = 0; i < RIPPLE_SLOTS; i++) {
    rippleLocalX.push((rippleRng() * 2 - 1) * 2.6);
    rippleLocalZ.push(-2 - rippleRng() * 16);
    ripplePhase.push(i / RIPPLE_SLOTS);
  }
  const ringGeo = new THREE.RingGeometry(0.4, 0.55, 24);
  const rippleMeshes = [];
  for (let i = 0; i < RIPPLE_SLOTS; i++) {
    const mesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xbcd8e0,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);
    rippleMeshes.push(mesh);
  }

  const splashCount = RIPPLE_SLOTS * SPLASH_PER_SLOT;
  const splashRng = mulberry32(RAIN_SEED + 4242);
  const splashLocalX = new Float32Array(splashCount);
  const splashLocalZ = new Float32Array(splashCount);
  const splashAngle = new Float32Array(splashCount);
  const splashSpeed = new Float32Array(splashCount);
  for (let i = 0; i < splashCount; i++) {
    splashAngle[i] = splashRng() * Math.PI * 2;
    splashSpeed[i] = 0.6 + splashRng() * 0.5;
  }
  const splashGeo = new THREE.BufferGeometry();
  splashGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(splashCount * 3), 3));
  splashGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(splashCount), 1));
  const splashMat = withPerVertexSize(
    new THREE.PointsMaterial({
      size: 0.9,
      map: dropTexture(),
      transparent: true,
      depthWrite: false,
      sizeAttenuation: true,
      color: 0xdcebf2,
    }),
  );
  const splashPoints = new THREE.Points(splashGeo, splashMat);
  splashPoints.frustumCulled = false;
  group.add(splashPoints);

  // --- rear-wheel spray ------------------------------------------------------
  const sprayRng = mulberry32(RAIN_SEED + 9911);
  const sprayCount = SPRAY_PER_WHEEL * WHEEL_LOCAL.length;
  const sprayWheel = new Uint8Array(sprayCount);
  const sprayAngle = new Float32Array(sprayCount);
  const sprayUpSpeed = new Float32Array(sprayCount);
  const sprayOutSpeed = new Float32Array(sprayCount);
  const sprayPhase = new Float32Array(sprayCount);
  const sprayCycle = new Float32Array(sprayCount);
  for (let w = 0; w < WHEEL_LOCAL.length; w++) {
    for (let i = 0; i < SPRAY_PER_WHEEL; i++) {
      const idx = w * SPRAY_PER_WHEEL + i;
      sprayWheel[idx] = w;
      // Angle 0 is +X, so bias outward along X (away from the body, not along Z/behind
      // it, where the body itself would hide the spray): left wheel (-X) sprays toward
      // PI (-X), right wheel (+X) sprays toward 0 (+X).
      sprayAngle[idx] = (sprayRng() - 0.5) * 1.3 + (w === 0 ? Math.PI : 0);
      sprayUpSpeed[idx] = 1.0 + sprayRng() * 1.2;
      sprayOutSpeed[idx] = 0.8 + sprayRng() * 1.4;
      sprayPhase[idx] = sprayRng();
      sprayCycle[idx] = (2 * sprayUpSpeed[idx]) / GRAVITY;
    }
  }
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sprayCount * 3), 3));
  const sprayMat = new THREE.PointsMaterial({
    size: 0.07,
    map: dropTexture(),
    transparent: true,
    depthWrite: false,
    sizeAttenuation: true,
    color: 0xd8e6ee,
  });
  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
  sprayPoints.frustumCulled = false;
  group.add(sprayPoints);

  function update(t, rickshawPos) {
    // rain
    const pos = rainGeo.attributes.position.array;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const fall = (t * FALL_SPEED * rainSpeedMul[i]) / RAIN_BAND + rainPhase[i];
      const frac = fall - Math.floor(fall);
      const y = RAIN_TOP - frac * RAIN_BAND;
      pos[i * 3] = rickshawPos.x + rainLocalX[i];
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = rickshawPos.z + rainLocalZ[i];
    }
    rainGeo.attributes.position.needsUpdate = true;

    // ripples
    for (let i = 0; i < RIPPLE_SLOTS; i++) {
      const age = ((t / RIPPLE_CYCLE + ripplePhase[i]) % 1 + 1) % 1;
      const mesh = rippleMeshes[i];
      mesh.position.set(rickshawPos.x + rippleLocalX[i], 0.02, rickshawPos.z + rippleLocalZ[i]);
      mesh.scale.setScalar(0.15 + age * 2.2);
      mesh.material.opacity = Math.sin(age * Math.PI) * 0.45;
    }

    // splashes: brief rise-and-fall during the first slice of each slot's ripple cycle.
    // Inactive particles are hidden by zeroing their per-vertex size, not by moving them
    // off-stage, since a moved-but-still-full-size point can still land back in view.
    const sPos = splashGeo.attributes.position.array;
    const sSize = splashGeo.attributes.aSize.array;
    const SPLASH_WINDOW = 0.18;
    for (let s = 0; s < RIPPLE_SLOTS; s++) {
      const age = ((t / RIPPLE_CYCLE + ripplePhase[s]) % 1 + 1) % 1;
      const active = age < SPLASH_WINDOW;
      const local = age / SPLASH_WINDOW;
      for (let k = 0; k < SPLASH_PER_SLOT; k++) {
        const idx = s * SPLASH_PER_SLOT + k;
        const r = active ? local * splashSpeed[idx] * 0.4 : 0;
        const y = active ? Math.sin(local * Math.PI) * 0.35 : 0;
        sPos[idx * 3] = rickshawPos.x + rippleLocalX[s] + Math.cos(splashAngle[idx]) * r;
        sPos[idx * 3 + 1] = y;
        sPos[idx * 3 + 2] = rickshawPos.z + rippleLocalZ[s] + Math.sin(splashAngle[idx]) * r;
        sSize[idx] = active ? Math.sin(local * Math.PI) : 0;
      }
    }
    splashGeo.attributes.position.needsUpdate = true;
    splashGeo.attributes.aSize.needsUpdate = true;

    // wheel spray
    const wPos = sprayGeo.attributes.position.array;
    for (let i = 0; i < sprayCount; i++) {
      const cycle = sprayCycle[i];
      const age = ((t + sprayPhase[i] * cycle) % cycle + cycle) % cycle;
      const w = sprayWheel[i];
      const baseX = rickshawPos.x + WHEEL_LOCAL[w][0];
      const baseY = WHEEL_LOCAL[w][1];
      const baseZ = rickshawPos.z + WHEEL_LOCAL[w][2];
      const outR = sprayOutSpeed[i] * age;
      wPos[i * 3] = baseX + Math.cos(sprayAngle[i]) * outR;
      wPos[i * 3 + 1] = Math.max(0, baseY + sprayUpSpeed[i] * age - 0.5 * GRAVITY * age * age);
      wPos[i * 3 + 2] = baseZ + Math.sin(sprayAngle[i]) * outR;
    }
    sprayGeo.attributes.position.needsUpdate = true;
  }

  return { group, update };
}
