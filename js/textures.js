// TEXTURES: small tileable detail maps generated once at start-up from a fixed seed.
// Texture lookups are cheaper than procedural noise per pixel, which keeps phones fast.
import * as THREE from 'three';
import { mulberry32 } from './world.js';

const TAU = Math.PI * 2;

function toTexture(data, size) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// Sand: R,G = ripple slope (along u, along v), B = grain brightness, A = soft macro variation.
// Ripples run along u with a gentle windward side and a steep lee side, warped so they meander.
export function makeSandTexture(size = 256) {
  const rnd = mulberry32(5150);
  const H = new Float32Array(size * size), grain = new Float32Array(size * size), macro = new Float32Array(size * size);
  const ph = Array.from({ length: 8 }, () => rnd() * TAU);
  const ripple = (p) => { const f = p - Math.floor(p); const s = f < 0.72 ? f / 0.72 : (1 - f) / 0.28; return s * s * (3 - 2 * s); };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const warp = 0.22 * Math.sin(TAU * (u + 2 * v) + ph[0]) + 0.12 * Math.sin(TAU * (3 * u - v) + ph[1]) + 0.06 * Math.sin(TAU * (5 * u + 4 * v) + ph[2]);
    const a = ripple(8 * u + v + warp);
    const b = ripple(13 * u - 2 * v + warp * 1.6 + 0.3);
    const fade = 0.75 + 0.25 * Math.sin(TAU * (2 * u + 3 * v) + ph[3]);
    H[y * size + x] = a * fade + b * 0.28;
    macro[y * size + x] = 0.5 + 0.22 * Math.sin(TAU * (u + v) + ph[4]) + 0.16 * Math.sin(TAU * (2 * u - 3 * v) + ph[5]) + 0.12 * Math.sin(TAU * (4 * u + v) + ph[6]);
    grain[y * size + x] = rnd();
  }
  // soften the grain a little so it does not shimmer
  const g2 = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += grain[((y + j + size) % size) * size + ((x + i + size) % size)];
    g2[y * size + x] = s / 9;
  }
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x;
    const du = (at(x + 1, y) - at(x - 1, y)) * 0.5 * 1.4, dv = (at(x, y + 1) - at(x, y - 1)) * 0.5 * 1.4;
    const gx = (g2[k] - g2[y * size + ((x + 1) % size)]) * 0.6, gy = (g2[k] - g2[((y + 1) % size) * size + x]) * 0.6;
    data[k * 4] = Math.max(0, Math.min(255, 128 + (-du + gx) * 127));
    data[k * 4 + 1] = Math.max(0, Math.min(255, 128 + (-dv + gy) * 127));
    data[k * 4 + 2] = Math.round(Math.max(0, Math.min(1, 0.5 * (0.5 + (g2[k] - 0.5) * 2.2) + 0.5 * H[k] / 1.28)) * 255);
    data[k * 4 + 3] = Math.round(Math.max(0, Math.min(1, macro[k])) * 255);
  }
  return toTexture(data, size);
}

// Water: R,G = wave slope, B unused, A = height (used to break up foam and for light patterns in the shallows).
export function makeWaterTexture(size = 256) {
  const rnd = mulberry32(8812);
  const waves = [];
  for (let i = 0; i < 14; i++) {
    const k = 1 + Math.floor(rnd() * 9), ang = rnd() * TAU;
    const kx = Math.round(Math.cos(ang) * k), ky = Math.round(Math.sin(ang) * k);
    if (!kx && !ky) continue;
    waves.push([kx, ky, 1 / Math.hypot(kx, ky) ** 0.9, rnd() * TAU]);
  }
  const H = new Float32Array(size * size);
  let mn = 1e9, mx = -1e9;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size; let h = 0;
    for (const [kx, ky, a, p] of waves) { const s = Math.sin(TAU * (kx * u + ky * v) + p); h += a * (1 - Math.abs(s)) ; }
    H[y * size + x] = h; mn = Math.min(mn, h); mx = Math.max(mx, h);
  }
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  const sc = 18 / (mx - mn);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x;
    const du = (at(x + 1, y) - at(x - 1, y)) * 0.5 * sc, dv = (at(x, y + 1) - at(x, y - 1)) * 0.5 * sc;
    data[k * 4] = Math.max(0, Math.min(255, 128 - du * 127));
    data[k * 4 + 1] = Math.max(0, Math.min(255, 128 - dv * 127));
    data[k * 4 + 2] = 128;
    data[k * 4 + 3] = Math.round((H[k] - mn) / (mx - mn) * 255);
  }
  return toTexture(data, size);
}

// Heightfield as a float texture so the sea knows the real sand depth everywhere on the course.
export function makeHeightTexture(hf, V) {
  const t = new THREE.DataTexture(hf.H, V, V, THREE.RedFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

// Signed hollow/crest measure per vertex: positive in hollows, negative on crests.
export function bakeCurvature(hf, V, out) {
  const H = hf.H, tmp = new Float32Array(V * V), blur = new Float32Array(V * V), R = 4;
  for (let j = 0; j < V; j++) { let s = 0, n = 0; for (let i = -R; i <= R; i++) { const ii = Math.min(V - 1, Math.max(0, i)); s += H[j * V + ii]; n++; }
    for (let i = 0; i < V; i++) { tmp[j * V + i] = s / n; const a = Math.min(V - 1, i + R + 1), b = Math.max(0, i - R); s += H[j * V + a] - H[j * V + b]; } }
  for (let i = 0; i < V; i++) { let s = 0, n = 0; for (let j = -R; j <= R; j++) { const jj = Math.min(V - 1, Math.max(0, j)); s += tmp[jj * V + i]; n++; }
    for (let j = 0; j < V; j++) { blur[j * V + i] = s / n; const a = Math.min(V - 1, j + R + 1), b = Math.max(0, j - R); s += tmp[a * V + i] - tmp[b * V + i]; } }
  for (let k = 0; k < V * V; k++) out[k] = Math.max(-1, Math.min(1, (blur[k] - H[k]) / 2.2));
}
