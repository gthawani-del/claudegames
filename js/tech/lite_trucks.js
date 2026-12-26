// Phase 5 (CPU Performance): Lambert materials on the trucks instead of physical (clearcoat) and standard PBR.
// Keeps the livery atlas (colour map), glass transparency and the environment reflection probe; drops clearcoat,
// specular PBR, roughness/AO maps. In SwiftShader the trucks' PBR shading was ~27 ms of a 119 ms frame.
import { register } from './index.js';
export default register({
  id: 'lite_trucks', tech: 'P5', label: 'Lambert truck materials (CPU Performance)', defaults: { low: false, high: false },
  init(ctx) {
    const { THREE, scene, cars } = ctx, cache = new Map();
    const lite = (m) => {
      if (!m || !(m.isMeshStandardMaterial)) return m;
      if (m.onBeforeCompile && m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile && !m.map) return m;   // keep custom-shader parts (the waving flag)
      if (cache.has(m)) return cache.get(m);
      const l = new THREE.MeshLambertMaterial({ map: m.map, color: m.color, transparent: m.transparent, opacity: m.opacity, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity, side: m.side, depthWrite: m.depthWrite, alphaTest: m.alphaTest });
      if (m.envMap) { l.envMap = m.envMap; l.reflectivity = m.isMeshPhysicalMaterial ? 0.25 : 0.1; }
      l.name = (m.name || '') + '_lite'; cache.set(m, l); return l;
    };
    let roots = cars.map(c => c.model.root).concat(scene.children.filter(o => (o.name || '').startsWith('truck_batch')));
    if (ctx.W.profile?.liteWorld) roots = [scene];   // CPU Performance: props, palms, crowd and barriers too
    const skip = new Set([ctx.terrain, ctx.outer, ctx.sea, ctx.sky].filter(Boolean));
    for (const r of roots) r.traverse(o => { if (skip.has(o)) return; if (o.isMesh && o.material) o.material = Array.isArray(o.material) ? o.material.map(lite) : lite(o.material); });
    this._cache = cache;
  },
  frame() {   // reflection_probes swaps envMaps on the original materials: mirror them
    for (const [m, l] of this._cache || []) if (l.envMap !== m.envMap) { l.envMap = m.envMap; l.needsUpdate = true; }
  },
});
