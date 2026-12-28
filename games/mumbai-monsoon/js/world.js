import * as THREE from '../vendor/three.module.js';
import { mulberry32 } from './prng.js';

// The rickshaw drives along -Z. Flat colours only: MeshBasicMaterial, no lights, no
// textures, no shadows — every later prompt builds on top of this.

const SEED = 20261228;
const SEGMENT_LENGTH = 24;
const SEGMENTS_AHEAD = 6;
const ROAD_WIDTH = 7;

const PALETTE = {
  road: 0x2b2b2e,
  roadLine: 0xcac37a,
  pavement: 0x6e6a60,
  walls: [0xb8763f, 0xaa4a3d, 0x7d8a6b, 0xc9a24b, 0x5f6e80, 0xb5563e],
  awning: [0xd13b3b, 0x2f7a5e, 0xc98a1f],
  stall: 0x8a5a2b,
  rickshawBody: 0xf6c90e,
  rickshawRoof: 0x1a1a1a,
  rickshawTrim: 0x111111,
  wheel: 0x171717,
};

export function buildRickshaw() {
  const group = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.35, 1.05, 2.5),
    new THREE.MeshBasicMaterial({ color: PALETTE.rickshawBody }),
  );
  body.position.y = 0.85;
  group.add(body);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.08, 2.0),
    new THREE.MeshBasicMaterial({ color: PALETTE.rickshawRoof }),
  );
  roof.position.set(0, 1.5, -0.1);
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
    group.add(pillar);
  }

  const front = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.5, 0.15),
    new THREE.MeshBasicMaterial({ color: PALETTE.rickshawTrim }),
  );
  front.position.set(0, 0.55, 1.3);
  group.add(front);

  const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14);
  const wheelMat = new THREE.MeshBasicMaterial({ color: PALETTE.wheel });
  const wheelPositions = [
    [0, 0.33, 1.05],
    [-0.68, 0.33, -0.85],
    [0.68, 0.33, -0.85],
  ];
  for (const [x, y, z] of wheelPositions) {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, y, z);
    group.add(wheel);
  }

  return group;
}

function buildSegment(rng, zStart) {
  const segment = new THREE.Group();
  segment.position.z = zStart;

  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_WIDTH, SEGMENT_LENGTH),
    new THREE.MeshBasicMaterial({ color: PALETTE.road }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.z = -SEGMENT_LENGTH / 2;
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
    segment.add(pavement);

    let z = -1;
    while (z > -SEGMENT_LENGTH + 1) {
      const width = 2.2 + rng() * 2.2;
      const height = 3.5 + rng() * 5;
      const depth = 3 + rng() * 2;
      const building = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, depth),
        new THREE.MeshBasicMaterial({ color: PALETTE.walls[Math.floor(rng() * PALETTE.walls.length)] }),
      );
      const x = side * (ROAD_WIDTH / 2 + 1.9 + width / 2);
      building.position.set(x, height / 2, z - depth / 2);
      segment.add(building);

      if (rng() > 0.4) {
        const frontX = side * (ROAD_WIDTH / 2 + 1.9 + width + 0.5);
        const frontZ = z - depth / 2;

        const awning = new THREE.Mesh(
          new THREE.BoxGeometry(0.9, 0.12, width * 0.9),
          new THREE.MeshBasicMaterial({ color: PALETTE.awning[Math.floor(rng() * PALETTE.awning.length)] }),
        );
        awning.position.set(frontX, 2.3, frontZ);
        segment.add(awning);

        const stall = new THREE.Mesh(
          new THREE.BoxGeometry(0.7, 1.1, width * 0.75),
          new THREE.MeshBasicMaterial({ color: PALETTE.stall }),
        );
        stall.position.set(frontX, 0.55, frontZ);
        segment.add(stall);
      }

      z -= width + 0.6 + rng() * 1.5;
    }
  }

  return segment;
}

export class Street {
  constructor(scene) {
    this.scene = scene;
    this.rng = mulberry32(SEED);
    this.segments = [];
    this.nextZ = 0;
    for (let i = 0; i < SEGMENTS_AHEAD; i++) this._spawnNext();
  }

  _spawnNext() {
    const seg = buildSegment(this.rng, this.nextZ);
    this.scene.add(seg);
    this.segments.push(seg);
    this.nextZ -= SEGMENT_LENGTH;
  }

  update(travelledZ) {
    const behind = travelledZ + SEGMENT_LENGTH * 1.5;
    while (this.segments.length && this.segments[0].position.z > behind) {
      const old = this.segments.shift();
      this.scene.remove(old);
      this._spawnNext();
    }
  }
}
