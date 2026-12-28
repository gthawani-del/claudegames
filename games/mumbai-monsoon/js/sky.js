import * as THREE from '../vendor/three.module.js';
import { makeFbm } from './noise.js';

// A procedural equirectangular monsoon-sunset sky, turned into an environment map with
// PMREMGenerator so it lights the whole scene (IBL), not just a backdrop.

const SKY_SEED = 20261228 + 55001;

// Low, ahead and to the left of the camera (camera looks down -Z).
export const SUN_DIRECTION = new THREE.Vector3(-0.55, 0.22, -0.8).normalize();

function buildSkyCanvas(width, height) {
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
        r = 22 + (120 - 22) * horizonT;
        g = 26 + (90 - 26) * horizonT;
        b = 48 + (110 - 48) * horizonT;
      } else {
        r = 14;
        g = 13;
        b = 16;
      }

      const glow = Math.exp(-sunAngle * sunAngle * 10) * 1.4 + Math.exp(-sunAngle * sunAngle * 2.2) * 0.5;
      r += glow * 180;
      g += glow * 90;
      b += glow * 30;

      if (dirY > -0.05) {
        const cloud = cloudNoise(u, v * 0.6 + 0.1);
        const detail = detailNoise(u, v);
        let cloudDensity = Math.max(0, cloud - 0.42) * 2.2 * (0.6 + 0.4 * detail);
        cloudDensity = Math.min(1, cloudDensity);
        if (cloudDensity > 0.02) {
          // Clouds lit from below: warmer/brighter toward the horizon and the sun side.
          const underlight = THREE.MathUtils.clamp((0.5 - dirY) * 1.2, 0, 1);
          const sunBoost = Math.exp(-sunAngle * sunAngle * 3);
          const lit = THREE.MathUtils.clamp(underlight * (0.5 + 0.5 * sunBoost), 0, 1);
          const cr = 50 + (230 - 50) * lit;
          const cg = 45 + (150 - 45) * lit;
          const cb = 60 + (110 - 60) * lit;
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

let cached = null;

export function getSkyEnvironment(renderer) {
  if (cached) return cached;
  const tex = new THREE.CanvasTexture(buildSkyCanvas(1024, 512));
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromEquirectangular(tex);
  pmrem.dispose();

  cached = { background: tex, envMap: target.texture };
  return cached;
}
