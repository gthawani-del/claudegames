// Optional Blender-built truck bodies (assets/trucks/*.glb, made by tools/blender/truck.py).
// They replace only the visible body and wheel meshes; physics, wheel pivots, crew, cockpit and flag stay in trucks.js.
// Off with ?glbtrucks=0 or localStorage safina.glbTrucks = false.
import { GLTFLoader } from '../lib/GLTFLoader.js';
import { MeshoptDecoder } from '../lib/meshopt_decoder.module.js';
export async function loadTruckGLBs(specs, { lite = false, base = 'assets/trucks/' } = {}) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const get = (u) => loader.loadAsync(base + u).then(g => {
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = !o.material.transparent; o.receiveShadow = true;
      // Phone tier: one texture fetch per pixel (colour only); baked AO and the roughness map are PC-high extras
      if (lite) { const m = o.material; m.aoMap = null; m.roughnessMap = null; m.metalnessMap = null; m.roughness = 0.5; m.metalness = 0.1; m.clearcoat = 0; m.needsUpdate = true; }
    });
    return g.scene;
  });
  try {
    const wheel = await get('wheel.pack.glb');
    const out = {};
    for (const s of specs) out[s.id] = { body: await get(`${s.id}_body.pack.glb`), wheel };
    return out;
  } catch (e) { console.warn('GLB trucks unavailable, using the code-built trucks', e); return null; }
}
