// AUDIO: everything is synthesised with WebAudio. Engine, sand hiss, wind, water, hits and an optional desert groove.
export class AudioSys {
  constructor() { this.ctx = null; this.on = true; this.musicOn = true; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.8 : 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(c.destination);
    // noise buffer
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    const noise = () => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.start(); return s; };
    // engine
    this.eFilt = c.createBiquadFilter(); this.eFilt.type = 'lowpass'; this.eFilt.Q.value = 3;
    this.eGain = c.createGain(); this.eGain.gain.value = 0;
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = c.createOscillator(); this.o2.type = 'square';
    this.o3 = c.createOscillator(); this.o3.type = 'sawtooth';
    const g2 = c.createGain(); g2.gain.value = 0.5; const g3 = c.createGain(); g3.gain.value = 0.35;
    this.o1.connect(this.eFilt); this.o2.connect(g2).connect(this.eFilt); this.o3.connect(g3).connect(this.eFilt);
    this.eFilt.connect(this.eGain).connect(this.master);
    this.o1.start(); this.o2.start(); this.o3.start();
    // rival engine (nearest AI)
    this.rFilt = c.createBiquadFilter(); this.rFilt.type = 'lowpass'; this.rFilt.frequency.value = 900;
    this.rGain = c.createGain(); this.rGain.gain.value = 0;
    this.r1 = c.createOscillator(); this.r1.type = 'sawtooth'; this.r1.connect(this.rFilt); this.rFilt.connect(this.rGain).connect(this.master); this.r1.start();
    // tyres in sand
    this.tFilt = c.createBiquadFilter(); this.tFilt.type = 'bandpass'; this.tFilt.frequency.value = 1100; this.tFilt.Q.value = 0.7;
    this.tGain = c.createGain(); this.tGain.gain.value = 0; noise().connect(this.tFilt).connect(this.tGain).connect(this.master);
    // wind
    this.wFilt = c.createBiquadFilter(); this.wFilt.type = 'lowpass'; this.wFilt.frequency.value = 500;
    this.wGain = c.createGain(); this.wGain.gain.value = 0.02; noise().connect(this.wFilt).connect(this.wGain).connect(this.master);
    // water wash
    this.sFilt = c.createBiquadFilter(); this.sFilt.type = 'highpass'; this.sFilt.frequency.value = 1400;
    this.sGain = c.createGain(); this.sGain.gain.value = 0; noise().connect(this.sFilt).connect(this.sGain).connect(this.master);
    // music bus
    this.mBus = c.createGain(); this.mBus.gain.value = this.musicOn ? 0.22 : 0; this.mBus.connect(this.master);
    this.nextBeat = c.currentTime + 0.1; this.beat = 0;
    this.mSeed = 7;
  }
  setOn(v) { this.on = v; if (this.master) this.master.gain.setTargetAtTime(v ? 0.8 : 0, this.ctx.currentTime, 0.05); }
  setMusic(v) { this.musicOn = v; if (this.mBus) this.mBus.gain.setTargetAtTime(v ? 0.22 : 0, this.ctx.currentTime, 0.1); }

  update(p, rival, dt) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, s = x => Math.max(0, Math.min(1, x));
    const base = 38 + p.rpm * 120 + p.gear * 4;
    this.o1.frequency.setTargetAtTime(base, t, 0.03); this.o2.frequency.setTargetAtTime(base * 0.5, t, 0.03); this.o3.frequency.setTargetAtTime(base * 1.007, t, 0.03);
    this.eFilt.frequency.setTargetAtTime(300 + p.throttle * 1700 + p.rpm * 1400, t, 0.05);
    this.eGain.gain.setTargetAtTime(0.11 + p.throttle * 0.11 + (p.boost ? 0.05 : 0), t, 0.05);
    const sp = p.speed;
    this.tGain.gain.setTargetAtTime(s(sp / 40) * 0.05 * p.grounded + s(p.slip / 10) * 0.18 * p.grounded, t, 0.06);
    this.tFilt.frequency.setTargetAtTime(p.soft ? 700 : 1300, t, 0.2);
    this.wGain.gain.setTargetAtTime(0.015 + s(sp / 50) ** 2 * 0.12, t, 0.1);
    this.wFilt.frequency.setTargetAtTime(400 + sp * 25, t, 0.1);
    this.sGain.gain.setTargetAtTime(p.water ? s(sp / 20) * 0.25 : 0, t, 0.05);
    if (rival) { this.r1.frequency.setTargetAtTime(36 + rival.rpm * 110, t, 0.05); this.rGain.gain.setTargetAtTime(0.09 * s(1 - rival.dist / 45), t, 0.1); }
    else this.rGain.gain.setTargetAtTime(0, t, 0.1);
    if (this.musicOn) this.scheduleMusic();
  }
  idle() { if (this.ctx) { const t = this.ctx.currentTime; this.eGain.gain.setTargetAtTime(0, t, 0.1); this.tGain.gain.setTargetAtTime(0, t, 0.1); this.sGain.gain.setTargetAtTime(0, t, 0.1); this.rGain.gain.setTargetAtTime(0, t, 0.1); if (this.musicOn) this.scheduleMusic(); } }

  burst(freq, q, dur, vol, type = 'bandpass') {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone(freq, dur, vol, type = 'sine', drop = 1, dest = null, when = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = (when || c.currentTime), o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t); if (drop !== 1) o.frequency.exponentialRampToValueAtTime(freq * drop, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest || this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  land(p) { this.tone(70, 0.35, 0.5 * p, 'sine', 0.5); this.burst(300, 0.8, 0.4, 0.35 * p, 'lowpass'); }
  hit(p) { this.burst(900, 1.5, 0.18, 0.4 * p); this.tone(140, 0.2, 0.3 * p, 'square', 0.6); }
  beep(hi) { this.tone(hi ? 880 : 440, hi ? 0.5 : 0.22, 0.25, 'square'); }
  whoosh() { this.burst(600, 0.6, 0.6, 0.25, 'lowpass'); }
  shift() { this.burst(2400, 2, 0.06, 0.06); }

  // A sparse maqsum-style groove: dum/tek drum hits, a drone and plucked notes in a hijaz-like scale.
  scheduleMusic() {
    const c = this.ctx, spb = 60 / 98 / 2;
    while (this.nextBeat < c.currentTime + 0.25) {
      const t = this.nextBeat, b = this.beat % 16;
      const dum = [0, 6, 8].includes(b), tek = [3, 4, 10, 12, 14].includes(b), ka = [2, 7, 11, 15].includes(b);
      if (dum) this.tone(90, 0.28, 0.7, 'sine', 0.55, this.mBus, t);
      if (tek) this.noiseHit(t, 3200, 0.07, 0.35);
      if (ka) this.noiseHit(t, 5200, 0.04, 0.15);
      if (b === 0 && this.beat % 64 === 0) this.tone(73.4, spb * 30, 0.18, 'triangle', 1, this.mBus, t);
      const scale = [293.7, 311.1, 370.0, 392.0, 440.0, 466.2, 523.3, 587.3];
      this.mSeed = (this.mSeed * 1103515245 + 12345) & 0x7fffffff;
      if ((b % 2 === 0) && (this.mSeed % 100) < 38) {
        const n = scale[(this.mSeed >> 8) % scale.length] * ((this.mSeed >> 4) % 5 === 0 ? 0.5 : 1);
        this.tone(n, 0.5, 0.18, 'triangle', 0.998, this.mBus, t);
        this.tone(n * 2, 0.18, 0.05, 'sawtooth', 1, this.mBus, t);
      }
      this.nextBeat += spb; this.beat++;
    }
  }
  noiseHit(t, f, dur, vol) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = 1.2;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl).connect(g).connect(this.mBus); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
}
