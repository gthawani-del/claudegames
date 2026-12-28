import * as THREE from '../vendor/three.module.js';

// Gameplay-flavour entities: the cow you must steer around (never an obstacle you can
// clear by honking — it just stands there, same as the real thing) and the pavement
// pedestrians who react to a close pass through standing water. Both are flat
// MeshBasicMaterial, same as trees/awnings/stalls: like those, they're dressing that
// exists whatever the lit-material toggles are doing, not gated behind matKind.

const COW_WHITE = 0xe8e2d0;
const COW_PATCH = 0x3a2e22;
const COW_HIT_RADIUS = 1.1;
const PEDESTRIAN_SPLASH_RADIUS = 1.6;

export function buildCow(rng) {
  const cow = new THREE.Group();
  cow.userData.isCow = true;
  cow.userData.hitRadius = COW_HIT_RADIUS;

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.85, 1.7), new THREE.MeshBasicMaterial({ color: COW_WHITE }));
  body.position.y = 0.75;
  cow.add(body);

  const patch = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.6), new THREE.MeshBasicMaterial({ color: COW_PATCH }));
  patch.position.set(0.2, 0.95, 0.3);
  cow.add(patch);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.5), new THREE.MeshBasicMaterial({ color: COW_WHITE }));
  head.position.set(0, 0.75, 0.95);
  cow.add(head);

  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(
      new THREE.ConeGeometry(0.05, 0.25, 6),
      new THREE.MeshBasicMaterial({ color: 0xd8cfa8 }),
    );
    horn.position.set(side * 0.15, 1.0, 1.1);
    horn.rotation.x = -0.3;
    cow.add(horn);
  }

  for (const [lx, lz] of [
    [-0.28, 0.6],
    [0.28, 0.6],
    [-0.28, -0.5],
    [0.28, -0.5],
  ]) {
    const leg = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.65, 0.16),
      new THREE.MeshBasicMaterial({ color: COW_WHITE }),
    );
    leg.position.set(lx, 0.33, lz);
    cow.add(leg);
  }

  // Random yaw so a seeded run doesn't show every cow facing exactly the same way.
  cow.rotation.y = rng() * Math.PI * 2;
  return cow;
}

const SHIRT_COLORS = [0xc14b4b, 0x3f7fae, 0xd19a2a, 0x4e8f5a, 0x7a4e9e];

export function buildPedestrian(rng) {
  const ped = new THREE.Group();
  ped.userData.isPedestrian = true;
  ped.userData.splashRadius = PEDESTRIAN_SPLASH_RADIUS;
  ped.userData.flinch = 0; // 0..1, decayed each tick by main.js; drives the hop/rotate below
  ped.userData.cooldown = 0; // seconds remaining before this one can be splashed again

  const shirt = SHIRT_COLORS[Math.floor(rng() * SHIRT_COLORS.length)];
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.2, 0.95, 8),
    new THREE.MeshBasicMaterial({ color: shirt }),
  );
  body.position.y = 0.58;
  ped.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0x9a6b4a }));
  head.position.y = 1.18;
  ped.add(head);

  ped.rotation.y = rng() * Math.PI * 2;
  ped.userData.baseY = 0;
  return ped;
}

// Called once a tick for every live pedestrian: decays the flinch value and turns it into
// a small hop + wobble, so the reaction reads as "startled" without a skeleton or any
// per-frame animation state beyond the one float already stored in userData.
export function updatePedestrian(ped, dt) {
  if (ped.userData.cooldown > 0) ped.userData.cooldown -= dt;
  if (ped.userData.flinch <= 0) return;
  ped.userData.flinch = Math.max(0, ped.userData.flinch - dt * 2.2);
  const f = ped.userData.flinch;
  ped.position.y = ped.userData.baseY + Math.sin(f * Math.PI) * 0.22;
  ped.rotation.z = Math.sin(f * Math.PI * 3) * 0.25 * f;
}

const POTHOLE_RADIUS = 1.0;

// A flooded pothole: unlike the cow (avoid it, it's death) this is a reward, not a
// hazard — drive into one for a bonus fare and a comic splash-jump. A game whose only
// gameplay events punish you reads as stressful, not funny; this gives the player
// something to steer *toward* for once, same monsoon-pothole irony the whole game is
// already built on, just played for a laugh instead of a groan.
export function buildPothole(rng) {
  const pothole = new THREE.Group();
  pothole.userData.isPothole = true;
  pothole.userData.hitRadius = POTHOLE_RADIUS;
  pothole.userData.hit = false;

  const water = new THREE.Mesh(
    new THREE.CircleGeometry(POTHOLE_RADIUS, 16),
    new THREE.MeshBasicMaterial({ color: 0x1c2a33, transparent: true, opacity: 0.85 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.015;
  pothole.add(water);

  const rim = new THREE.Mesh(
    new THREE.RingGeometry(POTHOLE_RADIUS * 0.92, POTHOLE_RADIUS, 16),
    new THREE.MeshBasicMaterial({ color: 0x4a4038, transparent: true, opacity: 0.6, side: THREE.DoubleSide }),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.y = 0.012;
  pothole.add(rim);

  pothole.rotation.y = rng() * Math.PI * 2;
  return pothole;
}

const CONVOY_HALF_WIDTH = 1.3;

function buildEscortCar(rng, beaconColors) {
  const car = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.9, 3.2),
    new THREE.MeshBasicMaterial({ color: 0x1a1a1e }),
  );
  body.position.y = 0.55;
  car.add(body);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.5, 1.6),
    new THREE.MeshBasicMaterial({ color: 0x24242a }),
  );
  cabin.position.set(0, 1.15, -0.1);
  car.add(cabin);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 8, 6),
    new THREE.MeshBasicMaterial({ color: beaconColors[0] }),
  );
  beacon.position.set(0, 1.46, -0.1);
  beacon.userData.beaconColors = beaconColors;
  car.add(beacon);
  car.userData.beacon = beacon;

  return car;
}

