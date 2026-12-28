import * as THREE from '../vendor/three.module.js';
import { mulberry32 } from './prng.js';
import {
  WALL_COLORS,
  getRoadMaterial,
  getWallMaterial,
  getHoodMaterial,
  getWheelMaterial,
  getBodyMaterial,
} from './materials.js';
import { makeContactShadow } from './ao.js';
import { createBeam } from './volumetric.js';
import { buildCow, buildPedestrian, buildPothole } from './gameplay.js';
import { cloneModel } from './modelAssets.js';

// The rickshaw drives along -Z. The base look is flat colours (MeshBasicMaterial, no
// lights, no shadows); road, wall, hood and tyre meshes are tagged with userData.matKind
// so refreshMaterials() can re-skin every one of them in place when a feature is toggled.

const SEED = 20261228;
const SEGMENT_LENGTH = 24;
const SEGMENTS_AHEAD = 6;
const ROAD_WIDTH = 7;

const PALETTE = {
  roadLine: 0xcac37a,
  pavement: 0x6e6a60,
  awning: [0xd13b3b, 0x2f7a5e, 0xc98a1f],
  stall: 0x8a5a2b,
  rickshawTrim: 0x111111,
};

export function refreshMaterials(scene, flags) {
  scene.traverse((obj) => {
    const kind = obj.userData && obj.userData.matKind;
    if (!kind) return;
    if (kind === 'road') obj.material = getRoadMaterial(flags);
    else if (kind === 'wall') obj.material = getWallMaterial(obj.userData.colorIndex, flags);
    else if (kind === 'hood') obj.material = getHoodMaterial(flags);
    else if (kind === 'wheel') obj.material = getWheelMaterial(flags);
    else if (kind === 'body') obj.material = getBodyMaterial(flags);
  });
}

export function setAOVisible(scene, on) {
  scene.traverse((obj) => {
    if (obj.userData && obj.userData.isAO) obj.visible = on;
  });
}

export function setEmissiveVisible(scene, on) {
  scene.traverse((obj) => {
    if (obj.userData && obj.userData.isEmissive) obj.visible = on;
  });
}

// Light beams (prompt 10) are tagged separately from the bulbs/signs they come from
// (prompt 8's isEmissive): each toggle stays independent, so a lamp's bulb can be lit
// with no visible beam, or (an odd but harmless edge case) a beam can show with its
// bulb off, exactly like every other pair of toggles in this game.
export function setVolumetricVisible(scene, on) {
  scene.traverse((obj) => {
    if (obj.userData && obj.userData.isVolumetric) obj.visible = on;
  });
}

const EMISSIVE = {
  lamp: 0xffd9a0,
  neon: [0xff2d95, 0x29e0ff, 0xffe600],
  window: 0xffdf8a,
  tailLight: 0xff1a1a,
};

function buildStreetLamp(flags) {
  const group = new THREE.Group();
  group.userData.isEmissive = true;
  group.visible = !!flags.emissive;

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.07, 3.2, 6),
    new THREE.MeshBasicMaterial({ color: 0x24221d }),
  );
  pole.position.y = 1.6;
  group.add(pole);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: EMISSIVE.lamp }));
  head.position.y = 3.25;
  group.add(head);

  const light = new THREE.PointLight(EMISSIVE.lamp, 3.5, 11, 2);
  light.position.y = 3.2;
  group.add(light);

  // Beam cone: apex at the bulb, widening straight down toward the road (a street lamp's
  // light pools on the ground below it, not a long horizontal throw like a headlight).
  const beam = createBeam({ color: EMISSIVE.lamp, opacity: 0.1, length: 3.1, radius: 1.3 });
  beam.userData.isVolumetric = true;
  beam.visible = !!flags.volumetricLight;
  beam.position.y = 3.2 - 1.55;
  group.add(beam);

  return group;
}

function buildNeonSign(rng, width) {
  const group = new THREE.Group();
  group.userData.isEmissive = true;
  group.visible = false;
  const color = EMISSIVE.neon[Math.floor(rng() * EMISSIVE.neon.length)];

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.45, width * 0.7),
    new THREE.MeshBasicMaterial({ color }),
  );
  group.add(sign);

  const light = new THREE.PointLight(color, 2.2, 7, 2);
  group.add(light);

  return group;
}

