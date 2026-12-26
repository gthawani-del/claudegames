// Technique 23: Localised sand displacement (group D_groundfx).
// The terrain mesh is too coarse to show ruts (3.4 m vertices on PC high, 6.8 m on Phone). Around the player a small
// fine grid (PC high: 48 m square at 0.3 m spacing, 161 x 161 vertices) is drawn with the terrain's own material and
// the terrain's own attributes (height, normal, shade, track weight, lane, curvature, interpolated exactly the way the
// coarse triangles interpolate them), so outside the ruts it is the same surface. Inside, each vertex is pushed down by
// the rut depth from the tyre_tracks field (or by its own field, stamped the same way, when tyre_tracks is off), and the
// normal is tilted by the rut slope. The patch is centred 6 m ahead of the player and snaps to a 3 m grid; it is rebuilt
// when it moves (only the new rows and columns are computed; the rest is shifted), and only the vertex rows under new
// stamps are updated otherwise.
// Hiding the coarse terrain under it without z-fighting or seams: in the terrain vertex shader, coarse vertices more
// than 1.5 cells inside the patch square drop 25 m (no discard, so early depth testing still works); every triangle
// that moves lies inside the patch, under it. In the outer band the two surfaces coincide; the patch is pulled 1 cm
// toward the eye so it wins there, and rut depth fades in only where the coarse triangles have fully dropped
// (so the border is seamless: there is nothing to see but the same sand). Cube-map cameras (90 degree square
// projection: live cube, probe bakes) skip the drop, so reflections keep the plain coarse terrain.
// The patch vertices are flagged with aTrack + 2 (the vertex shader subtracts it again).
// Default: PC high on. Phone off (the terrain's 6.8 m cells would need a 64 m patch to leave a useful full-depth area;
// forced on with ?fx=sand_deform it uses 64 m at 0.5 m spacing).
// Switch: ?fx=sand_deform / ?nofx=sand_deform. Options: ?sd_size=48 ?sd_step=0.3 ?sd_debug=1 (tints the patch).
import { register } from './index.js';
import { TrackField, TrackStamper, TT_DEPTH } from './tyre_tracks.js';
import { TERRAIN } from '../world.js';

