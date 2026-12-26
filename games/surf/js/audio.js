// All sound is made here from filtered noise and a few plain tones.
self.Sound = (() => {
  let ctx = null,
    out,
    roar,
    low,
    hiss,
    rail,
    noise,
    muted = false;
  const S = {};
  const loop = (type, f, q) => {
    const s = ctx.createBufferSource(),
      b = ctx.createBiquadFilter(),
      g = ctx.createGain();
    s.buffer = noise;
    s.loop = true;
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    g.gain.value = 0;
    s.connect(b).connect(g).connect(out);
    s.start(0, f % 3);
    return { b, g };
  };
  // Browsers allow sound only after a tap or key press, so this runs from Start
  S.unlock = () => {
    const A = self.AudioContext || self.webkitAudioContext;
    if (!A) return;
    if (!ctx) {
      ctx = new A();
      out = ctx.createGain();
      out.gain.value = muted ? 0 : 0.8;
      const lim = ctx.createDynamicsCompressor();
      out.connect(lim).connect(ctx.destination);
      const n = ctx.sampleRate * 4,
        r = Wave.rng(9);
      noise = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = noise.getChannelData(0),
        fade = 4000;
      for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
      for (let i = 0; i < fade; i++) d[n - fade + i] += (d[i] - d[n - fade + i]) * (i / fade); // soften the loop point
      roar = loop('lowpass', 260, 0.6);
      low = loop('lowpass', 75, 1.2);
      hiss = loop('bandpass', 4200, 0.5);
      rail = loop('bandpass', 1500, 1.1);
    }
    if (ctx.state !== 'running') ctx.resume();
  };
  S.mute = (m) => {
    muted = m;
    if (ctx) out.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.03);
  };
  S.update = (o) => {
    if (!ctx) return;
    const to = (p, v, k = 0.09) => p.setTargetAtTime(v, ctx.currentTime, k),
      l = o.level;
    to(roar.g.gain, l * (0.22 + 0.5 * o.near));
    to(roar.b.frequency, 220 + 420 * o.near + 14 * o.speed);
    to(low.g.gain, l * (0.25 + 0.75 * o.near));
    to(hiss.g.gain, l * (0.02 + 0.1 * o.near));
    to(rail.g.gain, l * (o.air ? 0 : 0.03 + 0.16 * o.carve) * Math.min(1, o.speed / 10), 0.04);
    to(rail.b.frequency, 900 + 70 * o.speed + 500 * o.carve, 0.04);
  };
  const burst = (f0, f1, g, len) => {
    const t = ctx.currentTime,
      s = ctx.createBufferSource(),
      b = ctx.createBiquadFilter(),
      a = ctx.createGain();
    s.buffer = noise;
    b.type = 'bandpass';
    b.Q.value = 0.7;
    b.frequency.setValueAtTime(f0, t);
    b.frequency.exponentialRampToValueAtTime(f1, t + len);
    a.gain.setValueAtTime(0.0001, t);
    a.gain.exponentialRampToValueAtTime(g, t + 0.02);
    a.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(b).connect(a).connect(out);
    s.start(t, f0 % 3, len + 0.05);
  };
  const tone = (f, at, g = 0.09) => {
    const t = ctx.currentTime + at,
      o = ctx.createOscillator(),
      a = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    a.gain.setValueAtTime(0.0001, t);
    a.gain.exponentialRampToValueAtTime(g, t + 0.012);
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(a).connect(out);
    o.start(t);
    o.stop(t + 0.35);
  };
  S.play = (e) => {
    if (!ctx) return;
    if (e.k === 'pump') burst(500, 1500, 0.3, 0.22);
    if (e.k === 'jump') burst(900, 3200, 0.35, 0.4);
    if (e.k === 'land') burst(1400, 260, 0.35 + 0.3 * Math.min(1, e.big), 0.5);
    if (e.k === 'wipe') burst(1800, 130, 1, 1.5);
    if (e.k === 'turn') [523, 659].forEach((f, i) => tone(f * (e.pts > 350 ? 1.26 : 1), i * 0.07));
    if (e.k === 'air') [523, 784, 1047].forEach((f, i) => tone(f, i * 0.07));
    if (e.k === 'win') [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.11, 0.11));
  };
  S.state = () => (ctx ? ctx.state : 'off');
  return S;
})();
