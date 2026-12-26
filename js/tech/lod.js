// Technique 36: Runtime level of detail (group E_perf).
// Trucks: rival trucks beyond a distance swap their Blender body and wheels for LOD1 meshes made offline with
//   gltfpack simplification (tools/bake/lod/make_lod1.py -> assets/trucks/<id>_lod1.pack.glb, wheel_lod1.pack.glb;
//   bodies 6.5-8.2k -> 1.6-2.1k triangles, wheel 2640 -> 1055). LOD1 meshes are siblings of the LOD0 meshes under the
//   same body and wheel-spin nodes, so they move, steer and spin exactly the same; physics is untouched. They use the
//   LOD0 materials themselves (so every material patch from other groups applies) with their texture coordinates
//   mapped into the LOD0 texture transform at load. The player's truck always stays LOD0. On PC high the LOD1 meshes
//   join the velocity pass for motion blur. Needs the GLB trucks (off with ?glbtrucks=0: then only props change).
// Tyre barriers: three levels per stack, chosen per instance with hysteresis: the original torus stack near, a
//   torus stack with fewer segments in the middle, and one 7/8-sided cylinder far (no shadow at that range).
// Options: ?lod_dist=1.5 multiplies every switch distance.
import { register } from './index.js';
import { GLTFLoader } from '../../lib/GLTFLoader.js';
import { MeshoptDecoder } from '../../lib/meshopt_decoder.module.js';
import { mergeGeometries } from '../../lib/BufferGeometryUtils.js';
import { findProps, InstRouter } from './distance_cull.js';

const q = new URLSearchParams(location.search);
const DS = parseFloat(q.get('lod_dist')) || 1;
const CFG = {
  low: { truck: 45, tyre: [35, 110], H: 5 },
  high: { truck: 70, tyre: [55, 170], H: 5 },
};
const S = { on: false, cars: [], tyres: [] };

function tyreStack(THREE, tube, seg) { // same stack as world.js buildProps, fewer segments
  const t = new THREE.TorusGeometry(0.34, 0.15, tube, seg); t.rotateX(Math.PI / 2);
  return mergeGeometries([0, 1, 2].map(k => t.clone().translate(0, 0.15 + k * 0.3, 0)));
}
function tyreCyl(THREE, sides) {
  const side = new THREE.CylinderGeometry(0.47, 0.49, 0.9, sides, 1, true); side.translate(0, 0.45, 0);
  const cap = new THREE.CircleGeometry(0.47, sides); cap.rotateX(-Math.PI / 2); cap.translate(0, 0.9, 0);
  return mergeGeometries([side.toNonIndexed(), cap.toNonIndexed()]);
}

function meshesByMat(root) { const m = new Map(); root.traverse(o => { if (o.isMesh && o.material && !m.has(o.material.name)) m.set(o.material.name, o); }); return m; }

// LOD1 clone that draws with the LOD0 meshes' materials; uv mapped into the LOD0 texture transform
function adopt(THREE, lodScene, lod0Root, uvCache) {
  const ref = meshesByMat(lod0Root);
  const root = lodScene.clone(true);
  let ok = true;
  root.traverse(o => {
    if (!o.isMesh) return;
    const r = ref.get(o.material.name);
    if (!r) { ok = false; return; }
    const mat = r.material, tx = mat.map || mat.aoMap || mat.roughnessMap;
    let g = uvCache.get(o.geometry);
    if (!g) {
      g = o.geometry.clone();
      if (tx) for (const [name, t] of [['uv', mat.map || mat.roughnessMap || tx], ['uv1', mat.aoMap || tx]]) {
        const a = g.attributes[name]; if (!a || !t) continue;
        t.updateMatrix(); // the LOD0 texture applies uv' = M * uv, so store uv0 = M^-1 * uv_real
        const inv = new THREE.Matrix3().copy(t.matrix).invert(), ie = inv.elements, out = new Float32Array(a.count * 2);
        for (let i = 0; i < a.count; i++) { const u = a.getX(i), v = a.getY(i); out[i * 2] = ie[0] * u + ie[3] * v + ie[6]; out[i * 2 + 1] = ie[1] * u + ie[4] * v + ie[7]; }
        g.setAttribute(name, new THREE.BufferAttribute(out, 2));
      }
      uvCache.set(o.geometry, g);
    }
    o.geometry = g; o.material = mat;
    o.castShadow = r.castShadow; o.receiveShadow = r.receiveShadow; o.layers.mask = r.layers.mask; o.renderOrder = r.renderOrder;
  });
  return ok ? root : null;
}

