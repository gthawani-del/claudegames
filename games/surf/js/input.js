// Keyboard, touch and gamepad, reduced to one steer value and one pump press.
self.Input = (() => {
  const TAP = 180; // ms: shorter than this is a pump, not a carve
  function create(pad) {
    const keys = new Set(),
      touches = new Map();
    let pumps = 0,
      padPump = false,
      padMenu = false;
    const I = { used: 'keys', on: false, onMenu: null, onPause: null };
    const LEFT = ['ArrowLeft', 'KeyA'],
      RIGHT = ['ArrowRight', 'KeyD'];
    addEventListener('keydown', (e) => {
      if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyP')) I.onPause?.();
      if (!I.on) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) pumps++;
      }
      if (LEFT.includes(e.code) || RIGHT.includes(e.code)) {
        e.preventDefault();
        keys.add(e.code);
      }
      I.used = 'keys';
    });
    addEventListener('keyup', (e) => keys.delete(e.code));
    addEventListener('blur', () => I.clear());
    pad.addEventListener('pointerdown', (e) => {
      if (!I.on) return;
      e.preventDefault();
      I.used = e.pointerType === 'mouse' ? 'keys' : 'touch';
      touches.set(e.pointerId, { x: e.clientX, t: performance.now() });
      try {
        pad.setPointerCapture(e.pointerId);
      } catch {} // a pointer that has already gone needs no capture
    });
    pad.addEventListener('pointermove', (e) => {
      const q = touches.get(e.pointerId);
      if (q) q.x = e.clientX;
    });
    const end = (e) => {
      const q = touches.get(e.pointerId);
      touches.delete(e.pointerId);
      if (q && e.type === 'pointerup' && performance.now() - q.t < TAP) pumps++;
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
    pad.addEventListener('contextmenu', (e) => e.preventDefault());

    // Once per frame: gamepads have no events for their sticks
    let stick = 0;
    I.poll = () => {
      stick = 0;
      const g = [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected);
      if (!g) return;
      const x = g.axes[0] || 0,
        a = !!g.buttons[0]?.pressed,
        m = !!g.buttons[9]?.pressed;
      if (Math.abs(x) > 0.15) stick = (x - Math.sign(x) * 0.15) / 0.85;
      if (!stick && g.buttons[14]?.pressed) stick = -1;
      if (!stick && g.buttons[15]?.pressed) stick = 1;
      if (a && !padPump) {
        if (I.on) pumps++;
        else I.onMenu?.();
      }
      if (m && !padMenu) I.onPause?.();
      if (stick || a) I.used = 'pad';
      padPump = a;
      padMenu = m;
    };
    I.steer = () => {
      let s = stick;
      if (LEFT.some((k) => keys.has(k))) s -= 1;
      if (RIGHT.some((k) => keys.has(k))) s += 1;
      const now = performance.now(),
        w = pad.clientWidth;
      for (const q of touches.values()) {
        // ease in, so a tap to pump hardly turns the board
        const k = Math.min(1, 0.25 + Math.max(0, now - q.t - 60) / 160);
        s += q.x < w / 2 ? -k : k;
      }
      return Math.max(-1, Math.min(1, s));
    };
    I.pump = () => (pumps > 0 ? (pumps--, true) : false);
    I.clear = () => {
      keys.clear();
      touches.clear();
      pumps = 0;
    };
    return I;
  }
  return { create };
})();
