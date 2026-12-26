/* What the device can do: quality tier, and the governor that trades resolution for frame rate. */
(function () {
  'use strict';
  const DC = self.DC;

  DC.gpuName = function () {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return null;
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    const n = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return n;
  };
  DC.isSoft = (n) => /swiftshader|llvmpipe|software|basic render/i.test(n);
  DC.tier = (n) => (DC.isSoft(n) ? 'cpu' : matchMedia('(pointer: coarse)').matches ? 'phone' : 'high');

  /* Holds 30 fps on a CPU renderer and 60 (or the display's half rate) elsewhere. Call it once per frame with the frame time in ms. */
  DC.governor = function (view) {
    let hist = [];
    let wait = 0;
    return (raw) => {
      if (raw <= 0 || raw > 1000) return;
      hist.push(raw);
      if (hist.length > 45) hist.shift();
      if (!view.dynamicRes || ++wait < 45 || hist.length < 45) return;
      wait = 0;
      const f = hist.slice(-40).reduce((a, b) => a + b, 0) / 40;
      const cpu = view.quality === 'cpu';
      const hi = cpu ? 34.5 : 19.5;
      const lo = cpu ? 27 : 17.2;
      let s = view.scale;
      if (f > hi) s *= Math.max(0.8, Math.sqrt(hi / f) * 0.98);
      else if (f < lo) s *= 1.05;
      // the floor is a pixel count on the CPU tier, so a wide desktop window can still reach its frame rate
      const floor = cpu ? Math.min(view.q.min, Math.sqrt(60000 / (view.css[0] * view.css[1]))) : view.q.min;
      s = Math.min(view.q.max, Math.max(floor, s));
      if (Math.abs(s - view.scale) > 0.012) {
        view.scale = s;
        view.resize();
      }
    };
  };
})();