// Windows on a building's road-facing facade (the face toward x = 0). The facade spans
// `depth` x `height`; `side` (-1 left / +1 right) decides which face that is and which
// way it points, since a building's width axis runs along X but its road-facing side is
// its Z (depth) face.
function buildWindows(rng, width, height, depth, side) {
  const group = new THREE.Group();
  group.userData.isEmissive = true;
  group.visible = false;
  group.rotation.y = -side * (Math.PI / 2);

  const rows = Math.max(1, Math.floor((height - 1) / 1.4));
  const cols = Math.max(1, Math.floor((depth - 1) / 1.1));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rng() > 0.55) continue;
      const t = -depth / 2 + 0.7 + c * 1.1;
      const win = new THREE.Mesh(
        new THREE.PlaneGeometry(0.55, 0.7),
        new THREE.MeshBasicMaterial({ color: EMISSIVE.window }),
      );
      win.position.set(t * side, 1 + r * 1.4, 0.02);
      group.add(win);
    }
  }
  group.userData.facadeX = side === 1 ? -width / 2 : width / 2;
  return group;
}

// Headlights don't exist before this prompt (prompt 8 only names shop signs, neon,
// windows, street lamps and tail lights) — built here, gated on volumetricLight alone,
// since nothing earlier ever turns a headlight bulb on without its beam.
function buildHeadlights() {
  const group = new THREE.Group();
  group.userData.isVolumetric = true;
  group.visible = false;

  const headlightZ = -1.24; // the body's leading face, direction of travel
  for (const x of [-0.45, 0.45]) {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff6d9 }),
    );
    bulb.position.set(x, 0.55, headlightZ);
    group.add(bulb);

    const spot = new THREE.SpotLight(0xfff6d9, 2.2, 14, Math.PI / 7, 0.6, 1.2);
    spot.position.set(x, 0.55, headlightZ);
    const target = new THREE.Object3D();
    target.position.set(x, 0.3, headlightZ - 10);
    group.add(target);
    spot.target = target;
    group.add(spot);

    // ConeGeometry's own apex sits at local +Y; rotating -90deg about X turns that into
    // -Z (the direction of travel), so the apex (bright end) lands on the bulb and the
    // cone opens up forward along the road. The mesh's own origin sits half the cone's
    // length *behind* the bulb to compensate.
    const beamLength = 9;
    const beam = createBeam({ color: 0xfff6d9, opacity: 0.16, length: beamLength, radius: 1.5 });
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(x, 0.55, headlightZ + beamLength / 2);
    group.add(beam);
  }

  return group;
}

function buildTailLights() {
  const group = new THREE.Group();
  group.userData.isEmissive = true;
  group.visible = false;

  for (const x of [-0.5, 0.5]) {
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.06),
      new THREE.MeshBasicMaterial({ color: EMISSIVE.tailLight }),
    );
    lamp.position.set(x, 0.75, 1.27);
    group.add(lamp);
  }
  const light = new THREE.PointLight(EMISSIVE.tailLight, 1.2, 5, 2);
  light.position.set(0, 0.6, 1.6);
  group.add(light);

  return group;
}