// A VIP motorcade: a motorcycle pilot a few metres ahead of two black escort cars, each
// with a pulsing red/blue beacon (a colour-swapped MeshBasicMaterial, not a real light —
// this project already keeps active PointLights sparse on purpose, and a blinking dome
// doesn't need to actually illuminate anything to read as a police/security beacon).
// Oncoming, not parked: main.js moves the whole group toward the rickshaw itself, so this
// only has to build the formation, not drive it.
export function buildConvoy(rng) {
  const convoy = new THREE.Group();
  convoy.userData.isConvoy = true;
  convoy.userData.halfWidth = CONVOY_HALF_WIDTH;
  convoy.userData.beacons = [];

  const pilot = new THREE.Group();
  const pilotBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.55, 1.6),
    new THREE.MeshBasicMaterial({ color: 0x151515 }),
  );
  pilotBody.position.y = 0.45;
  pilot.add(pilotBody);
  const pilotLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xfff3c2 }),
  );
  pilotLight.position.set(0, 0.5, 0.85);
  pilot.add(pilotLight);
  pilot.position.z = 3.4;
  convoy.add(pilot);

  for (let i = 0; i < 2; i++) {
    const beaconColors = i % 2 === 0 ? [0xff2b2b, 0x2b6bff] : [0x2b6bff, 0xff2b2b];
    const car = buildEscortCar(rng, beaconColors);
    car.position.set(0, 0, -i * 3.6);
    convoy.add(car);
    convoy.userData.beacons.push(car.userData.beacon);
  }

  return convoy;
}

// Called every tick while a convoy is live: swaps each beacon between its two colours a
// few times a second so the pair of escort cars reads as alternating red/blue, not a
// single static dome light.
export function updateConvoy(convoy, simTime) {
  const on = Math.floor(simTime * 4) % 2 === 0;
  for (const beacon of convoy.userData.beacons) {
    beacon.material.color.setHex(on ? beacon.userData.beaconColors[0] : beacon.userData.beaconColors[1]);
  }
}

export function disposeConvoy(convoy) {
  convoy.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) obj.material.dispose();
  });
}

// A quick expanding-and-fading ring plus a handful of droplets, independent of simTime
// (same as features.js's waveReveal): this is a one-off cosmetic reaction to a gameplay
// event, not part of the deterministic rain system, so riding the wall clock is fine.
// `scale` lets a bigger event (a pothole launch) reuse the same splash at a larger size
// instead of a near-duplicate function.
export function spawnSplash(scene, position, scale = 1) {
  const group = new THREE.Group();
  group.position.copy(position);
  group.position.y = 0.02;

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.02, 0.3, 24),
    new THREE.MeshBasicMaterial({ color: 0xdfe9f2, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);

  const dropCount = 8;
  const dropGeo = new THREE.SphereGeometry(0.035, 5, 4);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xeaf2fa, transparent: true, opacity: 0.9 });
  const drops = [];
  for (let i = 0; i < dropCount; i++) {
    const drop = new THREE.Mesh(dropGeo, dropMat.clone());
    const angle = (i / dropCount) * Math.PI * 2;
    drop.userData.dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    drop.position.y = 0.05;
    group.add(drop);
    drops.push(drop);
  }

  scene.add(group);

  const start = performance.now();
  const duration = 500;
  function step(now) {
    const t = Math.min(1, (now - start) / duration);
    ring.scale.setScalar((0.3 + t * 3.2) * scale);
    ring.material.opacity = 0.85 * (1 - t);
    for (const drop of drops) {
      const d = drop.userData.dir;
      drop.position.x = d.x * t * 1.1 * scale;
      drop.position.z = d.z * t * 1.1 * scale;
      drop.position.y = (0.05 + Math.sin(t * Math.PI) * 0.5) * scale;
      drop.material.opacity = 0.9 * (1 - t);
    }
    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      scene.remove(group);
      ring.geometry.dispose();
      ring.material.dispose();
      for (const drop of drops) {
        drop.geometry.dispose();
        drop.material.dispose();
      }
    }
  }
  requestAnimationFrame(step);
}
