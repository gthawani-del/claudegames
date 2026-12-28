import * as THREE from '../vendor/three.module.js';
import { buildRoadTextures, buildWallTextures, buildHoodTextures } from './noise.js';
import { reflectionUniforms } from './reflections.js';

// Each toggle controls one channel, independently of the others:
//   noise         -> the colour/albedo map (road, walls)
//   normalMap     -> normal map (road, walls, canvas hood)
//   roughnessMap  -> puddle/wet-asphalt roughness map (road) + a flat 0.9 on tyres
//   hdriSky       -> the scene has a real light source at all (IBL from the sky)
//   softShadows   -> the sun casts shadows (needs a lit material to show them)
//   rayTracing    -> puddles (same low-roughness mask as roughnessMap) mirror a live
//                    reflection render (see reflections.js), stronger at grazing angles
//   emissiveLights-> shop signs/lamps/tail lights (world.js) carry real PointLights; the
//                    road and walls need a lit material for those lights to touch them
// A material is only rebuilt from MeshBasicMaterial to MeshStandardMaterial (lit) once
// something can actually light it: a lighting-dependent channel (normalMap,
// roughnessMap, softShadows, rayTracing, emissiveLights) or the sky itself. Flat colours
// stay flat until then.

export const WALL_COLORS = [0xb8763f, 0xaa4a3d, 0x7d8a6b, 0xc9a24b, 0x5f6e80, 0xb5563e];
const FLAT_ROAD = 0x2b2b2e;
const FLAT_HOOD = 0x1a1a1a;
const FLAT_BODY = 0xf6c90e;
const FLAT_WHEEL = 0x171717;
const SEED = 20261228;

function isLit(flags) {
  return (
    flags.normalMap || flags.roughnessMap || flags.hdriSky || flags.softShadows || flags.rayTracing || flags.emissive
  );
}

const cache = {};
function flagsKey(flags) {
  return `${flags.noise ? 1 : 0}${flags.normalMap ? 1 : 0}${flags.roughnessMap ? 1 : 0}${flags.hdriSky ? 1 : 0}${flags.softShadows ? 1 : 0}${flags.rayTracing ? 1 : 0}${flags.emissive ? 1 : 0}`;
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
    if (flags.roughnessMap || flags.rayTracing) mat.roughnessMap = tex.roughness;
    if (flags.rayTracing) {
      // Puddle shape is a physical fact of this road, not the roughnessMap toggle's
      // business — the line above always binds the same texture as roughnessMap would,
      // so vRoughnessMapUv exists and the puddles are also genuinely smoother to the
      // PBR lighting itself, whether or not that other channel is switched on.
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.tReflection = reflectionUniforms.tReflection;
        shader.uniforms.reflectionMatrix = reflectionUniforms.reflectionMatrix;
        shader.uniforms.puddleMap = { value: tex.roughness };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;')
          .replace(
            '#include <project_vertex>',
            '#include <project_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            '#include <common>\nuniform sampler2D tReflection;\nuniform mat4 reflectionMatrix;\nuniform sampler2D puddleMap;\nvarying vec3 vWorldPos;',
          )
          .replace(
            '#include <dithering_fragment>',
            `
            vec4 reflClip = reflectionMatrix * vec4( vWorldPos, 1.0 );
            vec2 reflUv = reflClip.xy / reflClip.w * 0.5 + 0.5;
            vec3 reflColor = texture2D( tReflection, clamp( reflUv, 0.002, 0.998 ) ).rgb;
            float puddle = 1.0 - smoothstep( 0.04, 0.2, texture2D( puddleMap, vRoughnessMapUv ).g );
            vec3 viewDirW = normalize( vViewPosition );
            float fresnel = pow( 1.0 - clamp( dot( normalize( vNormal ), viewDirW ), 0.0, 1.0 ), 5.0 );
            float mirrorAmt = clamp( puddle * mix( 0.1, 0.95, fresnel ), 0.0, 0.95 );
            gl_FragColor.rgb = mix( gl_FragColor.rgb, reflColor, mirrorAmt );
            #include <dithering_fragment>
            `,
          );
      };
    }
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
