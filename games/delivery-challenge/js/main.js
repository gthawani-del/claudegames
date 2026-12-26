/* Loop, cameras, input, profiler and the A/B benchmark. */
(function () {
  'use strict';
  const DC = self.DC;
  const $ = (q) => document.querySelector(q);
  const arg = new URLSearchParams(location.search);
  const V3 = THREE.Vector3;
  const ms = (v) => (v == null || isNaN(v) ? '–' : v.toFixed(v < 10 ? 2 : 1));

  function gpuName() {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return null;
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    const n = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return n;
  }
  const isSoft = (n) => /swiftshader|llvmpipe|software|basic render/i.test(n);

  async function boot() {
    const name = gpuName();
    if (name === null) throw new Error('This testbed needs WebGL 2, which this browser does not offer.');
    const mobile = matchMedia('(pointer: coarse)').matches;
    const quality = DC.PRESETS[arg.get('q')] ? arg.get('q') : isSoft(name) ? 'cpu' : mobile ? 'phone' : 'high';
    const assets = await DC.load();
    const canvas = $('#view');
    const view = new DC.Renderer(canvas, assets, quality);
    const sim = new DC.Sim(view);
    const app = (DC.app = { view, sim, gpu: name, cam: 'chase', paused: false, benching: false, orbit: { a: 0.6, e: 0.22, d: 4.6 } });
    if (DC.PALETTES[arg.get('p')]) view.setPalette(arg.get('p'));
    (arg.get('off') || '').split(',').forEach((id) => id in view.on && view.setTechnique(id, false));
    if (arg.get('scale')) {
      view.dynamicRes = false;
      view.scale = +arg.get('scale');
      view.resize();
    }

    /* ------------------------------------------------------------ cameras */
    const look = new V3();
    const cp = new V3(1.75, 1.75, 0);
    function placeCamera(dt, snap) {
      const c = view.camera;
      const tall = c.aspect < 1;
      c.near = 0.12;
      c.fov = app.cam === 'first' ? (tall ? 72 : 60) : tall ? 60 : 46;
      if (app.cam === 'first') {
        c.position.set(sim.x - sim.lean * 0.9, 1.58 + sim.bounce, sim.z + 0.06);
        c.near = 0.36; // keeps the rider's own face and collar out of the picture
        c.up.set(-Math.sin(sim.lean * 0.55), Math.cos(sim.lean * 0.55), 0);
        look.set(sim.x + sim.vx * 0.35, tall ? -0.9 : 0.5, sim.z - 9);
      } else if (app.cam === 'orbit') {
        const o = app.orbit;
        c.up.set(0, 1, 0);
        c.position.set(sim.x + Math.sin(o.a) * Math.cos(o.e) * o.d, Math.max(0.18, 0.75 + Math.sin(o.e) * o.d), sim.z + Math.cos(o.a) * Math.cos(o.e) * o.d);
        look.set(sim.x, 0.78, sim.z);
      } else {
        const back = tall ? 4.1 : 4.3;
        const k = snap ? 1 : 1 - Math.exp(-dt * 5);
        cp.x += (sim.x * 0.86 - cp.x) * k;
        cp.y = tall ? 1.95 : 1.75;
        c.position.set(cp.x, cp.y + sim.bounce * 0.3, sim.z + back + (sim.speed - 13.5) * 0.05);
        c.up.set(-Math.sin(sim.lean * 0.16), 1, 0).normalize();
        look.set(cp.x + (sim.x - cp.x) * 0.5, tall ? 1.32 : 1.2, sim.z - 7);
      }
      c.lookAt(look);
      c.updateProjectionMatrix();
    }
    app.place = placeCamera;

    function frame(dt, snap) {
      sim.step(dt);
      sim.pose();
      placeCamera(dt, snap);
      view.render(sim);
    }
    app.frame = frame;

    /* ------------------------------------------------------------ input */
    const keys = new Set();
    const steerKeys = () => {
      const l = keys.has('KeyA') || keys.has('ArrowLeft');
      const r = keys.has('KeyD') || keys.has('ArrowRight');
      sim.throttle = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      if (l || r) sim.touched = sim.t;
      if (sim.t - sim.touched < 4 && !drag) sim.input = (r ? 1 : 0) - (l ? 1 : 0);
    };
    addEventListener('keydown', (e) => {
      if (e.target.closest('button,select') && (e.code === 'Space' || e.code === 'Enter')) return;
      keys.add(e.code);
      if (/^Arrow/.test(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'KeyC') $('#cam').click();
      if (e.code === 'KeyP') $('#pal').click();
      if (e.code === 'Tab') return;
      if (e.code === 'KeyH') $('#toggle').click();
      const m = /^Digit(\d)$/.exec(e.code);
      if (m && +m[1]) flip(DC.TECHNIQUES[+m[1] - 1 + (e.shiftKey ? 9 : 0)]);
    });
    addEventListener('keyup', (e) => keys.delete(e.code));
    addEventListener('blur', () => keys.clear());
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (app.cam === 'orbit') {
        app.orbit.a -= dx * 0.008;
        app.orbit.e = Math.min(0.42, Math.max(-0.1, app.orbit.e + (e.clientY - drag.y) * 0.006));
        drag = { x: e.clientX, y: e.clientY };
      } else {
        sim.touched = sim.t;
        sim.input = Math.max(-1, Math.min(1, dx / 60));
      }
    });
    const drop = () => {
      if (drag && app.cam !== 'orbit') sim.input = 0;
      drag = null;
    };
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);
    canvas.addEventListener('wheel', (e) => (app.orbit.d = Math.min(12, Math.max(1.6, app.orbit.d * (1 + e.deltaY * 0.001)))), { passive: true });

    /* ------------------------------------------------------------ interface */
    const flip = (t) => {
      if (!t || app.benching) return;
      view.setTechnique(t.id, !view.on[t.id]);
      sync();
    };
    const list = $('#techs');
    DC.TECHNIQUES.forEach((t) => {
      const b = document.createElement('button');
      b.className = 'tech';
      b.dataset.id = t.id;
      b.setAttribute('role', 'switch');
      b.innerHTML = `<i>${t.n}</i><span>${t.name}</span><em></em><u></u>`;
      b.onclick = () => flip(t);
      list.append(b);
    });
    const idle = (id) => (view.pal.night ? DC.DAY_ONLY.includes(id) && 'off at night' : DC.NIGHT_ONLY.includes(id) && 'off by day');
    function sync() {
      DC.TECHNIQUES.forEach((t) => {
        const b = list.querySelector(`[data-id=${t.id}]`);
        b.setAttribute('aria-checked', view.on[t.id]);
        const c = app.cost && app.cost[view.palette] && app.cost[view.palette][t.id];
        b.querySelector('em').textContent = idle(t.id) ? idle(t.id) : c == null ? '' : ms(c) + ' ms';
      });
      $('#pal').textContent = view.pal.night ? 'Wet night' : 'Golden hour';
      $('#cam').textContent = { chase: 'Chase', first: 'Rider', orbit: 'Orbit' }[app.cam];
      $('#q').value = view.quality;
      $('#all').textContent = DC.TECHNIQUES.every((t) => view.on[t.id]) ? 'All off' : 'All on';
    }
    $('#pal').onclick = () => {
      if (app.benching) return;
      view.setPalette(view.palette === 'golden' ? 'monsoon' : 'golden');
      sync();
    };
    $('#cam').onclick = () => {
      app.cam = { chase: 'first', first: 'orbit', orbit: 'chase' }[app.cam];
      sync();
    };
    $('#q').onchange = (e) => {
      view.setQuality(e.target.value);
      e.target.blur();
      sync();
    };
    $('#all').onclick = () => {
      if (app.benching) return;
      const to = !DC.TECHNIQUES.every((t) => view.on[t.id]);
      DC.TECHNIQUES.forEach((t) => view.setTechnique(t.id, to));
      sync();
    };
    $('#toggle').onclick = () => {
      const open = document.body.classList.toggle('open');
      $('#toggle').setAttribute('aria-expanded', open);
    };
    if (arg.get('ui') === '0') document.body.classList.add('bare');
    else if (innerWidth > 760) $('#toggle').click();

    /* ------------------------------------------------------------ profiler */
    const N = 180;
    const hist = { frame: [], js: [] };
    const push = (a, v) => (a.push(v), a.length > N && a.shift());
    const stat = (a) => {
      if (!a.length) return { avg: 0, p95: 0, p99: 0 };
      const s = [...a].sort((x, y) => x - y);
      return { avg: a.reduce((x, y) => x + y, 0) / a.length, p95: s[Math.floor((s.length - 1) * 0.95)], p99: s[Math.floor((s.length - 1) * 0.99)] };
    };
    app.stats = () => {
      const f = stat(hist.frame);
      const j = stat(hist.js);
      const i = view.r.info.render;
      return {
        fps: 1000 / f.avg,
        frame: f.avg,
        p95: f.p95,
        p99: f.p99,
        js: j.avg,
        gpu: gpu.ms,
        calls: i.calls,
        tris: i.triangles,
        res: view.size,
        scale: view.scale,
        tex: view.memory() / 1048576,
      };
    };
    app.clearStats = () => (hist.frame.length = hist.js.length = 0);

    // GPU time where the driver exposes it; software renderers do not
    const gl = view.r.getContext();
    const ext = isSoft(name) ? null : gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const gpu = { ms: null, q: null, busy: false };
    const gpuBegin = () => {
      if (!ext || gpu.busy) return false;
      gpu.q = gpu.q || gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, gpu.q);
      return true;
    };
    const gpuEnd = (on) => {
      if (on) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        gpu.busy = true;
      } else if (gpu.busy && gl.getQueryParameter(gpu.q, gl.QUERY_RESULT_AVAILABLE)) {
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.ms = (gpu.ms || 0) * 0.8 + (gl.getQueryParameter(gpu.q, gl.QUERY_RESULT) / 1e6) * 0.2;
        gpu.busy = false;
      }
    };

    const graph = $('#graph').getContext('2d');
    function drawGraph() {
      const w = graph.canvas.width;
      const h = graph.canvas.height;
      graph.clearRect(0, 0, w, h);
      const y = (v) => h - Math.min(1, v / 66.7) * h;
      graph.fillStyle = 'rgba(255,255,255,.22)';
      graph.fillRect(0, y(33.3), w, 1);
      hist.frame.forEach((v, i) => {
        graph.fillStyle = v <= 34 ? '#8fd19e' : v <= 41 ? '#f2c14e' : '#ff7a59';
        graph.fillRect((i * w) / N, y(v), Math.max(1, w / N), h - y(v));
      });
    }
    let shown = 0;
    function report(now) {
      if (now - shown < 400) return;
      shown = now;
      const s = app.stats();
      $('#fps').textContent = isFinite(s.fps) ? s.fps.toFixed(0) : '–';
      $('#s-frame').textContent = `${ms(s.frame)} / ${ms(s.p95)}`;
      $('#s-js').textContent = ms(s.js);
      $('#s-gpu').textContent = s.gpu == null ? 'n/a' : ms(s.gpu);
      $('#s-calls').textContent = s.calls;
      $('#s-tris').textContent = (s.tris / 1000).toFixed(1) + 'k';
      $('#s-res').textContent = s.res.join('×');
      $('#s-mem').textContent = s.tex.toFixed(0) + ' MB';
      drawGraph();
    }

    /* Resolution governor: holds 30 fps on a CPU renderer and 60 (or the display's half rate) elsewhere. */
    let wait = 0;
    function govern() {
      if (!view.dynamicRes || ++wait < 45 || hist.frame.length < 45) return;
      const f = stat(hist.frame.slice(-40)).avg;
      const hi = view.quality === 'cpu' ? 34.5 : 19.5;
      const lo = view.quality === 'cpu' ? 27 : 17.2;
      let s = view.scale;
      if (f > hi) s *= Math.max(0.8, Math.sqrt(hi / f) * 0.98);
      else if (f < lo) s *= 1.05;
      // the floor is a pixel count on the CPU tier, so a wide desktop window can still reach its frame rate
      const floor = view.quality === 'cpu' ? Math.min(view.q.min, Math.sqrt(60000 / (view.css[0] * view.css[1]))) : view.q.min;
      s = Math.min(view.q.max, Math.max(floor, s));
      if (Math.abs(s - view.scale) > 0.012) {
        view.scale = s;
        view.resize();
      }
      wait = 0;
    }

    let last = 0;
    function tick(now) {
      requestAnimationFrame(tick);
      if (app.benching || app.paused) {
        last = now;
        return;
      }
      const raw = now - last;
      last = now;
      const dt = Math.min(0.05, Math.max(0.001, raw / 1000));
      const t0 = performance.now();
      const g = gpuBegin();
      steerKeys();
      frame(dt);
      gpuEnd(g);
      push(hist.js, performance.now() - t0);
      if (raw > 0 && raw < 1000) push(hist.frame, raw);
      govern();
      report(now);
    }

    addEventListener('resize', () => view.resize());
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      app.paused = true;
      $('#msg').textContent = 'The graphics context was lost. Reload the page.';
      $('#msg').hidden = false;
    });

    /* ------------------------------------------------------------ benchmark
       Same simulated seconds with the technique on and off, interleaved, each frame flushed with readPixels. */
    const px = new Uint8Array(4);
    const flush = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const rest = () => new Promise((r) => setTimeout(r));
    async function batch(n) {
      sim.reset();
      for (let i = 0; i < 40; i++) sim.step(1 / 30);
      view.frame = 0;
      view.shadowDirty = true;
      while (view.on.refl && view.envDirty) frame(1 / 30, true);
      frame(1 / 30, true);
      frame(1 / 30, true);
      flush();
      const t = [];
      for (let i = 0; i < n; i++) {
        const a = performance.now();
        frame(1 / 30, false);
        flush();
        t.push(performance.now() - a);
      }
      await rest();
      return t;
    }
    // Every batch replays the same frames, so the fastest run of each frame is the one least disturbed by other work.
    const best = (runs) => runs[0].map((_, i) => Math.min(...runs.map((r) => r[i]))).reduce((x, y) => x + y, 0) / runs[0].length;
    app.bench = async (o = {}) => {
      const n = o.frames || 12;
      const reps = o.reps || 3;
      app.benching = true;
      const keep = Object.assign({}, view.on);
      const dyn = view.dynamicRes;
      const scale = view.scale;
      view.dynamicRes = false;
      if (o.scale) view.scale = o.scale;
      view.resize();
      const set = (id, on) => (view.setTechnique(id, on), (view.shadowDirty = true));
      const all = (on) => DC.TECHNIQUES.forEach((t) => set(t.id, on));
      const out = { palette: view.palette, quality: view.quality, res: view.size, renderer: name, frames: n * reps, cost: {}, info: {} };
      const count = () => ({ calls: view.r.info.render.calls, tris: view.r.info.render.triangles });
      all(true);
      await batch(4);
      const full = [];
      for (const t of DC.TECHNIQUES) {
        if (o.only && !o.only.includes(t.id)) continue;
        $('#bench').textContent = `${t.n}/${DC.TECHNIQUES.length}`;
        const A = [];
        const B = [];
        set(t.id, false);
        await batch(3); // compile and warm up
        for (let k = 0; k < reps; k++) {
          set(t.id, true);
          A.push(await batch(n));
          set(t.id, false);
          B.push(await batch(n));
        }
        set(t.id, true);
        full.push(...A);
        out.cost[t.id] = best(A) - best(B);
      }
      await batch(n);
      out.info.on = count();
      out.allOn = best(full);
      all(false);
      await batch(3);
      out.allOff = best([await batch(n), await batch(n), await batch(n)]);
      out.info.off = count();
      DC.TECHNIQUES.forEach((t) => view.setTechnique(t.id, keep[t.id]));
      view.dynamicRes = dyn;
      view.scale = scale;
      view.resize();
      (app.cost = app.cost || {})[view.palette] = out.cost;
      app.benching = false;
      app.clearStats();
      $('#bench').textContent = 'Benchmark';
      app.last = out;
      sync();
      return out;
    };
    $('#bench').onclick = async () => {
      if (app.benching) return;
      const r = await app.bench();
      $('#out').hidden = false;
      $('#out-text').value = JSON.stringify(r, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v), 1);
      $('#out-sum').textContent =
        `${view.pal.name}, ${r.res.join('×')}: ${ms(r.allOn)} ms with all ${DC.TECHNIQUES.length} on, ${ms(r.allOff)} ms with all off.`;
    };
    $('#copy').onclick = () => {
      $('#out-text').select();
      if (navigator.clipboard) navigator.clipboard.writeText($('#out-text').value).catch(() => document.execCommand('copy'));
      else document.execCommand('copy');
    };
    $('#close').onclick = () => ($('#out').hidden = true);

    sync();
    $('#gpu').textContent = name.replace(/^ANGLE \((.*)\)$/, '$1');
    for (let i = 0; i < 6; i++) frame(1 / 60, true);
    $('#load').hidden = true;
    app.ready = true;
    requestAnimationFrame((t) => ((last = t), tick(t)));
    if (arg.get('bench')) $('#bench').click();
  }

  boot().catch((e) => {
    console.error(e);
    $('#load').hidden = true;
    $('#msg').textContent = e.message;
    $('#msg').hidden = false;
  });
})();