const Q = new URLSearchParams(location.search);
const qn = (k, d) => { const v = parseFloat(Q.get(k)); return isFinite(v) && v > 0 ? v : d; };
const DROP = 25.0, AHEAD = 6, SNAP = 3;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export default register({
  id: 'sand_deform', tech: 23, label: 'Localised sand displacement', defaults: { low: false, high: true },
  init(ctx) {
    const { THREE, W, tier } = ctx;
    const high = tier.high;
    const terrain = ctx.terrain, tg = terrain.geometry;
    const tv = Math.round(Math.sqrt(tg.attributes.position.count)), stride = TERRAIN.N / (tv - 1);
    if (!Number.isInteger(stride) || tv * tv !== tg.attributes.position.count) { console.info('[sand_deform] terrain grid not recognised, off'); return; }
    // the grid actually drawn near the player: terrain_chunks (group E) draws stride-1 cells there, else the main mesh's stride
    const dStride = (W.tech || []).includes('terrain_chunks') ? 1 : stride;
    const cell = TERRAIN.CELL * dStride;
    const size = qn('sd_size', high ? 48 : 64), step = qn('sd_step', high ? 0.3 : 0.5);
    const n = Math.max(8, Math.round(size / step)), nv = (n + 1) * (n + 1), half = n * step / 2;
    const margin = 1.5 * cell + 0.05;               // coarse vertices this far inside the edge drop away
    // field: shared with tyre_tracks when it is on, otherwise our own (CPU only)
    let field = W.__ttField, stamper = null;
    if (!field) { field = new TrackField({ texel: 0.15, atlasTX: 16, atlasTY: 16, ground: ctx.ground }); stamper = new TrackStamper(field); }
    // geometry
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
    const aShade = new Float32Array(nv), aTrack = new Float32Array(nv), aLat = new Float32Array(nv), aCurv = new Float32Array(nv);
    const idx = new Uint32Array(n * n * 6); let p = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;   // same diagonal as the terrain (b-c)
      idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d;
    }
    const g = new THREE.BufferGeometry();
    const attr = (k, arr, s) => { const at = new THREE.BufferAttribute(arr, s).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, at); return at; };
    const A = { position: attr('position', pos, 3), normal: attr('normal', nor, 3), aShade: attr('aShade', aShade, 1), aTrack: attr('aTrack', aTrack, 1), aLat: attr('aLat', aLat, 1), aCurv: attr('aCurv', aCurv, 1) };
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mesh = new THREE.Mesh(g, ctx.terrainMat);
    mesh.name = 'sand_deform_patch'; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = -1;
    mesh.visible = false;
    ctx.scene.add(mesh);
    A.position.onUploadCallback = () => { if (this.S) this.S.fullPending = false; };
    const S = this.S = {
      field, stamper, mesh, g, A, n, nv, step, half, margin, cell, stride, tv, dStride,
      baseY: new Float32Array(nv), nb: new Float32Array(nv * 3), wIn: new Float32Array(nv), D: new Float32Array(nv), Fv: new Float32Array(nv), scratch: new Float32Array(nv * 3),
      cx: NaN, cz: NaN, dirty: null, lastShade: -1,
      U: { uSD_c: { value: new THREE.Vector4(0, 0, 0, 0) }, uSD_dbg: { value: Q.get('sd_debug') === '1' ? 1 : 0 } },
      stats: { rebuilds: 0, shifts: 0, freshVerts: 0, rowUpdates: 0, verts: nv, tris: n * n * 2, size: n * step, step, own: !!stamper, drawnStride: dStride, margin: +margin.toFixed(2) },
    };
    // look-dev A/B in one page: W.sandDeform.set(false) hides the patch and stops the coarse terrain dropping
    W.sandDeform = { stats: S.stats, on: true, set: (on) => { W.sandDeform.on = !!on; S.mesh.visible = !!on && !isNaN(S.cx); S.U.uSD_c.value.w = on ? 1 : 0; } };
    // stamps come as small world rectangles; keep them apart (a union over four trucks would cover most of the patch),
    // ignore the ones outside the patch, and fall back to one union if a frame brings very many
    field.listeners.push((x0, z0, x1, z1) => {
      if (isNaN(S.cx) || x1 < S.cx - S.half || x0 > S.cx + S.half || z1 < S.cz - S.half || z0 > S.cz + S.half) return;
      const L = S.dirty || (S.dirty = []);
      if (L.length < 48) { L.push([x0, z0, x1, z1]); return; }
      const u = L[0]; u[0] = Math.min(u[0], x0); u[1] = Math.min(u[1], z0); u[2] = Math.max(u[2], x1); u[3] = Math.max(u[3], z1);
    });
    const m = ctx.terrainMat, prev = m.onBeforeCompile;
    m.onBeforeCompile = function sdTerrain(sh, r) {
      if (prev) prev.call(this, sh, r);
      if (sh.vertexShader.indexOf('#include <project_vertex>') < 0) { console.info('[sand_deform] anchor missing, terrain not patched'); return; }
      Object.assign(sh.uniforms, S.U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uSD_c; varying float vSD_p;')
        .replace('#include <project_vertex>', `{
          float sd_isP = step(1.5, aTrack);
          vSD_p = sd_isP;
          vTrack -= 2.0 * sd_isP;
          // coarse terrain under the patch drops away (not for 90 degree cube-map cameras)
          if (uSD_c.w > 0.5 && sd_isP < 0.5 && abs(projectionMatrix[1][1] - 1.0) > 1e-3) {
            vec2 sd_w = (modelMatrix * vec4(transformed, 1.0)).xz - uSD_c.xy;
            if (max(abs(sd_w.x), abs(sd_w.y)) < uSD_c.z) transformed.y -= ${DROP.toFixed(1)};
          }
        }
        #include <project_vertex>
        if (vSD_p > 0.5) { mvPosition.xyz *= 1.0 - 0.01 / max(length(mvPosition.xyz), 0.5); gl_Position = projectionMatrix * mvPosition; }`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vSD_p; uniform float uSD_dbg;')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n if (uSD_dbg > 0.5 && vSD_p > 0.5) gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.2, 0.5, 1.0), 0.25);');
    };
    const k0 = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => k0() + '|sand_deform';
    m.needsUpdate = true;
  },
  // coarse-mesh interpolation, exactly as the terrain triangles do it (diagonal from (i+1,j) to (i,j+1))
  frame(ctx) {
    const S = this.S; if (!S) return;
    if (S.stamper) S.stamper.update(ctx);
    const pl = ctx.player; if (!pl) return;
    const fx = Math.sin(pl.yaw), fz = Math.cos(pl.yaw);
    const lim = TERRAIN.HALF - S.half - 1;
    const cx = Math.max(-lim, Math.min(lim, Math.round((pl.pos.x + fx * AHEAD) / SNAP) * SNAP));
    const cz = Math.max(-lim, Math.min(lim, Math.round((pl.pos.z + fz * AHEAD) / SNAP) * SNAP));
    const shadeV = ctx.terrain.geometry.attributes.aShade.version;
    if (shadeV !== S.lastShade || isNaN(S.cx)) { S.cx = cx; S.cz = cz; S.lastShade = shadeV; this.rebuild(ctx, null); S.dirty = null; }
    else if (cx !== S.cx || cz !== S.cz) {
      // moved: shift what is still inside by whole vertex steps and compute only the new rows and columns
      const fi = (cx - S.cx) / S.step, fj = (cz - S.cz) / S.step, di = Math.round(fi), dj = Math.round(fj);
      const ok = Math.abs(fi - di) < 1e-6 && Math.abs(fj - dj) < 1e-6 && Math.abs(di) < S.n && Math.abs(dj) < S.n;
      S.cx = cx; S.cz = cz; this.rebuild(ctx, ok ? [di, dj] : null);
      if (!ok) S.dirty = null;
    }
    if (S.dirty) { const L = S.dirty; S.dirty = null; for (const d of L) this.updateRect(d[0], d[1], d[2], d[3]); }
    const on = ctx.W.sandDeform.on;
    S.U.uSD_c.value.set(cx, cz, S.half - S.margin, on ? 1 : 0);
    S.mesh.visible = on;
  },
  // per-vertex values of the drawn coarse grid (gi, gj on that grid): height, normal, shade, track, lane, curvature
  gridVertex(ctx, gi, gj, out) {
    const S = this.S, ta = ctx.terrain.geometry.attributes;
    if (S.dStride === S.stride) { // the main terrain mesh is what is drawn (or what terrain_chunks copies at stride 1)
      const k = gj * S.tv + gi;
      out[0] = ta.position.array[k * 3 + 1]; out[1] = ta.normal.array[k * 3]; out[2] = ta.normal.array[k * 3 + 1]; out[3] = ta.normal.array[k * 3 + 2];
      out[4] = ta.aShade.array[k]; out[5] = ta.aTrack.array[k]; out[6] = ta.aLat.array[k]; out[7] = ta.aCurv.array[k];
      return out;
    }
    // stride-1 grid drawn by terrain_chunks while the main mesh is coarser (Phone): read the heightfield like it does
    const hf = ctx.hf, V = hf.V, H = hf.H, k = gj * V + gi, C = TERRAIN.CELL;
    out[0] = H[k];
    let nx = 0, ny = 0, nz = 0;
    const P = (i, j) => [i * C, H[j * V + i], j * C];
    const add = (p0, p1, p2) => { // three.js computeVertexNormals: cross(p2 - p1, p0 - p1)
      const ux = p2[0] - p1[0], uy = p2[1] - p1[1], uz = p2[2] - p1[2], vx = p0[0] - p1[0], vy = p0[1] - p1[1], vz = p0[2] - p1[2];
      nx += uy * vz - uz * vy; ny += uz * vx - ux * vz; nz += ux * vy - uy * vx;
    };
    for (let cj = gj - 1; cj <= gj; cj++) for (let ci = gi - 1; ci <= gi; ci++) {
      if (ci < 0 || cj < 0 || ci >= V - 1 || cj >= V - 1) continue;
      const a = P(ci, cj), b = P(ci + 1, cj), c = P(ci, cj + 1), d = P(ci + 1, cj + 1);
      const hasA = ci === gi && cj === gj, hasB = ci + 1 === gi && cj === gj, hasC = ci === gi && cj + 1 === gj, hasD = ci + 1 === gi && cj + 1 === gj;
      if (hasA || hasC || hasB) add(a, c, b);
      if (hasB || hasC || hasD) add(b, c, d);
    }
    const l = Math.hypot(nx, ny, nz) || 1; out[1] = nx / l; out[2] = ny / l; out[3] = nz / l;
    const st = S.stride, v0 = S.tv, src = ta.aShade.array, fx = gi / st, fz = gj / st;
    const i = Math.min(v0 - 2, Math.floor(fx)), j = Math.min(v0 - 2, Math.floor(fz)), u = fx - i, w = fz - j, q = j * v0 + i;
    out[4] = (src[q] * (1 - u) + src[q + 1] * u) * (1 - w) + (src[q + v0] * (1 - u) + src[q + v0 + 1] * u) * w;
    out[5] = hf.W[k]; out[6] = hf.U[k]; out[7] = hf.C ? hf.C[k] : 0;
    return out;
  },
  // shift a per-vertex array so that new (i, j) holds old (i + di, j + dj)
  shiftArr(arr, st, di, dj) {
    const S = this.S, n = S.n, N1 = n + 1, tmp = S.scratch.subarray(0, arr.length);
    tmp.set(arr);
    const i0 = Math.max(0, -di), i1 = Math.min(n, n - di);
    for (let j = 0; j <= n; j++) {
      const sj = j + dj; if (sj < 0 || sj > n) continue;
      arr.set(tmp.subarray((sj * N1 + i0 + di) * st, (sj * N1 + i1 + di + 1) * st), (j * N1 + i0) * st);
    }
  },
  rebuild(ctx, shift) {
    const S = this.S, { n, step, half, margin, cell } = S, N1 = n + 1;
    const vD = Math.round(TERRAIN.N / S.dStride) + 1;
    const pos = S.A.position.array, aSh = S.A.aShade.array, aTr = S.A.aTrack.array, aLa = S.A.aLat.array, aCu = S.A.aCurv.array;
    const HALF = TERRAIN.HALF, x0 = S.cx - half, z0 = S.cz - half, field = S.field, o = step * 0.25;
    let di = 0, dj = 0;
    if (shift) { [di, dj] = shift; for (const [arr, st] of [[S.baseY, 1], [S.nb, 3], [S.Fv, 1], [aSh, 1], [aTr, 1], [aLa, 1], [aCu, 1]]) this.shiftArr(arr, st, di, dj); }
    // cache the coarse grid vertices this patch touches
    const gi0 = Math.max(0, Math.floor((x0 + HALF) / cell) - 1), gj0 = Math.max(0, Math.floor((z0 + HALF) / cell) - 1);
    const gw = Math.min(vD - 1, Math.ceil((x0 + 2 * half + HALF) / cell) + 1) - gi0 + 1, gh = Math.min(vD - 1, Math.ceil((z0 + 2 * half + HALF) / cell) + 1) - gj0 + 1;
    const GV = new Float32Array(gw * gh * 8), tmp = new Float32Array(8);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) GV.set(this.gridVertex(ctx, gi0 + i, gj0 + j, tmp), (j * gw + i) * 8);
    const tv = new Int32Array(3), tw = new Float32Array(3);
    let fresh = 0;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const k = j * N1 + i, x = x0 + i * step, z = z0 + j * step;
      pos[k * 3] = x; pos[k * 3 + 2] = z;
      // inside weight: 0 in the band where the coarse terrain is still (partly) there, 1 where it has dropped away
      const e = half - Math.max(Math.abs(x - S.cx), Math.abs(z - S.cz));
      S.wIn[k] = sstep(margin, margin + cell * 1.05, e);
      if (shift && i + di >= 0 && i + di <= n && j + dj >= 0 && j + dj <= n) continue; // kept from before the shift
      fresh++;
      // the coarse triangle under (x, z), split along (i+1,j)-(i,j+1) like the terrain
      const gx = Math.min(vD - 1.000001, Math.max(0, (x + HALF) / cell)), gz = Math.min(vD - 1.000001, Math.max(0, (z + HALF) / cell));
      const ci = Math.floor(gx), cj = Math.floor(gz), u = gx - ci, v = gz - cj;
      const a = (cj - gj0) * gw + (ci - gi0), b = a + 1, c = a + gw, d = c + 1;
      if (u + v <= 1) { tv[0] = a; tv[1] = b; tv[2] = c; tw[0] = 1 - u - v; tw[1] = u; tw[2] = v; }
      else { tv[0] = d; tv[1] = c; tv[2] = b; tw[0] = u + v - 1; tw[1] = 1 - u; tw[2] = 1 - v; }
      const I = (q) => GV[tv[0] * 8 + q] * tw[0] + GV[tv[1] * 8 + q] * tw[1] + GV[tv[2] * 8 + q] * tw[2];
      S.baseY[k] = I(0);
      const ny = Math.max(I(2), 0.05);
      S.nb[k * 3] = I(1) / ny; S.nb[k * 3 + 1] = 1; S.nb[k * 3 + 2] = I(3) / ny;
      aSh[k] = I(4); aTr[k] = I(5) + 2.0; aLa[k] = I(6); aCu[k] = I(7);
      // rut depth: 4-tap box over one vertex spacing, so a 0.26 m rut is not missed between vertices
      S.Fv[k] = 0.25 * (field.sample(x - o, z - o) + field.sample(x + o, z - o) + field.sample(x - o, z + o) + field.sample(x + o, z + o));
    }
    for (const key of ['position', 'normal', 'aShade', 'aTrack', 'aLat', 'aCurv']) { S.A[key].clearUpdateRanges(); S.A[key].needsUpdate = true; }
    // until this full upload has happened, later row updates must not turn it into a partial one
    // (several simulation steps can run between two renders, e.g. window.__game.sim)
    S.fullPending = true;
    this.finish(0, n, 0, n, false);
    S.stats.rebuilds++; if (shift) S.stats.shifts++; S.stats.freshVerts += fresh;
  },
  // world rect of new stamps -> re-read the field there
  updateRect(x0, z0, x1, z1) {
    const S = this.S, { n, step, half, field } = S, N1 = n + 1, px = S.cx - half, pz = S.cz - half, o = step * 0.25;
    const i0 = Math.max(0, Math.floor((x0 - px) / step) - 1), i1 = Math.min(n, Math.ceil((x1 - px) / step) + 1);
    const j0 = Math.max(0, Math.floor((z0 - pz) / step) - 1), j1 = Math.min(n, Math.ceil((z1 - pz) / step) + 1);
    if (i1 < i0 || j1 < j0) return;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N1 + i; if (S.wIn[k] <= 0) { S.Fv[k] = 0; continue; }
      const x = px + i * step, z = pz + j * step;
      S.Fv[k] = 0.25 * (field.sample(x - o, z - o) + field.sample(x + o, z - o) + field.sample(x - o, z + o) + field.sample(x + o, z + o));
    }
    this.finish(Math.max(0, i0 - 1), Math.min(n, i1 + 1), Math.max(0, j0 - 1), Math.min(n, j1 + 1), true);
    S.stats.rowUpdates += j1 - j0 + 1;
  },
  // depth -> heights and normals (normal = coarse normal tilted by the rut slope)
  finish(i0, i1, j0, j1, ranged) {
    const S = this.S, { n, step } = S, N1 = n + 1;
    const pos = S.A.position.array, nor = S.A.normal.array, D = S.D;
    const ja = Math.max(0, j0 - 1), jb = Math.min(n, j1 + 1), ia = Math.max(0, i0 - 1), ib = Math.min(n, i1 + 1);
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) { const k = j * N1 + i; D[k] = TT_DEPTH * S.wIn[k] * S.Fv[k]; }
    const inv = 1 / (2 * step);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N1 + i;
      pos[k * 3 + 1] = S.baseY[k] - D[k];
      const dx = (D[j * N1 + Math.min(n, i + 1)] - D[j * N1 + Math.max(0, i - 1)]) * inv;
      const dz = (D[Math.min(n, j + 1) * N1 + i] - D[Math.max(0, j - 1) * N1 + i]) * inv;
      const ax = S.nb[k * 3] + dx, az = S.nb[k * 3 + 2] + dz, l = 1 / Math.sqrt(ax * ax + 1 + az * az);
      nor[k * 3] = ax * l; nor[k * 3 + 1] = l; nor[k * 3 + 2] = az * l;
    }
    const P = S.A.position, Nn = S.A.normal;
    if (ranged && !S.fullPending) { const s = j0 * N1 * 3, c = (j1 - j0 + 1) * N1 * 3; P.addUpdateRange(s, c); Nn.addUpdateRange(s, c); }
    P.needsUpdate = true; Nn.needsUpdate = true;
  },
});
