import * as THREE from '../vendor/three.module.js';
import { mulberry32 } from './prng.js';

// Seeded, tileable value noise. Never Math.random(): every lattice is filled from
// mulberry32, so the same seed always paints the same road, walls and hood.

function buildLattice(seed, gridSize) {
  const rng = mulberry32(seed);
  const stride = gridSize + 1;
  const grid = new Float32Array(stride * stride);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  return grid;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function sampleLattice(grid, gridSize, x, y) {
  const gx = x * gridSize;
  const gy = y * gridSize;
  const x0 = Math.floor(gx) % gridSize;
  const y0 = Math.floor(gy) % gridSize;
  const x1 = (x0 + 1) % gridSize;
  const y1 = (y0 + 1) % gridSize;
  const tx = smoothstep(gx - Math.floor(gx));
  const ty = smoothstep(gy - Math.floor(gy));
  const stride = gridSize + 1;
  const v00 = grid[y0 * stride + x0];
  const v10 = grid[y0 * stride + x1];
  const v01 = grid[y1 * stride + x0];
  const v11 = grid[y1 * stride + x1];
  const a = v00 + (v10 - v00) * tx;
  const b = v01 + (v11 - v01) * tx;
  return a + (b - a) * ty;
}

// octaves: [{ grid, weight }] — several noise sizes layered together (fbm).
export function makeFbm(seed, octaves) {
  const lattices = octaves.map((o, i) => ({
    grid: buildLattice(seed + i * 977 + 1, o.grid),
    gridSize: o.grid,
    weight: o.weight,
  }));
  let norm = 0;
  for (const l of lattices) norm += l.weight;
  return function (x, y) {
    let sum = 0;
    for (const l of lattices) sum += sampleLattice(l.grid, l.gridSize, x, y) * l.weight;
    return sum / norm;
  };
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function paintHeightAndColor(size, heightFn, colorFn) {
  const heightCanvas = makeCanvas(size);
  const colorCanvas = makeCanvas(size);
  const hctx = heightCanvas.getContext('2d');
  const cctx = colorCanvas.getContext('2d');
  const hImg = hctx.createImageData(size, size);
  const cImg = cctx.createImageData(size, size);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const v = py / size;
      const h = heightFn(u, v);
      const [r, g, b] = colorFn(u, v, h);
      const idx = (py * size + px) * 4;
      const hv = Math.round(Math.min(1, Math.max(0, h)) * 255);
      hImg.data[idx] = hv;
      hImg.data[idx + 1] = hv;
      hImg.data[idx + 2] = hv;
      hImg.data[idx + 3] = 255;
      cImg.data[idx] = r;
      cImg.data[idx + 1] = g;
      cImg.data[idx + 2] = b;
      cImg.data[idx + 3] = 255;
    }
  }
  hctx.putImageData(hImg, 0, 0);
  cctx.putImageData(cImg, 0, 0);
  return { heightCanvas, colorCanvas };
}

