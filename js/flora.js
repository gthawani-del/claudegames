// FLORA: date palms by the start camp and low desert shrubs on the dune feet.
// Leaves let sunlight through when you look toward the sun (leaf translucency).
import * as THREE from 'three';
import { mergeGeometries } from '../lib/BufferGeometryUtils.js';
import { canvasTex, shoreZ } from './world.js';

function frondTexture() {
  return canvasTex(256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#6f7a3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    for (let x = 6; x < w - 4; x += 5) {
      const len = (h / 2 - 3) * Math.sin(Math.PI * Math.min(1, (x + 30) / (w + 20)));
      for (const s of [-1, 1]) {
        const shade = 70 + ((x * 13) % 30);
        g.strokeStyle = `rgb(${shade + 20},${shade + 70},${shade - 30})`; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(x, h / 2); g.lineTo(x + 9, h / 2 + s * len); g.stroke();
      }
    }
  });
}
function shrubTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const a = (i * 2.399) % 6.283, r = Math.sqrt(i / 260) * 60;
      const x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r * 0.9;
      const c = 80 + (i * 37) % 50;
      g.fillStyle = `rgba(${c + 10},${c + 40},${c - 25},0.95)`; g.beginPath(); g.ellipse(x, y, 4, 1.6, a, 0, 6.283); g.fill();
    }
  });
}

function translucent(mat, strength) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      {
        vec3 Ld = directionalLights[0].direction;
        float back = pow(saturate(dot(-geometryViewDir, Ld)), 3.0);
        float wrap = saturate(dot(-normal, Ld)) * 0.5;
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.95, 0.6) * directionalLights[0].color * (back + wrap) * ${strength.toFixed(2)};
      }
      #endif`);
    mat.userData.ownCompile?.(sh);
  };
  return mat;
}

export function buildFlora(scene, track, ground, tier, rnd, colliders) {
  const group = new THREE.Group(); scene.add(group);
  const dummy = new THREE.Object3D();
  // ---- date palms ----
  const trunkParts = [];
  for (let k = 0; k < 9; k++) {
    const g = new THREE.CylinderGeometry(0.2 - k * 0.008, 0.22 - k * 0.008, 0.95, 7, 1);
    g.translate(Math.sin(k * 0.12) * 0.15 * k * 0.3, 0.48 + k * 0.9, 0); trunkParts.push(g);
    const ring = new THREE.TorusGeometry(0.21 - k * 0.008, 0.035, 4, 8); ring.rotateX(Math.PI / 2); ring.translate(Math.sin(k * 0.12) * 0.15 * k * 0.3, 0.95 + k * 0.9, 0); trunkParts.push(ring);
  }
  const trunkGeo = mergeGeometries(trunkParts.map(g => g.toNonIndexed()));
  const top = new THREE.Vector3(Math.sin(8 * 0.12) * 0.15 * 8 * 0.3, 8.4, 0);
  const frondParts = [];
  for (let i = 0; i < 16; i++) {
    const g = new THREE.PlaneGeometry(3.6, 0.9, 10, 1);
    const pos = g.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v) + 1.8, y = pos.getY(v);
      const droop = -0.12 * x * x;
      pos.setXYZ(v, x, droop + Math.abs(y) * 0.25, y * (1 - x / 4.2));
    }
    g.computeVertexNormals();
    const tilt = (i % 2 ? 0.35 : -0.05) + (i % 3) * 0.12;
    g.rotateZ(tilt); g.rotateY(i * Math.PI * 2 / 16 + (i % 2) * 0.2); g.translate(top.x, top.y, top.z);
    frondParts.push(g);
  }
  const frondGeo = mergeGeometries(frondParts);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.95 });
  const frondMat = translucent(new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.75 }), 0.75);
  const spots = [];
  // a grove behind the start camp and a few along the beach road
  for (let k = 0; k < (tier.high ? 26 : 12); k++) {
    const s = Math.floor(-150 + rnd() * 420), i = ((s % track.N) + track.N) % track.N;
    const o = track.half[i] + 26 + rnd() * 28;
    const x = track.x[i] - track.tz[i] * o, z = track.z[i] + track.tx[i] * o;
    if (z - shoreZ(x) < 25) continue;
    spots.push([x, z, 0.8 + rnd() * 0.45, rnd() * 6.28]);
  }
  const imT = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length), imF = new THREE.InstancedMesh(frondGeo, frondMat, spots.length);
  spots.forEach(([x, z, s, r], n) => {
    dummy.position.set(x, ground.height(x, z) - 0.1, z); dummy.rotation.set(0, r, 0); dummy.scale.setScalar(s); dummy.updateMatrix();
    imT.setMatrixAt(n, dummy.matrix); imF.setMatrixAt(n, dummy.matrix);
    colliders.push({ x, z, r: 0.35, soft: false });
  });
  for (const m of [imT, imF]) { m.castShadow = true; m.receiveShadow = true; group.add(m); }

  // ---- desert shrubs: crossed cards on the lower dune slopes, kept off the course ----
  const card = new THREE.PlaneGeometry(1.6, 1.0); card.translate(0, 0.45, 0);
  const shrubGeo = mergeGeometries([card.clone(), card.clone().rotateY(Math.PI / 3), card.clone().rotateY(-Math.PI / 3)]);
  const shrubMat = translucent(new THREE.MeshStandardMaterial({ map: shrubTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 }), 0.55);
  const n = tier.high ? 520 : 180;
  const im = new THREE.InstancedMesh(shrubGeo, shrubMat, n); let c = 0, tries = 0;
  while (c < n && tries++ < n * 8) {
    const i = Math.floor(rnd() * track.N), side = rnd() < 0.5 ? 1 : -1, o = track.half[i] + 14 + rnd() * 160;
    const x = track.x[i] - track.tz[i] * o * side, z = track.z[i] + track.tx[i] * o * side;
    if (z - shoreZ(x) < 60 || Math.abs(x) > 740 || Math.abs(z) > 740) continue;
    // stay clear of the course everywhere, not only near this sample
    if (ground.trackWeight(x, z) > 0.01) continue;
    const y = ground.height(x, z);
    const e = 2, sl = Math.abs(ground.height(x + e, z) - ground.height(x - e, z)) + Math.abs(ground.height(x, z + e) - ground.height(x, z - e));
    if (sl > 2.0) continue;
    const s = 0.6 + rnd() * 0.9;
    dummy.position.set(x, y - 0.05, z); dummy.rotation.set(0, rnd() * 6.28, 0); dummy.scale.set(s, s * (0.7 + rnd() * 0.5), s); dummy.updateMatrix();
    im.setMatrixAt(c++, dummy.matrix);
  }
  im.count = c; im.castShadow = tier.high; im.receiveShadow = true; group.add(im);
  return group;
}
