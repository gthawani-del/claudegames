// Phase 5 (CPU profiles): fewer draw calls for the trucks.
// - All 16 wheels are drawn as instances: one draw call per wheel part (tyre, rim) instead of one per wheel per part.
//   The per-wheel meshes stay in the scene graph (they keep moving, steering and spinning) but are hidden; each frame
//   the instance matrices copy their world matrices. Physics and wheel pivots are untouched.
// - Rival trucks hide their seats and crew beyond 30 m, where they are a few pixels behind tinted glass.
// In SwiftShader every draw call has a fixed cost, so this matters more than triangle count.
import { register } from './index.js';
export default register({
  id: 'truck_batch', tech: 'P5', label: 'Batched truck wheels and far interiors', defaults: { low: false, high: false },
  init(ctx) {
    const { THREE, scene, cars } = ctx;
    const first = cars[0]?.model.wheels[0]?.spin.children[0]; if (!first) return;
    const parts = []; first.traverse(o => { if (o.isMesh) parts.push(o); });
    if (!parts.length) return;
    const n = cars.reduce((a, c) => a + c.model.wheels.length, 0);
    // for every wheel, the meshes in the same order as `parts` (LOD0 copy under each spin node)
    this._src = []; for (const c of cars) for (const w of c.model.wheels) { const l0 = w.spin.children[0]; const ms = []; l0?.traverse(o => { if (o.isMesh) ms.push(o); }); this._src.push({ w, l0, ms }); }
    this._inst = parts.map(pm => { const im = new THREE.InstancedMesh(pm.geometry, pm.material, n); im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; im.name = 'truck_batch_' + (pm.name || 'part'); scene.add(im); return im; });
    this._cars = cars;
  },
  frame(ctx) {
    if (!this._inst) return;
    let i = 0;
    for (const s of this._src) {
      s.w.pivot.updateWorldMatrix(true, true);
      for (const ch of s.w.spin.children) ch.visible = false;   // hides LOD0 and LOD1 copies (lod may re-show them; this runs after it)
      for (let k = 0; k < this._inst.length; k++) { const m = s.ms[k]; if (m) this._inst[k].setMatrixAt(i, m.matrixWorld); }
      i++;
    }
    for (const im of this._inst) im.instanceMatrix.needsUpdate = true;
    const pl = ctx.player;
    for (const c of this._cars) { const inter = c.model.driver?.parent; if (!inter || !pl) continue; inter.visible = c === pl || c.pos.distanceTo(pl.pos) < 30; }
  },
});
