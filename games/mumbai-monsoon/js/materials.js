import * as THREE from '../vendor/three.module.js';
import { buildRoadTextures, buildWallTextures, buildHoodTextures } from './noise.js';

// Each toggle controls one channel, independently of the others:
//   noise         -> the colour/albedo map (road, walls)
//   normalMap     -> normal map (road, walls, canvas hood)
//   roughnessMap  -> puddle/wet-asphalt roughness map (road) + a flat 0.9 on tyres
//   hdriSky       -> the scene has a real light source at all (IBL from the sky)
//   softShadows   -> the sun casts shadows (needs a lit material to show them)
// A material is only rebuilt from MeshBasicMaterial to MeshStandardMaterial (lit) once
// something can actually light it: a lighting-dependent channel (normalMap,
// roughnessMap, softShadows) or the sky itself. Flat colours stay flat until then.

export const WALL_COLORS = [0xb8763f, 0xaa4a3d, 0x7d8a6b, 0xc9a24b, 0x5f6e80, 0xb5563e];
const FLAT_ROAD = 0x2b2b2e;
const FLAT_HOOD = 0x1a1a1a;
const FLAT_BODY = 0xf6c90e;
const FLAT_WHEEL = 0x171717;
const SEED = 20261228;

function isLit(flags) {
  return flags.normalMap || flags.roughnessMap || flags.hdriSky || flags.softShadows;
}

const cache = {};
function flagsKey(flags) {
  return `${flags.noise ? 1 : 0}${flags.normalMap ? 1 : 0}${flags.roughnessMap ? 1 : 0}${flags.hdriSky ? 1 : 0}${flags.softShadows ? 1 : 0}`;
}
function cacheKey(kind, flags, extra = '') {
  return `${kind}:${flagsKey(flags)}:${extra}`;
}

let roadTex = null;
function getRoadTex() {
  return roadTex || (roadTex = buildRoadTextures(SEED));
}

export function getRoadMaterial(flags) {
  const k = cacheKey('road', flags);
  if (cache[k]) return cache[k];
  const lit = isLit(flags);
  let mat;
  if (!flags.noise && !lit) {
    mat = new THREE.MeshBasicMaterial({ color: FLAT_ROAD });
  } else if (!lit) {
    mat = new THREE.MeshBasicMaterial({ map: getRoadTex().color });
  } else {
    const tex = getRoadTex();
    mat = new THREE.MeshStandardMaterial({
      color: flags.noise ? 0xffffff : FLAT_ROAD,
      map: flags.noise ? tex.color : null,
      roughness: 0.3,
      metalness: 0,
    });
    if (flags.normalMap) {
      mat.normalMap = tex.normal;
      mat.normalScale = new THREE.Vector2(1, 1);
    }
    if (flags.roughnessMap) mat.roughnessMap = tex.roughness;
  }
  cache[k] = mat;
  return mat;
}

const wallTexCache = {};
function getWallTex(colorIndex) {
  if (!wallTexCache[colorIndex]) {
    wallTexCache[colorIndex] = buildWallTextures(SEED + colorIndex * 101 + 1, WALL_COLORS[colorIndex]);
  }
  return wallTexCache[colorIndex];
}

export function getWallMaterial(colorIndex, flags) {
  const k = cacheKey('wall', flags, colorIndex);
  if (cache[k]) return cache[k];
  const lit = isLit(flags);
  let mat;
  if (!flags.noise && !lit) {
    mat = new THREE.MeshBasicMaterial({ color: WALL_COLORS[colorIndex] });
  } else if (!lit) {
    mat = new THREE.MeshBasicMaterial({ map: getWallTex(colorIndex).color });
  } else {
    const tex = getWallTex(colorIndex);
    mat = new THREE.MeshStandardMaterial({
      color: flags.noise ? 0xffffff : WALL_COLORS[colorIndex],
      map: flags.noise ? tex.color : null,
      roughness: 0.85,
      metalness: 0,
    });
    if (flags.normalMap) {
      mat.normalMap = tex.normal;
      mat.normalScale = new THREE.Vector2(0.8, 0.8);
    }
  }
  cache[k] = mat;
  return mat;
}

let hoodTex = null;
function getHoodTex() {
  return hoodTex || (hoodTex = buildHoodTextures(SEED + 9001));
}

export function getHoodMaterial(flags) {
  const k = cacheKey('hood', flags);
  if (cache[k]) return cache[k];
  const lit = isLit(flags);
  let mat;
  if (!lit) {
    mat = new THREE.MeshBasicMaterial({ color: FLAT_HOOD });
  } else {
    mat = new THREE.MeshStandardMaterial({ color: FLAT_HOOD, roughness: 0.9, metalness: 0 });
    if (flags.normalMap) mat.normalMap = getHoodTex().normal;
  }
  cache[k] = mat;
  return mat;
}

export function getWheelMaterial(flags) {
  const k = cacheKey('wheel', flags);
  if (cache[k]) return cache[k];
  const lit = isLit(flags);
  const mat = lit
    ? new THREE.MeshStandardMaterial({ color: FLAT_WHEEL, roughness: flags.roughnessMap ? 0.9 : 0.7, metalness: 0 })
    : new THREE.MeshBasicMaterial({ color: FLAT_WHEEL });
  cache[k] = mat;
  return mat;
}

export function getBodyMaterial(flags) {
  const k = cacheKey('body', flags);
  if (cache[k]) return cache[k];
  const lit = isLit(flags);
  const mat = lit
    ? new THREE.MeshStandardMaterial({ color: FLAT_BODY, roughness: 0.5, metalness: 0.05 })
    : new THREE.MeshBasicMaterial({ color: FLAT_BODY });
  cache[k] = mat;
  return mat;
}
