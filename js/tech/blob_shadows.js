// Phase 5 (CPU Performance): soft contact shadows under each truck instead of real-time shadow maps.
// With shadow maps off, trucks would float; one soft dark quad per truck, laid on the ground under its body and
// tilted to the slope, keeps them anchored for 4 cheap draw calls.
import { register } from './index.js';
export default register({
  id: 'blob_shadows', tech: 'P5', label: 'Contact shadows under trucks', defaults: { low: false, high: false },
  init(ctx) {
    const { THREE, scene, cars } = ctx;
    const c = document.createElement('canvas'); c.width = 64; c.height = 128;
    const g = c.getContext('2d'); g.translate(32, 64); g.scale(1, 2);
    const grd = g.createRadialGradient(0, 0, 2, 0, 0, 31);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.75)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(-32, -32, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: tex, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const geo = new THREE.PlaneGeometry(2.9, 5.6); geo.rotateX(-Math.PI / 2);
    this._b = cars.map(car => { const m = new THREE.Mesh(geo, mat); m.renderOrder = 1; m.frustumCulled = true; scene.add(m); return { m, car }; });
    this._up = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._qy = new THREE.Quaternion(); this._Y = new THREE.Vector3(0, 1, 0);
  },
  frame(ctx) {
    const h = ctx.ground.height, up = this._up;
    for (const { m, car } of this._b || []) {
      const x = car.pos.x, z = car.pos.z, gy = h(x, z);
      const air = Math.max(0, car.pos.y - gy - 0.5);
      m.position.set(x, gy + 0.04, z);
      up.set(h(x - 1, z) - h(x + 1, z), 2, h(x, z - 1) - h(x, z + 1)).normalize();
      this._q.setFromUnitVectors(this._Y, up); this._qy.setFromAxisAngle(this._Y, car.yaw);
      m.quaternion.copy(this._q).multiply(this._qy);
      const s = 1 + air * 0.25; m.scale.set(s, 1, s);
      m.material.opacity = 0.62;
      m.visible = air < 6;
    }
  },
});
