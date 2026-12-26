// Technique 22: Persistent tyre tracks (group D_groundfx).
// Every simulation step each wheel in contact stamps its contact patch (a capsule from where it was to where it is,
// 0.35 m behind the wheel so the tyre never floats over its own rut) into a world-space track field kept on the CPU:
// one byte per texel ("how deep the sand was pressed", 0..1), in 64 x 64 texel tiles that are allocated where wheels
// actually go (the least recently stamped tile is reused if the atlas fills up). Only the changed rectangle of each
// tile is uploaded (gl.texSubImage2D on the atlas, no read-backs). The terrain material looks the field up
// through a small tile-index texture, darkens and smooths the sand in the rut and bends the normal into the groove
// (gradient of the field). Tracks stay for the whole race, are reset when a race starts, and wash out on the beach:
// texels that the moving swash covers lose depth over a couple of seconds, so tracks above the high-water line stay.
// PC high: 0.15 m texels, 2048 x 2048 atlas (1024 tiles of 9.6 m). Phone: 0.25 m texels, 2048 x 1024 atlas (512 tiles of 16 m).
// The old strip tracks (js/fx.js TyreTracks) are hidden while this is on (ctx.W.hideStripTracks = true; see the report).
// Switch: ?fx=tyre_tracks / ?nofx=tyre_tracks. Options: ?tt_texel=0.15  ?tt_every=2 (steps between uploads)
//   ?tt_strips=1 (keep the old strips as well)  ?tt_wash=0 (no wash-out, for comparison).
// sand_deform reuses TrackField / TrackStamper from this file (shared field when both are on: ctx.W.__ttField).
import { register } from './index.js';
import { swashLevel } from '../world.js';