export function buildRickshaw(flags) {
  const group = new THREE.Group();

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.05, 2.5), getBodyMaterial(flags));
  body.userData.matKind = 'body';
  body.position.y = 0.85;
  body.castShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.08, 2.0), getHoodMaterial(flags));
  roof.userData.matKind = 'hood';
  roof.position.set(0, 1.5, -0.1);
  roof.castShadow = true;
  group.add(roof);

  const roofPillars = [
    [-0.65, 1.1, 0.85],
    [0.65, 1.1, 0.85],
    [-0.65, 1.1, -1.0],
    [0.65, 1.1, -1.0],
  ];
  for (const [x, y, z] of roofPillars) {
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.8, 6),
      new THREE.MeshBasicMaterial({ color: PALETTE.rickshawTrim }),
    );
    pillar.position.set(x, y, z);
    pillar.castShadow = true;
    group.add(pillar);
  }

  const front = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.5, 0.15),
    new THREE.MeshBasicMaterial({ color: PALETTE.rickshawTrim }),
  );
  front.position.set(0, 0.55, 1.3);
  front.castShadow = true;
  group.add(front);

  const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14);
  const wheelMat = getWheelMaterial(flags);
  const wheelPositions = [
    [0, 0.33, 1.05],
    [-0.68, 0.33, -0.85],
    [0.68, 0.33, -0.85],
  ];
  for (const [x, y, z] of wheelPositions) {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.userData.matKind = 'wheel';
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, y, z);
    wheel.castShadow = true;
    group.add(wheel);
  }

  const shadow = makeContactShadow(1.5, flags.ao);
  shadow.position.set(0, 0.006, 0.1);
  group.add(shadow);

  const tailLights = buildTailLights();
  tailLights.visible = !!flags.emissive;
  group.add(tailLights);

  const headlights = buildHeadlights();
  headlights.visible = !!flags.volumetricLight;
  group.add(headlights);

  return group;
}

// The "taxi" vehicle option, pulled from the shared asset workshop instead of built here
// by hand. Unlike the auto-rickshaw it isn't tied into the noise/normal/roughness/shadow/
// ray-tracing material system at all (modelAssets.js already flattened it to a plain
// MeshBasicMaterial, same convention as cow/pedestrian/trees): re-deriving matKind tags
// for an unfamiliar, already-textured mesh graph would risk the twelve toggles already
// shipped and verified on the rickshaw, for a vehicle choice that's cosmetic variety, not
// a second fully-lit vehicle. It shares the rickshaw's collision radius and camera
// offsets rather than having its own — a deliberate simplification, not per-vehicle
// hitboxes, consistent with this being a same-scope swap, not a new vehicle-physics system.
export function buildCarVehicle() {
  const group = new THREE.Group();
  const model = cloneModel('car');
  model.scale.setScalar(1.05); // the workshop's taxi reads slightly small next to the rickshaw's own proportions
  group.add(model);
  return group;
}

