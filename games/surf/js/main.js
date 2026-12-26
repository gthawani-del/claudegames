// Menu, HUD and the frame loop. The simulation always advances in whole 1/60 s steps.
(() => {
  const $ = (id) => document.getElementById(id),
    { DT, RUN } = Sim,
    { clamp, mix, ss } = Wave;
  const load = (k, d) => {
    try {
      return { ...d, ...JSON.parse(localStorage.getItem(k)) };
    } catch {
      return { ...d }; // storage blocked or damaged: play on with defaults
    }
  };
  const save = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {} // private mode: settings last until the tab closes
  };
  const set = load('surf.settings', { sens: 1, left: false, quality: 'auto', sound: true }),
    best = load('surf.best', { score: 0 });
  const canvas = $('view'),
    input = Input.create(canvas);
  let gfx;
  try {
    gfx = Render.create(canvas);
    if (!gfx) throw Error('no WebGL 2');
    gfx.setTier(set.quality === 'low' ? 'low' : 'high');
  } catch (e) {
    $('fail').hidden = false;
    $('menu').hidden = true;
    if (!/no WebGL/.test(e.message)) console.error(e);
    return;
  }

  let mode = 'menu', // menu, ride, pause, done
    sim,
    prev,
    acc = 0,
    last = 0,
    clock = 0,
    seed = 0,
    pops = [],
    shown = false;
  const dbg = { steps: 0, frames: 0, skipDraw: false, script: null }; // read by the tests

  // ---- quality: high for the first 2 seconds, then whatever the frame times say
  const probe = { t: 0, list: [], done: false },
    guard = { t: 0, n: 0 };
  function watch(ms) {
    if (set.quality !== 'auto' || ms > 1000) return;
    if (!probe.done) {
      probe.t += ms;
      if (probe.t > 150) probe.list.push(ms); // the first frames include shader warm-up
      if (probe.t < 2000) return;
      const a = probe.list.sort((x, y) => x - y),
        mid = a[a.length >> 1] || ms;
      probe.done = true;
      probe.ms = mid;
      if (mid > 20) gfx.setTier('low');
    } else if (gfx.tier() === 'high') {
      guard.t += ms;
      guard.n++;
      if (guard.t > 3000) {
        if (guard.t / guard.n > 26) gfx.setTier('low'); // it slowed down later, heat for example
        guard.t = guard.n = 0;
      }
    }
  }

  const snap = (s) => ({
    t: s.t,
    u: s.u,
    z: s.z,
    h: s.h,
    hop: s.hop,
    v: s.v,
    st: s.st,
    vy: s.vy,
    pump: s.pump,
    after: s.after,
    air: s.air,
    over: s.over,
    win: s.win,
  });
  const NUM = ['t', 'u', 'z', 'h', 'hop', 'v', 'st', 'vy', 'pump', 'after'];
  function start(n) {
    seed = n >>> 0;
    sim = Sim.create(seed);
    prev = snap(sim);
    acc = 0;
    shown = false;
    pops = [];
    $('pops').textContent = '';
    gfx.start(sim);
  }
  function step() {
    prev = snap(sim);
    let i;
    if (mode === 'menu') i = Sim.pilot(sim);
    else if (dbg.script) i = dbg.script(sim);
    else i = { steer: input.steer() * set.sens, pump: input.pump() };
    sim.step(i.steer, i.pump);
    dbg.steps++;
    if (mode === 'menu' && sim.over) start(seed + 1);
  }

  const show = (id) => {
    for (const k of ['menu', 'pause', 'done', 'settings']) $(k).hidden = k !== id;
    $('hud').hidden = mode === 'menu' || mode === 'done';
    // hand focus to the open panel, but only for people who are using keys or a gamepad
    if (id && input.used !== 'touch' && dbg.frames)
      $(id).querySelector('.main')?.focus({ preventScroll: true });
  };
  function ride(n) {
    Sound.unlock();
    input.clear();
    mode = 'ride';
    input.on = true;
    start(n);
    show(null);
    document.activeElement?.blur();
    hint();
  }
  function hint() {
    const touch = input.used === 'touch' || matchMedia('(pointer: coarse)').matches,
      text =
        input.used === 'pad'
          ? 'Stick to carve, A to pump'
          : touch
            ? 'Hold left or right to carve, tap to pump'
            : 'Left and right to carve, space to pump';
    $('hint').textContent = text;
    $('hint').classList.remove('gone');
    setTimeout(() => $('hint').classList.add('gone'), 4500);
  }
  function pause(on) {
    if (on && mode === 'ride' && !sim.over) {
      mode = 'pause';
      input.on = false;
      input.clear();
      show('pause');
    } else if (!on && mode === 'pause') {
      mode = 'ride';
      input.on = true;
      last = 0;
      show(null);
      Sound.unlock();
    }
  }
  function finish() {
    mode = 'done';
    input.on = false;
    const s = sim.score(),
      rec = s > best.score;
    if (rec) save('surf.best', Object.assign(best, { score: s }));
    $('why').textContent = sim.win ? 'Clean ride' : 'Wipe-out';
    $('how').textContent = sim.win
      ? 'You rode it to the end.'
      : sim.why + ' at ' + sim.t.toFixed(1) + ' s.';
    $('total').textContent = s.toLocaleString();
    $('rec').textContent = rec ? 'New best' : 'Best ' + best.score.toLocaleString();
    $('d1').textContent = Math.floor(sim.dist) + ' m';
    $('d2').textContent = sim.turns + ' for ' + sim.turnPts.toLocaleString();
    $('d3').textContent = sim.airs + ' for ' + sim.airPts.toLocaleString();
    show('done');
  }
  const fresh = () => (Date.now() % 1e9) >>> 0; // only picks a wave number; the wave itself is seeded

  // ---- HUD
  const txt = (id, v) => {
    const e = $(id);
    if (e.textContent !== v) e.textContent = v;
  };
  function pop(e) {
    const d = document.createElement('div');
    d.innerHTML = '<b></b><span></span>';
    d.firstChild.textContent = '+' + e.pts;
    d.lastChild.textContent = e.text;
    $('pops').append(d);
    while ($('pops').children.length > 3) $('pops').firstChild.remove();
    setTimeout(() => d.remove(), 1500);
  }
  function hud() {
    txt('score', sim.score().toLocaleString());
    txt('time', String(Math.ceil(sim.left())));
    $('time').classList.toggle('low', sim.left() < 10);
    const near = clamp(1 - (sim.gap() - 2) / 26);
    $('near').style.transform = `scaleX(${near.toFixed(3)})`;
    $('break').classList.toggle('hot', near > 0.7);
    $('wipe').hidden = !(sim.over && !sim.win);
    if (sim.over && !sim.win) txt('wipewhy', sim.why);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const ms = last ? now - last : 0;
    last = now;
    watch(ms);
    input.poll();
    const dt = Math.min(ms / 1000, 5 * DT); // under 12 fps the game slows down; it never skips a step
    clock += dt;
    dbg.frames++;
    let moved = 0;
    if (mode !== 'pause') {
      acc += dt;
      while (acc >= DT - 1e-7) {
        acc -= DT;
        step();
        moved++;
      }
    }
    const events = sim.events.splice(0);
    if (mode === 'ride') {
      for (const e of events) {
        Sound.play(e);
        if (e.pts) pop(e);
      }
      hud();
      if (sim.over && sim.after > (sim.win ? 0.9 : 1.7) && !shown) {
        shown = true;
        finish();
      }
    }
    const s = snap(sim),
      a = clamp(acc / DT);
    for (const k of NUM) s[k] = mix(prev[k], s[k], a);
    const near = clamp(1 - (sim.gap() - 2) / 26);
    Sound.update({
      level: mode === 'ride' ? 1 : mode === 'pause' ? 0 : 0.4,
      near,
      speed: s.v,
      carve: sim.over ? 0 : Math.abs(s.st),
      air: s.air,
    });
    if (dbg.skipDraw) return;
    gfx.resize();
    gfx.draw(s, mode === 'pause' ? 0 : dt, {
      menu: mode === 'menu',
      goofy: set.left,
      time: clock,
      events,
    });
  }

  // ---- settings
  function apply() {
    document.body.classList.toggle('left', set.left);
    $('sens').value = set.sens;
    $('sensv').textContent = Math.round(set.sens * 100) + '%';
    $('left').checked = set.left;
    $('sound').checked = set.sound;
    for (const r of document.querySelectorAll('[name=q]')) r.checked = r.value === set.quality;
    Sound.mute(!set.sound);
    save('surf.settings', set);
  }
  let from = 'menu';
  const openSet = (id) => {
    from = id;
    show('settings');
  };
  $('sens').oninput = (e) => {
    set.sens = +e.target.value;
    apply();
  };
  $('left').onchange = (e) => {
    set.left = e.target.checked;
    apply();
  };
  $('sound').onchange = (e) => {
    set.sound = e.target.checked;
    apply();
  };
  for (const r of document.querySelectorAll('[name=q]'))
    r.onchange = () => {
      set.quality = r.value;
      if (r.value === 'auto') {
        Object.assign(probe, { t: 0, list: [], done: false });
        gfx.setTier('high');
      } else gfx.setTier(r.value);
      apply();
    };

  const asked = new URLSearchParams(location.search).get('seed');
  const first = () => (asked !== null && /^\d+$/.test(asked) ? +asked : fresh());
  $('start').onclick = () => ride(first());
  $('again').onclick = () => ride(seed);
  $('fresh').onclick = () => ride(fresh());
  $('resume').onclick = () => pause(false);
  $('restart').onclick = () => ride(seed);
  $('pauseb').onclick = () => pause(true);
  for (const b of document.querySelectorAll('[data-set]')) b.onclick = () => openSet(b.dataset.set);
  $('back').onclick = () => show(from);
  for (const b of document.querySelectorAll('[data-quit]'))
    b.onclick = () => {
      mode = 'menu';
      input.on = false;
      start(seed);
      show('menu');
      $('best').textContent = best.score ? 'Best ' + best.score.toLocaleString() : '';
    };
  input.onPause = () => (mode === 'pause' ? pause(false) : pause(true));
  input.onMenu = () => {
    // gamepad A presses whatever button has focus, or the main one
    const open = ['settings', 'menu', 'pause', 'done'].map($).find((e) => !e.hidden);
    if (open)
      (open.contains(document.activeElement)
        ? document.activeElement
        : open.querySelector('button')
      ).click();
  };
  document.addEventListener('visibilitychange', () => {
    last = 0;
    if (document.hidden) pause(true);
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    location.reload(); // the picture is gone; nothing in a run is worth rebuilding it by hand
  });

  apply();
  start(first());
  $('best').textContent = best.score ? 'Best ' + best.score.toLocaleString() : '';
  show('menu');
  self.SURF = {
    dbg,
    set,
    probe,
    gfx,
    get sim() {
      return sim;
    },
    get mode() {
      return mode;
    },
    ride,
    RUN,
    ss,
  };
  requestAnimationFrame(frame);
})();