const Q = new URLSearchParams(location.search);
const qn = (k, d) => { const v = parseFloat(Q.get(k)); return isFinite(v) && v > 0 ? v : d; };
export const TT_DEPTH = 0.09;          // metres of depression at field value 1 (shader normal and sand_deform)
const ORIGIN = -750, SIZE = 1500;       // terrain square (world.js TERRAIN)
const TILE = 64;                        // texels per tile side
const WET_H = 0.42;                     // tiles whose lowest sand is below this can be reached by the swash (max level 0.16 m)
const WASH_RATE = 1.6;                  // 1/s: depth lost while a texel is under water
const WASH = Q.get('tt_wash') !== '0';    // ?tt_wash=0: no swash wash-out (look-dev A/B)
const FLUSH_EVERY = Math.max(1, Math.round(qn('tt_every', 2)));   // simulation steps between texture uploads

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class TrackField {
  constructor({ texel, atlasTX, atlasTY, ground, THREE = null, renderer = null }) {
    this.texel = texel; this.tileM = TILE * texel; this.G = Math.ceil(SIZE / this.tileM);
    this.atlasTX = atlasTX; this.atlasTY = atlasTY; this.nSlots = atlasTX * atlasTY;
    this.AW = atlasTX * TILE; this.AH = atlasTY * TILE;
    this.ground = ground; this.renderer = renderer;
    this.ind = new Int32Array(this.G * this.G).fill(-1);
    this.slotTile = new Int32Array(this.nSlots).fill(-1);
    this.slotLast = new Float64Array(this.nSlots);
    this.slotWashT = new Float64Array(this.nSlots);
    this.slotH = new Array(this.nSlots).fill(null);   // per-texel sand heights, only for tiles the swash can reach
    this.dirty = new Int32Array(this.nSlots * 4).fill(-1); // x0, y0, x1, y1 (inclusive) per slot, -1 = clean
    this.free = []; for (let s = this.nSlots - 1; s >= 0; s--) this.free.push(s);
    this.wet = [];
    this.washI = 0;
    this.data = new Uint8Array(this.AW * this.AH);
    this.listeners = [];
    this.stats = { tiles: 0, peakTiles: 0, wetTiles: 0, evictions: 0, stamps: 0, uploads: 0, fullUploads: 0, washed: 0, clears: 0 };
    this.fullUpload = false;
    if (THREE) {
      const at = this.atlasTex = new THREE.DataTexture(this.data, this.AW, this.AH, THREE.RedFormat, THREE.UnsignedByteType);
      at.minFilter = at.magFilter = THREE.LinearFilter; at.generateMipmaps = false; at.unpackAlignment = 1;
      at.wrapS = at.wrapT = THREE.ClampToEdgeWrapping; at.needsUpdate = true;
      this.indData = new Uint8Array(this.G * this.G * 4);
      const it = this.indTex = new THREE.DataTexture(this.indData, this.G, this.G, THREE.RGBAFormat, THREE.UnsignedByteType);
      it.minFilter = it.magFilter = THREE.NearestFilter; it.generateMipmaps = false; it.unpackAlignment = 1; it.needsUpdate = true;
      this.fullUpload = true;
    }
  }
  // tile -> slot, allocating (or reusing the least recently stamped slot) on demand
  slotFor(tx, tz, now, alloc) {
    const ti = tz * this.G + tx; let s = this.ind[ti];
    if (s >= 0 || !alloc) return s;
    if (!this.free.length) { // evict the slot stamped longest ago
      let best = 0, bt = Infinity;
      for (let k = 0; k < this.nSlots; k++) if (this.slotLast[k] < bt) { bt = this.slotLast[k]; best = k; }
      this.releaseSlot(best); this.stats.evictions++;
    }
    s = this.free.pop();
    this.ind[ti] = s; this.slotTile[s] = ti; this.slotLast[s] = now; this.slotWashT[s] = now;
    if (this.indData) { const o = ti * 4; this.indData[o] = s % this.atlasTX; this.indData[o + 1] = Math.floor(s / this.atlasTX); this.indData[o + 2] = 255; this.indData[o + 3] = 255; this.indTex.needsUpdate = true; }
    // can the swash reach it? sample the sand, keep per-texel heights if so
    const x0 = ORIGIN + tx * this.tileM, z0 = ORIGIN + tz * this.tileM;
    let mn = Infinity;
    for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) mn = Math.min(mn, this.ground.height(x0 + i * this.tileM / 8, z0 + j * this.tileM / 8));
    if (mn < WET_H) {
      const H = new Float32Array(TILE * TILE);
      for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) H[j * TILE + i] = this.ground.height(x0 + (i + 0.5) * this.texel, z0 + (j + 0.5) * this.texel);
      this.slotH[s] = H; this.wet.push(s);
    }
    const st = this.stats; st.tiles = this.nSlots - this.free.length; st.peakTiles = Math.max(st.peakTiles, st.tiles); st.wetTiles = this.wet.length;
    return s;
  }
  releaseSlot(s) {
    const ti = this.slotTile[s]; if (ti < 0) return;
    this.ind[ti] = -1; this.slotTile[s] = -1;
    if (this.indData) { this.indData.fill(0, ti * 4, ti * 4 + 4); this.indTex.needsUpdate = true; }
    const sx = (s % this.atlasTX) * TILE, sy = Math.floor(s / this.atlasTX) * TILE;
    for (let j = 0; j < TILE; j++) this.data.fill(0, (sy + j) * this.AW + sx, (sy + j) * this.AW + sx + TILE);
    this.markDirty(s, 0, 0, TILE - 1, TILE - 1);
    if (this.slotH[s]) { this.slotH[s] = null; const w = this.wet.indexOf(s); if (w >= 0) this.wet.splice(w, 1); }
    this.free.push(s);
    this.notify(ORIGIN + (ti % this.G) * this.tileM, ORIGIN + Math.floor(ti / this.G) * this.tileM, this.tileM);
  }
  markDirty(s, x0, y0, x1, y1) {
    const d = this.dirty, o = s * 4;
    if (d[o] < 0) { d[o] = x0; d[o + 1] = y0; d[o + 2] = x1; d[o + 3] = y1; return; }
    if (x0 < d[o]) d[o] = x0; if (y0 < d[o + 1]) d[o + 1] = y0; if (x1 > d[o + 2]) d[o + 2] = x1; if (y1 > d[o + 3]) d[o + 3] = y1;
  }
  notify(x, z, size) { for (const l of this.listeners) l(x, z, x + size, z + size); }
  // press a capsule from (ax,az) to (bx,bz) into the sand: half width w (full depth), soft edge e, strength 0..1
  stamp(ax, az, bx, bz, w, e, str, now) {
    const T = this.texel, R = w + e, inv = 1 / T, GT = this.G * TILE - 1;
    const gx0 = Math.max(0, Math.floor((Math.min(ax, bx) - R - ORIGIN) * inv - 0.5)), gx1 = Math.min(GT, Math.ceil((Math.max(ax, bx) + R - ORIGIN) * inv - 0.5));
    const gz0 = Math.max(0, Math.floor((Math.min(az, bz) - R - ORIGIN) * inv - 0.5)), gz1 = Math.min(GT, Math.ceil((Math.max(az, bz) + R - ORIGIN) * inv - 0.5));
    if (gx1 < gx0 || gz1 < gz0) return;
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
    const vmax = Math.round(255 * Math.min(1, str));
    this.stats.stamps++;
    for (let gz = gz0; gz <= gz1; gz++) {
      const tz = (gz / TILE) | 0, lz = gz - tz * TILE, cz = ORIGIN + (gz + 0.5) * T;
      for (let gx = gx0; gx <= gx1; gx++) {
        const cx = ORIGIN + (gx + 0.5) * T;
        let t = ((cx - ax) * dx + (cz - az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = ax + dx * t - cx, ez = az + dz * t - cz, d = Math.sqrt(ex * ex + ez * ez);
        if (d >= R) continue;
        const v = Math.round(vmax * sstep(R, w - e * 0.5, d));
        if (v <= 0) continue;
        const tx = (gx / TILE) | 0, lx = gx - tx * TILE;
        const s = this.slotFor(tx, tz, now, true);
        const k = (Math.floor(s / this.atlasTX) * TILE + lz) * this.AW + (s % this.atlasTX) * TILE + lx;
        if (v > this.data[k]) { this.data[k] = v; this.markDirty(s, lx, lz, lx, lz); }
        this.slotLast[s] = now;
      }
    }
    for (const l of this.listeners) l(Math.min(ax, bx) - R, Math.min(az, bz) - R, Math.max(ax, bx) + R, Math.max(az, bz) + R);
  }
  // swash: texels under the moving water line lose depth. perCall wet tiles per call, round robin.
  wash(now, perCall = 1) {
    const n = Math.min(perCall, this.wet.length);
    for (let q = 0; q < n; q++) {
      this.washI = (this.washI + 1) % this.wet.length;
      const s = this.wet[this.washI], H = this.slotH[s], ti = this.slotTile[s];
      const el = now - this.slotWashT[s]; this.slotWashT[s] = now;
      if (!(el > 0)) continue;
      const f = Math.exp(-el * WASH_RATE);
      const x0 = ORIGIN + (ti % this.G) * this.tileM, z0 = ORIGIN + Math.floor(ti / this.G) * this.tileM;
      const sx = (s % this.atlasTX) * TILE, sy = Math.floor(s / this.atlasTX) * TILE;
      let changed = false;
      for (let i = 0; i < TILE; i++) {
        const lvl = swashLevel(x0 + (i + 0.5) * this.texel, now) + 0.015;
        for (let j = 0; j < TILE; j++) {
          const k = (sy + j) * this.AW + sx + i, v = this.data[k];
          if (v && H[j * TILE + i] < lvl) { this.data[k] = Math.floor(v * f); this.markDirty(s, i, j, i, j); changed = true; this.stats.washed++; }
        }
      }
      if (changed) this.notify(x0, z0, this.tileM);
    }
  }
  // CPU lookup (bilinear, same texel centres as the GPU), used by sand_deform
  texelAt(gx, gz) {
    if (gx < 0 || gz < 0) return 0;
    const tx = (gx / TILE) | 0, tz = (gz / TILE) | 0;
    if (tx >= this.G || tz >= this.G) return 0;
    const s = this.ind[tz * this.G + tx]; if (s < 0) return 0;
    return this.data[(Math.floor(s / this.atlasTX) * TILE + gz - tz * TILE) * this.AW + (s % this.atlasTX) * TILE + gx - tx * TILE];
  }
  sample(x, z) {
    const fx = (x - ORIGIN) / this.texel - 0.5, fz = (z - ORIGIN) / this.texel - 0.5;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = this.texelAt(i, j), b = this.texelAt(i + 1, j), c = this.texelAt(i, j + 1), d = this.texelAt(i + 1, j + 1);
    if (!(a | b | c | d)) return 0;
    return ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v) / 255;
  }
  clear() {
    this.ind.fill(-1); this.slotTile.fill(-1); this.slotH.fill(null);
    this.free.length = 0; for (let s = this.nSlots - 1; s >= 0; s--) this.free.push(s);
    this.wet.length = 0; this.data.fill(0); this.dirty.fill(-1); this.stats.tiles = 0; this.stats.wetTiles = 0; this.stats.clears++;
    if (this.atlasTex) { this.indData.fill(0); this.indTex.needsUpdate = true; this.atlasTex.needsUpdate = true; this.fullUpload = true; }
    for (const l of this.listeners) l(ORIGIN, ORIGIN, ORIGIN + SIZE, ORIGIN + SIZE);
  }
  // upload the dirty rectangle of each changed tile. Plain texSubImage2D on the atlas's own GL texture:
  // renderer.copyTextureToTexture reads five pixel-store values back with gl.getParameter, and each read waits
  // for the GPU process to finish everything queued (under SwiftShader that is the whole previous frame).
  flush() {
    const d = this.dirty;
    if (!this.atlasTex) { d.fill(-1); return; }
    const glt = this.renderer.properties.get(this.atlasTex).__webglTexture;
    if (this.fullUpload || !glt) { if (this.fullUpload || d.some(v => v >= 0)) { this.atlasTex.needsUpdate = true; this.stats.fullUploads++; } this.fullUpload = false; d.fill(-1); return; }
    let n = 0;
    for (let s = 0; s < this.nSlots; s++) if (d[s * 4] >= 0) n++;
    if (!n) return;
    if (n > 96) { this.atlasTex.needsUpdate = true; d.fill(-1); this.stats.fullUploads++; return; }
    const gl = this.renderer.getContext(), st = this.renderer.state, buf = this._stage || (this._stage = new Uint8Array(TILE * TILE));
    st.bindTexture(gl.TEXTURE_2D, glt);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (let s = 0; s < this.nSlots; s++) {
      const o = s * 4; if (d[o] < 0) continue;
      // pack the rectangle tightly, so only its own bytes go to the GPU process
      const x = (s % this.atlasTX) * TILE + d[o], y = Math.floor(s / this.atlasTX) * TILE + d[o + 1], w = d[o + 2] - d[o] + 1, h = d[o + 3] - d[o + 1] + 1;
      for (let r = 0; r < h; r++) buf.set(this.data.subarray((y + r) * this.AW + x, (y + r) * this.AW + x + w), r * w);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RED, gl.UNSIGNED_BYTE, buf.subarray(0, w * h));
      d[o] = -1; this.stats.uploads++;
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);   // three.js sets alignment and flips itself on every upload
    st.unbindTexture();
  }
}