function buildSegment(rng, zStart, flags, allowCow = true) {
  const segment = new THREE.Group();
  segment.position.z = zStart;
  segment.userData.cows = [];
  segment.userData.pedestrians = [];
  segment.userData.potholes = [];

  const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, SEGMENT_LENGTH), getRoadMaterial(flags));
  road.userData.matKind = 'road';
  road.rotation.x = -Math.PI / 2;
  road.position.z = -SEGMENT_LENGTH / 2;
  road.receiveShadow = true;
  segment.add(road);

  const lineGeo = new THREE.PlaneGeometry(0.12, 1.4);
  const lineMat = new THREE.MeshBasicMaterial({ color: PALETTE.roadLine });
  for (let i = 0; i < SEGMENT_LENGTH / 3; i++) {
    const dash = new THREE.Mesh(lineGeo, lineMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(0, 0.01, -i * 3 - 1);
    segment.add(dash);
  }

  for (const side of [-1, 1]) {
    const pavement = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.15, SEGMENT_LENGTH),
      new THREE.MeshBasicMaterial({ color: PALETTE.pavement }),
    );
    pavement.position.set(side * (ROAD_WIDTH / 2 + 0.9), 0.07, -SEGMENT_LENGTH / 2);
    pavement.receiveShadow = true;
    segment.add(pavement);

    let z = -1;
    while (z > -SEGMENT_LENGTH + 1) {
      const width = 2.2 + rng() * 2.2;
      const height = 3.5 + rng() * 5;
      const depth = 3 + rng() * 2;
      const colorIndex = Math.floor(rng() * WALL_COLORS.length);
      const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), getWallMaterial(colorIndex, flags));
      building.userData.matKind = 'wall';
      building.userData.colorIndex = colorIndex;
      const x = side * (ROAD_WIDTH / 2 + 1.9 + width / 2);
      const buildingZ = z - depth / 2;
      building.position.set(x, height / 2, buildingZ);
      building.castShadow = true;
      building.receiveShadow = true;
      segment.add(building);

      const footprint = Math.min(2.5, Math.max(1, Math.max(width, depth) * 0.35));
      const buildingShadow = makeContactShadow(footprint, flags.ao);
      buildingShadow.position.set(x, 0.006, buildingZ);
      segment.add(buildingShadow);

      const windows = buildWindows(rng, width, height, depth, side);
      windows.visible = !!flags.emissive;
      windows.position.set(x + windows.userData.facadeX, 0, buildingZ);
      segment.add(windows);

      if (rng() > 0.4) {
        const frontX = side * (ROAD_WIDTH / 2 + 1.9 + width + 0.5);
        const frontZ = z - depth / 2;

        const awning = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.12, width * 0.9),
          new THREE.MeshBasicMaterial({ color: PALETTE.awning[Math.floor(rng() * PALETTE.awning.length)] }),
        );
        awning.position.set(frontX, 2.3, frontZ);
        awning.castShadow = true;
        segment.add(awning);

        const stall = new THREE.Mesh(
          new THREE.BoxGeometry(0.7, 1.1, width * 0.75),
          new THREE.MeshBasicMaterial({ color: PALETTE.stall }),
        );
        stall.position.set(frontX, 0.55, frontZ);
        stall.castShadow = true;
        stall.receiveShadow = true;
        segment.add(stall);

        const stallShadow = makeContactShadow(1, flags.ao);
        stallShadow.position.set(frontX, 0.006, frontZ);
        segment.add(stallShadow);

        if (rng() > 0.75) {
          const neon = buildNeonSign(rng, width);
          neon.visible = !!flags.emissive;
          neon.position.set(frontX + side * 0.5, 2.0, frontZ);
          segment.add(neon);
        }
      }

      z -= width + 0.6 + rng() * 1.5;
    }

    // One street lamp per side per segment (kept sparse: each is a real PointLight, and
    // too many active at once would both look wrong and cost real shader time). Sits
    // right at the curb, between the road and the tree line, so the trees' canopy
    // (prompt 6) doesn't swallow the lamp head.
    const lampX = side * (ROAD_WIDTH / 2 + 0.3);
    const lamp = buildStreetLamp(flags);
    lamp.position.set(lampX, 0, -SEGMENT_LENGTH / 2);
    segment.add(lamp);

    // Trees along the pavement edge, close enough to the road that their low-sun shade
    // sweeps across it.
    const treeX = side * (ROAD_WIDTH / 2 + 0.5);
    let tz = -2;
    while (tz > -SEGMENT_LENGTH + 1) {
      if (rng() > 0.55) {
        const trunkHeight = 1.6 + rng() * 0.6;
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.1, trunkHeight, 6),
          new THREE.MeshBasicMaterial({ color: 0x6b4a2d }),
        );
        trunk.position.set(treeX, trunkHeight / 2, tz);
        trunk.castShadow = true;
        segment.add(trunk);

        const foliage = new THREE.Mesh(
          new THREE.SphereGeometry(0.9 + rng() * 0.4, 8, 6),
          new THREE.MeshBasicMaterial({ color: 0x3f7a42 }),
        );
        foliage.position.set(treeX, trunkHeight + 0.6, tz);
        foliage.castShadow = true;
        segment.add(foliage);
      }

      // Pedestrians stand right at the pavement edge, same line as the trees — close
      // enough to the road that driving along the outer edge of your lane passes within
      // splash range of them, rewarding/punishing the steering choice you already made
      // rather than adding a second thing to dodge.
      if (rng() > 0.72) {
        const ped = buildPedestrian(rng);
        ped.position.set(treeX, 0, tz + 0.6);
        segment.add(ped);
        segment.userData.pedestrians.push(ped);
      }

      tz -= 3 + rng() * 2;
    }
  }

  // A cow in about 1 in 5 segments, standing in a random spot across the road's own
  // width (not the pavement) — the one obstacle in this game you cannot clear by
  // honking or outrunning, same as the real thing.
  if (allowCow && rng() > 0.8) {
    const cow = buildCow(rng);
    // Keep clear of the pavement edges: a cow spawned at the true edge of the drivable
    // width, combined with the rickshaw+cow hit radius (1.85 m total), left less than a
    // metre of slack at the one dodge position that could clear it — technically
    // avoidable but read as a coin flip rather than a readable "go around". ±1.9 m
    // guarantees a more comfortable margin at the tightest escape position.
    const cowX = (rng() * 2 - 1) * (ROAD_WIDTH / 2 - 1.6);
    const cowZ = -4 - rng() * (SEGMENT_LENGTH - 8);
    cow.position.set(cowX, 0, cowZ);
    segment.add(cow);
    segment.userData.cows.push(cow);
  }

  // A flooded pothole in about 1 in 3 segments — well within normal driving lanes
  // (not hugging the edge like a cow dodge), since this one's worth driving toward
  // rather than around.
  if (rng() > 0.67) {
    const pothole = buildPothole(rng);
    const potholeX = (rng() * 2 - 1) * (ROAD_WIDTH / 2 - 2.3);
    const potholeZ = -4 - rng() * (SEGMENT_LENGTH - 8);
    pothole.position.set(potholeX, 0, potholeZ);
    segment.add(pothole);
    segment.userData.potholes.push(pothole);
  }

  return segment;
}

