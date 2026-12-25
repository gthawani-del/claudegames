// All sound is synthesised: engine, wind, effects and a 150 BPM track that changes with each world.
self.Sound = (() => {
  let ac,
    out,
    mus,
    fx,
    eng = [],
    ef,
    eg,
    wg,
    wf,
    step = 0,
    next = 0,
    muf,
    on = true,
    cur = 0,
    noise,
    playing = false;
  const mid = (m) => 440 * 2 ** ((m - 69) / 12);
  const CH = [
      [38, 34, 41, 36],
      [38, 39, 38, 36],
      [35, 31, 38, 33],
      [41, 36, 38, 34],
      [33, 36, 31, 38],
      [38, 39, 36, 33],
      [38, 36, 34, 33],
      [38, 38, 34, 33],
      [38, 34, 31, 33],
    ],
    MAJ = [34, 41, 36, 39, 31];
  function init() {
    if (ac) return ac.resume();
    const A = self.AudioContext || self.webkitAudioContext;
    if (!A) return;
    ac = new A();
    out = ac.createGain();
    out.gain.value = on ? 0.8 : 0;
    const cp = ac.createDynamicsCompressor();
    out.connect(cp);
    cp.connect(ac.destination);
    muf = ac.createBiquadFilter();
    muf.type = 'lowpass';
    muf.frequency.value = 18000;
    mus = ac.createGain();
    mus.gain.value = 0.34;
    mus.connect(muf);
    muf.connect(out);
    fx = ac.createGain();
    fx.gain.value = 0.55;
    fx.connect(out);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noise.getChannelData(0);
    let s = 7;
    for (let i = 0; i < d.length; i++) {
      s = (s * 16807) % 2147483647;
      d[i] = s / 1073741823 - 1;
    }
    ef = ac.createBiquadFilter();
    ef.type = 'lowpass';
    ef.frequency.value = 900;
    eg = ac.createGain();
    eg.gain.value = 0;
    const ws = ac.createWaveShaper(),
      c = new Float32Array(256);
    for (let i = 0; i < 256; i++) c[i] = Math.tanh((i / 128 - 1) * 2.4);
    ws.curve = c;
    for (const [t, r, g] of [
      ['sawtooth', 1, 0.5],
      ['square', 0.5, 0.35],
      ['sawtooth', 2.01, 0.18],
    ]) {
      const o = ac.createOscillator(),
        q = ac.createGain();
      o.type = t;
      o.frequency.value = 60;
      q.gain.value = g;
      o.connect(q);
      q.connect(ws);
      o.start();
      eng.push([o, r]);
    }
    ws.connect(ef);
    ef.connect(eg);
    eg.connect(out);
    const n = ac.createBufferSource();
    n.buffer = noise;
    n.loop = true;
    wf = ac.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.value = 600;
    wg = ac.createGain();
    wg.gain.value = 0;
    n.connect(wf);
    wf.connect(wg);
    wg.connect(out);
    n.start();
    next = ac.currentTime + 0.1;
  }
  const env = (g, t, a, d, v) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  };
  function tone(dst, t, f, d, v, type = 'sawtooth', f1, cut) {
    const o = ac.createOscillator(),
      g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + d);
    env(g, t, 0.004, d, v);
    if (cut) {
      const q = ac.createBiquadFilter();
      q.type = 'lowpass';
      q.frequency.setValueAtTime(cut, t);
      q.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.2), t + d);
      o.connect(q);
      q.connect(g);
    } else o.connect(g);
    g.connect(dst);
    o.start(t);
    o.stop(t + d + 0.05);
  }
  function nz(dst, t, d, v, type, f, f1) {
    const n = ac.createBufferSource(),
      q = ac.createBiquadFilter(),
      g = ac.createGain();
    n.buffer = noise;
    q.type = type;
    q.frequency.setValueAtTime(f, t);
    if (f1) q.frequency.exponentialRampToValueAtTime(f1, t + d);
    env(g, t, 0.004, d, v);
    n.connect(q);
    q.connect(g);
    g.connect(dst);
    n.start(t, (step * 0.137) % 1.5);
    n.stop(t + d + 0.05);
  }
  function music() {
    if (!ac || !playing) return;
    while (next < ac.currentTime + 0.14) {
      const t = next,
        k = step % 16,
        bar = (step >> 4) % 4,
        r = CH[cur][bar],
        mj = MAJ.includes(r);
      const w = cur;
      if (k % 4 == 0) {
        tone(mus, t, 150, 0.24, 1, 'sine', 44);
      }
      if (k % 8 == 4) {
        nz(mus, t, 0.16, 0.5, 'highpass', 1400);
        tone(mus, t, 190, 0.12, 0.35, 'triangle', 120);
      }
      if (w != 4 && k % 2 == 0) nz(mus, t, 0.05, k % 4 == 2 ? 0.22 : 0.1, 'highpass', 7500);
      if (w == 6 && [0, 3, 6, 8, 11, 13, 14].includes(k)) {
        const lo = k == 0 || k == 11;
        tone(mus, t, lo ? 110 : 360, lo ? 0.22 : 0.09, lo ? 0.7 : 0.4, 'sine', lo ? 62 : 300);
      }
      tone(mus, t, mid(r + (k == 6 || k == 14 ? 12 : 0)), 0.1, 0.42, 'sawtooth', 0, 1500);
      const A = [0, mj ? 4 : 3, 7, 12, mj ? 16 : 15, 12, 7, 19];
      tone(
        mus,
        t,
        mid(r + 24 + A[k % 8]),
        w == 3 || w == 8 ? 0.26 : 0.14,
        0.11,
        w == 3 || w == 8 ? 'triangle' : w == 1 ? 'square' : 'sawtooth',
        0,
        w == 4 ? 900 : 3600,
      );
      if (k == 0)
        for (const i of [0, 7, 12, mj ? 16 : 15])
          tone(mus, t, mid(r + 12 + i), 1.5, 0.055, 'sawtooth', 0, 2200);
      next += 0.1;
      step++;
    }
  }
  setInterval(music, 40);
  return {
    init,
    world(w) {
      cur = w;
      if (muf) muf.frequency.setTargetAtTime(w == 4 ? 650 : 18000, ac.currentTime, 0.25);
    },
    play(v) {
      playing = v;
      if (v && ac) next = Math.max(next, ac.currentTime + 0.05);
    },
    engine(v, boost, board, air) {
      if (!ac) return;
      const t = ac.currentTime,
        g = (v % 19) / 19,
        rp = board ? 0 : 46 + v * 0.75 + g * 26 + (boost ? 16 : 0);
      for (const [o, r] of eng) o.frequency.setTargetAtTime(Math.max(20, rp * r), t, 0.05);
      ef.frequency.setTargetAtTime(500 + v * 22 + (boost ? 1400 : 0), t, 0.08);
      eg.gain.setTargetAtTime(board || v < 1 ? 0 : 0.13, t, 0.08);
      wf.frequency.setTargetAtTime(board ? (air ? 900 : 420) : 500 + v * 9, t, 0.1);
      wg.gain.setTargetAtTime(board ? (air ? 0.1 : 0.24) : Math.min(0.12, v * 0.0016), t, 0.15);
    },
    quiet() {
      if (ac) {
        eg.gain.setTargetAtTime(0, ac.currentTime, 0.1);
        wg.gain.setTargetAtTime(0, ac.currentTime, 0.1);
      }
    },
    coin(n) {
      if (ac) {
        tone(fx, ac.currentTime, 880 * 2 ** ((n % 6) / 12), 0.09, 0.22, 'triangle');
        tone(fx, ac.currentTime + 0.05, 1320 * 2 ** ((n % 6) / 12), 0.12, 0.2, 'triangle');
      }
    },
    hit() {
      if (ac) {
        nz(fx, ac.currentTime, 0.35, 1, 'lowpass', 1400, 120);
        tone(fx, ac.currentTime, 120, 0.3, 0.8, 'square', 36);
      }
    },
    scrape() {
      if (ac) {
        nz(fx, ac.currentTime, 0.28, 0.6, 'bandpass', 2600, 900);
        tone(fx, ac.currentTime, 210, 0.12, 0.25, 'square', 90);
      }
    },
    near() {
      if (ac) nz(fx, ac.currentTime, 0.25, 0.35, 'bandpass', 700, 2600);
    },
    jump() {
      if (ac) tone(fx, ac.currentTime, 180, 0.3, 0.3, 'triangle', 520);
    },
    land() {
      if (ac) nz(fx, ac.currentTime, 0.4, 0.7, 'lowpass', 900, 150);
    },
    boost() {
      if (ac) nz(fx, ac.currentTime, 0.5, 0.5, 'bandpass', 300, 3000);
    },
    ring() {
      if (ac) {
        const t = ac.currentTime;
        nz(fx, t, 1.1, 0.9, 'lowpass', 7000, 200);
        tone(fx, t, 90, 0.9, 0.9, 'sine', 34);
        for (const i of [0, 7, 12, 19]) tone(fx, t + 0.02, mid(74 + i), 0.9, 0.09, 'triangle');
      }
    },
    tick() {
      if (ac) tone(fx, ac.currentTime, 980, 0.07, 0.3, 'square');
    },
    win() {
      if (ac)
        [0, 4, 7, 12, 16, 19].forEach((n, i) =>
          tone(fx, ac.currentTime + i * 0.1, mid(62 + n), 0.7, 0.2, 'triangle'),
        );
    },
    toggle() {
      on = !on;
      if (out) out.gain.setTargetAtTime(on ? 0.8 : 0, ac.currentTime, 0.03);
      return on;
    },
    get on() {
      return on;
    },
    suspend() {
      ac && ac.suspend();
    },
    resume() {
      ac && ac.resume();
    },
  };
})();
