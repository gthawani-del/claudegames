// INPUT: keyboard, gamepad and on-screen touch controls, merged into one control state.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { steer: 0, gas: 0, brake: 0, boost: 0, drift: 0, active: false };
    this.kSteer = 0; this.autoGas = false;
    this.handlers = {};
    this.padPrev = [];
    addEventListener('keydown', e => {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const k = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) {
        if (k === 'KeyC') this.fire('camera');
        if (k === 'KeyR') this.fire('reset');
        if (k === 'Escape' || k === 'KeyP') this.fire('pause');
        if (k === 'KeyM') this.fire('music');
        if (k === 'Enter') this.fire('enter');
      }
      this.keys.add(k);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }
  on(name, fn) { this.handlers[name] = fn; }
  fire(name) { this.handlers[name]?.(); }

  bindTouch(root) {
    const pad = root.querySelector('#steerPad'), knob = root.querySelector('#steerKnob');
    let pid = null, x0 = 0;
    const W = () => Math.max(60, innerWidth * 0.11);
    pad.addEventListener('pointerdown', e => { pid = e.pointerId; x0 = e.clientX; pad.setPointerCapture(pid); this.touch.active = true; knob.style.left = (e.clientX - pad.getBoundingClientRect().left) + 'px'; knob.classList.add('on'); e.preventDefault(); });
    pad.addEventListener('pointermove', e => { if (e.pointerId !== pid) return; this.touch.steer = clamp((e.clientX - x0) / W(), -1, 1); knob.style.transform = `translate(calc(-50% + ${this.touch.steer * 40}px), -50%)`; });
    const end = e => { if (e.pointerId !== pid) return; pid = null; this.touch.steer = 0; knob.style.transform = 'translate(-50%, -50%)'; knob.classList.remove('on'); };
    pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
    for (const [id, key] of [['btnGas', 'gas'], ['btnBrake', 'brake'], ['btnBoost', 'boost'], ['btnDrift', 'drift']]) {
      const b = root.querySelector('#' + id); if (!b) continue;
      b.addEventListener('pointerdown', e => { this.touch[key] = 1; this.touch.active = true; b.classList.add('down'); b.setPointerCapture(e.pointerId); e.preventDefault(); });
      const up = () => { this.touch[key] = 0; b.classList.remove('down'); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    }
    root.querySelector('#btnCam')?.addEventListener('click', () => this.fire('camera'));
    root.querySelector('#btnPause')?.addEventListener('click', () => this.fire('pause'));
    root.querySelector('#btnReset')?.addEventListener('click', () => this.fire('reset'));
  }

  read(dt) {
    const k = this.keys;
    const left = k.has('ArrowLeft') || k.has('KeyA'), right = k.has('ArrowRight') || k.has('KeyD');
    const ks = (right ? 1 : 0) - (left ? 1 : 0);
    if (ks !== 0) this.kSteer = clamp(this.kSteer + ks * dt * (Math.sign(ks) !== Math.sign(this.kSteer) ? 8 : 4.5), -1, 1);
    else this.kSteer -= Math.sign(this.kSteer) * Math.min(Math.abs(this.kSteer), dt * 7);
    let throttle = (k.has('ArrowUp') || k.has('KeyW')) ? 1 : 0;
    let brake = (k.has('ArrowDown') || k.has('KeyS')) ? 1 : 0;
    let handbrake = k.has('Space') ? 1 : 0;
    let boost = (k.has('ShiftLeft') || k.has('ShiftRight') || k.has('KeyN')) ? 1 : 0;
    let steer = this.kSteer;
    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0; if (Math.abs(ax) > 0.12) steer = clamp(Math.sign(ax) * ((Math.abs(ax) - 0.12) / 0.88) ** 1.4, -1, 1);
      const b = i => p.buttons[i] ? p.buttons[i].value || (p.buttons[i].pressed ? 1 : 0) : 0;
      throttle = Math.max(throttle, b(7)); brake = Math.max(brake, b(6));
      boost = Math.max(boost, b(0)); handbrake = Math.max(handbrake, b(2), b(1));
      const edge = i => { const now = b(i) > 0.5, was = this.padPrev[i]; this.padPrev[i] = now; return now && !was; };
      if (edge(3)) this.fire('camera'); if (edge(9)) this.fire('pause'); if (edge(8)) this.fire('reset');
      break;
    }
    // touch
    const t = this.touch;
    if (t.active) {
      if (Math.abs(t.steer) > 0.02) steer = t.steer;
      throttle = Math.max(throttle, t.gas, this.autoGas && !t.brake ? 1 : 0);
      brake = Math.max(brake, t.brake); boost = Math.max(boost, t.boost); handbrake = Math.max(handbrake, t.drift);
    }
    return { throttle, brake, steer, handbrake, boost };
  }
}