// A new run's first two segments (48 m, ~2.9 s at the base 60 km/h) never spawn a cow:
// the player hasn't had a single frame to learn the controls yet at that point, and a
// cow placed right at the start is a collision before there was ever time to react to
// it, not a fair first obstacle. Segments recycled in later than this are unaffected.
const SAFE_START_SEGMENTS = 2;

export class Street {
  constructor(scene, getFlags) {
    this.scene = scene;
    this.getFlags = getFlags;
    this.rng = mulberry32(SEED);
    this.segments = [];
    this.nextZ = 0;
    this.spawnCount = 0;
    this.lastHadCow = false;
    for (let i = 0; i < SEGMENTS_AHEAD; i++) this._spawnNext();
  }

  _spawnNext() {
    // Never two cows in a row: each is an independent ~1-in-5 roll, so back-to-back
    // segments both rolling a cow (on opposite sides of the road, since each cow's x is
    // its own independent draw) would force a full-width dodge immediately followed by
    // another one in the other direction, in well under 2 seconds of travel at 60 km/h.
    // Found this exact pairing while testing the deterministic seed; one guaranteed
    // cow-free segment between any two cows gives a dodge time to actually complete.
    const allowCow = this.spawnCount >= SAFE_START_SEGMENTS && !this.lastHadCow;
    const seg = buildSegment(this.rng, this.nextZ, this.getFlags(), allowCow);
    this.lastHadCow = seg.userData.cows.length > 0;
    this.scene.add(seg);
    this.segments.push(seg);
    this.nextZ -= SEGMENT_LENGTH;
    this.spawnCount++;
  }

  update(travelledZ) {
    const behind = travelledZ + SEGMENT_LENGTH * 1.5;
    while (this.segments.length && this.segments[0].position.z > behind) {
      const old = this.segments.shift();
      this.scene.remove(old);
      // Removing from the scene graph frees nothing on the GPU side: every segment's own
      // geometry (road/wall/stall/window/tree/lamp boxes and cylinders, each built fresh
      // per segment in buildSegment) would otherwise sit allocated for the life of the
      // page, growing without bound the longer a run lasts. Materials are a different
      // story and must NOT be disposed here: materials.js caches and shares them by flags
      // (so disposing one here could pull the texture out from under every other live
      // segment using that same cached material). Likewise every isAO decal
      // (ao.js's makeContactShadow) shares one module-level blob geometry across every
      // building/stall in every segment, this one included — disposing it here would
      // silently break every contact shadow still on screen, so it's explicitly skipped.
      old.traverse((obj) => {
        if (obj.geometry && !obj.userData.isAO) obj.geometry.dispose();
      });
      this._spawnNext();
    }
  }

  getCows() {
    const out = [];
    for (const seg of this.segments) out.push(...seg.userData.cows);
    return out;
  }

  getPedestrians() {
    const out = [];
    for (const seg of this.segments) out.push(...seg.userData.pedestrians);
    return out;
  }

  getPotholes() {
    const out = [];
    for (const seg of this.segments) out.push(...seg.userData.potholes);
    return out;
  }
}
