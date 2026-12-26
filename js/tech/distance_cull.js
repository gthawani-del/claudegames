// Technique 37: Distance culling (group E_perf).
// Per-object maximum draw distance for small things, plus frustum culling where objects opted out of it.
// - Instanced props (shrubs, course flags and their poles, and the crowd and camels when impostors are off): every
//   instance beyond its maximum distance is dropped from the instance buffer (so it is skipped in the main pass and
//   in every shadow cascade), and instances in the last FADE metres shrink to nothing into the ground, so nothing
//   pops. The kept instances are packed to the front and the mesh's bounding sphere is recomputed, so the renderer
//   can also frustum-cull the whole set when all of it is behind the camera (before, one sphere covered the course).
// - Tents: whole groups hidden beyond their distance.
// - Dust and spray particles: particles beyond the maximum distance get size 0 (fading out over the last 30 %), and
//   the point cloud gets a bounding sphere of its live particles every frame, so frustum culling can skip it (it was
//   frustumCulled = false). Rival dust plumes stay visible to 260 m (Phone) / 420 m (PC high).
// - Not changed: the sky dome and full-screen quads (must stay unculled), and the tyre-track ribbon (its live
//   segments span the whole course, so a bounding sphere would never cull it).
// Ownership: an InstancedMesh another E_perf module manages (userData.ePerfOwner) is left alone.
// Options: ?dc_scale=1.5 multiplies every distance (for A/B stills).
import { register } from './index.js';

const q = new URLSearchParams(location.search);
const DSCALE = parseFloat(q.get('dc_scale')) || 1;

// ---------- shared helpers for the E_perf modules ----------
const hex = (m) => (m && m.color ? m.color.getHex() : -1);
// find the game's instanced props by their materials (world.js buildProps, flora.js buildFlora)
export function findProps(scene) {
  const P = { flags: [], tyres: [] };
  scene.traverse(o => {
    if (!o.isInstancedMesh || o.userData.ePerfMade) return; // skip meshes the E_perf modules made themselves
    const m = o.material;
    if (!m || Array.isArray(m)) return;
    if (hex(m) === 0x7a5a3a && m.roughness === 0.95) P.palmTrunk = o;
    else if (m.alphaTest === 0.4 && m.map) P.palmFrond = o;
    else if (m.alphaTest === 0.45 && m.map) P.shrubs = o;
    else if (o.instanceColor && m.roughness === 0.9 && hex(m) === 0xffffff) P.crowd = o;
    else if (hex(m) === 0x9a6b3f) P.camels = o;
    else if ((hex(m) === 0xb3121c || hex(m) === 0xeeeeee) && m.roughness === 0.85) P.tyres.push(o);
    else if (hex(m) === 0xd8d8d8 && m.metalness === 0.6) P.poles = o;
    else if (m.map && m.side === 2 && !m.alphaTest) P.flags.push(o);
  });
  return P;
}

// Distributes the instances of one source InstancedMesh among several InstancedMesh targets (the source itself can
// be one of them). The original matrices and colours are kept; route() packs each target from them.
export class InstRouter {
  constructor(THREE, src, targets) {
    this.src = src; this.targets = targets; this.n = src.count;
    this.mat = new Float32Array(src.instanceMatrix.array.subarray(0, this.n * 16));
    this.col = src.instanceColor ? new Float32Array(src.instanceColor.array.subarray(0, this.n * 3)) : null;
    this.pos = new Float32Array(this.n * 3);
    for (let i = 0; i < this.n; i++) { this.pos[i * 3] = this.mat[i * 16 + 12]; this.pos[i * 3 + 1] = this.mat[i * 16 + 13]; this.pos[i * 3 + 2] = this.mat[i * 16 + 14]; }
    this.scale = new Float32Array(this.n).fill(1);
    this.lvl = new Int8Array(this.n).fill(-2); // last target per instance (-1 hidden, -2 unknown)
    this.slot = new Int32Array(this.n);
    for (const t of targets) {
      if (t !== src && this.col && !t.instanceColor) t.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 3), 3);
      if (t.instanceMatrix.count < this.n) throw new Error('target too small');
      t.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    src.userData.ePerfRouter = this;
  }
  // world-space position of instance i (the mesh is assumed to sit at the origin, as the game's props do)
  dist2(i, p) { const dx = this.pos[i * 3] - p.x, dz = this.pos[i * 3 + 2] - p.z, dy = this.pos[i * 3 + 1] - p.y; return dx * dx + dy * dy + dz * dz; }
  route(assign, after) {
    const T = this.targets, w = new Int32Array(T.length);
    for (let i = 0; i < this.n; i++) {
      const t = assign(i); this.lvl[i] = t;
      if (t < 0) continue;
      const k = w[t]++, dst = T[t].instanceMatrix.array, s = this.scale[i];
      this.slot[i] = k;
      if (s === 1) dst.set(this.mat.subarray(i * 16, i * 16 + 16), k * 16);
      else { for (let e = 0; e < 16; e++) dst[k * 16 + e] = this.mat[i * 16 + e] * (e < 12 ? s : 1); }
      if (this.col) T[t].instanceColor.array.set(this.col.subarray(i * 3, i * 3 + 3), k * 3);
      if (after) after(t, k, i);
    }
    T.forEach((t, k) => {
      t.count = w[k]; t.instanceMatrix.needsUpdate = true; if (t.instanceColor) t.instanceColor.needsUpdate = true;
      if (w[k] > 0) t.computeBoundingSphere(); else { if (!t.boundingSphere) t.computeBoundingSphere(); t.boundingSphere.radius = -1; }
    });
    return w;
  }
  restore() { this.route(() => 0); }
}