// Drives a TrackField from the cars' wheel contacts. One "lag point" per wheel follows the wheel at LAG metres
// (string pull), and the segment it moves along is stamped, so the rut starts just behind the tyre.
const LAG = 0.35, HALF_W = 0.13, EDGE = 0.1;
const STRENGTH = { soft: 1.0, wet: 0.8, packed: 0.7, water: 0 };
export class TrackStamper {
  constructor(field) { this.field = field; this.L = []; this.mode = null; }
  update(ctx) {
    const G = ctx.G, f = this.field, now = G.t;
    // a new race (countdown starts) clears the field: tracks belong to one race
    if (G.mode !== this.mode) { if (G.mode === 'countdown' || this.mode === null) { f.clear(); this.L.length = 0; } this.mode = G.mode; }
    const cars = ctx.cars;
    for (let ci = 0; ci < cars.length; ci++) {
      const c = cars[ci], str0 = STRENGTH[c.surfaceKey] ?? 0.6;
      for (let k = 0; k < 4; k++) {
        const st = c.wheelState[k], id = ci * 4 + k;
        const L = this.L[id];
        const under = st.gy < swashLevel(st.gx, now) + 0.005;   // wheel in the water: the sea fills the rut
        if (!st.contact || under || str0 <= 0) { this.L[id] = null; continue; }
        if (!L) { this.L[id] = { x: st.gx, z: st.gz }; continue; }
        const dx = st.gx - L.x, dz = st.gz - L.z, d = Math.hypot(dx, dz);
        if (d > 6) { L.x = st.gx; L.z = st.gz; continue; }     // reset to track / teleport
        if (d <= LAG) continue;
        const m = (d - LAG) / d, nx = L.x + dx * m, nz = L.z + dz * m;
        const slip = Math.min(1, (c.slip || 0) / 8);            // sliding sideways widens and deepens the rut a little
        f.stamp(L.x, L.z, nx, nz, HALF_W * (1 + 0.35 * slip), EDGE, str0 * (0.85 + 0.15 * slip), now);
        L.x = nx; L.z = nz;
      }
    }
    if (WASH) f.wash(now, 2);
  }
}

