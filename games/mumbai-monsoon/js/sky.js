import * as THREE from '../vendor/three.module.js';
import { makeFbm } from './noise.js';

// A procedural equirectangular monsoon-sunset sky, turned into an environment map with
// PMREMGenerator so it lights the whole scene (IBL), not just a backdrop.

const SKY_SEED = 20261228 + 55001;

// Low, ahead and to the left of the camera (camera looks down -Z).
export const SUN_DIRECTION = new THREE.Vector3(-0.55, 0.22, -0.8).normalize();

// Two palettes share the same sun direction, cloud shapes and horizon-glow maths; only
// the colours and the glow/underlight strength differ. 'sunset' is the prompt-5 look;
// 'blueHour' is prompt 8's dim, deep-blue dusk, dark enough that emissive lights (shop
// signs, lamps, tail lights) read as the scene's own light sources instead of a sky glow.
const PALETTES = {
  sunset: {
    zenith: [14, 13, 16],
    horizon: [120, 90, 110],
    nearHorizon: [22, 26, 48],
    glowColor: [180, 90, 30],
    glowStrength: 1,
    cloudLit: [230, 150, 110],
    cloudDark: [50, 45, 60],
    cloudUnderlightStrength: 1,
  },
  blueHour: {
    zenith: [5, 7, 18],
    horizon: [20, 24, 46],
    nearHorizon: [10, 13, 28],
    glowColor: [90, 55, 40],
    glowStrength: 0.35,
    cloudLit: [70, 60, 70],
    cloudDark: [12, 13, 22],
    cloudUnderlightStrength: 0.4,
  },
};

function buildSkyCanvas(width, height, palette) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);

  const cloudNoise = makeFbm(SKY_SEED, [
    { grid: 4, weight: 0.5 },
    { grid: 8, weight: 0.3 },
    { grid: 16, weight: 0.2 },
  ]);
  const detailNoise = makeFbm(SKY_SEED + 777, [{ grid: 32, weight: 1 }]);

  for (let y = 0; y < height; y++) {
    const v = y / height;
    const theta = v * Math.PI; // 0 = straight up, PI = straight down
    const dirY = Math.cos(theta);
    const sinTheta = Math.sin(theta);
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const phi = u * Math.PI * 2 - Math.PI;
      const dirX = sinTheta * Math.sin(phi);
      const dirZ = -sinTheta * Math.cos(phi);

      const sunDot = THREE.MathUtils.clamp(
        dirX * SUN_DIRECTION.x + dirY * SUN_DIRECTION.y + dirZ * SUN_DIRECTION.z,
        -1,
        1,
      );
      const sunAngle = Math.acos(sunDot);

      let r, g, b;
      if (dirY > -0.05) {
        const horizonT = THREE.MathUtils.clamp(1 - Math.abs(dirY) * 2.2, 0, 1);
        r = palette.nearHorizon[0] + (palette.horizon[0] - palette.nearHorizon[0]) * horizonT;
        g = palette.nearHorizon[1] + (palette.horizon[1] - palette.nearHorizon[1]) * horizonT;
        b = palette.nearHorizon[2] + (palette.horizon[2] - palette.nearHorizon[2]) * horizonT;
      } else {
        [r, g, b] = palette.zenith;
      }

      const glow =
        (Math.exp(-sunAngle * sunAngle * 10) * 1.4 + Math.exp(-sunAngle * sunAngle * 2.2) * 0.5) *
        palette.glowStrength;
      r += glow * palette.glowColor[0];
      g += glow * palette.glowColor[1];
      b += glow * palette.glowColor[2];

      if (dirY > -0.05) {
        const cloud = cloudNoise(u, v * 0.6 + 0.1);
        const detail = detailNoise(u, v);
        let cloudDensity = Math.max(0, cloud - 0.42) * 2.2 * (0.6 + 0.4 * detail);
        cloudDensity = Math.min(1, cloudDensity);
        if (cloudDensity > 0.02) {
          // Clouds lit from below: warmer/brighter toward the horizon and the sun side.
          const underlight = THREE.MathUtils.clamp((0.5 - dirY) * 1.2, 0, 1) * palette.cloudUnderlightStrength;
          const sunBoost = Math.exp(-sunAngle * sunAngle * 3);
          const lit = THREE.MathUtils.clamp(underlight * (0.5 + 0.5 * sunBoost), 0, 1);
          const cr = palette.cloudDark[0] + (palette.cloudLit[0] - palette.cloudDark[0]) * lit;
          const cg = palette.cloudDark[1] + (palette.cloudLit[1] - palette.cloudDark[1]) * lit;
          const cb = palette.cloudDark[2] + (palette.cloudLit[2] - palette.cloudDark[2]) * lit;
          r = r * (1 - cloudDensity) + cr * cloudDensity;
          g = g * (1 - cloudDensity) + cg * cloudDensity;
          b = b * (1 - cloudDensity) + cb * cloudDensity;
        }
      }

      const idx = (y * width + x) * 4;
      img.data[idx] = Math.min(255, Math.max(0, Math.round(r)));
      img.data[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
      img.data[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

const cached = {};

export function getSkyEnvironment(renderer, variant = 'sunset') {
  if (cached[variant]) return cached[variant];
  const tex = new THREE.CanvasTexture(buildSkyCanvas(1024, 512, PALETTES[variant]));
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromEquirectangular(tex);
  pmrem.dispose();

  cached[variant] = { background: tex, envMap: target.texture };
  return cached[variant];
}
