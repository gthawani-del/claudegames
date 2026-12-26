// Phase 5 (CPU Performance): cheaper clouds. The sky's cloud layer is 5 octaves of value noise per sky pixel;
// 2 octaves keep the same cloud shapes at the large scale and lose only the fine wisps.
import { register } from './index.js';
export default register({
  id: 'lite_sky', tech: 'P5', label: 'Two-octave clouds (CPU Performance)', defaults: { low: false, high: false },
  init(ctx) {
    const m = ctx.sky.material, src = m.fragmentShader;
    const out = src.replace('for(int i=0;i<5;i++)', 'for(int i=0;i<2;i++)');
    if (out !== src) { m.fragmentShader = out; m.needsUpdate = true; }
  },
});
