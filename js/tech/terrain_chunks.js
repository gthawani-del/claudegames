// Technique 35: Terrain chunks with streaming (group E_perf).
// The 1500 m terrain (441 x 441 heightfield) is drawn as 11 x 11 chunks of 40 x 40 cells (136 m) instead of one mesh,
// so the renderer frustum-culls each chunk and sorts them front to back. Each chunk is built on demand at one of four
// strides (1, 2, 4, 8 cells; 40 is divisible by all four) chosen from the camera's distance to the chunk, with
// hysteresis. Finer levels are built when needed (a few per frame) and released after a few seconds unused; the
// stride-8 level of every chunk is always kept.
// - Heights: every vertex is a heightfield sample (hf.H) and the stride-1 cells use the same diagonal as
//   ground.height(), so close to the camera the drawn surface is exactly the physics surface.
// - Geomorphing hides the level switch: each vertex carries the height of the next coarser level at its position
//   (same triangle interpolation) and blends toward it by its own distance to the camera, finishing before the chunk
//   switches. The level bands are spaced so neighbouring chunks agree along their shared edge.
// - Skirts (a strip hanging down from every chunk edge, both windings) cover the small cracks that remain while a
//   chunk is still waiting for its new level or sits inside the hysteresis band.
// - Normals are the full-resolution area-weighted normals (the same sum as three.js computeVertexNormals on the
//   stride-1 mesh), so lighting does not change when a chunk changes level. aTrack, aLat, aCurv come from hf like
//   buildTerrainMesh; aShade is copied from the hidden main terrain mesh whenever applyTime re-bakes it.
// - A normal texture (the old mesh's vertex normals: stride 1 on PC high, stride 2 on Phone) is read per pixel on the
//   chunks, so the coarse levels keep the shading detail between their vertices (off with ?tc_nmap=0).
// - Uses ctx.terrainMat itself, so every patch from other groups applies. The material gets one extra vertex
//   attribute (aTC = coarse-height delta, morph start, morph end); other users of the material get a zero attribute.
// Options: ?tc_debug=1 tints chunks by level (debug only), ?tc_lod=0 forces stride 1 everywhere (A/B check),
//   ?tc_nmap=0 uses the vertex normals only.
import { register } from './index.js';
import { TERRAIN } from '../world.js';

const q = new URLSearchParams(location.search);
const CN = 11, CC = 40, LEVELS = [1, 2, 4, 8];
// R: chunk distance (m, camera to the chunk's xz box) up to which level i is used; M: morph band; H: hysteresis.
// Spacing rule (checked at init): R[i] + H + chunk diagonal (193 m) < R[i+1] - H - M.
const CFG = {
  low: { R: [130, 440, 900], M: 80, H: 12, budget: 3 },
  high: { R: [250, 650, 1300], M: 80, H: 15, budget: 4 },
};
const RELEASE_S = 6;
const S = { on: false };

function fullNormals(H0, V0, st = 1) {
  // replicate BufferGeometry.computeVertexNormals on the stride-st terrain mesh (indices a,c,b and b,c,d per cell)
  const V = (V0 - 1) / st + 1, N = V - 1, CELL = TERRAIN.CELL * st;
  const H = st === 1 ? H0 : Float32Array.from({ length: V * V }, (_, k) => H0[Math.floor(k / V) * st * V0 + (k % V) * st]);
  const nrm = new Float32Array(V * V * 3);
  const add = (ia, ib, ic) => {
    const ax = (ia % V) * CELL, az = Math.floor(ia / V) * CELL, bx = (ib % V) * CELL, bz = Math.floor(ib / V) * CELL, cx = (ic % V) * CELL, cz = Math.floor(ic / V) * CELL;
    const ay = H[ia], by = H[ib], cy = H[ic];
    const cbx = cx - bx, cby = cy - by, cbz = cz - bz, abx = ax - bx, aby = ay - by, abz = az - bz;
    const nx = cby * abz - cbz * aby, ny = cbz * abx - cbx * abz, nz = cbx * aby - cby * abx;
    nrm[ia * 3] += nx; nrm[ia * 3 + 1] += ny; nrm[ia * 3 + 2] += nz;
    nrm[ib * 3] += nx; nrm[ib * 3 + 1] += ny; nrm[ib * 3 + 2] += nz;
    nrm[ic * 3] += nx; nrm[ic * 3 + 1] += ny; nrm[ic * 3 + 2] += nz;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * V + i, b = a + 1, c = a + V, d = c + 1;
    add(a, c, b); add(b, c, d);
  }
  for (let i = 0; i < V * V; i++) { const x = nrm[i * 3], y = nrm[i * 3 + 1], z = nrm[i * 3 + 2], l = Math.hypot(x, y, z) || 1; nrm[i * 3] = x / l; nrm[i * 3 + 1] = y / l; nrm[i * 3 + 2] = z / l; }
  return nrm;
}