// ---------- technique ----------
const S = { on: false };
const CFG = {
  low: { shrubs: 220, flags: 260, crowd: 170, camels: 420, tents: 420, dust: 260, fade: 40 },
  high: { shrubs: 380, flags: 450, crowd: 280, camels: 650, tents: 700, dust: 420, fade: 50 },
};

export default register({
  id: 'distance_cull', tech: 37, label: 'Distance culling', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, scene } = ctx;
    const cfg0 = ctx.tier.high ? CFG.high : CFG.low, cfg = {};
    for (const k in cfg0) cfg[k] = k === 'fade' ? cfg0[k] : cfg0[k] * DSCALE;
    S.cfg = cfg; S.THREE = THREE; S.scene = scene; S.sets = []; S.tents = []; S.ctx = ctx;
    S.pending = true; // instanced props are claimed on the first frame, after impostors/lod have claimed theirs
    // tents: groups with a ConeGeometry roof under the props group
    scene.traverse(o => { if (o.isGroup && o.children.some(c => c.isMesh && c.geometry && c.geometry.type === 'ConeGeometry')) S.tents.push(o); });
    // particles: live bounding sphere
    const pts = ctx.fx && ctx.fx.points;
    if (pts) { S.fx = ctx.fx; pts.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); }
    S.on = true;
    ctx.W.ePerf = ctx.W.ePerf || {};
  },
  frame(ctx) {
    if (!S.on) return;
    const cam = ctx.camera.position, cfg = S.cfg;
    if (S.pending) {
      S.pending = false;
      const P = findProps(S.scene);
      const add = (im, max) => { if (!im || im.userData.ePerfOwner) return; im.userData.ePerfOwner = 'distance_cull'; S.sets.push({ r: new InstRouter(S.THREE, im, [im]), max }); };
      add(P.shrubs, cfg.shrubs); for (const f of P.flags) add(f, cfg.flags); add(P.poles, cfg.flags);
      add(P.crowd, cfg.crowd); add(P.camels, cfg.camels);
      ctx.W.ePerf.distanceCull = { sets: S.sets.length, tents: S.tents.length };
      S.last = null;
    }
    // instanced sets: re-pack when the camera has moved more than 2 m (cheap: a few hundred instances)
    if (!S.last || S.last.distanceToSquared(cam) > 4) {
      S.last = (S.last || cam.clone()).copy(cam);
      const counts = [];
      for (const set of S.sets) {
        const { r, max } = set, max2 = max * max, f0 = max - cfg.fade;
        const w = r.route((i) => {
          const d2 = r.dist2(i, cam);
          if (d2 > max2) return -1;
          const d = Math.sqrt(d2); r.scale[i] = d > f0 ? Math.max(0.02, (max - d) / cfg.fade) : 1;
          return 0;
        });
        counts.push(w[0] + '/' + r.n);
      }
      for (const t of S.tents) t.visible = t.position.distanceTo(cam) < cfg.tents;
      ctx.W.ePerf.distanceCull.kept = counts;
    }
    // particles: size 0 beyond the dust distance, fade over the last 30 %, live bounding sphere
    if (S.fx) {
      const fx = S.fx, P = fx.pos, n = fx.max, D = cfg.dust, D0 = D * 0.7;
      let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9, live = 0, maxS = 0;
      for (let i = 0; i < n; i++) {
        if (fx.life[i] <= 0 || fx.alpha[i] <= 0) continue;
        const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        const d = Math.hypot(x - cam.x, y - cam.y, z - cam.z);
        if (d > D) { fx.size[i] = 0; fx.alpha[i] = 0; continue; }
        if (d > D0) fx.alpha[i] *= (D - d) / (D - D0);
        live++; if (fx.size[i] > maxS) maxS = fx.size[i];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const pts = fx.points, bs = pts.geometry.boundingSphere;
      if (live) { bs.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); bs.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + maxS + 1; pts.frustumCulled = true; }
      else { bs.center.copy(cam); bs.radius = -1; pts.frustumCulled = true; }
    }
  },
});
