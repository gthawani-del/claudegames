/* All sound is synthesised here: engine, wind, rain, and the prototype's note cues. */
(function () {
  'use strict';
  const DC = self.DC;
  const hz = (n) => {
    const m = /^([A-G])(#?)(\d)$/.exec(n);
    return 440 * 2 ** (({ C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]] + (m[2] ? 1 : 0)) / 12 + (m[3] - 4));
  };

  DC.Audio = class {
    constructor() {
      this.on = true;
    }

    /* call from a tap or key press */
    start() {
      if (!this.ac) {
        const AC = self.AudioContext || self.webkitAudioContext;
        if (!AC) return;
        const ac = (this.ac = new AC());
        const squash = ac.createDynamicsCompressor();
        this.out = ac.createGain();
        this.out.gain.value = this.on ? 0.7 : 0;
        this.out.connect(squash).connect(ac.destination);
        const buf = (this.noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate));
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const loop = (type, f, q) => {
          const s = ac.createBufferSource();
          s.buffer = buf;
          s.loop = true;
          const b = ac.createBiquadFilter();
          b.type = type;
          b.frequency.value = f;
          b.Q.value = q;
          const g = ac.createGain();
          g.gain.value = 0;
          s.connect(b).connect(g).connect(this.out);
          s.start();
          return { b, g };
        };
        this.wind = loop('bandpass', 500, 0.6);
        this.rain = loop('highpass', 3200, 0.3);
        const f = ac.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 420;
        this.eng = { f, g: ac.createGain(), o: [1, 1.505, 0.5].map((k) => ({ k, o: ac.createOscillator() })) };
        this.eng.g.gain.value = 0;
        this.eng.o.forEach(({ o }, i) => {
          o.type = i === 2 ? 'square' : 'sawtooth';
          o.connect(f);
          o.start();
        });
        f.connect(this.eng.g).connect(this.out);
      }
      this.wake();
    }

    wake() {
      if (this.ac && this.ac.state !== 'running') this.ac.resume().catch(() => {});
    }

    rest() {
      if (this.ac) this.ac.suspend().catch(() => {});
    }

    set(on) {
      this.on = on;
      if (this.ac) this.out.gain.setTargetAtTime(on ? 0.7 : 0, this.ac.currentTime, 0.03);
    }

    /* once per frame: speed in m/s, boost and rain as booleans */
    ride(speed, boost, rain) {
      if (!this.ac) return;
      const t = this.ac.currentTime;
      const k = Math.min(1.5, speed / 42);
      // three gears, so the pitch climbs, drops and climbs again
      const gear = k < 0.35 ? k / 0.35 : k < 0.7 ? 0.45 + (k - 0.35) * 1.4 : 0.6 + (k - 0.7) * 0.9;
      const f = 48 + 62 * gear + (boost ? 14 : 0);
      this.eng.o.forEach(({ k: m, o }) => o.frequency.setTargetAtTime(f * m, t, 0.05));
      this.eng.f.frequency.setTargetAtTime(300 + 700 * k, t, 0.08);
      this.eng.g.gain.setTargetAtTime(0.05 + 0.05 * k, t, 0.08);
      this.wind.b.frequency.setTargetAtTime(350 + 700 * k, t, 0.1);
      this.wind.g.gain.setTargetAtTime(0.16 * k * k, t, 0.1);
      this.rain.g.gain.setTargetAtTime(rain ? 0.035 : 0, t, 0.3);
    }

    tone(freq, at, len, vol = 0.2, type = 'triangle', to) {
      const { ac } = this;
      const t = ac.currentTime + at;
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + len);
      o.connect(g).connect(this.out);
      o.start(t);
      o.stop(t + len + 0.02);
    }

    hiss(freq, len, vol, type = 'lowpass', to) {
      const { ac } = this;
      const t = ac.currentTime;
      const s = ac.createBufferSource();
      const b = ac.createBiquadFilter();
      const g = ac.createGain();
      s.buffer = this.noise;
      b.type = type;
      b.frequency.setValueAtTime(freq, t);
      if (to) b.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + len);
      s.connect(b).connect(g).connect(this.out);
      s.start(t, Math.random());
      s.stop(t + len);
    }

    play(name) {
      if (!this.ac || !this.on) return;
      const chord = (l, len, vol, type) => l.forEach((n) => this.tone(hz(n), 0, len, vol, type));
      const run = (l, gap, len, vol) => l.forEach((n, i) => this.tone(hz(n), i * gap, len, vol));
      ({
        boost: () => run(['C5', 'E5', 'G5'], 0.07, 0.28, 0.2),
        throw: () => (this.tone(hz('G4'), 0, 0.16, 0.16), this.hiss(900, 0.22, 0.2, 'bandpass', 2600)),
        whoosh: () => this.hiss(700, 0.2, 0.28, 'bandpass', 2200),
        rocket: () => this.hiss(600, 0.7, 0.4, 'bandpass', 3800),
        hit: () => (chord(['A2', 'C3'], 0.22, 0.26, 'square'), this.hiss(1800, 0.12, 0.6)),
        blast: () => (this.tone(120, 0, 0.6, 0.5, 'sine', 32), this.hiss(2600, 0.7, 0.85, 'lowpass', 160)),
        crash: () => (chord(['D2', 'F2', 'A2'], 0.4, 0.2, 'sawtooth'), this.hiss(4200, 0.45, 0.7, 'lowpass', 300)),
        parcel: () => run(['C5', 'G5', 'C6'], 0.09, 0.32, 0.22),
        done: () => run(['C5', 'E5', 'G5', 'C6', 'G5', 'C6'], 0.1, 0.4, 0.22),
        horn: () => (this.tone(415, 0, 0.16, 0.07, 'square'), this.tone(523, 0, 0.16, 0.06, 'square'), this.tone(415, 0.2, 0.2, 0.07, 'square')),
        'horn-bus': () => (this.tone(196, 0, 0.45, 0.11, 'sawtooth'), this.tone(247, 0, 0.45, 0.09, 'sawtooth')),
        snatch: () => run(['G4', 'D4', 'G3'], 0.08, 0.26, 0.24),
        drop: () => (this.tone(150, 0, 0.18, 0.4, 'sine', 70), this.tone(130, 0.2, 0.14, 0.25, 'sine', 65)),
        cloth: () => this.hiss(500, 0.4, 0.6, 'bandpass', 2400),
        flash: () => (this.hiss(6000, 0.07, 0.4, 'highpass'), this.tone(1800, 0.03, 0.05, 0.08, 'square')),
        ping: () => (this.tone(1568, 0, 0.14, 0.14), this.tone(1568, 0.16, 0.18, 0.12)),
        warn: () => (this.tone(880, 0, 0.1, 0.2, 'square'), this.tone(880, 0.16, 0.1, 0.2, 'square')),
        lose: () => run(['E4', 'D#4', 'D4', 'C#4'], 0.2, 0.4, 0.2),
        tap: () => this.tone(660, 0, 0.06, 0.08),
        // a chappal on a helmet: a slap, a hollow knock and a ring
        thwack: () => (this.hiss(5200, 0.09, 1.1, 'highpass'), this.tone(210, 0, 0.16, 0.5, 'square', 90), this.tone(1320, 0.02, 0.32, 0.09, 'sine', 1180)),
        // thrown off: a slide whistle down, then the scooter on the road
        fall: () => (this.tone(1400, 0, 0.5, 0.13, 'sine', 260), this.hiss(3600, 0.6, 0.6, 'lowpass', 240), this.tone(90, 0.42, 0.2, 0.45, 'sine', 50)),
        boing: () => (this.tone(180, 0, 0.26, 0.22, 'sine', 620), this.tone(360, 0.05, 0.2, 0.08, 'triangle', 980)),
        spit: () => (this.hiss(1400, 0.16, 0.5, 'bandpass', 380), this.tone(240, 0, 0.08, 0.15, 'square', 140)),
        splat: () => (this.hiss(900, 0.5, 1.0, 'lowpass', 120), this.tone(160, 0, 0.22, 0.4, 'sine', 55), this.hiss(2600, 0.14, 0.5, 'bandpass', 600)),
      })[name]();
    }
  };
})();