// height of the stride-Sd lattice surface at grid point (si, sj), same triangle rule as ground.height()
function latticeH(H, V, si, sj, Sd) {
  const N = V - 1;
  let i0 = Math.floor(si / Sd) * Sd, j0 = Math.floor(sj / Sd) * Sd;
  if (i0 >= N) i0 = N - Sd; if (j0 >= N) j0 = N - Sd;
  const u = (si - i0) / Sd, v = (sj - j0) / Sd, k = j0 * V + i0, K = Sd * V;
  const a = H[k], b = H[k + Sd], c = H[k + K], d = H[k + K + Sd];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

function shadeAt(src, st0, v0, si, sj) {
  // bilinear read of the main terrain's per-vertex shadow (its grid stride is st0)
  if (st0 === 1) return src[sj * v0 + si];
  const fx = si / st0, fz = sj / st0, i = Math.min(v0 - 2, Math.floor(fx)), j = Math.min(v0 - 2, Math.floor(fz)), u = fx - i, w = fz - j, k = j * v0 + i;
  return (src[k] * (1 - u) + src[k + 1] * u) * (1 - w) + (src[k + v0] * (1 - u) + src[k + v0 + 1] * u) * w;
}

export default register({
  id: 'terrain_chunks', tech: 35, label: 'Terrain chunks with streaming', defaults: { low: false, high: false },   // off: in SwiftShader its ~60 extra draw calls cost ~20% on Phone (tools/bench_phase3_groups.jsonl); ?fx=terrain_chunks to try it
  init(ctx) {
    const { THREE, hf, terrain, terrainMat, scene, W } = ctx;
    const cfg = ctx.tier.high ? CFG.high : CFG.low;
    const V = hf.V, N = V - 1, H = hf.H;
    if (N !== CN * CC) { console.info('[terrain_chunks] unexpected heightfield size, staying off'); return; }
    for (let i = 0; i < 2; i++) if (!(cfg.R[i] + cfg.H + 193 < cfg.R[i + 1] - cfg.H - cfg.M)) console.info('[terrain_chunks] level bands overlap at', i);
    const forceFine = q.get('tc_lod') === '0';
    const nrm = fullNormals(H, V);
    const mainShade = terrain.geometry.attributes.aShade;
    const v0 = Math.round(Math.sqrt(mainShade.count)), st0 = Math.round(N / (v0 - 1));
    const { HALF, CELL } = TERRAIN;
    const group = new THREE.Group(); group.name = 'tc_chunks'; scene.add(group);
    // morph band of level li (vertex distance over which it blends into level li+1)
    const band = (li) => li >= 3 ? [1e7, 1e7 + 1] : [cfg.R[li] - cfg.H - cfg.M, cfg.R[li] - cfg.H]; // aTC.z > 0 marks chunk vertices
    const chunks = [];
    for (let cz = 0; cz < CN; cz++) for (let cx = 0; cx < CN; cx++) {
      const i0 = cx * CC, j0 = cz * CC;
      // skirt depth: worst gap between the fine edge and any coarser edge of this chunk, plus a margin
      let err = 0;
      for (const s of LEVELS) for (let t = 0; t <= CC; t++) {
        for (const [si, sj] of [[i0 + t, j0], [i0 + t, j0 + CC], [i0, j0 + t], [i0 + CC, j0 + t]]) {
          err = Math.max(err, Math.abs(H[sj * V + si] - latticeH(H, V, si, sj, s)));
        }
      }
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), terrainMat);
      mesh.receiveShadow = true; mesh.castShadow = false; mesh.layers.mask = terrain.layers.mask; mesh.name = `tc_${cx}_${cz}`;
      mesh.visible = false; group.add(mesh);
      chunks.push({ cx, cz, i0, j0, x0: -HALF + i0 * CELL, x1: -HALF + (i0 + CC) * CELL, z0: -HALF + j0 * CELL, z1: -HALF + (j0 + CC) * CELL,
        skirt: err + 0.5, geo: [null, null, null, null], used: [0, 0, 0, 0], lvl: -1, want: null, mesh });
    }
    const tint = q.get('tc_debug') === '1';
    function build(ch, li) {
      const s = LEVELS[li], n = CC / s, v = n + 1, nv = v * v + 4 * v;
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), sh = new Float32Array(nv), tr = new Float32Array(nv), lat = new Float32Array(nv), cu = new Float32Array(nv), tc = new Float32Array(nv * 3);
      const src = new Int32Array(nv); // heightfield index of every vertex (for the shade copy)
      const [r0, r1] = band(li);
      let maxDy = 0;
      const put = (o, si, sj, drop) => {
        const k = sj * V + si;
        pos[o * 3] = -HALF + si * CELL; pos[o * 3 + 1] = H[k] - drop; pos[o * 3 + 2] = -HALF + sj * CELL;
        nor[o * 3] = nrm[k * 3]; nor[o * 3 + 1] = nrm[k * 3 + 1]; nor[o * 3 + 2] = nrm[k * 3 + 2];
        tr[o] = hf.W[k]; lat[o] = hf.U[k]; cu[o] = hf.C ? hf.C[k] : 0; src[o] = k;
        const dy = li < 3 ? latticeH(H, V, si, sj, s * 2) - H[k] : 0;
        if (Math.abs(dy) > maxDy) maxDy = Math.abs(dy);
        tc[o * 3] = tint ? (li + 1) * 1000 : dy; tc[o * 3 + 1] = r0; tc[o * 3 + 2] = r1;
      };
      for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) put(j * v + i, ch.i0 + i * s, ch.j0 + j * s, 0);
      // skirt rows: bottom (j=0), top (j=n), left (i=0), right (i=n)
      const sk = v * v, edges = [(t) => [t, 0], (t) => [t, n], (t) => [0, t], (t) => [n, t]];
      edges.forEach((e, ei) => { for (let t = 0; t < v; t++) { const [i, j] = e(t); put(sk + ei * v + t, ch.i0 + i * s, ch.j0 + j * s, ch.skirt); } });
      const idx = new Uint16Array(n * n * 6 + 4 * n * 12); let p = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = j * v + i, b = a + 1, c = a + v, d = c + 1;
        idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d;
      }
      edges.forEach((e, ei) => {
        for (let t = 0; t < n; t++) {
          const [i, j] = e(t), [i2, j2] = e(t + 1);
          const a = j * v + i, b = j2 * v + i2, c = sk + ei * v + t, d = c + 1;
          idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d; // one winding
          idx[p++] = a; idx[p++] = b; idx[p++] = c; idx[p++] = b; idx[p++] = d; idx[p++] = c; // and the other
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('aShade', new THREE.BufferAttribute(sh, 1));
      g.setAttribute('aTrack', new THREE.BufferAttribute(tr, 1));
      g.setAttribute('aLat', new THREE.BufferAttribute(lat, 1));
      g.setAttribute('aCurv', new THREE.BufferAttribute(cu, 1));
      g.setAttribute('aTC', new THREE.BufferAttribute(tc, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.userData.tcSrc = src;
      copyShade(g);
      g.computeBoundingSphere(); g.boundingSphere.radius += maxDy + 1;
      S.built++;
      return g;
    }
    function copyShade(g) {
      const src = g.userData.tcSrc, out = g.attributes.aShade.array, A = mainShade.array;
      for (let o = 0; o < src.length; o++) { const k = src[o]; out[o] = shadeAt(A, st0, v0, k % V, Math.floor(k / V)); }
      g.attributes.aShade.needsUpdate = true;
    }
    // the material reads aTC; give every other mesh drawn with it a zero attribute (no morph)
    const zeroTC = () => scene.traverse(o => {
      if (o.isMesh && o.material === terrainMat && o.geometry && o.geometry.attributes.position && !o.geometry.attributes.aTC) o.geometry.setAttribute('aTC', new THREE.BufferAttribute(new Float32Array(o.geometry.attributes.position.count * 3), 3));
    });
    // normal texture: the per-vertex normals of the mesh the tier drew before (stride 1 PC high, stride 2 Phone), read
    // per pixel on the chunks, so coarse levels keep the shading detail between their vertices (no mipmaps: the old
    // mesh interpolated its vertex normals per pixel without any filtering either)
    let ntex = null;
    if (q.get('tc_nmap') !== '0') {
      const nst = st0, nn = fullNormals(H, V, nst), nv = N / nst + 1, data = new Uint16Array(nv * nv * 4), h = THREE.DataUtils.toHalfFloat;
      for (let i = 0; i < nv * nv; i++) { data[i * 4] = h(nn[i * 3]); data[i * 4 + 1] = h(nn[i * 3 + 1]); data[i * 4 + 2] = h(nn[i * 3 + 2]); data[i * 4 + 3] = h(1); }
      ntex = new THREE.DataTexture(data, nv, nv, THREE.RGBAFormat, THREE.HalfFloatType); // half float: 8-bit normals band on gentle sand
      ntex.magFilter = THREE.LinearFilter; ntex.minFilter = THREE.LinearFilter; ntex.generateMipmaps = false;
      ntex.wrapS = ntex.wrapT = THREE.ClampToEdgeWrapping; ntex.needsUpdate = true;
      S.ntexN = nv;
    }
    // shader: blend each vertex toward the next coarser level by its own distance to the camera
    const prev = terrainMat.onBeforeCompile;
    terrainMat.onBeforeCompile = function tcTerrain(sh, r) {
      if (prev) prev.call(this, sh, r);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aTC;' + (tint ? '\nvarying float tc_lv;' : ''))
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        float tc_dy = 0.0;
        {
          vec3 tcW = (modelMatrix * vec4(position, 1.0)).xyz;
          float tcD = length(tcW.xz - cameraPosition.xz);
          ${tint ? 'tc_lv = floor(aTC.x / 1000.0 + 0.5);' : 'tc_dy = aTC.x * clamp((tcD - aTC.y) / max(aTC.z - aTC.y, 1e-3), 0.0, 1.0);'}
          transformed.y += tc_dy;
        }`)
        .replace(/vWp\s*=\s*\(modelMatrix \* vec4\(position,\s*1\.0\)\)\.xyz;/, (m) => m + ' vWp.y += tc_dy;');
      if (ntex) {
        sh.uniforms.tc_nrm = { value: ntex };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float tc_on;')
          .replace('float tc_dy = 0.0;', 'float tc_dy = 0.0; tc_on = step(0.5, aTC.z);');
        // every later read of vNormal in this shader (sand slope, normal chunk, other groups' patches) sees the map normal
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>
          uniform sampler2D tc_nrm; varying float tc_on;
          vec3 tc_realN() { return vNormal; }
          vec3 tc_vN;
          #define vNormal tc_vN`)
          .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          tc_vN = tc_realN();
          if (tc_on > 0.5) {
            vec2 tcU = (clamp(vWp.xz, -750.0, 750.0) + 750.0) / 1500.0 * ${(S.ntexN - 1).toFixed(1)};
            vec3 tcN = texture2D(tc_nrm, (tcU + 0.5) / ${S.ntexN.toFixed(1)}).xyz;
            tc_vN = normalize((viewMatrix * vec4(tcN, 0.0)).xyz);
          }`);
      }
      if (tint) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float tc_lv;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          if (tc_lv > 0.5) gl_FragColor.rgb *= tc_lv < 1.5 ? vec3(1.0,0.55,0.55) : tc_lv < 2.5 ? vec3(0.55,1.0,0.55) : tc_lv < 3.5 ? vec3(0.55,0.55,1.0) : vec3(1.0,1.0,0.4);`);
    };
    const k0 = terrainMat.customProgramCacheKey.bind(terrainMat);
    terrainMat.customProgramCacheKey = () => k0() + '|tchunks' + (tint ? 'D' : '') + (ntex ? 'N' : '');
    terrainMat.needsUpdate = true;
    // coarsest level of every chunk up front; finer ones on demand
    S.built = 0;
    for (const ch of chunks) { ch.geo[3] = build(ch, 3); ch.lvl = 3; ch.mesh.geometry.dispose(); ch.mesh.geometry = ch.geo[3]; ch.mesh.visible = true; }
    zeroTC();
    terrain.visible = false;
    Object.assign(S, { on: true, cfg, chunks, build, copyShade, mainShade, shadeVer: mainShade.version, zeroTC, first: true, t: 0, forceFine, group, frameN: 0 });
    W.terrainChunks = { group, stats: () => {
      const lv = [0, 0, 0, 0]; let geos = 0, tris = 0;
      for (const c of chunks) { lv[c.lvl]++; for (const g of c.geo) if (g) geos++; tris += c.mesh.geometry.index.count / 3; }
      return { levels: lv, geometries: geos, built: S.built, trisAllChunks: tris };
    } };
  },
  frame(ctx, dt) {
    if (!S.on) return;
    const { cfg, chunks } = S, cam = ctx.camera.position;
    S.t += dt; S.frameN++;
    if (S.frameN % 300 === 2) S.zeroTC();
    const lvlOf = (d) => S.forceFine ? 0 : d <= cfg.R[0] ? 0 : d <= cfg.R[1] ? 1 : d <= cfg.R[2] ? 2 : 3;
    for (const ch of chunks) {
      const dx = Math.max(ch.x0 - cam.x, 0, cam.x - ch.x1), dz = Math.max(ch.z0 - cam.z, 0, cam.z - ch.z1);
      ch.d = Math.hypot(dx, dz);
      let want = ch.want ?? lvlOf(ch.d);
      const coarser = lvlOf(ch.d - cfg.H), finer = lvlOf(ch.d + cfg.H);
      if (coarser > want) want = coarser; else if (finer < want) want = finer;
      ch.want = want;
    }
    // nearest chunks first, so the build budget goes where it shows
    const order = chunks.slice().sort((a, b) => a.d - b.d);
    let budget = S.first ? 1e9 : cfg.budget;
    for (const ch of order) {
      let li = ch.want;
      if (!ch.geo[li]) {
        if (budget > 0) { ch.geo[li] = S.build(ch, li); budget--; }
        else { li = ch.geo.findIndex((g, k) => g && k >= ch.want); if (li < 0) li = 3; }
      }
      ch.used[li] = S.t;
      if (ch.lvl !== li) { ch.lvl = li; ch.mesh.geometry = ch.geo[li]; }
      // release finer levels that have not been drawn for a while
      for (let k = 0; k < 3; k++) if (ch.geo[k] && k !== li && S.t - ch.used[k] > RELEASE_S) { ch.geo[k].dispose(); ch.geo[k] = null; }
    }
    S.first = false;
    // applyTime re-baked the dune shadow on the main terrain: copy it into every chunk
    if (S.mainShade.version !== S.shadeVer) { S.shadeVer = S.mainShade.version; for (const ch of chunks) for (const g of ch.geo) if (g) S.copyShade(g); }
  },
});