function heightToNormal(heightCanvas, strength) {
  const size = heightCanvas.width;
  const hdata = heightCanvas.getContext('2d').getImageData(0, 0, size, size).data;
  const get = (x, y) => {
    const xi = ((x % size) + size) % size;
    const yi = ((y % size) + size) % size;
    return hdata[(yi * size + xi) * 4] / 255;
  };
  const normalCanvas = makeCanvas(size);
  const nctx = normalCanvas.getContext('2d');
  const nImg = nctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = get(x - 1, y);
      const r = get(x + 1, y);
      const u = get(x, y - 1);
      const d = get(x, y + 1);
      const dx = (l - r) * strength;
      const dy = (u - d) * strength;
      const len = Math.hypot(dx, dy, 1);
      const idx = (y * size + x) * 4;
      nImg.data[idx] = Math.round((dx / len * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((dy / len * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }
  nctx.putImageData(nImg, 0, 0);
  return normalCanvas;
}

// Puddles sit in the low points of the same height field used for the normal map.
function roughnessFromHeight(heightCanvas, puddleThreshold) {
  const size = heightCanvas.width;
  const hdata = heightCanvas.getContext('2d').getImageData(0, 0, size, size).data;
  const rCanvas = makeCanvas(size);
  const rctx = rCanvas.getContext('2d');
  const rImg = rctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const h = hdata[i * 4] / 255;
    const rough = h < puddleThreshold ? 0.04 : 0.3;
    const v = Math.round(rough * 255);
    rImg.data[i * 4] = v;
    rImg.data[i * 4 + 1] = v;
    rImg.data[i * 4 + 2] = v;
    rImg.data[i * 4 + 3] = 255;
  }
  rctx.putImageData(rImg, 0, 0);
  return rCanvas;
}

function toTexture(canvas, { repeat } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (repeat) tex.repeat.set(repeat[0], repeat[1]);
  tex.needsUpdate = true;
  return tex;
}

export function buildRoadTextures(seed) {
  const size = 256;
  const grain = makeFbm(seed, [
    { grid: 4, weight: 0.5 },
    { grid: 16, weight: 0.3 },
    { grid: 64, weight: 0.2 },
  ]);
  const crackNoise = makeFbm(seed + 51, [{ grid: 10, weight: 1 }]);
  const patchGrid = 6;
  const patchRng = mulberry32(seed + 777);
  const patchCells = [];
  for (let i = 0; i < patchGrid * patchGrid; i++) patchCells.push(patchRng() > 0.82);
  const stainNoise = makeFbm(seed + 913, [{ grid: 5, weight: 1 }]);

  function patchAt(u, v) {
    const cx = Math.floor(((u % 1) + 1) % 1 * patchGrid);
    const cy = Math.floor(((v % 1) + 1) % 1 * patchGrid);
    return patchCells[cy * patchGrid + cx];
  }

  function heightFn(u, v) {
    let h = 0.5 + (grain(u, v) - 0.5) * 0.5;
    const crack = crackNoise(u, v);
    if (Math.abs(crack - 0.5) < 0.015) h -= 0.3;
    if (patchAt(u, v)) h += 0.12;
    return h;
  }
  function colorFn(u, v) {
    const h = grain(u, v);
    let grey = 0.16 + (h - 0.5) * 0.12;
    if (patchAt(u, v)) grey += 0.05;
    if (stainNoise(u, v) > 0.65) grey -= 0.05;
    grey = Math.min(0.5, Math.max(0.03, grey));
    const r = Math.round(grey * 235);
    const b = Math.round(grey * 255);
    return [r, r, b];
  }

  const { heightCanvas, colorCanvas } = paintHeightAndColor(size, heightFn, colorFn);
  const normalCanvas = heightToNormal(heightCanvas, 2.2);
  const roughCanvas = roughnessFromHeight(heightCanvas, 0.35);

  return {
    color: toTexture(colorCanvas, { repeat: [1, 3] }),
    normal: toTexture(normalCanvas, { repeat: [1, 3] }),
    roughness: toTexture(roughCanvas, { repeat: [1, 3] }),
  };
}

export function buildWallTextures(seed, baseColorHex) {
  const size = 128;
  const grain = makeFbm(seed, [
    { grid: 4, weight: 0.5 },
    { grid: 12, weight: 0.3 },
    { grid: 32, weight: 0.2 },
  ]);
  const streak = makeFbm(seed + 31, [{ grid: 20, weight: 1 }]);
  const baseColor = new THREE.Color(baseColorHex);

  function heightFn(u, v) {
    let h = 0.5 + (grain(u, v) - 0.5) * 0.6;
    if (streak(u * 0.2, v) > 0.6) h -= 0.15;
    return h;
  }
  function colorFn(u, v, h) {
    const shade = 0.75 + (h - 0.5) * 0.5;
    const c = baseColor.clone().multiplyScalar(shade);
    return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
  }

  const { heightCanvas, colorCanvas } = paintHeightAndColor(size, heightFn, colorFn);
  const normalCanvas = heightToNormal(heightCanvas, 1.6);

  return {
    color: toTexture(colorCanvas),
    normal: toTexture(normalCanvas),
  };
}

export function buildHoodTextures(seed) {
  const size = 64;
  const grain = makeFbm(seed, [
    { grid: 8, weight: 0.6 },
    { grid: 24, weight: 0.4 },
  ]);
  function heightFn(u, v) {
    return 0.5 + (grain(u, v) - 0.5) * 0.4;
  }
  const { heightCanvas } = paintHeightAndColor(size, heightFn, () => [26, 26, 26]);
  const normalCanvas = heightToNormal(heightCanvas, 1.2);
  return { normal: toTexture(normalCanvas) };
}
