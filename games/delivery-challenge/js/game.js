/* The page around the race: lobby, HUD, touch and keys, cameras, loop. */
(function () {
  'use strict';
  const DC = self.DC;
  const $ = (q) => document.querySelector(q);
  const arg = new URLSearchParams(location.search);
  const V3 = THREE.Vector3;
  const R = DC.RULES;

  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem('delivery-challenge.' + k);
        return v === null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem('delivery-challenge.' + k, JSON.stringify(v));
      } catch (e) {
        /* private mode: settings last for this visit only */
      }
    },
  };

  async function boot() {
    const gpu = DC.gpuName();
    if (gpu === null) throw new Error('This game needs WebGL 2, which this browser does not offer.');
    const quality = DC.PRESETS[arg.get('q')] ? arg.get('q') : DC.tier(gpu);
    const assets = await DC.load();
    const canvas = $('#view');
    const view = new DC.RaceView(canvas, assets, quality);
    const race = new DC.Race(view);
    const audio = new DC.Audio();
    const opt = {
      name: String(store.get('name', 'GILL')).slice(0, 14),
      brand: Math.min(5, Math.max(0, store.get('brand', 1) | 0)),
      night: !!store.get('night', true),
      sound: !!store.get('sound', true),
      raw: !!store.get('raw', true),
      cam: store.get('cam', 'chase') === 'first' ? 'first' : 'chase',
      map: arg.get('map') || store.get('map', DC.ROUTES[0].id),
    };
    const app = (DC.app = { view, race, audio, opt, gpu, mode: 'lobby', paused: false, hold: false });
    if (arg.get('scale')) {
      view.dynamicRes = false;
      view.scale = +arg.get('scale');
      view.resize();
    }

    /* ------------------------------------------------------------ setup */
    const css = (c) => '#' + c.toString(16).padStart(6, '0');
    DC.BRANDS.forEach((b, i) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.textContent = b.id;
      el.setAttribute('role', 'radio');
      el.style.setProperty('--c', css(b.color));
      el.style.setProperty('--on', [0, 4].includes(i) ? '#1c1403' : '#fff');
      el.onclick = () => {
        opt.brand = i;
        store.set('brand', i);
        view.dress(i);
        audio.play('tap');
        sync();
      };
      $('#brands').append(el);
    });
    DC.ROUTES.forEach((m) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.textContent = m.name;
      el.setAttribute('role', 'radio');
      el.onclick = () => {
        store.set('map', (opt.map = m.id));
        audio.play('tap');
        pickMap();
      };
      $('#maps').append(el);
    });
    /* the areas a map needs arrive one script at a time; the race waits for them, the lobby does not */
    let picked = 0;
    async function pickMap() {
      const turnNo = ++picked;
      const route = (race.route = DC.ROUTES.find((m) => m.id === opt.map) || DC.ROUTES[0]);
      const go = $('#start');
      app.ready = false;
      go.disabled = true;
      go.textContent = 'Loading map…';
      if (app.mode === 'lobby') race.grid('lobby', 7);
      sync();
      const kinds = new Set([...route.blocks.map((b) => b[1]), ...route.forks.map((f) => f.kind)]);
      try {
        for (const kind of kinds) {
          await DC.loadArea(assets, kind);
          if (turnNo !== picked) return;
          if (view.halves.some((h) => h.kind === kind)) continue;
          view.addBlock(kind);
          view.r.compile(view.scene, view.camera);
          view.envDirty = 6;
          await new Promise((ok) => setTimeout(ok, 30)); // let the lobby draw between two areas
          if (turnNo !== picked) return;
        }
      } catch (e) {
        console.error(e);
        if (turnNo !== picked) return;
        go.textContent = 'Map did not load. Try again';
        go.disabled = false;
        app.failed = true;
        return;
      }
      app.failed = false;
      go.textContent = 'Start race';
      go.disabled = false;
      app.ready = true;
    }
    function sync() {
      $('#name').value = opt.name;
      document.querySelectorAll('#brands button').forEach((b, i) => b.setAttribute('aria-checked', i === opt.brand));
      const sw = (id, on, text) => {
        $(id).setAttribute('aria-checked', on);
        $(id + ' b').textContent = text;
      };
      sw('#night', opt.night, opt.night ? 'Night' : 'Day');
      sw('#sound', opt.sound, opt.sound ? 'On' : 'Off');
      sw('#raw', opt.raw, opt.raw ? 'On' : 'Off');
      document.querySelectorAll('#maps button').forEach((b, i) => b.setAttribute('aria-checked', DC.ROUTES[i] === race.route));
      $('#r-name').textContent = race.route.line;
      const best = +store.get('best-' + race.route.id, 0);
      $('#best').textContent = best ? `Best ${best.toFixed(1)} s` : '';
    }
    const flip = (key, then) => () => {
      opt[key] = !opt[key];
      store.set(key, opt[key]);
      then();
      sync();
    };
    $('#night').onclick = flip('night', () => view.setPalette(opt.night ? 'monsoon' : 'golden'));
    $('#sound').onclick = flip('sound', () => {
      audio.set(opt.sound);
      audio.start();
      audio.play('tap');
    });
    $('#raw').onclick = flip('raw', () => (race.unfiltered = opt.raw));
    $('#name').onchange = () => {
      opt.name = $('#name').value.trim().toUpperCase().slice(0, 14) || 'GILL';
      store.set('name', opt.name);
      sync();
    };

    /* ------------------------------------------------------------ flow */
    function show(mode) {
      app.mode = mode;
      document.body.dataset.mode = mode;
    }
    function lobby() {
      race.grid('lobby', 7);
      unsplat();
      pause(false);
      $('#result').hidden = true;
      sync();
      show('lobby');
      app.swing = 1;
    }
    function start() {
      if (document.activeElement) document.activeElement.blur();
      audio.start();
      release();
      race.unfiltered = opt.raw;
      race.gear = Math.min(2, Math.max(0, +store.get('gear', R.gear) | 0));
      unsplat();
      race.grid('race', arg.get('seed') ? +arg.get('seed') : (Math.random() * 1e9) | 0);
      $('#result').hidden = true;
      show('race');
      pause(false);
      app.swing = Math.max(app.swing, 0.999);
      toast('GO! BHAGO!', true);
      audio.play('done');
      app.shown = {};
      ['#chat', '#fork', '#e-left', '#e-right', '#wipe', '#flash'].forEach((q) => ($(q).hidden = true));
      document.querySelectorAll('.pow').forEach((e) => e.remove());
    }
    function pause(on) {
      app.paused = on && app.mode === 'race';
      $('#paused').hidden = !app.paused;
      if (app.paused) {
        release();
        audio.rest();
        $('#resume').focus({ preventScroll: true });
      } else audio.wake();
    }
    $('#setup').onsubmit = (e) => {
      e.preventDefault();
      if (document.activeElement === $('#name')) $('#name').onchange();
      if (app.failed) return void pickMap();
      if (app.mode === 'lobby' && app.ready) start();
    };
    // Enter in the name field closes the keyboard; it does not start the race
    $('#name').onkeydown = (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      e.target.blur();
    };
    $('#again').onclick = start;
    $('#change').onclick = lobby;
    $('#quit').onclick = lobby;
    $('#resume').onclick = () => pause(false);
    $('#pause').onclick = () => pause(true);
    race.say = (text, good) => toast(text, good);
    race.sound = (name) => audio.play(name);
    /* show an element for a while; a fresh copy restarts its animation */
    const timers = {};
    function flashUp(q, ms) {
      const old = $(q);
      const el = old.cloneNode(true);
      el.hidden = false;
      old.replaceWith(el);
      clearTimeout(timers[q]);
      timers[q] = setTimeout(() => (el.hidden = true), ms);
      return el;
    }
    race.chat = (text) => (flashUp('#chat', 3600).querySelector('span').textContent = text);
    race.flash = () => flashUp('#flash', 350);

    /* comic words over a hit: x, y, z in the world */
    const pv = new V3();
    race.pop = (text, x, y, z, big) => {
      pv.set(x, y, z).project(view.camera);
      if (pv.z > 1 || Math.abs(pv.x) > 1.2 || Math.abs(pv.y) > 1.2) return;
      const [W, H] = view.css;
      const el = document.createElement('b');
      el.className = 'pow' + (big ? ' big' : '');
      el.textContent = text;
      el.style.left = ((pv.x + 1) / 2) * W + 'px';
      el.style.top = Math.max(60, ((1 - pv.y) / 2) * H) + 'px';
      $('#hud').append(el);
      setTimeout(() => el.remove(), 800);
    };

    /* paan spat on the screen: red blobs over three quarters of it, which drip and then fade */
    const splat = $('#splat');
    let splatTimer = 0;
    let drips = [];
    function unsplat() {
      clearTimeout(splatTimer);
      drips = [];
      splat.style.transition = 'none';
      splat.style.opacity = 0;
    }
    race.splat = () => {
      const [W, H] = view.css;
      const w = (splat.width = Math.round(W / 2));
      const h = (splat.height = Math.round(H / 2));
      const g = splat.getContext('2d', { willReadFrequently: true });
      const rnd = Math.random;
      const shade = (cx, cy, R) => {
        const f = g.createRadialGradient(cx - R * 0.25, cy - R * 0.3, R * 0.05, cx, cy, R * 1.3);
        f.addColorStop(0, '#c4381c');
        f.addColorStop(0.55, '#952313');
        f.addColorStop(1, '#5a1409');
        return f;
      };
      const blob = (cx, cy, R) => {
        g.fillStyle = shade(cx, cy, R);
        g.beginPath();
        const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
        for (let i = 0; i <= 72; i++) {
          const a = (i / 72) * 6.2832;
          const r = R * (0.82 + 0.1 * Math.sin(a * 3 + ph[0]) + 0.07 * Math.sin(a * 7 + ph[1]) + 0.05 * Math.sin(a * 13 + ph[2]));
          g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        g.fill();
        // spikes thrown out of the blob, each ending in a drop
        for (let i = 0; i < 16; i++) {
          const a = rnd() * 6.2832;
          const len = R * (1.05 + rnd() * 0.75);
          const wd = R * (0.05 + rnd() * 0.08);
          const ex = cx + Math.cos(a) * len;
          const ey = cy + Math.sin(a) * len;
          g.beginPath();
          g.moveTo(cx + Math.cos(a + 1.57) * wd * 2, cy + Math.sin(a + 1.57) * wd * 2);
          g.lineTo(ex, ey);
          g.lineTo(cx + Math.cos(a - 1.57) * wd * 2, cy + Math.sin(a - 1.57) * wd * 2);
          g.fill();
          g.beginPath();
          g.arc(ex, ey, wd * (1 + rnd()), 0, 6.2832);
          g.fill();
        }
        // a wet shine
        g.fillStyle = 'rgba(255, 210, 200, 0.1)';
        g.beginPath();
        g.ellipse(cx - R * 0.35, cy - R * 0.38, R * 0.28, R * 0.12, -0.6, 0, 6.2832);
        g.fill();
        for (let i = 0; i < 3; i++)
          drips.push({
            x: cx + (rnd() - 0.5) * R * 1.3,
            y: cy + R * 0.6,
            r: R * (0.04 + rnd() * 0.04),
            v: h * (0.06 + rnd() * 0.12),
            R,
          });
      };
      const covered = () => {
        const d = g.getImageData(0, 0, w, h).data;
        let n = 0;
        let all = 0;
        for (let i = 3; i < d.length; i += 4 * 9) {
          all++;
          if (d[i] > 128) n++;
        }
        return n / all;
      };
      g.clearRect(0, 0, w, h);
      drips = [];
      const big = Math.max(w, h);
      blob(w * (0.4 + rnd() * 0.2), h * (0.38 + rnd() * 0.2), big * 0.3);
      for (let k = 0; k < 12 && covered() < 0.74; k++) blob(w * (0.1 + rnd() * 0.8), h * (0.12 + rnd() * 0.76), big * (0.13 + rnd() * 0.12));
      g.fillStyle = '#86210f';
      for (let i = 0; i < 70; i++) {
        g.beginPath();
        g.arc(rnd() * w, rnd() * h, 1 + rnd() * big * 0.012, 0, 6.2832);
        g.fill();
      }
      // bits of supari and kattha in it, so it reads as paan
      for (let i = 0; i < 90; i++) {
        g.fillStyle = rnd() < 0.6 ? 'rgba(214, 170, 110, 0.85)' : 'rgba(70, 30, 12, 0.8)';
        const x = rnd() * w;
        const y = rnd() * h;
        g.fillRect(x, y, 1 + rnd() * 3, 1 + rnd() * 2.5);
      }
      clearTimeout(splatTimer);
      splat.style.transition = 'none';
      splat.style.opacity = 1;
      app.splatAt = performance.now();
      splatTimer = setTimeout(
        () => {
          splat.style.transition = 'opacity 2s ease-in';
          splat.style.opacity = 0;
          splatTimer = setTimeout(unsplat, 2000);
        },
        (R.splat - 2) * 1000,
      );
    };
    /* the drops run down while it is fresh */
    function drip(dt) {
      if (!drips.length || app.paused) return;
      const g = splat.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#7d1d0d';
      for (const d of drips) {
        if (d.v <= 0) continue;
        const y = d.y + d.v * dt;
        g.fillRect(d.x - d.r, d.y, d.r * 2, y - d.y);
        g.beginPath();
        g.arc(d.x, y, d.r * 1.25, 0, 6.2832);
        g.fill();
        d.y = y;
        d.v -= dt * d.v * 0.7;
        if (d.v < 4) d.v = 0;
      }
    }
    race.warp = (dx) => {
      cx += dx * (view.camera.aspect < 1 ? 0.92 : 0.8); // the camera jumps with the scooter
      flashUp('#wipe', 620);
    };
    race.done = (r) => {
      const key = 'best-' + race.route.id;
      const best = +store.get(key, 0);
      const record = r.won && (!best || r.time < best);
      if (record) store.set(key, r.time);
      const fine = r.challans ? ` Challans: ₹${(r.challans * 1000).toLocaleString('en-IN')}.` : '';
      $('#r-title').textContent = r.won ? 'Delivered!' : 'Beaten!';
      $('#r-line').textContent =
        (r.won
          ? `${opt.name} for ${DC.BRANDS[opt.brand].id}. ` + (record ? 'Your best time on this map.' : `Your best is ${best.toFixed(1)} s.`)
          : `${DC.BRANDS[r.by].id} delivered your parcel.`) + fine;
      $('#r-time').textContent = r.time.toFixed(1) + ' s';
      $('#r-stars').textContent = r.stars.toFixed(1) + ' ★';
      $('#r-steals').textContent = r.steals;
      $('#r-ko').textContent = r.knockdowns;
      show('home');
      setTimeout(() => {
        if (app.mode !== 'home') return;
        $('#result').hidden = false;
        $('#again').focus({ preventScroll: true });
      }, 1400);
    };
    let toastEl = $('#toast');
    function toast(text, good) {
      const el = toastEl.cloneNode(); // a fresh element restarts the animation without a forced layout
      el.textContent = text;
      el.className = 'pop' + (good ? '' : ' bad');
      toastEl.replaceWith(el);
      toastEl = el;
    }

    /* ------------------------------------------------------------ input: every button tracks its own finger */
    const held = { left: new Set(), right: new Set(), brake: new Set(), power: new Set() };
    const press = (k, id) => {
      if (app.mode !== 'race' || app.paused) return;
      held[k].add(id);
      if (k === 'power') race.hold();
      apply();
    };
    const lift = (k, id) => {
      if (!held[k].delete(id)) return;
      if (k === 'power' && !held.power.size) race.release();
      apply();
    };
    const apply = () => {
      race.input = (held.right.size ? 1 : 0) - (held.left.size ? 1 : 0);
      race.brake = held.brake.size > 0;
      for (const k in held) $('#b-' + k).classList.toggle('down', held[k].size > 0);
    };
    function release() {
      for (const k in held) held[k].clear();
      race.charge = -1; // a pause or a lost window must not throw anything
      apply();
    }
    for (const k in held) {
      const el = $('#b-' + k);
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (el.setPointerCapture) el.setPointerCapture(e.pointerId);
        press(k, e.pointerId);
      });
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, (e) => lift(k, e.pointerId));
      // sliding from one arrow to the other steers the other way without lifting the thumb
      if (k === 'left' || k === 'right')
        el.addEventListener('pointermove', (e) => {
          if (!held.left.has(e.pointerId) && !held.right.has(e.pointerId)) return;
          const mid = ($('#b-left').getBoundingClientRect().right + $('#b-right').getBoundingClientRect().left) / 2;
          const to = e.clientX < mid ? 'left' : 'right';
          const from = to === 'left' ? 'right' : 'left';
          if (held[to].has(e.pointerId)) return;
          held[from].delete(e.pointerId);
          press(to, e.pointerId);
        });
      if (k === 'left' || k === 'right')
        for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'])
          el.addEventListener(n, (e) => {
            lift('left', e.pointerId);
            lift('right', e.pointerId);
          });
    }
    $('#b-punch').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!app.paused) race.hitOut();
      e.currentTarget.classList.add('down');
    });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) $('#b-punch').addEventListener(n, (e) => e.currentTarget.classList.remove('down'));
    /* gears: the buttons beside the dial; the choice is kept for the next race */
    function shift(d) {
      if (app.mode !== 'race' || app.paused) return;
      let moved = false;
      for (let i = 0; i < Math.abs(d); i++) moved = race.shift(Math.sign(d)) || moved;
      if (moved) store.set('gear', race.gear);
    }
    for (const [q, d] of [
      ['#gear-up', 1],
      ['#gear-down', -1],
    ]) {
      const el = $(q);
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        shift(d);
        el.classList.add('down');
      });
      for (const n of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(n, () => el.classList.remove('down'));
    }
    addEventListener('contextmenu', (e) => e.target.closest('input') || e.preventDefault());
    const KEYS = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyS: 'brake', ArrowDown: 'brake', Space: 'power' };
    addEventListener('keydown', (e) => {
      if (app.mode !== 'race' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Escape') return void (e.repeat || pause(!app.paused));
      if (app.paused) return;
      if (KEYS[e.code]) e.preventDefault();
      if (e.repeat) return;
      if (KEYS[e.code]) press(KEYS[e.code], e.code);
      if (e.code === 'KeyP') race.hitOut();
      if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'KeyE') (e.preventDefault(), shift(1));
      if (e.code === 'KeyQ') shift(-1);
      if (/^Digit[123]$/.test(e.code)) shift(+e.code[5] - 1 - race.gear);
      if (e.code === 'KeyC') store.set('cam', (opt.cam = opt.cam === 'chase' ? 'first' : 'chase'));
    });
    addEventListener('keyup', (e) => KEYS[e.code] && lift(KEYS[e.code], e.code));
    addEventListener('blur', () => pause(true));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return app.paused || audio.wake();
      pause(true);
      audio.rest();
    });

    /* ------------------------------------------------------------ cameras */
    const eye = new V3();
    const at = new V3();
    const eye2 = new V3();
    const at2 = new V3();
    let cx = 0;
    let fov = 60;
    let turn = 0.5;
    app.swing = 1; // 1 = beside the parked scooter, 0 = behind it in the race
    function placeCamera(dt) {
      const c = view.camera;
      const tall = c.aspect < 1;
      const [W, H] = view.css;
      const racing = app.mode === 'race';
      const to = racing ? 0 : 1;
      app.swing += (to - app.swing) * Math.min(1, dt * (racing ? 3.6 : 2));
      if (Math.abs(to - app.swing) < 0.002) app.swing = to;
      const k = app.swing;
      const fast = Math.max(0, race.speed - 30) / 32;
      c.near = 0.12;
      if (racing && opt.cam === 'first' && !race.fall) {
        c.position.set(race.x - race.lean * 0.9, 1.58 + race.bounce, race.z + 0.06);
        c.near = 0.36; // keeps the rider's own face and collar out of the picture
        c.up.set(-Math.sin(race.lean * 0.55), Math.cos(race.lean * 0.55), 0);
        at.set(race.x + race.vx * 0.12, tall ? -0.4 : 0.6, race.z - 9);
        c.fov = tall ? 74 : 62;
      } else {
        cx += (race.x * (tall ? 0.92 : 0.8) - cx) * (1 - Math.exp(-dt * 7));
        eye.set(cx, (tall ? 2.9 : 2.55) + race.bounce * 0.3, race.z + (tall ? 5.7 : 5.4) + fast * 0.9);
        at.set(cx * 0.92, tall ? 0.75 : 1.05, race.z - 9);
        // the lobby and the finish look at the scooter from the rear quarter
        turn += dt * 0.12;
        const a = 0.72 + Math.sin(turn) * 0.32; // bag lettering towards the camera
        const d = tall ? 5 : 4.6;
        eye2.set(race.x + Math.sin(a) * d, 1.5, race.z + Math.cos(a) * d);
        at2.set(race.x, 0.85, race.z);
        const e = k * k * (3 - 2 * k);
        c.position.lerpVectors(eye, eye2, e);
        at.lerp(at2, e);
        c.up.set(-Math.sin(race.lean * 0.16) * (1 - k), 1, 0).normalize();
        fov += ((tall ? 62 : 48) + (race.boost > 0 && racing ? 11 : fast * 4) - fov) * Math.min(1, dt * 5);
        c.fov = fov + ((tall ? 47 : 36) - fov) * e;
      }
      c.lookAt(at);
      // slide the picture so that the panel does not cover the scooter
      const sheet = app.mode === 'lobby' ? $('#setup') : app.mode === 'home' ? $('#result') : null;
      if (k > 0 && !(racing && opt.cam === 'first')) {
        if (sheet && !sheet.hidden) {
          const b = (app.box =
            app.box && app.box.w === W && app.box.h === H && app.box.m === app.mode ? app.box : { w: W, h: H, m: app.mode, r: sheet.getBoundingClientRect() })
            .r;
          const wide = b.height > H * 0.8 || (W > H && app.mode === 'home');
          app.off = wide ? [(W - b.left) / 2 / W, 0] : [0, (H - b.top) / 2 / H - 0.055];
        }
        const o = app.off || [0, 0];
        c.setViewOffset(1000, 1000, o[0] * 1000 * k, o[1] * 1000 * k, 1000, 1000);
      } else if (c.view && c.view.enabled) c.clearViewOffset();
      c.aspect = view.size[0] / view.size[1];
      c.updateProjectionMatrix();
    }

    /* ------------------------------------------------------------ HUD */
    const map = $('#map').getContext('2d');
    function drawMap() {
      const g = map;
      const P = race.parcel;
      const gali = race.gali;
      const wide = gali ? 5 : 2; // pixels per metre across; along the road it is 0.6
      const bend = (d) => 48 + race.curve * Math.max(0, d) * Math.max(0, d) * 2;
      g.setTransform(2, 0, 0, 2, 0, 0);
      g.fillStyle = '#2a0f1c';
      g.fillRect(0, 0, 96, 96);
      const line = (width, color, from, to) => {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.beginPath();
        for (let d = from; d <= to; d += 10) g.lineTo(bend(d), 74 - d * 0.6);
        g.stroke();
      };
      line(gali ? 27 : 32, gali ? '#7a4a2a' : '#54404a', -40, 130);
      line(3, race.mine ? '#22c55e' : '#facc15', 0, 130);
      const dot = (x, z, r, c, ring) => {
        const d = race.z - z;
        const y = 74 - d * 0.6;
        if (y < -4 || y > 100) return;
        g.fillStyle = c;
        g.beginPath();
        g.arc(bend(d) + x * wide, y, r, 0, 6.3);
        g.fill();
        if (!ring) return;
        g.strokeStyle = '#ffbf1f';
        g.lineWidth = 3;
        g.stroke();
      };
      if (gali) view.obst.forEach((o) => o.off || !o.half || dot(o.x, o.z, 3, '#b9a9a0'));
      else view.traffic.forEach((v) => dot(v.x, v.z, v.type === 'bus' ? 4 : 3, '#b9a9a0'));
      if (race.fork) dot(-7.5, race.zOf(race.fork.from), 4.5, '#d946ef');
      view.chai.forEach((c) => dot(c.x, c.z, 2.6, '#ffe9a8'));
      view.rivals.forEach((r) => r.seen && dot(r.x, r.z, 4, r.stun > 0 ? '#7a2b2b' : '#ff4b3a', P.holder === r));
      if (P.state !== 'held' && P.z < 9000) dot(P.x, P.z, 5, '#ffbf1f');
      dot(race.x, race.z, 4.5, '#fff', race.mine);
    }
    const put = (id, v) => {
      if (app.shown[id] !== v) $(id).textContent = app.shown[id] = v;
    };
    app.shown = {};
    function hud() {
      const P = race.parcel;
      const to = Math.max(0, Math.round(R.dropAt - race.dist));
      if (P.state === 'gate') {
        put('#g-what', 'Find parcel');
        put('#g-dist', Math.max(0, Math.round(R.parcelAt - race.dist)) + ' m');
      } else if (race.mine) {
        put('#g-what', 'Deliver parcel');
        put('#g-dist', to + ' m');
      } else {
        const gap = Math.round(P.s - race.dist || 0);
        const d = P.state === 'loose' ? gap : Math.round(P.holder.s - race.dist);
        put('#g-what', P.state === 'loose' ? 'Grab the parcel!' : DC.BRANDS[P.holder.brand].id + ' has it');
        put('#g-dist', Math.abs(d) + (d < 0 ? ' m behind' : ' m ahead'));
      }
      const pos = 1 + view.rivals.filter((r) => r.s > race.dist).length;
      put('#g-pos', pos + ['st', 'nd', 'rd', 'th'][pos - 1]);
      const side = race.threat ? race.threat.side : '';
      if (app.shown.side !== side) {
        app.shown.side = side;
        $('#e-left').hidden = side !== 'left';
        $('#e-right').hidden = side !== 'right';
      }
      const f = race.fork;
      if (app.shown.fork !== f) {
        app.shown.fork = f;
        $('#fork').hidden = !f;
        if (f) $('#fork span').textContent = `Gali: ${f.saves} m shorter`;
      }
      const kmh = race.speed * R.kmh;
      put('#g-speed', String(Math.round(kmh)));
      put('#g-gear', 'GEAR ' + (race.gear + 1));
      if (app.shown.gear !== race.gear) $('#meter').dataset.gear = app.shown.gear = race.gear;
      const deg = Math.round(-135 + (Math.min(125, kmh) / 120) * 270);
      if (app.shown.deg !== deg) $('#needle').style.transform = `rotate(${(app.shown.deg = deg)}deg)`;
      put('#p-name', DC.POWERUPS[race.power].name);
      if (app.shown.kind !== race.power) $('#b-power').dataset.kind = app.shown.kind = race.power;
      const on = race.charge >= 0;
      if (app.shown.charge !== on) $('#charge').hidden = !(app.shown.charge = on);
      if (on) $('#charge i').style.transform = `scaleX(${race.charge.toFixed(3)})`;
      const shake = race.shake > 0;
      if (app.shown.shake !== shake) document.body.classList.toggle('shake', (app.shown.shake = shake));
      if (view.frame % 2) drawMap();
    }

    /* ------------------------------------------------------------ loop */
    app.frame = (dt) => {
      if (!app.paused) race.step(dt);
      drip(dt);
      race.pose();
      placeCamera(dt);
      view.render(race);
      if (app.mode === 'race') hud();
      audio.ride(race.speed, race.boost > 0, view.pal.night);
    };
    const govern = DC.governor(view);
    app.times = [];
    let last = 0;
    function tick(now) {
      requestAnimationFrame(tick);
      const raw = now - last;
      last = now;
      if (app.hold) return;
      app.frame(Math.min(0.05, Math.max(0.001, raw / 1000)));
      if (app.mode === 'race') app.times.push(raw) > 4000 && app.times.shift();
      if (!app.paused) govern(raw);
    }
    addEventListener('resize', () => {
      view.resize();
      app.box = null;
    });
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      app.hold = true;
      $('#msg').textContent = 'The graphics context was lost. Reload the page.';
      $('#msg').hidden = false;
    });

    audio.on = opt.sound;
    race.unfiltered = opt.raw;
    view.setPalette(opt.night ? 'monsoon' : 'golden');
    view.dress(opt.brand);
    view.r.compile(view.scene, view.camera); // no shader hitch on the first chai or bomb
    view.r.compile(view.fx, view.camera);
    pickMap(); // the first areas load while the lobby is already up
    // the rider's falls come after, and the race does without them until they have
    setTimeout(() => DC.loadArea(assets, 'falls').then(() => view.addFalls(), console.error), 1500);
    lobby();
    for (let i = 0; i < 6; i++) app.frame(1 / 60);
    $('#load').hidden = true;
    app.up = true;
    requestAnimationFrame((t) => ((last = t), tick(t)));
  }

  boot().catch((e) => {
    console.error(e);
    $('#load').hidden = true;
    $('#msg').textContent = e.message;
    $('#msg').hidden = false;
  });
})();