// GLSL for the terrain material (declarations go after #include <common>)
const DECL = /* glsl */`
uniform sampler2D uTT_atlas; uniform sampler2D uTT_ind; uniform vec4 uTT_p; uniform vec4 uTT_a; uniform float uTT_D;
float tt_r; vec2 tt_g;
vec2 tt_cl(vec2 lp){ return clamp(lp, vec2(0.5), vec2(uTT_a.x - 0.5)); }
float tt_tap(vec2 base, vec2 lp){ return textureLod(uTT_atlas, (base + lp) / uTT_a.yz, 0.0).r; }
// field value (0..1) and its gradient per metre at world position wp
void tt_eval(vec2 wp){
  tt_r = 0.0; tt_g = vec2(0.0);
  if (uTT_p.w < 0.5) return;
  vec2 tc = (wp - uTT_p.x) * uTT_p.y;
  ivec2 ti = ivec2(floor(tc));
  int G = int(uTT_p.z);
  if (ti.x < 0 || ti.y < 0 || ti.x >= G || ti.y >= G) return;
  vec4 ind = texelFetch(uTT_ind, ti, 0);
  if (ind.b < 0.5) return;
  vec2 base = floor(ind.rg * 255.0 + 0.5) * uTT_a.x;
  vec2 lp = fract(tc) * uTT_a.x;
  tt_r = tt_tap(base, tt_cl(lp));
  vec2 x0 = tt_cl(lp - vec2(1.0, 0.0)), x1 = tt_cl(lp + vec2(1.0, 0.0));
  vec2 z0 = tt_cl(lp - vec2(0.0, 1.0)), z1 = tt_cl(lp + vec2(0.0, 1.0));
  tt_g = vec2((tt_tap(base, x1) - tt_tap(base, x0)) / max(x1.x - x0.x, 0.5),
              (tt_tap(base, z1) - tt_tap(base, z0)) / max(z1.y - z0.y, 0.5)) / uTT_a.w;
}`;

