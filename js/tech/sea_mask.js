// Phase 5 optimisation: the sea was one 7 km quad whose shader looks up the ground height and discards over land.
// A shader with discard cannot use early depth rejection, so in software rendering it ran on every pixel below the
// horizon, land included. This replaces the quad with a grid that only keeps cells that can hold water
// (fine 25 m cells over the 1.5 km course, coarse 175 m cells outside it). The shader is unchanged, so the image is too.
import { register } from './index.js';
import { TERRAIN } from '../world.js';
const MAXLVL = 0.16, MARGIN = 0.9;   // swashLevel() never exceeds 0.16 m; margin covers the shader's bilinear height lookup
const shoreZ = (x) => -300 + 35 * Math.sin(x * 0.006 + 1.0) + 18 * Math.sin(x * 0.017 + 0.4);
export default register({
  id: 'sea_mask', tech: 'P5', label: 'Sea drawn only where water can be', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, sea, ground } = ctx, H = TERRAIN.HALF;
    const gh = (x, z) => (Math.abs(x) < H && Math.abs(z) < H) ? ground.height(x, z) : Math.min(2.2, Math.max(-9, (z - shoreZ(x)) * 0.035)) - 2.0;
    const pos = [], idx = []; let kept = 0, total = 0;
    const cell = (x0, z0, s) => {
      total++;
      let lo = Infinity; const n = 6;
      for (let a = 0; a <= n; a++) for (let b = 0; b <= n; b++) lo = Math.min(lo, gh(x0 + s * a / n, z0 + s * b / n));
      if (lo > MAXLVL + MARGIN) return;
      kept++; const v = pos.length / 3;
      pos.push(x0, 0, z0, x0 + s, 0, z0, x0, 0, z0 + s, x0 + s, 0, z0 + s);
      idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
    };
    const S = 3500, FINE = 25, COARSE = 175;
    for (let x = -S; x < S; x += COARSE) for (let z = -S; z < S; z += COARSE) {
      const inside = x + COARSE > -H && x < H && z + COARSE > -H && z < H;
      if (!inside) { cell(x, z, COARSE); continue; }
      for (let xx = x; xx < x + COARSE; xx += FINE) for (let zz = z; zz < z + COARSE; zz += FINE) cell(xx, zz, FINE);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    g.computeBoundingSphere();
    sea.geometry.dispose(); sea.geometry = g; sea.frustumCulled = true;
    ctx.W.seaMask = { kept, total };
  },
});
