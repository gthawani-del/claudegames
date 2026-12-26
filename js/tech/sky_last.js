// Phase 5 optimisation: draw the sky after the opaque world instead of first.
// The sky shader (scattering + 5-octave cloud noise) used to run on every pixel of the screen and then get painted
// over; drawn last with the depth test it only shades pixels where sky is actually visible. Same image.
import { register } from './index.js';
export default register({
  id: 'sky_last', tech: 'P5', label: 'Sky drawn last (depth-tested)', defaults: { low: true, high: true },
  init(ctx) {
    const m = ctx.sky.material;
    m.depthTest = true; m.depthWrite = false; m.depthFunc = ctx.THREE.LessEqualDepth;
    ctx.sky.renderOrder = 1000;   // after every opaque object (all at renderOrder 0); the sea is transparent and drawn after opaques anyway
  },
});