export default register({
  id: 'tyre_tracks', tech: 22, label: 'Persistent tyre tracks', defaults: { low: true, high: true },
  init(ctx) {
    const { THREE, W, tier, renderer } = ctx;
    const high = tier.high;
    const texel = qn('tt_texel', high ? 0.15 : 0.25);
    const field = new TrackField({ texel, atlasTX: 32, atlasTY: high ? 32 : 16, ground: ctx.ground, THREE, renderer });
    const stamper = new TrackStamper(field);
    this.S = { field, stamper, hidden: false, n: 0 };
    W.__ttField = field; W.__ttStamper = stamper;
    W.hideStripTracks = Q.get('tt_strips') !== '1';
    const U = this.S.U = {
      uTT_atlas: { value: field.atlasTex }, uTT_ind: { value: field.indTex },
      uTT_p: { value: new THREE.Vector4(ORIGIN, 1 / field.tileM, field.G, 1) },
      uTT_a: { value: new THREE.Vector4(TILE, field.AW, field.AH, texel) },
      uTT_D: { value: TT_DEPTH },
    };
    W.tyreTracks = { texel, tileM: field.tileM, atlas: [field.AW, field.AH], stats: field.stats };
    const m = ctx.terrainMat, prev = m.onBeforeCompile;
    m.onBeforeCompile = function ttTerrain(sh, r) {
      if (prev) prev.call(this, sh, r);
      let fs = sh.fragmentShader;
      const A = ['#include <roughnessmap_fragment>', '#include <metalnessmap_fragment>', '#include <emissivemap_fragment>', '#include <lights_fragment_end>'];
      for (const a of A) if (fs.indexOf(a) < 0) { console.info('[tyre_tracks] anchor missing, terrain not patched:', a); return; }
      Object.assign(sh.uniforms, U);
      fs = fs.replace('#include <common>', '#include <common>\n' + DECL)
        // sample once; compacted sand in the rut is a little darker (more so when damp) and a little smoother
        .replace(A[0], `float tt_k = 0.0, tt_wet = 0.0;
        {
          tt_eval(vWp.xz);
          float tt_fade = 1.0 - smoothstep(150.0, 280.0, length(vWp - cameraPosition));
          tt_k = tt_r * tt_fade; tt_g *= tt_fade;
          tt_wet = smoothstep(0.95, 0.22, vWp.y);
          diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.83, 0.79, 0.74), vec3(0.72, 0.69, 0.66), tt_wet), tt_k);
        }
        ${A[0]}`)
        .replace(A[1], `roughnessFactor *= 1.0 - 0.25 * tt_k * tt_wet;\n        ${A[1]}`)
        // the groove: press the ripple normal flat inside it and tilt the normal along the field gradient (rut walls)
        .replace(A[2], `if (tt_k > 0.004 || dot(tt_g, tt_g) > 1e-4) {
          normal = normalize(mix(normal, normalize(vNormal), tt_k * 0.65));
          vec2 tt_s = tt_g * uTT_D;
          normal = normalize(normal + mat3(viewMatrix) * vec3(tt_s.x, 0.0, tt_s.y));
        }
        ${A[2]}`)
        .replace(A[3], `${A[3]}\n        reflectedLight.indirectDiffuse *= 1.0 - 0.22 * tt_k;`);
      sh.fragmentShader = fs;
    };
    const k0 = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => k0() + '|tyre_tracks';
    m.needsUpdate = true;
  },
  frame(ctx) {
    const S = this.S; if (!S) return;
    if (!S.hidden) { // the old fading strips (fx.js TyreTracks) would darken the same ruts twice
      S.hidden = true;
      if (ctx.W.hideStripTracks) ctx.scene.traverse(o => { if (o.isMesh && o.geometry?.attributes?.aBirth && o.geometry.attributes.aStr) o.visible = false; });
    }
    S.stamper.update(ctx);
    // upload every FLUSH_EVERY steps (the rut starts 0.35 m behind the wheel, so a step or two of delay never shows)
    if (++S.n % FLUSH_EVERY === 0 || S.field.fullUpload) S.field.flush();
  },
});
