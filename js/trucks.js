// TRUCKS: four original rally trucks built from code, modelled on the user's reference photos.
// Brand names and badges are replaced with original names and liveries.
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../lib/RoundedBoxGeometry.js';
import { mergeGeometries } from '../lib/BufferGeometryUtils.js';
import { canvasTex } from './world.js';

export const WHEEL_R = 0.44;

export const TRUCKS = [
  { id: 'saqr', name: 'Saqr 300', type: 'pickup', number: '300', paint: '#a3101a', trim: '#1a1a1a', livery: 'sunset',
    cage: true, lightbar: true, tubeBumper: true, bedLoad: 'race',
    stats: { top: 48, accel: 13.8, grip: 0.98, soft: 0.74, steer: 1.0, susp: 1.0 },
    blurb: 'Stripped race pickup with a full cage. Fastest flat out, lively on the brakes.' },
  { id: 'ghazal', name: 'Ghazal 200', type: 'suv', number: '200', paint: '#e8a91c', trim: '#1a1a1a', livery: 'sunset',
    rack: 'expedition', mudflaps: true,
    stats: { top: 45, accel: 12.6, grip: 1.04, soft: 0.84, steer: 0.92, susp: 1.08 },
    blurb: 'Heavy expedition SUV. Planted over bumps and the strongest in soft sand.' },
  { id: 'wadi', name: 'Wadi 80', type: 'suv', number: '280', paint: '#4d5b3a', trim: '#151515', livery: 'plain',
    rack: 'tent', bullbar: true, snorkel: true,
    stats: { top: 44, accel: 12.9, grip: 1.08, soft: 0.8, steer: 0.96, susp: 1.04 },
    blurb: 'Classic long-wheelbase wagon with a bull bar. Most grip in fast corners.' },
  { id: 'oryx', name: 'Oryx', type: 'pickup', number: '120', paint: '#2346a3', trim: '#151515', livery: 'stripes',
    rollbar: true, snorkel: true, bedLoad: 'spare',
    stats: { top: 43, accel: 14.6, grip: 1.03, soft: 0.77, steer: 1.08, susp: 0.96 },
    blurb: 'Short nimble pickup. Quickest off the line and the sharpest steering.' },
];

// ---------- helpers ----------
const rb = (w, h, d, x, y, z, r = 0.04) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)).translate(x, y, z);
const bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const _up = new THREE.Vector3(0, 1, 0);
function tube(a, b, r = 0.03, seg = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, seg, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(_up, d.normalize());
  g.applyQuaternion(q); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}
// side-profile shape in (z, y), extruded across the car's width and centred on x
function extrudeProfile(points, width, holes = [], bevel = 0.04) {
  const s = new THREE.Shape(); s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) s.lineTo(points[i][0], points[i][1]);
  s.closePath();
  for (const h of holes) s.holes.push(h);
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.rotateY(-Math.PI / 2); g.translate(width / 2 - bevel, 0, 0);
  return g;
}
// lower body profile with semicircular wheel arches
function lowerProfile(L, front, rear, yBot, yTop, zF, zR, archR, bedFrom = null, bedTop = null) {
  const pts = [];
  const arc = (cz, from, to) => { for (let k = 0; k <= 12; k++) { const a = from + (to - from) * k / 12; pts.push([cz + Math.cos(a) * archR, WHEEL_R + Math.sin(a) * archR]); } };
  const yA = WHEEL_R + Math.sqrt(Math.max(0, archR * archR - (WHEEL_R - yBot) ** 2)) * 0; // arch meets the sill
  pts.push([-rear, yBot]);
  // rear arch (going forward along the bottom edge)
  const dzr = Math.sqrt(Math.max(0, archR * archR - (yBot - WHEEL_R) ** 2));
  arc(zR, Math.PI - Math.asin((yBot - WHEEL_R) / archR), Math.asin((yBot - WHEEL_R) / archR));
  arc(zF, Math.PI - Math.asin((yBot - WHEEL_R) / archR), Math.asin((yBot - WHEEL_R) / archR));
  pts.push([front, yBot]);
  pts.push([front + 0.02, yTop - 0.12]);
  pts.push([front - 0.08, yTop]);
  if (bedFrom !== null) { pts.push([bedFrom, yTop]); pts.push([bedFrom, bedTop]); pts.push([-rear, bedTop]); }
  else pts.push([-rear, yTop]);
  void yA;
  return pts;
}

