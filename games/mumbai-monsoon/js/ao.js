import * as THREE from '../vendor/three.module.js';

// Cheap "blob" contact shadow: a soft radial-gradient decal on the ground, radius 1-2.5 m,
// not a real SSAO pass. One shared quad + gradient texture, resized per object via scale.

let blobGeo = null;
let blobMat = null;

function getBlobAssets() {
  if (blobGeo && blobMat) return { geo: blobGeo, mat: blobMat };
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  blobGeo = new THREE.PlaneGeometry(1, 1);
  blobMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  return { geo: blobGeo, mat: blobMat };
}

export function makeContactShadow(radius, visible) {
  const { geo, mat } = getBlobAssets();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(radius * 2, radius * 2, 1);
  mesh.position.y = 0.006;
  mesh.renderOrder = 1;
  mesh.userData.isAO = true;
  mesh.visible = visible;
  return mesh;
}