export default register({
  id: 'lod', tech: 36, label: 'Mesh LOD', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, W } = ctx;
    const c0 = ctx.tier.high ? CFG.high : CFG.low;
    S.cfg = { truck: c0.truck * DS, tyre: c0.tyre.map(v => v * DS), H: c0.H };
    S.ctx = ctx; S.on = true;
    W.ePerf = W.ePerf || {};
    W.ePerf.lod = { trucks: 'loading', tyreLevels: null };
    // ---- tyre stacks ----
    const P = findProps(ctx.scene);
    const hi = ctx.tier.high;
    const g1 = hi ? tyreStack(THREE, 4, 8) : tyreStack(THREE, 3, 6), g2 = tyreCyl(THREE, hi ? 8 : 7);
    for (const im of P.tyres) {
      if (im.userData.ePerfOwner) continue;
      im.userData.ePerfOwner = 'lod';
      const n = im.count;
      const l1 = new THREE.InstancedMesh(g1, im.material, n), l2 = new THREE.InstancedMesh(g2, im.material, n);
      l1.castShadow = im.castShadow; l1.receiveShadow = true; l2.castShadow = false; l2.receiveShadow = true;
      l1.name = 'lod_tyre1'; l2.name = 'lod_tyre2'; l1.userData.ePerfMade = l2.userData.ePerfMade = true;
      im.parent.add(l1, l2);
      S.tyres.push(new InstRouter(THREE, im, [im, l1, l2]));
    }
    // ---- trucks ----
    if (!W.glbTrucks) { W.ePerf.lod.trucks = 'off (code-built trucks)'; return; }
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const base = 'assets/trucks/';
    const ids = [...new Set(ctx.cars.map(c => c.spec.id))];
    Promise.all([loader.loadAsync(base + 'wheel_lod1.pack.glb'), ...ids.map(id => loader.loadAsync(`${base}${id}_lod1.pack.glb`))]).then(([wg, ...bg]) => {
      const bodies = Object.fromEntries(ids.map((id, k) => [id, bg[k].scene]));
      const uvCache = new Map(), added = [];
      for (const c of ctx.cars) {
        const body = c.model.body;
        const lod0 = body.children.find(ch => { let f = false; ch.traverse(o => { if (o.isMesh && o.material && o.material.name === 'paint') f = true; }); return f; });
        if (!lod0) continue;
        const lod1 = adopt(THREE, bodies[c.spec.id], lod0, uvCache);
        if (!lod1) continue;
        lod1.position.copy(lod0.position); lod1.quaternion.copy(lod0.quaternion); lod1.scale.copy(lod0.scale);
        lod1.visible = false; body.add(lod1); added.push(lod1);
        const wheels = [];
        for (const w of c.model.wheels) {
          const w0 = w.spin.children[0]; if (!w0) continue;
          const w1 = adopt(THREE, wg.scene, w0, uvCache); if (!w1) continue;
          w1.position.copy(w0.position); w1.quaternion.copy(w0.quaternion); w1.scale.copy(w0.scale);
          w1.visible = false; w.spin.add(w1); added.push(w1); wheels.push([w0, w1]);
        }
        S.cars.push({ c, lod0, lod1, wheels, far: false });
      }
      // PC high: LOD1 meshes join the truck velocity pass (motion blur); registerCars replaces its list, so keep the old one
      const post = ctx.post;
      if (post && post.high && added.length) { const keep = post.carMeshes.slice(); post.registerCars(added); post.carMeshes.push(...keep); }
      W.ePerf.lod.trucks = `${S.cars.length} trucks with LOD1`;
    }).catch(e => { console.info('[lod] LOD1 trucks not loaded:', e.message); W.ePerf.lod.trucks = 'failed: ' + e.message; });
  },
  frame(ctx) {
    if (!S.on) return;
    const cam = ctx.camera.position, cfg = S.cfg, player = ctx.player;
    for (const t of S.cars) {
      const d = t.c.pos.distanceTo(cam);
      const far = t.c !== player && (t.far ? d > cfg.truck - cfg.H : d > cfg.truck + cfg.H);
      if (far === t.far) continue;
      t.far = far; t.lod0.visible = !far; t.lod1.visible = far;
      for (const [w0, w1] of t.wheels) { w0.visible = !far; w1.visible = far; }
    }
    if (S.tyres.length && (!S.last || S.last.distanceToSquared(cam) > 1)) {
      S.last = (S.last || cam.clone()).copy(cam);
      const [a, b] = cfg.tyre, H = cfg.H, lv = [0, 0, 0];
      for (const r of S.tyres) {
        const w = r.route((i) => {
          const d = Math.sqrt(r.dist2(i, cam)), cur = r.lvl[i];
          let l = d < a ? 0 : d < b ? 1 : 2;
          if (cur >= 0 && l !== cur) { // hysteresis: stay unless clearly past the boundary
            const edge = l > cur ? (cur === 0 ? a : b) : (cur === 2 ? b : a);
            if (Math.abs(d - edge) < H) l = cur;
          }
          return l;
        });
        lv[0] += w[0]; lv[1] += w[1]; lv[2] += w[2];
      }
      ctx.W.ePerf.lod.tyreLevels = lv;
    }
  },
});