// ---------- shared wheel geometry ----------
let WHEEL = null;
function wheelGeos() {
  if (WHEEL) return WHEEL;
  const R = WHEEL_R, w = 0.17;
  const prof = [[0.27, -w], [0.37, -w - 0.005], [R - 0.02, -w + 0.01], [R, -w + 0.05], [R, w - 0.05], [R - 0.02, w - 0.01], [0.37, w + 0.005], [0.27, w]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const tyre = new THREE.LatheGeometry(prof, 30); tyre.rotateZ(Math.PI / 2);
  const lugs = [];
  for (let i = 0; i < 22; i++) for (const row of [-1, 1]) {
    const a = (i + (row > 0 ? 0.5 : 0)) / 22 * Math.PI * 2;
    const g = new THREE.BoxGeometry(0.13, 0.04, 0.1);
    g.translate(row * 0.07, R + 0.008, 0); g.rotateX(a); lugs.push(g);
  }
  const tyreAll = mergeGeometries([tyre.toNonIndexed(), ...lugs.map(g => g.toNonIndexed())]);
  const rimParts = [];
  const disc = new THREE.CylinderGeometry(0.27, 0.27, 0.2, 22, 1, true); disc.rotateZ(Math.PI / 2); rimParts.push(disc);
  const face = new THREE.CylinderGeometry(0.26, 0.26, 0.02, 22); face.rotateZ(Math.PI / 2); face.translate(0.06, 0, 0); rimParts.push(face);
  for (let i = 0; i < 6; i++) { const s = new THREE.BoxGeometry(0.04, 0.05, 0.42); s.rotateX(i * Math.PI / 6); s.translate(0.085, 0, 0); rimParts.push(s); }
  const hub = new THREE.CylinderGeometry(0.06, 0.07, 0.08, 10); hub.rotateZ(Math.PI / 2); hub.translate(0.1, 0, 0); rimParts.push(hub);
  const ring = new THREE.TorusGeometry(0.27, 0.018, 5, 22); ring.rotateY(Math.PI / 2); ring.translate(0.1, 0, 0); rimParts.push(ring);
  const rim = mergeGeometries(rimParts.map(g => g.index ? g.toNonIndexed() : g));
  WHEEL = { tyre: tyreAll, rim };
  return WHEEL;
}

// ---------- livery textures ----------
const ARABIC = 'سفينة الصحراء';
function drawCamels(g, x, y, s, col) {
  g.fillStyle = col;
  for (let k = 0; k < 4; k++) {
    const cx = x + k * 46 * s, cy = y;
    g.beginPath();
    g.ellipse(cx, cy - 18 * s, 15 * s, 9 * s, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(cx - 2 * s, cy - 27 * s, 7 * s, 6 * s, 0, 0, Math.PI * 2); g.fill();
    g.fillRect(cx + 10 * s, cy - 34 * s, 4 * s, 18 * s); g.fillRect(cx + 10 * s, cy - 36 * s, 10 * s, 5 * s);
    for (const lx of [-11, -6, 6, 11]) g.fillRect(cx + lx * s, cy - 12 * s, 2.6 * s, 12 * s);
  }
}
function liveryTex(spec, side, geo) {
  // canvas covers z in [-rear, front], y in [yBot, yTop]; u=0 is the front on the left side, the rear on the right side
  const W = 1024, H = 192;
  return canvasTex(W, H, (g) => {
    const zToU = z => side > 0 ? (geo.front - z) / (geo.front + geo.rear) * W : (z + geo.rear) / (geo.front + geo.rear) * W;
    const yToV = y => (geo.yTop - y) / (geo.yTop - geo.yBot) * H;
    const frontU = zToU(geo.front * 0.55), dir = side > 0 ? 1 : -1;
    if (spec.livery === 'sunset') {
      // sunset disc with dunes and a camel caravan on the rear door area
      const cx = zToU(-0.2 + (spec.type === 'suv' ? -0.3 : 0)), cy = H * 0.62;
      const grd = g.createLinearGradient(0, cy - 80, 0, cy + 40);
      grd.addColorStop(0, '#ffd23f'); grd.addColorStop(1, '#ff6a1a');
      g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, 70, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(120,40,10,0.85)';
      g.beginPath(); g.moveTo(cx - 260, H); g.quadraticCurveTo(cx - 120, cy - 10, cx + 30, cy + 30); g.quadraticCurveTo(cx + 140, cy + 5, cx + 300, H - 20); g.lineTo(cx + 300, H); g.fill();
      drawCamels(g, cx - 95, cy + 26, 0.8, 'rgba(50,18,6,0.95)');
      g.fillStyle = 'rgba(255,255,255,0.95)'; g.font = '700 54px "Noto Naskh Arabic", "Geeza Pro", serif'; g.textAlign = 'center';
      g.direction = 'rtl'; g.fillText(ARABIC, cx + dir * 0 + (side > 0 ? 220 : -220), 62); g.direction = 'ltr';
      // sadu-style band
      g.fillStyle = '#5a1a0a'; g.fillRect(0, 10, W, 9);
      g.fillStyle = '#f3e1b5'; for (let x = 0; x < W; x += 22) { g.beginPath(); g.moveTo(x, 14.5); g.lineTo(x + 6, 10); g.lineTo(x + 12, 14.5); g.lineTo(x + 6, 19); g.fill(); }
    } else if (spec.livery === 'stripes') {
      g.save(); g.translate(side > 0 ? 0 : W, 0); g.scale(side > 0 ? 1 : -1, 1);
      g.fillStyle = '#f2f2f2'; g.beginPath(); g.moveTo(0, 70); g.bezierCurveTo(300, 60, 520, 150, 1024, 120); g.lineTo(1024, 150); g.bezierCurveTo(520, 175, 300, 95, 0, 100); g.fill();
      g.fillStyle = '#f5b400'; g.beginPath(); g.moveTo(0, 104); g.bezierCurveTo(300, 100, 520, 178, 1024, 155); g.lineTo(1024, 168); g.bezierCurveTo(520, 190, 300, 120, 0, 118); g.fill();
      g.restore();
      g.fillStyle = '#ffffff'; g.font = '900 30px "Archivo Black", Impact, sans-serif'; g.textAlign = 'center';
      g.fillText('ORYX MOTORSPORT', zToU(-1.5), 52);
      g.fillStyle = '#f5b400'; g.fillText('SAFINA', zToU(0.7), 52);
    } else {
      g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(zToU(-1.6) - 160, 40, 320, 6);
      g.font = '700 26px sans-serif'; g.textAlign = 'center'; g.fillText('WADI 80 · EXPEDITION', zToU(-1.6), 32);
    }
    // door seams and handles
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 2.5;
    const seams = spec.type === 'suv' ? [1.12, 0.05, -1.08] : [1.1, 0.12, -0.74];
    for (const zc of seams) { const u = zToU(zc); g.beginPath(); g.moveTo(u, 0); g.lineTo(u, H * 0.88); g.stroke(); }
    g.fillStyle = 'rgba(20,20,20,0.75)';
    for (const zc of seams.slice(0, spec.type === 'suv' ? 2 : 2)) { const u = zToU(zc - 0.12) + (side > 0 ? 0 : -46); g.fillRect(u, 22, 46, 9); }
    // race number plate on the front door
    const nx = zToU(spec.type === 'suv' ? 0.15 : 0.35), ny = 36;
    g.fillStyle = '#fff'; g.fillRect(nx - 58, ny, 116, 96); g.strokeStyle = '#111'; g.lineWidth = 4; g.strokeRect(nx - 58, ny, 116, 96);
    g.fillStyle = '#c8102e'; g.fillRect(nx - 58, ny, 116, 22); g.fillStyle = '#fff'; g.font = '700 15px sans-serif'; g.textAlign = 'center'; g.fillText('SAFINA RALLY', nx, ny + 16);
    g.fillStyle = '#111'; g.font = '900 56px "Archivo Black", Impact, sans-serif'; g.fillText(spec.number, nx, ny + 80);
    // dust gradient on the sills
    const dg = g.createLinearGradient(0, H * 0.45, 0, H);
    dg.addColorStop(0, 'rgba(176,138,92,0)'); dg.addColorStop(1, 'rgba(150,112,72,0.75)');
    g.fillStyle = dg; g.fillRect(0, 0, W, H);
    // cut the wheel arches out of the decal
    g.globalCompositeOperation = 'destination-out';
    for (const zc of [geo.zF, geo.zR]) {
      g.beginPath(); g.ellipse(zToU(zc), yToV(WHEEL_R), geo.archR / (geo.front + geo.rear) * W + 6, geo.archR / (geo.yTop - geo.yBot) * H + 6, 0, 0, Math.PI * 2); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    void frontU;
  });
}
function tailTex(spec) {
  return canvasTex(512, 160, (g, w, h) => {
    g.textAlign = 'center';
    if (spec.id === 'oryx') { g.fillStyle = '#fff'; g.font = '900 92px "Archivo Black", Impact, sans-serif'; g.fillText('ORYX', w / 2, 96); }
    else { g.fillStyle = 'rgba(255,255,255,0.9)'; g.font = '700 30px sans-serif'; g.fillText(spec.name.toUpperCase(), w / 2, 40); }
    g.fillStyle = '#fff'; g.fillRect(w / 2 - 80, 104, 160, 48); g.strokeStyle = '#111'; g.lineWidth = 4; g.strokeRect(w / 2 - 80, 104, 160, 48);
    g.fillStyle = '#7a1f3d'; g.fillRect(w / 2 - 80, 104, 36, 48);
    g.fillStyle = '#111'; g.font = '900 38px "Archivo Black", Impact, sans-serif'; g.fillText(spec.number, w / 2 + 18, 142);
  });
}

// ---------- materials ----------
function paintMat(color, high, shared) {
  const P = high ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.36, metalness: 0.22, envMapIntensity: 0.9, clearcoat: 1.0, clearcoatRoughness: 0.06 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDust = shared.uDust;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLp; uniform float uDust;
      float dh(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      float dn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(dh(i),dh(i+vec3(1,0,0)),f.x),mix(dh(i+vec3(0,1,0)),dh(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(dh(i+vec3(0,0,1)),dh(i+vec3(1,0,1)),f.x),mix(dh(i+vec3(0,1,1)),dh(i+vec3(1,1,1)),f.x),f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float nn = dn(vLp*2.6)*0.65 + dn(vLp*8.0)*0.35;
        float low = smoothstep(1.05, 0.45, vLp.y);
        float dust = clamp(low*(0.35 + uDust*0.6) + uDust*0.25, 0.0, 1.0) * smoothstep(0.1, 0.9, nn + low*0.35);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66,0.54,0.39), dust*0.85);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.95, dust);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // metallic flakes: tiny facets tilted at random under the clear coat, fading with distance
          vec3 cell = floor(vLp * 900.0);
          vec3 fr = vec3(dh(cell), dh(cell + 17.3), dh(cell + 41.1)) - 0.5;
          float near = 1.0 - smoothstep(1.5, 6.0, length(vViewPosition));
          normal = normalize(normal + fr * 0.16 * near * (1.0 - dust));
        }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
        material.clearcoat *= 1.0 - dust * 0.9;
        #endif`);
  };
  return m;
}

// ---------- build ----------
export function buildTruck(spec, opts) {
  const { high, shared } = opts;
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const isSUV = spec.type === 'suv';
  const W = 1.96, front = isSUV ? 2.42 : 2.62, rear = isSUV ? 2.42 : 2.62;
  const zF = isSUV ? 1.45 : 1.62, zR = isSUV ? -1.38 : -1.55, archR = 0.56;
  const yBot = 0.5, yTop = 1.12;
  const geo = { front, rear, zF, zR, archR, yBot, yTop };

  const mPaint = paintMat(spec.paint, high, shared);
  const mTrim = new THREE.MeshStandardMaterial({ color: spec.trim, roughness: 0.75, metalness: 0.1 });
  const mSteel = new THREE.MeshStandardMaterial({ color: 0x8c8f94, roughness: 0.35, metalness: 0.85 });
  const mGlass = new THREE.MeshPhysicalMaterial({ color: 0x0b1118, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.6, envMapIntensity: 1.2 });
  const mChrome = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.12, metalness: 1.0 });
  const mAmber = new THREE.MeshStandardMaterial({ color: 0x663300, emissive: 0xff8a00, emissiveIntensity: 0.5, roughness: 0.3 });
  const mRedHook = new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.5 });
  const mTail = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a10, emissiveIntensity: 0.6, roughness: 0.3 });
  const mHead = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d6, emissiveIntensity: 0.4, roughness: 0.15, metalness: 0.2 });
  const mCage = spec.cage ? mPaint : new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.5, metalness: 0.4 });
  const mInterior = new THREE.MeshStandardMaterial({ color: 0x1e1f22, roughness: 0.85 });

  const paintG = [], trimG = [], steelG = [], glassG = [], tailG = [], headG = [], cageG = [];

  // lower body with arches (and a pickup bed step)
  const bedFrom = isSUV ? null : -0.78;
  paintG.push(extrudeProfile(lowerProfile(5, front, rear, yBot, yTop, zF, zR, archR, bedFrom, isSUV ? null : 0.98), W));
  // hood bulge
  paintG.push(rb(W - 0.22, 0.1, front - 0.95, 0, yTop + 0.02, (front + 0.9) / 2 + 0.05, 0.04));
  // cabin
  const cab = isSUV
    ? [[-rear + 0.05, yTop - 0.04], [1.15, yTop - 0.04], [0.55, 1.86], [-rear + 0.12, 1.88]]
    : [[-0.78, yTop - 0.04], [1.12, yTop - 0.04], [0.5, 1.8], [-0.72, 1.8]];
  const cabW = 1.84;
  paintG.push(extrudeProfile(cab, cabW, [], 0.05));
  // windows: side panes, windscreen, rear glass
  const inset = (pts, d) => {
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    return pts.map(([x, y]) => [x + Math.sign(cx - x) * d, y + Math.sign(cy - y) * d * 0.9]);
  };
  const winPts = inset([[cab[0][0], yTop + 0.1], [cab[1][0] - 0.12, yTop + 0.1], [cab[2][0] + 0.02, cab[2][1] - 0.02], [cab[3][0], cab[3][1] - 0.02]], 0.06);
  for (const side of [1, -1]) {
    const s = new THREE.Shape(); s.moveTo(winPts[0][0], winPts[0][1]); for (let i = 1; i < 4; i++) s.lineTo(winPts[i][0], winPts[i][1]); s.closePath();
    const g = new THREE.ShapeGeometry(s);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) { const sx = pos.getX(i), sy = pos.getY(i); pos.setXYZ(i, side * (cabW / 2 + 0.006), sy, sx); }
    if (side > 0) { const idx = g.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } }
    g.computeVertexNormals(); glassG.push(g);
    // B and C pillars over the side glass
    paintG.push(bx(0.02, 0.62, 0.09, side * (cabW / 2 + 0.012), 1.45, isSUV ? 0.05 : 0.15));
    if (isSUV) paintG.push(bx(0.02, 0.62, 0.09, side * (cabW / 2 + 0.012), 1.48, -1.05));
  }
  {
    const [a, b] = [cab[1], cab[2]]; const len = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const g = new THREE.PlaneGeometry(cabW - 0.18, len - 0.12);
    const th = Math.atan2(b[0] - a[0], b[1] - a[1]);
    g.rotateX(th);
    const n = new THREE.Vector3(0, -Math.sin(th), Math.cos(th));
    g.translate(0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2); g.translate(0, n.y * 0.055, n.z * 0.055);
    glassG.push(g);
    const rg = new THREE.PlaneGeometry(cabW - 0.3, (cab[3][1] - yTop) * 0.62); rg.rotateY(Math.PI); rg.translate(0, cab[3][1] - (cab[3][1] - yTop) * 0.4, cab[0][0] - 0.056);
    glassG.push(rg);
  }
  // front end: grille, headlights, bumper, fender flares
  trimG.push(rb(W - 0.5, 0.36, 0.06, 0, 0.88, front + 0.03, 0.02));
  for (const s of [1, -1]) {
    headG.push(rb(0.3, 0.16, 0.06, s * 0.72, 0.92, front + 0.035, 0.03));
    trimG.push(new THREE.TorusGeometry(archR + 0.02, 0.075, 6, 14, Math.PI * 0.82).rotateY(Math.PI / 2).rotateX(Math.PI * 0.09).translate(s * (W / 2 + 0.02), WHEEL_R, zF));
    trimG.push(new THREE.TorusGeometry(archR + 0.02, 0.075, 6, 14, Math.PI * 0.82).rotateY(Math.PI / 2).rotateX(Math.PI * 0.09).translate(s * (W / 2 + 0.02), WHEEL_R, zR));
    trimG.push(rb(0.14, 0.08, 0.16, s * 0.98, 1.38, (isSUV ? 1.05 : 1.02), 0.02)); // mirrors
  }
  trimG.push(rb(W + 0.06, 0.24, 0.26, 0, 0.6, front + 0.06, 0.06));
  // sills / rock sliders
  for (const s of [1, -1]) steelG.push(tube([s * 0.95, 0.52, zR + 0.62], [s * 0.95, 0.52, zF - 0.62], 0.04));
  // rear: tail lights, bumper, number plate area
  for (const s of [1, -1]) tailG.push(rb(0.12, 0.34, 0.06, s * 0.86, isSUV ? 1.0 : 0.98, -rear - 0.01, 0.02));
  if (spec.tubeBumper) {
    cageG.push(tube([-0.9, 0.62, -rear - 0.22], [0.9, 0.62, -rear - 0.22], 0.045));
    for (const s of [1, -1]) { cageG.push(tube([s * 0.9, 0.62, -rear - 0.22], [s * 0.9, 0.98, -rear + 0.05], 0.04)); cageG.push(tube([s * 0.55, 0.62, -rear - 0.22], [s * 0.55, 0.5, -rear + 0.25], 0.04)); }
    steelG.push(tube([0.3, 0.55, -rear + 0.3], [0.3, 0.52, -rear - 0.12], 0.05), tube([-0.3, 0.55, -rear + 0.3], [-0.3, 0.52, -rear - 0.12], 0.05));
  } else trimG.push(rb(W + 0.02, 0.2, 0.22, 0, 0.6, -rear - 0.05, 0.05));

  // pickup bed walls
  if (!isSUV) {
    const bt = 1.3;
    for (const s of [1, -1]) paintG.push(rb(0.07, bt - 0.98, -0.78 + rear, s * (W / 2 - 0.035), (bt + 0.98) / 2, (-0.78 - rear) / 2, 0.02));
    paintG.push(rb(W, bt - 0.98, 0.07, 0, (bt + 0.98) / 2, -rear + 0.035, 0.02));
    trimG.push(bx(W - 0.16, 0.02, -0.82 + rear, 0, 0.99, (-0.78 - rear) / 2));
  }
  // red truck: roll cage, light bar, race gear in the bed
  if (spec.cage) {
    const hz = -0.88, top = 1.98;
    for (const s of [1, -1]) {
      cageG.push(tube([s * 0.82, 1.0, hz], [s * 0.82, top - 0.08, hz], 0.04));
      cageG.push(tube([s * 0.82, top - 0.08, hz], [s * 0.72, 1.32, -rear + 0.1], 0.04));
      cageG.push(tube([s * 0.82, top - 0.08, hz], [s * 0.8, top - 0.08, 0.45], 0.04));
      cageG.push(tube([s * 0.8, top - 0.08, 0.45], [s * 0.86, 1.15, 1.08], 0.04));
    }
    cageG.push(tube([0.82, top - 0.08, hz], [-0.82, top - 0.08, hz], 0.04));
    cageG.push(tube([0.82, 1.2, hz], [-0.82, top - 0.08, hz], 0.035));
    cageG.push(tube([0.72, 1.32, -rear + 0.1], [-0.72, 1.32, -rear + 0.1], 0.04));
    cageG.push(tube([0.8, top - 0.08, 0.2], [-0.8, top - 0.08, 0.2], 0.035));
    trimG.push(rb(1.5, 0.08, 0.12, 0, top + 0.02, 0.2, 0.02));
    for (let k = 0; k < 4; k++) {
      const x = -0.55 + k * 0.37;
      const c = new THREE.CylinderGeometry(0.14, 0.12, 0.16, 14); c.rotateX(Math.PI / 2); c.translate(x, top + 0.2, 0.2);
      trimG.push(c);
      const lens = new THREE.CircleGeometry(0.12, 14); lens.translate(x, top + 0.2, 0.285); headG.push(lens);
    }
    steelG.push(rb(0.9, 0.42, 0.6, 0.2, 1.2, -1.55, 0.05));
    trimG.push(new THREE.CylinderGeometry(0.2, 0.2, 0.7, 12).rotateZ(Math.PI / 2).translate(-0.4, 1.2, -2.05));
  }
  // blue truck: sport bar, two lamps, spare tyre in the bed
  if (spec.rollbar) {
    for (const s of [1, -1]) { cageG.push(tube([s * 0.88, 1.28, -0.95], [s * 0.7, 1.84, -0.95], 0.045)); cageG.push(tube([s * 0.82, 1.6, -0.95], [s * 0.85, 1.3, -1.9], 0.04)); }
    cageG.push(tube([0.7, 1.84, -0.95], [-0.7, 1.84, -0.95], 0.045));
    for (const s of [1, -1]) { trimG.push(rb(0.16, 0.14, 0.12, s * 0.45, 1.95, -0.95, 0.02)); headG.push(new THREE.PlaneGeometry(0.12, 0.1).translate(s * 0.45, 1.95, -0.885)); }
  }
  // SUV roof racks
  if (spec.rack) {
    const rz0 = -rear + 0.25, rz1 = 0.35, ry = 2.0;
    for (const s of [1, -1]) { trimG.push(tube([s * 0.82, ry, rz0], [s * 0.82, ry, rz1], 0.03)); trimG.push(tube([s * 0.82, ry, rz1], [s * 0.82, 1.88, rz1 + 0.1], 0.03)); trimG.push(tube([s * 0.82, ry, rz0], [s * 0.82, 1.88, rz0 - 0.05], 0.03)); }
    for (let k = 0; k <= 5; k++) { const z = rz0 + (rz1 - rz0) * k / 5; trimG.push(tube([0.82, ry, z], [-0.82, ry, z], 0.025)); }
    const jerry = new THREE.MeshStandardMaterial({ color: spec.rack === 'tent' ? 0x2f3b26 : 0x3b4a2a, roughness: 0.6 });
    const red = new THREE.MeshStandardMaterial({ color: 0xa31414, roughness: 0.6 });
    const load = [];
    if (spec.rack === 'expedition') {
      load.push([rb(0.7, 0.3, 0.55, 0.35, ry + 0.17, -1.6, 0.04), mTrim]);
      load.push([rb(0.65, 0.26, 0.5, -0.35, ry + 0.15, -1.65, 0.04), jerry]);
      load.push([rb(0.75, 0.28, 0.45, -0.3, ry + 0.16, -0.85, 0.04), mTrim]);
      load.push([rb(0.18, 0.38, 0.32, 0.55, ry + 0.2, -0.75, 0.03), jerry]);
      load.push([rb(0.18, 0.38, 0.32, 0.33, ry + 0.2, -0.75, 0.03), red]);
      const wg = wheelGeos();
      const t = new THREE.Mesh(wg.tyre, new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 }));
      t.rotation.z = Math.PI / 2; t.position.set(0.15, ry + 0.2, -0.05); t.scale.setScalar(0.92); body.add(t);
    } else {
      load.push([rb(1.4, 0.24, 0.5, 0, ry + 0.14, 0.05, 0.08), new THREE.MeshStandardMaterial({ color: 0x3c3e40, roughness: 0.9 })]);
      for (let k = 0; k < 3; k++) load.push([rb(0.18, 0.38, 0.32, -0.45 + k * 0.22, ry + 0.2, -1.6, 0.03), jerry]);
      load.push([rb(0.6, 0.3, 0.5, 0.4, ry + 0.16, -1.55, 0.04), mTrim]);
      load.push([rb(0.6, 0.26, 0.45, 0.35, ry + 0.14, -0.85, 0.04), mSteel]);
    }
    for (const [g, m] of load) { const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; body.add(mesh); }
    // rear ladder
    for (const s of [1, -1]) trimG.push(tube([s * 0.28, 1.15, -rear - 0.06], [s * 0.28, 1.95, -rear - 0.02], 0.02));
  }
  if (spec.bullbar) {
    for (const s of [1, -1]) { steelG.push(tube([s * 0.9, 0.55, front + 0.2], [s * 0.85, 1.12, front + 0.15], 0.045)); steelG.push(tube([s * 0.3, 0.55, front + 0.26], [s * 0.3, 1.05, front + 0.2], 0.04)); }
    steelG.push(tube([0.9, 1.0, front + 0.18], [-0.9, 1.0, front + 0.18], 0.045));
    steelG.push(tube([0.9, 0.7, front + 0.24], [-0.9, 0.7, front + 0.24], 0.045));
  }
  if (spec.snorkel) {
    trimG.push(tube([-0.99, 0.95, 1.05], [-0.99, 1.7, 0.72], 0.055));
    trimG.push(rb(0.16, 0.16, 0.2, -0.99, 1.78, 0.72, 0.05));
  }
  if (spec.bedLoad === 'spare') {
    const wg = wheelGeos();
    const t = new THREE.Mesh(wg.tyre, new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 }));
    t.rotation.set(0.35, 0, Math.PI / 2); t.position.set(0.1, 1.22, -1.55); body.add(t);
    const r = new THREE.Mesh(wg.rim, new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.6, roughness: 0.4 }));
    r.rotation.copy(t.rotation); r.position.copy(t.position); body.add(r);
  }
  if (spec.mudflaps) for (const s of [1, -1]) trimG.push(bx(0.36, 0.34, 0.02, s * 0.8, 0.42, -rear + 0.35));

  // detail: grille slats, headlight reflectors, fog lamps, tow hooks, wipers, side markers, antenna, exhaust tips
  const chromeG = [], amberG = [], hookG = [];
  for (let k = 0; k < 5; k++) chromeG.push(rb(W - 0.62, 0.025, 0.03, 0, 0.75 + k * 0.065, front + 0.065, 0.01));
  for (const sx of [1, -1]) {
    const refl = new THREE.CylinderGeometry(0.07, 0.07, 0.02, 16); refl.rotateX(Math.PI / 2);
    chromeG.push(refl.clone().translate(sx * 0.65, 0.92, front + 0.068), refl.clone().translate(sx * 0.79, 0.92, front + 0.068));
    const fog = new THREE.CylinderGeometry(0.075, 0.075, 0.06, 14); fog.rotateX(Math.PI / 2);
    trimG.push(fog.translate(sx * 0.62, 0.62, front + 0.2));
    headG.push(new THREE.CircleGeometry(0.06, 14).translate(sx * 0.62, 0.62, front + 0.232));
    hookG.push(new THREE.TorusGeometry(0.05, 0.016, 5, 10).rotateY(Math.PI / 2).translate(sx * 0.42, 0.5, front + 0.2));
    hookG.push(new THREE.TorusGeometry(0.05, 0.016, 5, 10).rotateY(Math.PI / 2).translate(sx * 0.5, 0.48, -rear - 0.16));
    amberG.push(rb(0.02, 0.05, 0.12, sx * (W / 2 + 0.008), 0.95, front - 0.25, 0.01));
    trimG.push(rb(0.018, 0.018, 0.55, sx * 0.4, cab[1][1] + 0.04, cab[1][0] - 0.06, 0.005));
    trimG.push(rb(0.04, 0.012, 0.36, sx * (W / 2 + 0.004), 0.98, (isSUV ? -0.75 : -0.1), 0.004));
    trimG.push(rb(0.04, 0.012, 0.3, sx * (W / 2 + 0.004), 0.98, 0.95, 0.004));
  }
  steelG.push(tube([-0.98, 1.1, 0.95], [-0.98, 2.3, 0.9], 0.005, 4));
  const tip = new THREE.CylinderGeometry(0.055, 0.05, 0.16, 12); tip.rotateX(Math.PI / 2);
  chromeG.push(tip.clone().translate(-0.55, 0.52, -rear - 0.05));
  {
    const plate = new THREE.PlaneGeometry(0.52, 0.12); plate.translate(0, 0.6, front + 0.2);
    const pm = new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ map: canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#7a1f3d'; g.fillRect(0, 0, 50, h); g.fillStyle = '#111'; g.font = '900 44px "Archivo Black", Impact, sans-serif'; g.textAlign = 'center'; g.fillText(spec.number, 150, 48); }), roughness: 0.5 }));
    body.add(pm);
  }
  const addMerged = (arr, mat, cast = true) => {
    if (!arr.length) return null;
    const g = mergeGeometries(arr.map(g => { const n = g.index ? g.toNonIndexed() : g; if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); if (!n.attributes.normal) n.computeVertexNormals(); return n; }), false);
    const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; body.add(m); return m;
  };
  addMerged(paintG, mPaint); addMerged(trimG, mTrim); addMerged(steelG, mSteel); addMerged(glassG, mGlass, false);
  addMerged(tailG, mTail, false); addMerged(headG, mHead, false); addMerged(cageG, mCage);
  addMerged(chromeG, mChrome, false); addMerged(amberG, mAmber, false); addMerged(hookG, mRedHook, false);

  // livery decals on both sides, tailgate decal
  for (const side of [1, -1]) {
    const g = new THREE.PlaneGeometry(front + rear, yTop - yBot - 0.02);
    g.rotateY(side * Math.PI / 2);
    g.translate(side * (W / 2 + 0.006), (yTop + yBot) / 2, (front - rear) / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: liveryTex(spec, side, geo), transparent: true, roughness: 0.45, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -1 }));
    body.add(m);
  }
  {
    const g = new THREE.PlaneGeometry(1.3, 0.4); g.rotateY(Math.PI); g.translate(0, isSUV ? 1.35 : 1.02, -rear - 0.012);
    body.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tailTex(spec), transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -1 })));
  }

  // whip flag at the rear left corner
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.75, side: THREE.DoubleSide });
  const flagU = { uT: shared.uTime, uSpd: { value: 0 } };
  flagMat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = flagU.uT; sh.uniforms.uSpd = flagU.uSpd;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; uniform float uSpd;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float k = clamp(-position.z / 0.6, 0.0, 1.0);
        float f = 6.0 + uSpd*0.25;
        transformed.x += sin(uT*f - position.z*9.0) * 0.09 * k * (0.4 + min(uSpd,40.0)/40.0);
        transformed.y -= k * k * 0.12 * (1.0 - min(uSpd,30.0)/30.0);`);
  };
  const fx = 0.86, fz = isSUV ? -rear + 0.2 : -rear + 0.12, fy = isSUV ? 1.9 : 1.3;
  const poleH = isSUV ? 2.0 : 2.5;
  const pole = new THREE.Mesh(tube([fx, fy, fz], [fx, fy + poleH, fz - 0.25], 0.008, 5), mSteel); body.add(pole);
  const fg = new THREE.PlaneGeometry(0.62, 0.42, 8, 3); fg.rotateY(Math.PI / 2); fg.translate(fx, fy + poleH - 0.22, fz - 0.25 - 0.31);
  const flag = new THREE.Mesh(fg, flagMat); flag.castShadow = true; body.add(flag);

  // wheels: pivot (steer) -> spin
  const wg = wheelGeos();
  const mTyre = new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 0.92 });
  const mRim = new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.4, metalness: 0.7 });
  const wheels = [];
  const trackHalf = 0.86;
  for (const [x, z] of [[trackHalf, zF], [-trackHalf, zF], [trackHalf, zR], [-trackHalf, zR]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0, z);
    const spin = new THREE.Group(); pivot.add(spin);
    const t = new THREE.Mesh(wg.tyre, mTyre); t.castShadow = true;
    const r = new THREE.Mesh(wg.rim, mRim);
    if (x < 0) { t.rotation.y = Math.PI; r.rotation.y = Math.PI; }
    spin.add(t, r); root.add(pivot);
    wheels.push({ pivot, spin, x, z, front: z > 0 });
  }

  // cockpit (shown only in the in-car view)
  const cockpit = new THREE.Group(); cockpit.visible = false; body.add(cockpit);
  const interior = new THREE.Group(); body.add(interior);
  cockpit.add(new THREE.Mesh(rb(1.7, 0.06, 0.3, 0, 1.23, 1.02, 0.03), mInterior));
  const mSeat = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.8 });
  const mSuit = new THREE.MeshStandardMaterial({ color: spec.id === 'oryx' ? 0x1f3f8a : 0xe9e9e9, roughness: 0.8 });
  const mHelmet = new THREE.MeshPhysicalMaterial({ color: spec.paint, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 });
  const mVisor = new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.05, metalness: 0.6 });
  // seats, dash and both crew members are merged per material to keep draw calls low;
  // the driver is a separate small group so the in-car view can hide them
  const seatG = [rb(1.76, 0.22, 0.5, 0, 1.12, 0.92, 0.06)], seatG2 = [];
  const personGeo = (sx) => {
    const suit = [rb(0.42, 0.5, 0.26, sx, 1.24, -0.06, 0.1)];
    for (const ax of [1, -1]) suit.push(tube([sx + ax * 0.2, 1.42, -0.05], [sx + ax * 0.16, 1.22, 0.42], 0.05, 6));
    const hel = new THREE.SphereGeometry(0.15, 12, 8).translate(sx, 1.62, -0.02);
    const vis = new THREE.SphereGeometry(0.152, 12, 5, -0.9, 1.8, 1.1, 0.75).translate(sx, 1.62, -0.02);
    return { suit, hel, vis };
  };
  for (const sx of [0.42, -0.42]) { seatG2.push(rb(0.5, 0.12, 0.5, sx, 0.9, 0.05, 0.04), rb(0.5, 0.75, 0.12, sx, 1.25, -0.22, 0.05).rotateX(-0.12)); }
  const merge = (arr) => mergeGeometries(arr.map(g => { const n = g.index ? g.toNonIndexed() : g; if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return n; }));
  interior.add(new THREE.Mesh(merge(seatG), mInterior), new THREE.Mesh(merge(seatG2), mSeat));
  const co = personGeo(-0.42), dr = personGeo(0.42);
  interior.add(new THREE.Mesh(merge(co.suit), mSuit), new THREE.Mesh(co.hel, mHelmet), new THREE.Mesh(co.vis, mVisor));
  const driver = new THREE.Group(); driver.add(new THREE.Mesh(merge(dr.suit), mSuit), new THREE.Mesh(dr.hel, mHelmet), new THREE.Mesh(dr.vis, mVisor));
  interior.add(driver);
  const crew = [driver];
  const liner = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.4).rotateX(Math.PI / 2).translate(0, cab[3][1] - 0.06, -0.15), mInterior); cockpit.add(liner);
  for (const s of [1, -1]) {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.5).rotateY(-s * Math.PI / 2).translate(s * 0.89, 0.95, 0.15), mInterior); cockpit.add(door);
    const a = new THREE.Mesh(tube([s * 0.86, 1.14, cab[1][0] - 0.1], [s * 0.8, cab[2][1] - 0.05, cab[2][0] - 0.02], 0.05, 6), mInterior); cockpit.add(a);
  }
  const back = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9).translate(0, 1.4, isSUV ? -1.3 : -0.7), mInterior); cockpit.add(back);
  if (spec.cage || spec.rollbar) {
    for (const s of [1, -1]) cockpit.add(new THREE.Mesh(tube([s * 0.8, 1.05, 0.95], [s * 0.78, 1.74, 0.42], 0.03), mCage));
  }
  const mirror = new THREE.Mesh(rb(0.2, 0.06, 0.03, 0, cab[2][1] - 0.13, cab[2][0] - 0.1, 0.02), mInterior); cockpit.add(mirror);
  const gaugeCanvas = document.createElement('canvas'); gaugeCanvas.width = 256; gaugeCanvas.height = 128;
  const gaugeTex = new THREE.CanvasTexture(gaugeCanvas); gaugeTex.colorSpace = THREE.SRGBColorSpace;
  const gauge = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.21).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: gaugeTex, toneMapped: false }));
  gauge.position.set(0.04, 1.33, 0.78); gauge.rotation.set(-0.3, -0.35, 0, 'YXZ'); cockpit.add(gauge);
  const wheelGrp = new THREE.Group(); wheelGrp.position.set(0.42, 1.2, 0.56); wheelGrp.rotation.x = -0.95; interior.add(wheelGrp);
  wheelGrp.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 8, 28), mInterior));
  for (const a of [0, 2.1, -2.1]) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.17, 0.02).translate(0, -0.085, 0), mInterior); sp.rotation.z = a; wheelGrp.add(sp); }
  const marker = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.03).translate(0, 0.19, 0), new THREE.MeshBasicMaterial({ color: 0xff5a1f })); wheelGrp.add(marker);

  if (opts.glb) {   // Blender-built body and wheels replace the code-built meshes; everything that moves or is hidden stays
    const keep = new Set([cockpit, interior, pole, flag]);
    for (const c of [...body.children]) if (!keep.has(c)) body.remove(c);
    body.add(opts.glb.body.clone());
    for (const w of wheels) { w.spin.clear(); const m = opts.glb.wheel.clone(); if (w.x < 0) m.rotation.y = Math.PI; w.spin.add(m); }
  }
  body.position.y = -WHEEL_R; // chassis origin sits at axle height
  for (const w of wheels) w.pivot.position.y = 0;
  return {
    root, body, wheels, cockpit, steeringWheel: wheelGrp, flagU, geo, driver: crew[0], paintMat: mPaint, glassMat: mGlass,
    gauge: { canvas: gaugeCanvas, ctx: gaugeCanvas.getContext('2d'), tex: gaugeTex, t: 0 },
    eye: new THREE.Vector3(0.42, 1.52 - WHEEL_R, 0.12),
    wheelbase: zF - zR, zF, zR, trackHalf,
  };
}

export function drawGauge(gauge, kmh, rpm, gear, boost) {
  const g = gauge.ctx, w = 256, h = 128;
  g.fillStyle = '#07090c'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#2b3138'; g.lineWidth = 10; g.beginPath(); g.arc(70, 72, 46, Math.PI * 0.75, Math.PI * 2.25); g.stroke();
  g.strokeStyle = rpm > 0.88 ? '#ff4b3a' : '#ffb21f'; g.beginPath(); g.arc(70, 72, 46, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * rpm)); g.stroke();
  g.fillStyle = '#e9edf2'; g.font = '700 30px sans-serif'; g.textAlign = 'center'; g.fillText(String(gear), 70, 84);
  g.font = '800 44px sans-serif'; g.textAlign = 'right'; g.fillText(String(Math.round(kmh)), 236, 70);
  g.font = '600 14px sans-serif'; g.fillStyle = '#9aa4ae'; g.fillText('KM/H', 236, 90);
  g.fillStyle = '#1a3b5a'; g.fillRect(140, 104, 96, 10); g.fillStyle = '#39b6ff'; g.fillRect(140, 104, 96 * boost, 10);
  gauge.tex.needsUpdate = true;
}
