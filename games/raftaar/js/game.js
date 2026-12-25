// Raftaar: Nau Duniya. Drive, choose a ring, cross all nine worlds before the clock runs out.
{
  const $ = (i) => document.getElementById(i),
    R = Render,
    { ss } = R,
    clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
    lerp = (a, b, t) => a + (b - a) * t;
  const MOON = 8,
    VMAX = 66,
    VBOOST = 90,
    BV = 29,
    BBOOST = 40;
  let best = { score: 0, worlds: 0, time: 0 };
  try {
    best = Object.assign(best, JSON.parse(localStorage.getItem('raftaar1') || '{}'));
  } catch (e) {}
  const M = Meta.s,
    RIV = [
      [
        [0.01, 0.3, 0.42],
        [0.95, 0.4, 0.04],
      ],
      [
        [0.86, 0.4, 0.01],
        [0.03, 0.03, 0.035],
      ],
      [
        [0.58, 0.6, 0.66],
        [0.2, 0.04, 0.48],
      ],
      [
        [0.05, 0.3, 0.1],
        [0.9, 0.9, 0.85],
      ],
      [
        [0.03, 0.03, 0.04],
        [0.9, 0.1, 0.05],
      ],
    ];
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let G,
    mode = 'title',
    keys = {},
    touch = { x: 0, on: false, boost: false },
    P = [],
    shake = 0,
    flash = [1, 1, 1, 0],
    fade = 1,
    autoQ = true,
    seed = (Date.now() % 1e6) | 0,
    msgT = 0;
  const D = () => WORLDS[G.w];
  function reset(demo, o = {}) {
    const sd = o.seed ?? ++seed,
      r = R.rng(seed + 7),
      lesson = !demo && !o.kind && !M.lesson;
    G = {
      r,
      demo,
      seed: sd,
      kind: o.kind || 'free',
      ghost: demo ? null : o.ghost || null,
      lesson: lesson ? 1 : 0,
      rec: [],
      c: { near: 0, coins: 0, drift: 0, over: 0, worlds: 1, boost: 0, clean: 0, air: 0 },
      hits: 0,
      mis: demo ? [] : Meta.missions(Math.random),
      dr: 0,
      ch: 0,
      kick: 0,
      flip: 0,
      s: 0,
      u: 0,
      vu: 0,
      v: 0,
      y: 0,
      vy: 0,
      air: 0,
      spin: 0,
      trick: 0,
      yaw: 0,
      rol: 0,
      pit: 0,
      t: 0,
      run: 0,
      time: 32,
      score: 0,
      boost: 55,
      boosting: false,
      w: 0,
      seen: [0],
      R0: -1e6,
      R1: 0,
      inv: 0,
      coins: 0,
      over: false,
      items: [],
      riv: [],
      next: [],
      cu: 0,
      hist: [],
      pass: 0,
      sidx: 1,
    };
    stage();
    for (let i = 0; i < 3; i++)
      G.riv.push({
        s: 34 + i * 30,
        u: [-3.4, 3.4, 0][i],
        v: 0,
        b: [54, 57, 60][i],
        c: RIV[i],
        spin: 0,
        done: false,
        yaw: 0,
      });
    P = [];
  }
  const mix = (a, b, c) =>
    ((Math.imul(a + 11, 73856093) ^ Math.imul(b + 1, 19349663) ^ Math.imul(c + 1, 83492791)) >>>
      0) >>>
    12;
  function stage(z0 = G.s) {
    const d = D(),
      len = d.len,
      r = R.rng(mix(G.seed, G.seen.length, G.w));
    G.z0 = z0;
    const left = WORLDS.map((_, i) => i).filter((i) => !G.seen.includes(i) && i != MOON);
    G.end = z0 + len;
    if (G.w == MOON) {
      G.next = [];
      G.R1 = 1e9;
    } else if (left.length == 0) {
      G.next = [MOON];
      G.R1 = 1e9;
    } else if (left.length == 1) {
      G.next = [left[0]];
      G.R1 = 1e9;
    } else {
      const a = left.splice((r() * left.length) | 0, 1)[0];
      const rest = left.filter((i) => WORLDS[i].risk != WORLDS[a].risk);
      const p = rest.length ? rest : left,
        b = p[(p.length * r()) | 0];
      G.next = r() < 0.5 ? [a, b] : [b, a];
      G.R1 = G.end;
    }
    // obstacles and coins, one row at a time
    const it = [],
      L = d.board ? [-9, -3, 3, 9] : [-4.9, -1.65, 1.65, 4.9];
    let lane = 1 + ((r() * 2) | 0);
    for (
      let z = z0 + (G.lesson ? 880 : G.w ? 170 : 130), n = 0;
      z < G.end - (d.board ? 120 : 175);
      z += d.rows * (0.85 + 0.3 * r()), n++
    ) {
      lane = clamp(lane + [-1, 0, 1][(r() * 3) | 0], 0, 3);
      const k = 1 + (r() < d.dense ? 1 : 0) + (d.risk == 3 && r() < 0.35 ? 1 : 0);
      const free = [0, 1, 2, 3].filter((i) => i != lane);
      for (let j = 0; j < k && free.length; j++) {
        const l = free.splice((r() * free.length) | 0, 1)[0];
        let t = d.kinds[(d.kinds.length * r()) | 0];
        if (j && t == 'ramp') t = 'rock';
        const mv = t == 'car' || t == 'taxi';
        it.push({
          t,
          z: z + (r() - 0.5) * 8,
          u: L[l] + (r() - 0.5) * 0.5,
          v: mv ? 16 + 12 * r() : 0,
          sd: r(),
          c: RIV[(r() * 5) | 0],
          s: t == 'spire' ? 1.6 + r() * 1.5 : t == 'rock' ? 0.9 + 0.5 * r() : 1,
        });
      }
      if (r() < 0.62) {
        const y = d.board ? 0.2 : 0;
        for (let j = 0; j < 5; j++) it.push({ t: 'coin', z: z - 8 + j * 4.2, u: L[lane], y, v: 0 });
      }
    }
    G.items = it;
    G.hud = 0;
  }
  function say(t, c) {
    if (G.lesson) return;
    $('mis').classList.remove('show');
    const m = $('msg');
    m.textContent = t;
    m.className = c || '';
    void m.offsetWidth;
    m.classList.add('show');
    msgT = 1.1;
  }
  let lastRun = null;
  function start(demo, o) {
    if (!demo) lastRun = o || null;
    reset(demo, o);
    mode = demo ? 'title' : 'play';
    document.body.dataset.m = mode;
    document.body.dataset.k = G.kind;
    Sound.world(0);
    if (!demo) {
      Sound.init();
      Sound.play(true);
      const m = $('mis');
      m.replaceChildren(
        ...G.mis.map((x) => {
          const e = document.createElement('span');
          e.textContent = x.text;
          return e;
        }),
      );
      m.classList.toggle('show', !G.lesson);
    } else title();
    fade = 0;
    hc = '';
    hud(true);
  }
  const daily = () => {
    const d = Meta.today(),
      b = M.day && M.day.d == d ? M.day : null;
    return { kind: 'daily', seed: d, ghost: b && b.g ? Meta.decode(b.g) : null };
  };
  function check() {
    for (const m of G.mis)
      if (!m.ok && G.c[m.k] >= m.n) {
        m.ok = true;
        G.score += 2000;
        if (mode == 'play') {
          say(m.text + ' ✓', 'good');
          Sound.win();
        }
      }
  }
  function finish(win) {
    if (G.over) return;
    G.over = true;
    G.win = win;
    Sound.play(false);
    if (win) {
      Sound.win();
      G.score += Math.round(G.time * 200) + 5000;
    }
    check();
    G.score = Math.round(G.score);
    if (G.demo) return;
    const n = G.seen.length,
      nb = G.score > best.score;
    best.score = Math.max(best.score, G.score);
    best.worlds = Math.max(best.worlds, n);
    if (win && (!best.time || G.run < best.time)) best.time = G.run;
    try {
      localStorage.setItem('raftaar1', JSON.stringify(best));
    } catch (e) {}
    G.rec.push([win ? G.end : G.s, G.u]);
    const me = Meta.prep({
      seed: G.seed,
      score: G.score,
      T: G.run,
      name: M.name,
      route: G.seen.slice(),
      p: G.rec,
    });
    G.me = me;
    G.can = !G.lesson0 && G.run > 1 && G.rec.length < 590;
    const ok = G.mis.filter((m) => m.ok).length,
      earn = G.coins + ok * 25;
    M.coins += earn;
    M.done += ok;
    let sub = nb ? 'New best score' : `Best ${best.score.toLocaleString('en-IN')}`;
    if (G.kind == 'daily') {
      const d = Meta.today();
      if (G.seed == d) {
        if (M.last != d) {
          M.streak = M.last == Meta.dayBefore(d) ? M.streak + 1 : 1;
          M.last = d;
        }
        const o = M.day && M.day.d == d ? M.day : null;
        if (!o || G.score > o.score) {
          M.day = { d, score: G.score, g: G.can ? Meta.encode(me) : '' };
          sub = 'Your best today';
        } else sub = `Your best today ${o.score.toLocaleString('en-IN')}`;
        if (M.streak > 1) sub += `, ${M.streak} days in a row`;
      }
    }
    Meta.save();
    let head = win ? 'Nau duniya, paar!' : 'Time’s up',
      txt = win
        ? `All nine worlds in ${G.run.toFixed(1)} seconds, with ${Math.max(0, G.time).toFixed(1)} to spare.`
        : `You reached ${n} of 9 worlds. ${n < 3 ? 'Hold Drift through a bend, then let go for a free boost.' : n < 5 ? 'Coins and close passes fill your boost.' : n < 8 ? 'Only head-on hits cost time. Scrapes don’t.' : 'One more ring and you were on the Moon.'}`;
    const g = G.ghost;
    if (g) {
      const w = win && g.win ? G.run < g.T : win ? true : g.win ? false : me.end > g.end,
        own = G.kind == 'daily';
      head = own
        ? w
          ? 'Faster than before'
          : 'Your ghost held on'
        : w
          ? `You beat ${g.name}`
          : `${g.name} wins`;
      txt =
        win && g.win
          ? `${Math.abs(G.run - g.T).toFixed(1)} seconds ${w ? 'faster' : 'slower'} over all nine worlds.`
          : `You got to world ${n}. ${own ? 'Your ghost' : g.name} ${g.win ? 'finished all nine' : 'got to world ' + g.route.length}.`;
    }
    setTimeout(
      () => {
        if (G.me !== me) return;
        mode = 'end';
        document.body.dataset.m = 'end';
        $('eh').textContent = head;
        $('es').textContent = txt;
        $('en').textContent = G.score.toLocaleString('en-IN');
        $('eb').textContent = sub;
        $('er').innerHTML = WORLDS.map((w, i) => dot(i)).join('');
        $('em').replaceChildren(
          ...G.mis.map((m) => {
            const e = document.createElement('span');
            e.className = m.ok ? 'ok' : '';
            e.textContent =
              (m.ok ? '✓ ' : '') +
              m.text +
              (m.ok ? '' : ` (${Math.min(m.n, Math.floor(G.c[m.k]))})`);
            return e;
          }),
        );
        $('ec').textContent = `+${earn} coins`;
        $('share').hidden = !G.can;
        $('nm').value = M.name;
        $('copy').textContent = 'Copy race link';
        $('out').hidden = true;
        $('again').textContent = g || G.kind == 'daily' ? 'Race again' : 'Drive again';
        Sound.quiet();
        $('again').focus({ preventScroll: true });
      },
      win ? 1800 : 900,
    );
  }
  const dot = (i) => {
    const w = WORLDS[i],
      c = 'rgb(' + w.ring.map((x) => Math.round(Math.pow(Math.min(1, x + 0.12), 0.7) * 255)) + ')';
    return `<i class="${G.seen.includes(i) ? 'on' : ''}" style="--c:${c}" title="${w.name}"></i>`;
  };
  function puff(z, u, y, vz, vu, vy, s, gs, life, c, a, add) {
    if (P.length < 260) P.push({ z, u, y, vz, vu, vy, s, gs, l: life, L: life, c, a, add });
  }
  function hitCar(pen, push, hard) {
    if (G.inv > 0 || G.over) return;
    G.v *= pen;
    G.vu += push;
    G.inv = hard ? 1.3 : 0.55;
    if (hard) G.dr = G.ch = 0;
    shake = hard ? 1 : 0.5;
    if (hard) {
      G.hits++;
      if (!G.demo) {
        if (!G.lesson) G.time -= 1.5;
        say('Crash  −1.5 s', 'bad');
      }
      Sound.hit();
    } else {
      Sound.scrape();
      if (!G.demo) say('Scrape', '');
    }
    for (let i = 0; i < (hard ? 14 : 7); i++)
      puff(
        G.s + 1.5,
        G.u - Math.sign(push) * 0.8,
        0.6 + G.y,
        20 + Math.random() * 14,
        (Math.random() - 0.5) * 14,
        Math.random() * 7,
        0.16,
        0.1,
        0.6,
        [2.4, 1.2, 0.3],
        0,
        1,
      );
    if (navigator.vibrate)
      try {
        navigator.vibrate(hard ? 60 : 20);
      } catch (e) {}
  }
  function ai(l = 2) {
    let bu = 0,
      bs = -1e9;
    const b = D().board,
      lim = b ? 12 : 5.2,
      F = G.R1 < 1e8 && G.end - G.s < 200;
    if (F)
      return clamp(((G.pick || (G.pick = G.r() < 0.5 ? -8 : 8)) - G.u) * 0.35 - G.vu * 0.05, -1, 1);
    for (let u = -lim; u <= lim; u += b ? 1.5 : 0.65) {
      let q = -Math.abs(u - G.u) * 0.35 - Math.abs(u) * 0.12;
      for (const i of G.items) {
        const dz = i.z - G.s;
        if (i.gone || dz < -3 || dz > (b ? 46 : 88)) continue;
        const du = Math.abs(i.u - u);
        if (i.t == 'coin') q += du < 1 ? 1.2 : 0;
        else if (i.t != 'ramp') {
          const w = i.t == 'spire' ? 3.2 : 2.5;
          if (du < w) q -= (w - du) * 30 * (1 - dz / 110);
        }
      }
      for (const v of G.riv) {
        const dz = v.s - G.s;
        if (dz > -4 && dz < 40 && Math.abs(v.u - u) < 2.4) q -= 22;
      }
      if (q > bs) {
        bs = q;
        bu = u;
      }
    }
    if (l < 2) {
      if (!(G.t < G.ht)) {
        G.ht = G.t + (l ? 0.22 : 0.4) + Math.random() * 0.2;
        G.hu = bu + (Math.random() - 0.5) * (l ? 1.2 : 2.2);
      }
      bu = G.hu;
    }
    return clamp((bu - G.u) * 0.62 - G.vu * 0.09, -1, 1);
  }
  let gp = { x: 0, b: 0, d: 0, st: 0 };
  function readPad() {
    let g = null;
    try {
      g = [...navigator.getGamepads()].find((x) => x && x.connected);
    } catch (e) {}
    if (!g) {
      gp.x = gp.b = gp.d = 0;
      return;
    }
    const B = (i) => g.buttons[i] && g.buttons[i].value > 0.3,
      x = g.axes[0] || 0;
    gp.x = Math.abs(x) > 0.14 ? x : (B(15) ? 1 : 0) - (B(14) ? 1 : 0);
    gp.b = B(0) || B(7);
    gp.d = B(1) || B(2) || B(5) || B(6);
    const st = B(9);
    if (st && !gp.st) {
      if (mode == 'play') pause(true);
      else if (mode == 'pause') pause(false);
      else if (mode == 'title' || mode == 'end') $(mode == 'title' ? 'go' : 'again').click();
    }
    gp.st = st;
  }
  const slide = (s) =>
    D().board
      ? (G.fly && G.air < 0.1) || (G.flip > 0.1 && G.flip < 5.9)
      : Math.abs(s) > 0.45 || (G.dr && G.ch < 0.8);
  function input() {
    if (G.demo || G.over) {
      const s = ai();
      return [s, G.demo && G.boost > 40, G.demo && !D().board && slide(s)];
    }
    if (self.__ai !== undefined) {
      const l = self.__ai,
        s = ai(l);
      return [
        s,
        l && G.boost > 30 && !(l < 2 && Math.sin(G.t * 0.6) < 0),
        l > 1 && !D().board && slide(s),
      ];
    }
    let s = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    if (!s && gp.x) s = gp.x;
    if (touch.on) s = touch.x;
    return [
      s,
      !!(keys.Space || keys.ArrowUp || keys.KeyW || touch.boost || gp.b),
      !!(keys.ShiftLeft || keys.ShiftRight || keys.ArrowDown || keys.KeyS || touch.drift || gp.d),
    ];
  }
  // first run: three short lessons with the clock stopped
  const TEACH = [
    ['Steer', 'Drag anywhere on the {side} side', 'Use the arrow keys, or A and D'],
    ['Boost', 'Hold the Boost button', 'Hold Space'],
    ['Drift', 'Hold Drift while you steer, then let go', 'Hold Shift while you steer, then let go'],
  ];
  function lesson(st, dt) {
    if (G.lesson == 1) G.lesson0 = true;
    const i = G.lesson - 1,
      t = TEACH[i];
    if (G.lt !== G.lesson) {
      G.lt = G.lesson;
      G.lp = 0;
      $('teach').querySelector('b').textContent = t[0];
      $('teach').querySelector('span').textContent = t[mob ? 1 : 2].replace(
        '{side}',
        M.left ? 'right' : 'left',
      );
      $('teach').classList.add('show');
    }
    if (i == 0) G.lp += Math.abs(st) > 0.35 ? dt : 0;
    else if (i == 1) {
      G.boost = Math.max(G.boost, 50);
      G.lp += G.boosting ? dt : 0;
    } else G.lp = G.c.drift ? 9 : 0;
    if (G.lp > (i == 0 ? 0.7 : 0.6) || G.s > 870) {
      if (G.lesson < 3 && G.s < 870) {
        G.lesson++;
        Sound.coin(G.lesson);
      } else {
        if (G.lesson == 3) {
          M.lesson = 1;
          Meta.save();
        }
        G.lesson = 0;
        $('teach').classList.remove('show');
        say('Clock’s running', 'good');
      }
    }
  }
  function step(dt) {
    const d = D(),
      b = d.board,
      [st0, bo, dr] = input();
    G.t += dt;
    if (G.lesson) lesson(st0, dt);
    if (!G.over && !G.demo && !G.lesson) {
      G.run += dt;
      while (G.rec.length + 1 <= G.run) G.rec.push([G.s, G.u]);
      const a = Math.ceil(G.time);
      G.time -= dt;
      if (G.time < 5.5 && Math.ceil(G.time) != a && G.time > 0) Sound.tick();
      if (G.time <= 0) {
        G.time = 0;
        finish(false);
      }
    }
    G.st = lerp(
      G.st || 0,
      st0,
      1 - Math.exp(-dt * 11 * (touch.on ? 1.3 : clamp(M.sens, 0.6, 1.6))),
    );
    const st = G.st;
    const can = bo && G.boost > 1 && !G.over && (G.y <= 0.05 || b);
    // drift: hold through a bend, let go for a free boost
    if (!b && dr && G.y <= 0.05 && !G.over && G.v > 32 && (G.dr || Math.abs(st) > 0.25)) {
      if (!G.dr) {
        G.dr = Math.sign(st);
        G.ch = 0;
        Sound.near();
      }
      G.ch += dt * (st * G.dr > 0.1 ? 1 : 0.55);
      G.v *= Math.exp(-dt * 0.05);
      if (Math.random() < 0.7) {
        const c =
          G.ch > 1.2
            ? [2.6, 0.5, 1.6]
            : G.ch > 0.75
              ? [2.8, 1.2, 0.2]
              : G.ch > 0.35
                ? [0.5, 1.4, 3]
                : [0.9, 0.9, 0.9];
        puff(
          G.s - 1.6,
          G.u - G.dr * 0.8,
          0.12,
          G.v * 0.6,
          -G.dr * (2 + Math.random() * 3),
          1 + Math.random() * 3,
          0.13,
          0.1,
          0.3,
          c,
          0,
          1,
        );
      }
    } else if (G.dr) {
      const l = G.ch > 1.2 ? 3 : G.ch > 0.75 ? 2 : G.ch > 0.35 ? 1 : 0;
      if (l && !b) {
        G.kick = [0, 0.5, 0.85, 1.3][l];
        G.score += 150 * l * d.risk;
        G.c.drift++;
        Sound.boost();
        if (!G.demo)
          say(
            ['', 'Drift boost', 'Big drift boost', 'Full drift boost'][l] +
              '  +' +
              150 * l * d.risk,
            'good',
          );
      }
      G.dr = G.ch = 0;
    }
    G.kick = Math.max(0, G.kick - dt);
    const hot = can || G.kick > 0;
    if (can && !G.boosting) Sound.boost();
    G.boosting = hot;
    if (can) G.c.boost += dt;
    if (can) G.boost = Math.max(0, G.boost - dt * (G.w == 4 ? 17 : 32));
    const top =
      (b ? (hot ? BBOOST : BV) : hot ? VBOOST : VMAX) * (G.over ? (G.win ? 0.55 : 0.0) : 1);
    G.v += (top - G.v) * (1 - Math.exp(-dt * (G.over ? 1.1 : hot ? 1.7 : b ? 1.1 : 0.75)));
    const R1 = [G.R0, G.R1];
    const hw = b ? 18 : R.HW(G.s, R1);
    // sideways
    const grip = (G.y > 0.1 ? 1.1 : d.grip) * (b ? 0.8 : G.dr ? 0.8 : 1);
    const want = st * (b ? 15 : G.dr ? 13 : 21) * clamp(G.v / (b ? 20 : 42), 0.15, 1.15);
    G.vu += (want - G.vu) * (1 - Math.exp(-dt * grip));
    if (!b && G.y <= 0.05) G.vu -= R.RXdd(G.s) * G.v * G.v * 0.3 * dt * (d.grip < 4 ? 1.4 : 1);
    G.u += G.vu * dt;
    const edge = hw - 1.0;
    if (Math.abs(G.u) > edge) {
      const sg = Math.sign(G.u);
      if (b) {
        G.u = sg * edge;
        G.vu *= -0.2;
      } else {
        const deep = Math.abs(G.u) - edge;
        if (d.walls || deep > 1.5) {
          G.u = sg * (edge + (d.walls ? 0 : 1.5));
          if (G.vu * sg > 5) hitCar(0.84, -sg * 9);
          else {
            G.vu = -sg * 1.5;
            G.v *= Math.exp(-dt * 0.8);
          }
          if (Math.random() < 0.5)
            puff(
              G.s + 1,
              G.u + sg * 0.9,
              0.5,
              30,
              -sg * 3,
              3,
              0.12,
              0,
              0.35,
              [2.4, 1.3, 0.4],
              0,
              1,
            );
        } else {
          G.v *= Math.exp(-dt * 0.85);
          shake = Math.max(shake, 0.22);
        }
      }
    }
    G.s += G.v * dt;
    // height: road, ramps and waves
    let gy = 0;
    if (b) {
      gy = R.wave(G.u, G.s, G.t, R1) + 0.12;
      const vg = (gy - (G.gy ?? gy)) / Math.max(dt, 1e-3);
      if (G.y <= gy + 0.02 && !G.fly) {
        const slip = vg < (G.lvg || 0) - d.grav * dt * 2.2 && (G.lvg || 0) > 3.4;
        if (slip) {
          G.fly = true;
          G.vy = G.lvg * 1.08 + (can ? 2.6 : 0);
          G.air = 0;
          G.trick = 0;
          Sound.jump();
        } else {
          G.y = gy;
          G.vy = vg;
        }
      }
      G.lvg = vg;
      G.gy = gy;
    } else G.gy = undefined;
    if (G.fly || (!b && (G.y > 0 || G.vy > 0))) {
      G.air += dt;
      G.vy -= d.grav * dt;
      G.y += G.vy * dt;
      if (b) G.trick += st * dt * 7.5;
      if (dr && (b || G.w == MOON) && !G.over) G.flip += dt * 7.2;
      if (G.y <= gy) {
        const a = G.air;
        G.y = gy;
        G.vy = 0;
        G.fly = false;
        Sound.land();
        shake = Math.max(shake, 0.35);
        const spins = Math.round(Math.abs(G.trick) / 6.283),
          flips = Math.round(G.flip / 6.283),
          bad = G.flip > 0.3 && Math.abs(G.flip - flips * 6.283) > 1.15;
        G.flip = 0;
        if (a > 0.8) G.c.air++;
        if (bad && !G.over) {
          G.v *= 0.5;
          shake = 0.8;
          G.inv = 0.6;
          Sound.hit();
          if (!G.demo) say('Wipe-out', 'bad');
        } else if (a > 0.55) {
          const p = Math.round(a * 220) * (1 + spins + 2 * flips) * d.risk;
          G.score += p;
          G.boost = Math.min(100, G.boost + 14 + spins * 16 + flips * 25);
          if (!G.demo)
            say(
              (flips
                ? `${flips > 1 ? flips + ' flips' : 'Flip'}  `
                : spins
                  ? `${spins * 360}° spin  `
                  : a > 1.6
                    ? 'Huge air  '
                    : 'Air  ') +
                '+' +
                p,
              'good',
            );
        }
        G.air = 0;
        G.trick = 0;
        for (let i = 0; i < 16; i++)
          puff(
            G.s - 0.5,
            G.u + (Math.random() - 0.5) * 1.6,
            gy + 0.1,
            G.v * 0.5,
            (Math.random() - 0.5) * 8,
            2 + Math.random() * 5,
            0.5,
            2.2,
            0.8,
            b ? [0.9, 0.95, 1] : G.w == MOON ? [0.5, 0.5, 0.52] : [0.6, 0.45, 0.32],
            0.35,
          );
      }
    }
    // attitude
    const slip = G.vu / Math.max(12, G.v);
    G.yaw = lerp(
      G.yaw,
      slip * (b ? 1.1 : 1.05) + (b ? 0 : G.dr * 0.36 + st * 0.1 * (d.grip < 4 ? 2.6 : 1)),
      1 - Math.exp(-dt * 9),
    );
    if (b) {
      const e = 1.2,
        n = R.wave(G.u, G.s + e, G.t, R1),
        q = R.wave(G.u, G.s - e, G.t, R1);
      G.pit = lerp(
        G.pit,
        G.fly ? clamp(G.vy * 0.05, -0.4, 0.55) : Math.atan2(n - q, 2 * e) * 0.8 + 0.06,
        1 - Math.exp(-dt * 8),
      );
      G.rol = lerp(G.rol, -st * 0.35, 1 - Math.exp(-dt * 6));
    } else {
      G.pit =
        lerp(G.pit, G.y > 0.05 ? clamp(G.vy * 0.022, -0.16, 0.2) : 0, 1 - Math.exp(-dt * 9)) +
        Math.sin(G.t * 43) * 0.0009;
      G.rol = lerp(G.rol, st * 0.035, 1 - Math.exp(-dt * 8));
    }
    G.spin += (G.v * dt) / 0.35;
    G.inv = Math.max(0, G.inv - dt);
    G.score += G.over ? 0 : G.v * dt * d.risk * (G.boosting ? 1.6 : 1) * 0.6;
    // things on the road
    for (const i of G.items) {
      if (i.gone) continue;
      i.z += i.v * dt;
      if (i.t == 'car' || i.t == 'taxi') i.spin = (i.spin || 0) + (i.v * dt) / 0.35;
      const dz = i.z - G.s,
        du = Math.abs(i.u - G.u);
      if (dz < -14) {
        i.gone = 1;
        continue;
      }
      if (dz > 9) continue;
      const y0 = i.t == 'coin' ? (b ? gyAt(i) + i.y : 0) : 0;
      if (i.t == 'coin') {
        if (Math.abs(dz) < 2.6 && du < 1.55 && Math.abs(G.y - y0) < 2.6) {
          i.gone = 1;
          G.coins++;
          G.c.coins++;
          G.boost = Math.min(100, G.boost + 3);
          G.score += 50 * d.risk;
          Sound.coin(G.coins);
          puff(i.z, i.u, 1 + y0, G.v, 0, 1, 0.9, 1.5, 0.25, [1.6, 1.1, 0.25], 0, 1);
        }
        continue;
      }
      if (i.t == 'ramp') {
        if (Math.abs(dz) < 2.2 && du < 2.2 && G.y < 0.3 && !i.used) {
          i.used = 1;
          G.vy = Math.min(11, 5.2 + G.v * 0.055);
          G.y = 0.35;
          G.air = 0;
          Sound.jump();
        }
        continue;
      }
      const mv = i.v > 0,
        hz = mv ? 4.2 : i.t == 'barrier' ? 2.4 : 2.1 + i.s * 0.5,
        hu = mv
          ? 1.78
          : i.t == 'barrier'
            ? 2.15
            : i.t == 'spire'
              ? 1.1 + i.s * 0.75
              : 0.85 + i.s * 0.75;
      const top_ = mv ? 1.25 : i.t == 'spire' ? 5 : 1.5;
      if (
        Math.abs(dz) < hz &&
        du < hu &&
        G.y - (b ? gy : 0) < top_ &&
        (!b || G.y < gy + 1.3 || i.t == 'spire')
      ) {
        if (G.inv <= 0) {
          const hard = du < hu * 0.62;
          hitCar(
            hard ? (mv ? 0.58 : 0.46) : 0.86,
            Math.sign(G.u - i.u || 1) * (hard ? 8 : 6),
            hard,
          );
          if (!hard) i.p = 1;
          if (mv) i.v = Math.max(i.v, G.v + 8);
          else if (i.t != 'spire' && hard) i.gone = i.t == 'barrier' || i.t == 'buoy' ? 1 : 0;
        }
      } else if (dz < -hz && !i.p) {
        i.p = 1;
        if (du < hu + 1.25 && G.inv <= 0 && !G.over) {
          G.c.near++;
          G.boost = Math.min(100, G.boost + 7);
          G.score += 120 * d.risk;
          if (!G.demo) {
            say('Close!  +' + 120 * d.risk, 'good');
          }
          Sound.near();
        }
      }
    }
    // rivals
    for (const v of G.riv) {
      if (v.done) continue;
      const tgt = (b ? BV - 3 : v.b) + clamp((G.s - v.s) * 0.1, -9, 16);
      v.v += (tgt - v.v) * (1 - Math.exp(-dt * 0.9));
      let tu = v.u;
      for (const i of G.items) {
        const dz = i.z - v.s;
        if (
          !i.gone &&
          i.t != 'coin' &&
          i.t != 'ramp' &&
          dz > 0 &&
          dz < 34 &&
          Math.abs(i.u - v.u) < 2.6
        )
          tu = i.u + (i.u > 0 ? -3.6 : 3.6);
      }
      tu = clamp(tu, b ? -10 : -5, b ? 10 : 5);
      v.vu = lerp(v.vu || 0, clamp((tu - v.u) * 2, -7, 7), 1 - Math.exp(-dt * 5));
      v.u += v.vu * dt;
      v.s += v.v * dt;
      v.yaw = v.vu / Math.max(20, v.v);
      v.spin += (v.v * dt) / 0.35;
      const dz = v.s - G.s;
      if (Math.abs(dz) < 4.2 && Math.abs(v.u - G.u) < 1.8 && G.y < 1.2 && !b) {
        const s = Math.sign(G.u - v.u || 1);
        G.vu += s * 5;
        v.u -= s * 0.5;
        if (G.inv <= 0) {
          G.v *= 0.93;
          G.inv = 0.4;
          shake = Math.max(shake, 0.4);
          Sound.near();
        }
      }
      const ah = dz > 0;
      if (v.ah === true && !ah && !G.over) {
        G.score += 500;
        G.c.over++;
        if (!G.demo) say('Overtake  +500', 'good');
      }
      v.ah = ah;
      if (v.s > G.end - 2 && G.w != MOON) v.done = true;
    }
    G.pos = 1 + G.riv.filter((v) => v.done || v.s > G.s).length;
    // dust, spray and boost flames
    const sp = G.v / VMAX,
      c = [
        [0.3, 0.27, 0.42],
        [0.62, 0.42, 0.29],
        [0.85, 0.88, 0.95],
        [0.9, 0.95, 1],
        [0.2, 0.45, 0.55],
        [0.14, 0.09, 0.08],
        [0.36, 0.34, 0.33],
        [0.25, 0.15, 0.06],
        [0.42, 0.42, 0.45],
      ][G.w];
    if (G.y <= gy + 0.05 && Math.random() < (R.quality ? 1 : 0.5) * (b ? 1 : sp))
      for (const s of b ? [-0.3, 0.3, 0] : [-0.8, 0.8])
        puff(
          G.s - (b ? 1.1 : 1.9),
          G.u + s,
          gy + 0.12,
          G.v * (b ? 0.35 : 0.45),
          s * (b ? 6 : 2) + (Math.random() - 0.5) * 2,
          b ? 1.5 + Math.random() * 2.6 : 0.7 + Math.random(),
          b ? 0.3 : 0.35,
          b ? 2.2 : 2.6,
          b ? 0.8 : 0.55 + Math.random() * 0.3,
          c,
          (b ? 0.3 : [0.16, 0.28, 0.24, 0, 0.06, 0.16, 0.18, 0.05, 0.16][G.w]) *
            (Math.abs(slip) > 0.12 ? 1.6 : 1),
        );
    if (!G.demo && !G.over) check();
    if (hot && !b)
      for (const s of [-0.13, 0.13])
        puff(
          G.s - 2.35,
          G.u + s,
          0.47 + G.y,
          G.v * 0.86,
          0,
          0,
          0.26,
          0.2,
          0.09,
          [1.2, 1.7, 3.4],
          0,
          1,
        );
    for (const p of P) {
      p.l -= dt;
      p.z += p.vz * dt;
      p.u += p.vu * dt;
      p.y += p.vy * dt;
      p.vz *= Math.exp(-dt * 2.4);
      p.vu *= Math.exp(-dt * 2);
      p.vy -= (p.add ? 9 : 1.2) * dt;
      p.s += p.gs * dt;
    }
    P = P.filter((p) => p.l > 0);
    // ring
    if (G.w == MOON) {
      if (G.s > G.end && !G.over)
        if (G.demo) start(true);
        else finish(true);
    } else if (G.s >= G.end) cross();
  }
  const gyAt = (i) => R.wave(i.u, i.z, G.t, [G.R0, G.R1]);
  function cross() {
    const two = G.next.length > 1;
    let n = G.next[0];
    if (two) {
      if (Math.abs(G.u) < 1.4) {
        G.u = (G.u < 0 ? -1 : 1) * 4;
        hitCar(0.75, G.u * 2);
      }
      n = G.next[G.u < 0 ? 0 : 1];
    } else G.u = clamp(G.u, -5, 5);
    const rel = G.v / (D().board ? BV : VMAX),
      add = WORLDS[n].time;
    if (!G.hits) G.c.clean++;
    G.hits = 0;
    G.c.worlds++;
    G.dr = G.ch = G.flip = 0;
    const zEnd = G.end;
    G.w = n;
    G.seen.push(n);
    G.R0 = two ? G.end : -1e6;
    G.pick = 0;
    const d = D();
    if (!G.demo) {
      G.time += n == MOON ? 22 : add;
      say(`+${n == MOON ? 22 : add} s`, 'good');
    }
    G.v = (d.board ? BV : VMAX) * clamp(rel, 0.6, 1.1);
    G.y = G.vy = 0;
    G.fly = false;
    G.gy = undefined;
    G.lvg = 0;
    G.score += 1000 * d.risk;
    flash = [...d.ring.map((x) => x * 0.8 + 0.3), 1];
    shake = 0.5;
    Sound.ring();
    Sound.world(n);
    stage(zEnd);
    const cut = G.seen.length % 3;
    G.riv.forEach((v, i) => {
      v.done = false;
      v.s = G.s + (v.ah === false && i != cut ? -1 : 1) * (16 + i * 22);
      v.u = [-3.4, 3.4, 0][i];
      v.v = G.v * 0.9;
      v.ah = v.s > G.s;
    });
    G.hud = 0;
  }
  function scene(dt) {
    const d = D(),
      b = d.board,
      port = innerHeight > innerWidth;
    const s = G.s,
      RX = R.RX,
      RY = R.RY;
    const back = b ? (port ? 8.6 : 7.4) : (port ? 8.2 : 6.9) + (G.boosting ? 0.9 : 0),
      camH = b ? 3.0 : 2.55;
    G.cu = lerp(G.cu, G.u * (b ? 0.9 : 0.86), 1 - Math.exp(-dt * 7));
    G.cy = lerp(G.cy || 0, G.y * (b ? 0.75 : 0.7), 1 - Math.exp(-dt * (b ? 6 : 9)));
    const cz = s - back;
    shake *= calm ? 0 : Math.exp(-dt * 5);
    const sh = shake * 0.22 + (G.boosting ? 0.02 : 0);
    const j = (i) => (R.n2(G.t * 19 + i * 9, i) - 0.5) * 2 * sh;
    const p = [RX(cz) + G.cu + j(1), RY(cz) + camH + G.cy + j(2), cz];
    if (b) p[1] = Math.max(p[1], RY(cz) + R.wave(G.cu, cz, G.t, [G.R0, G.R1]) + 1.4);
    const tz = s + (port ? 17 : 13),
      g = [RX(tz) + lerp(G.cu, G.u, 0.4) * 1, RY(tz) + (port ? 1.9 : 1.5) + G.cy * 0.8, tz];
    let f = [g[0] - p[0], g[1] - p[1], g[2] - p[2]],
      l = Math.hypot(...f);
    f = f.map((x) => x / l);
    const ro = -G.vu * 0.0035 + j(3) * 0.05;
    let r = [f[2], 0, -f[0]];
    l = Math.hypot(...r);
    r = r.map((x) => x / l);
    let u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
    const cr = Math.cos(ro),
      sr = Math.sin(ro);
    const r2 = r.map((x, i) => x * cr + u[i] * sr);
    u = u.map((x, i) => x * cr - r[i] * sr);
    G.fov = lerp(
      G.fov || 60,
      (port ? 76 : 58) + (G.boosting ? 11 : 0) + G.v * 0.05,
      1 - Math.exp(-dt * 4),
    );
    const cars = [],
      dyn = {},
      pts = [],
      put = (m, u, y, z, yaw, sx, sy, sz, k = 0, c = [1, 1, 1], sd = 0.5) =>
        (dyn[m] = dyn[m] || []).push([u, y, z, yaw, sx, sy, sz, k, ...c, -sd - 0.01]);
    const wp = (u, y, z) => [RX(z) + u, RY(z) + y, z],
      ry = (z) => Math.atan(R.RXd(z)),
      rp = (z) => Math.atan(R.RYd(z));
    const glow = (u, y, z, s, c) => pts.push(...wp(u, y, z), s, ...c, 0);
    const blink = G.inv > 0 && !G.over && Math.floor(G.t * 14) % 2;
    if (!blink)
      cars.push({
        k: b ? 'board' : 'car',
        p: wp(G.u, G.y, s),
        yaw: ry(s) + G.yaw + (b ? G.trick : 0),
        pit: rp(s) + G.pit + G.flip,
        rol: G.rol,
        c1: Meta.PAINT[M.paint][2],
        c2: Meta.PAINT[M.paint][3],
        spin: G.spin,
        st: G.st * 0.28,
        fl: G.boosting ? 1.6 : 0,
      });
    if (!b) {
      for (const q of [-0.65, 0.65])
        glow(G.u + q, G.y + 0.72, s - 2.45, d.night ? 0.75 : 0.35, [0.8, 0.03, 0.02]);
      if (!d.night || 1) pts.push(...wp(G.u, 0.05, s), 2.4, 0, 0, 0, G.y > 0.3 ? 0.12 : 0.3);
    }

    let tag = null;
    const gg = G.ghost && !G.over ? Meta.at(G.ghost, G.run) : null;
    if (gg && gg.w == G.w) {
      const z = G.z0 + gg.rel,
        dz = z - s;
      if (dz > -14 && dz < 320) {
        const y = b ? R.wave(gg.u, z, G.t, [G.R0, G.R1]) + 0.12 : 0;
        const close = Math.abs(dz) < 5 && Math.abs(gg.u - G.u) < 2;
        if (!close || Math.floor(G.t * 10) % 3 == 0)
          cars.push({
            k: b ? 'board' : 'car',
            p: wp(gg.u, y, z),
            yaw: ry(z),
            pit: b ? 0.08 : rp(z),
            c1: [0.1, 0.62, 0.72],
            c2: [0.95, 0.98, 1],
            spin: z / 0.35,
            fl: 0.5,
            lod: dz > 34 ? 1 : 0,
          });
        for (const q of [-0.7, 0, 0.7])
          glow(gg.u + q, y + 0.5, z - 2.3, 0.7 + dz * 0.008, [0.08, 0.5, 0.6]);
        if (dz > -3) tag = wp(gg.u, b ? y + 5.4 : y + 2.0, z);
      }
    }
    for (const v of G.riv) {
      const dz = v.s - s;
      if (v.done || dz < -16 || dz > 300) continue;
      const y = b ? R.wave(v.u, v.s, G.t, [G.R0, G.R1]) + 0.12 : 0;
      cars.push({
        k: b ? 'board' : 'car',
        p: wp(v.u, y, v.s),
        yaw: ry(v.s) + v.yaw,
        pit: b ? 0.08 : rp(v.s),
        c1: v.c[0],
        c2: v.c[1],
        spin: v.spin,
        lod: Math.abs(dz) > 34 ? (dz > 90 ? 2 : 1) : 0,
      });
      if (!b)
        for (const q of [-0.65, 0.65])
          glow(v.u + q, 0.72, v.s - 2.45, 0.5 + dz * 0.008, [0.8, 0.03, 0.02]);
    }
    for (const i of G.items) {
      const dz = i.z - s;
      if (i.gone || dz < -12 || dz > (i.t == 'coin' ? 170 : 330)) continue;
      const y = b ? gyAt(i) : 0;
      if (i.t == 'car') {
        cars.push({
          k: 'car',
          p: wp(i.u, 0, i.z),
          yaw: ry(i.z),
          pit: rp(i.z),
          c1: i.c[0],
          c2: i.c[1],
          spin: i.spin || 0,
          lod: dz > 30 ? (dz > 80 ? 2 : 1) : 0,
        });
        for (const q of [-0.65, 0.65])
          glow(i.u + q, 0.72, i.z - 2.45, 0.4 + dz * 0.008, [0.7, 0.03, 0.02]);
      } else if (i.t == 'taxi') {
        put('taxi', i.u, 0, i.z, 0, 1, 1, 1);
        for (const q of [-0.62, 0.62])
          glow(i.u + q, 0.66, i.z - 2.2, 0.4 + dz * 0.008, [0.7, 0.03, 0.02]);
      } else if (i.t == 'coin')
        put(
          'coin',
          i.u,
          y + i.y + 0.1 * Math.sin(G.t * 4 + i.z),
          i.z,
          G.t * 3.2 + i.z * 0.2,
          1,
          1,
          1,
        );
      else if (i.t == 'rock')
        put(
          'rock',
          i.u,
          -0.1,
          i.z,
          i.sd * 6,
          i.s * 1.15,
          i.s * 1.25,
          i.s * 1.15,
          6,
          G.w == 5
            ? [0.09, 0.06, 0.055]
            : G.w == MOON
              ? [0.33, 0.32, 0.34]
              : G.w == 2
                ? [0.24, 0.24, 0.27]
                : [0.6, 0.27, 0.14],
          i.sd,
        );
      else if (i.t == 'spire')
        put(
          'rock',
          i.u,
          y * 0.2 - 0.8,
          i.z,
          i.sd * 6,
          i.s,
          i.s * 2.6,
          i.s,
          6,
          [0.2, 0.17, 0.15],
          i.sd,
        );
      else if (i.t == 'barrier') put('barrier', i.u, 0, i.z, 0, 1, 1, 1, 5);
      else if (i.t == 'buoy') put('buoy', i.u, y, i.z, G.t * 0.5, 1.1, 1.1, 1.1);
      else if (i.t == 'ramp') put('ramp', i.u, 0, i.z, 0, 1, 1, 1);
    }
    const rings = G.next.map((w, i) => {
      const two = G.next.length > 1;
      return { z: G.end, u: two ? (i ? 8 : -8) : 0, y: 4.4, r: two ? 6.7 : 6.9, w };
    });
    for (const g of rings)
      if (g.z - s < 700)
        put(
          'ring',
          g.u,
          g.y,
          g.z,
          0,
          g.r,
          g.r,
          g.r,
          0,
          WORLDS[g.w].ring.map((x) => x * 0.8 + 0.1),
        );
    if (G.w == MOON) put('finish', 0, 0, G.end, 0, 1, 1, 1);
    if (G.w == 4) {
      const z = s + 46 + 30 * Math.sin(G.t * 0.11);
      cars.push({
        k: 'whale',
        p: wp(20, 8 + Math.sin(G.t * 0.7), z),
        yaw: ry(z) - 0.1,
        pit: 0.1 * Math.sin(G.t * 0.9),
        rol: -0.15,
        c1: [0.1, 0.14, 0.17],
        lod: 2,
      });
    }
    for (const p of P) {
      const a = p.l / p.L;
      p.add
        ? pts.push(...wp(p.u, p.y, p.z), p.s * 2, ...p.c.map((x) => x * a), 0)
        : pts.push(...wp(p.u, p.y, p.z), p.s * 2, ...p.c, Math.max(0.004, p.a * a));
    }

    {
      const e = $('gtag');
      let on = false;
      if (tag && mode == 'play') {
        const nm = G.kind == 'daily' ? 'Your best' : G.ghost.name;
        if (e.textContent != nm) e.textContent = nm;
        const q = tag.map((x, i) => x - p[i]),
          dt3 = (a) => q[0] * a[0] + q[1] * a[1] + q[2] * a[2],
          w = dt3(f),
          ty = Math.tan((G.fov * Math.PI) / 360);
        if (w > 2) {
          const X = 0.5 + (0.5 * dt3(r2)) / ((w * ty * innerWidth) / innerHeight),
            Y = 0.5 - (0.5 * dt3(u)) / (w * ty);
          if (X > 0.02 && X < 0.98 && Y > 0.12) {
            on = true;
            e.style.transform = `translate(${X * innerWidth}px,${Y * innerHeight}px) translate(-50%,-100%)`;
          }
        }
      }
      e.style.opacity = on ? 1 : 0;
    }
    for (const k in dyn) dyn[k] = dyn[k].map((x) => new Float32Array(x));
    flash[3] *= Math.exp(-dt * 4.2);
    fade = Math.min(1, fade + dt * 1.8);
    return {
      t: G.t,
      w: G.w,
      R: [G.R0, G.R1],
      cam: { p, f, r: r2, u, fov: G.fov },
      rings,
      fork: G.next.length > 1 ? 1 : 0,
      cars,
      dyn,
      pts,
      v: G.v,
      blur: calm ? 0 : (G.boosting ? 0.1 : 0) + clamp((G.v - (b ? 26 : 58)) * 0.0022, 0, 0.06),
      fade,
      flash,
    };
  }
  // ---- heads-up display
  let hc = '';
  function hud(force) {
    if (mode != 'play') return;
    const d = D(),
      t = Math.max(0, G.time);
    $('time').textContent = t.toFixed(1);
    $('time').className = t < 6 ? 'low' : '';
    $('score').textContent = Math.round(G.score).toLocaleString('en-IN');
    $('pos').textContent = ['1st', '2nd', '3rd', '4th'][G.pos - 1] || '';
    $('spd').textContent = Math.round(G.v * 3.9);
    $('bar').style.transform = `scaleX(${G.boost / 100})`;
    $('bst').className = G.boosting ? 'on' : G.boost < 12 ? 'dry' : '';
    $('bbtn').style.setProperty('--f', G.boost.toFixed(0) + '%');
    {
      const fl = d.board || (G.w == MOON && G.y > 0.3),
        x = fl ? 'Flip' : 'Drift';
      if ($('dbtn').textContent != x) $('dbtn').textContent = x;
    }
    if (G.t > 5.5) $('mis').classList.remove('show');
    duel();
    $('prog').style.transform = `scaleX(${clamp((G.s - G.z0) / (G.end - G.z0), 0, 1)})`;
    const k = G.seen.join();
    if (k != hc || force) {
      hc = k;
      $('wd').innerHTML = WORLDS.map((_, i) => dot(i)).join('');
      $('wn').textContent = d.name;
      $('tw').textContent = d.twist;
      $('intro').classList.remove('show');
      void $('intro').offsetWidth;
      $('intro').classList.add('show');
      G.it0 = G.t;
      $('pick').innerHTML = G.next
        .map((n, i) => {
          const w = WORLDS[n],
            c =
              'rgb(' +
              w.ring.map((x) => Math.round(Math.pow(Math.min(1, x + 0.12), 0.7) * 255)) +
              ')';
          return `<div style="--c:${c}"><b lang="hi">${w.hi}</b><strong>${w.name}</strong><span>${w.twist}</span><em>${n == MOON ? 'Finish line' : `Risk ${'●'.repeat(w.risk)}${'○'.repeat(3 - w.risk)} &nbsp;+${w.time} s, ×${w.risk}`}</em></div>`;
        })
        .join('');
    }
    const near = G.next.length && G.end - G.s < (d.board ? 250 : 460) && !G.over;
    $('pick').classList.toggle('show', !!near);
    if (near || G.t - (G.it0 || 0) > 3.1) $('intro').classList.remove('show');
    if (near && G.next.length > 1)
      [...$('pick').children].forEach((e, i) => e.classList.toggle('sel', (G.u < 0 ? 0 : 1) == i));
  }
  function duel() {
    const g = G.ghost,
      e = $('duel');
    if (!g) {
      e.textContent = '';
      return;
    }
    const me = G.seen.length - 1 + clamp((G.s - G.z0) / (G.end - G.z0), 0, 1),
      t = Meta.when(g, me),
      n = G.kind == 'daily' ? 'Your best' : g.name;
    const x =
      t === null
        ? `${n} is out. Keep going`
        : `${n} ${Math.abs(G.run - t).toFixed(1)} s ${G.run > t ? 'ahead' : 'behind'}`;
    if (e.textContent != x) {
      e.textContent = x;
      e.className = t === null || G.run <= t ? 'up' : '';
    }
  }
  // ---- loop
  let last = 0,
    acc = [],
    paused = false;
  function tick(now) {
    requestAnimationFrame(tick);
    let dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    if (self.__hold) return;
    readPad();
    run(dt);
  }
  function run(dt, n) {
    if (mode == 'pause') return;
    const k = n || Math.max(1, Math.ceil(dt / 0.0125));
    for (let i = 0; i < k; i++) step(dt / k);
    R.frame(scene(dt));
    Sound.engine(G.over && mode == 'end' ? 0 : G.demo ? 0 : G.v, G.boosting, D().board, G.fly);
    hud();
    if (msgT > 0 && (msgT -= dt) <= 0) $('msg').classList.remove('show');
    if (autoQ && !self.__hold) {
      acc.push(dt);
      if (acc.length >= 50) {
        const a = acc.reduce((x, y) => x + y) / 50;
        acc = [];
        if (a > 0.0235) {
          if (R.scale > 0.62) R.scale = Math.max(0.6, R.scale * 0.86);
          else if (R.quality > 0) {
            R.quality = R.quality - 1;
            R.scale = 0.8;
          }
        } else if (a < 0.0175 && R.scale < 1) R.scale = Math.min(1, R.scale * 1.05);
      }
    }
  }
  function pause(v) {
    if (v && mode == 'play') {
      mode = 'pause';
      Sound.suspend();
    } else if (!v && mode == 'pause') {
      mode = 'play';
      Sound.resume();
      last = performance.now();
    }
    document.body.dataset.m = mode;
  }
  const typing = (e) => /INPUT|TEXTAREA/.test(e.target.tagName || '');
  addEventListener('keydown', (e) => {
    if (typing(e)) {
      if (e.code == 'Enter' && e.target.id == 'code') $('join').click();
      return;
    }
    if (
      ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) &&
      mode == 'play'
    )
      e.preventDefault();
    keys[e.code] = 1;
    if (e.code == 'Escape' && ['ghost', 'garage', 'set'].includes(mode)) return panel('title');
    if (e.code == 'KeyP' || e.code == 'Escape') pause(mode == 'play');
    if (e.code == 'KeyM') $('mute').click();
    if (e.code == 'Enter' && (mode == 'title' || mode == 'end') && e.target.tagName != 'BUTTON')
      $(mode == 'title' ? 'go' : 'again').click();
  });
  addEventListener('keyup', (e) => {
    keys[e.code] = 0;
  });
  addEventListener('blur', () => {
    keys = {};
    pause(true);
  });
  document.addEventListener('visibilitychange', () => document.hidden && pause(true));
  // touch: drag on one side to steer, hold Boost or Drift on the other
  const ids = {},
    pad = $('pad'),
    near = (e, b) => {
      const q = $(b).getBoundingClientRect();
      return Math.hypot(e.clientX - q.left - q.width / 2, e.clientY - q.top - q.height / 2);
    };
  pad.addEventListener('pointerdown', (e) => {
    if (e.pointerType == 'mouse') return;
    try {
      pad.setPointerCapture(e.pointerId);
    } catch (x) {}
    const steer = M.left ? e.clientX > innerWidth * 0.4 : e.clientX < innerWidth * 0.6;
    if (steer) {
      for (const k in ids) if (!ids[k].b) delete ids[k];
      ids[e.pointerId] = { x: e.clientX };
      touch.on = true;
      touch.x = 0;
      $('stick').style.cssText = `left:${e.clientX}px;top:${e.clientY}px;opacity:1`;
    } else {
      const b = near(e, 'bbtn') < near(e, 'dbtn') ? 'boost' : 'drift';
      ids[e.pointerId] = { b };
      touch[b] = true;
      $(b == 'boost' ? 'bbtn' : 'dbtn').classList.add('on');
    }
  });
  pad.addEventListener('pointermove', (e) => {
    const i = ids[e.pointerId];
    if (!i || i.b) return;
    const w = Math.min(74, innerWidth * 0.17) / clamp(M.sens, 0.6, 1.6);
    let x = (e.clientX - i.x) / w;
    if (Math.abs(x) > 1) {
      i.x = e.clientX - Math.sign(x) * w;
      x = Math.sign(x);
    }
    touch.x = x;
    $('stick').firstElementChild.style.transform = `translateX(${x * 34}px)`;
  });
  for (const n of ['pointerup', 'pointercancel'])
    pad.addEventListener(n, (e) => {
      const i = ids[e.pointerId];
      if (!i) return;
      delete ids[e.pointerId];
      if (i.b) {
        touch[i.b] = false;
        $(i.b == 'boost' ? 'bbtn' : 'dbtn').classList.remove('on');
      } else {
        touch.on = false;
        touch.x = 0;
        $('stick').style.opacity = 0;
        $('stick').firstElementChild.style.transform = '';
      }
    });
  // menus
  let rival = null;
  const num = (n) => n.toLocaleString('en-IN');
  function panel(m) {
    mode = m;
    document.body.dataset.m = m;
    if (m == 'title') title();
    if (m == 'garage') garage();
  }
  function title() {
    $('go').textContent = rival ? `Race ${rival.name}` : 'Drive';
    $('lead').textContent = rival
      ? `${rival.name} ${rival.win ? `crossed all nine worlds in ${rival.T.toFixed(1)} seconds` : `reached world ${rival.route.length}`}. Same road, same traffic. Get further.`
      : 'Nine worlds, one clock. Every ring opens somewhere else, and you choose which one. At sea, your car becomes a windsurf board.';
    const d = Meta.today(),
      b = M.day && M.day.d == d;
    $('ds').textContent = b
      ? `Best today ${num(M.day.score)}. Race your own ghost`
      : 'Same road for everyone, today only';
    $('tb').textContent = best.score ? `Best ${num(best.score)}, ${best.worlds} of 9 worlds` : '';
    $('solo').hidden = !rival;
  }
  function garage() {
    $('gc').textContent = `${num(M.coins)} coins`;
    $('paints').replaceChildren(
      ...Meta.PAINT.map(([n, c, a, b2], i) => {
        const e = document.createElement('button'),
          own = M.own.includes(i),
          h = (x) =>
            'rgb(' + x.map((v) => Math.round(Math.pow(Math.min(1, v * 1.25), 0.4545) * 255)) + ')';
        e.style.setProperty('--a', h(a));
        e.style.setProperty('--b', h(b2));
        e.className = M.paint == i ? 'sel' : own ? '' : 'lock';
        e.innerHTML = '<i></i><b></b><span></span>';
        e.children[1].textContent = n;
        e.children[2].textContent = M.paint == i ? 'On your car' : own ? 'Use' : `${num(c)} coins`;
        e.onclick = () => {
          if (!own) {
            if (M.coins < c) {
              $('gh').textContent =
                `${num(c - M.coins)} more coins for ${n}. Missions pay 25 each.`;
              return;
            }
            M.coins -= c;
            M.own.push(i);
          }
          M.paint = i;
          Meta.save();
          $('gh').textContent = '';
          garage();
        };
        return e;
      }),
    );
  }
  function join(t) {
    const g = Meta.decode(t);
    if (!g) {
      $('ge').textContent = 'That isn’t a Raftaar race link. Copy the whole link and try again.';
      return false;
    }
    rival = g;
    $('ge').textContent = '';
    panel('title');
    return true;
  }
  const race = () => ({ kind: 'duel', seed: rival.seed, ghost: rival });
  $('go').onclick = () => start(false, rival ? race() : undefined);
  $('solo').onclick = () => {
    rival = null;
    title();
  };
  $('daily').onclick = () => start(false, daily());
  $('again').onclick = () => start(false, G.kind == 'daily' ? daily() : lastRun || undefined);
  $('pz').onclick = () => pause(true);
  $('res').onclick = () => pause(false);
  $('quit').onclick = () => {
    Sound.resume();
    Sound.play(false);
    Sound.quiet();
    $('teach').classList.remove('show');
    start(true);
  };
  $('home').onclick = () => start(true);
  $('mghost').onclick = () => {
    panel('ghost');
    $('ge').textContent = '';
  };
  $('mgar').onclick = () => {
    $('gh').textContent = '';
    panel('garage');
  };
  $('mset').onclick = () => panel('set');
  for (const e of document.querySelectorAll('.back')) e.onclick = () => panel('title');
  $('join').onclick = () => join($('code').value);
  $('copy').onclick = async () => {
    M.name = Meta.clean($('nm').value);
    $('nm').value = M.name;
    Meta.save();
    G.me.name = M.name;
    if (G.kind == 'daily' && M.day && M.day.score == G.score) M.day.g = Meta.encode(G.me);
    const t = `${G.win ? `I crossed all nine worlds in ${G.run.toFixed(1)} seconds` : `I reached world ${G.seen.length} of 9`} in Raftaar. Race my ghost: ${Meta.link(Meta.encode(G.me))}`;
    $('out').value = t;
    try {
      await navigator.clipboard.writeText(t);
      $('copy').textContent = 'Copied. Paste it in WhatsApp';
    } catch (e) {
      $('out').hidden = false;
      $('out').focus();
      $('out').select();
      $('copy').textContent = 'Copy the text below';
    }
  };
  $('mute').onclick = () => {
    const o = Sound.toggle();
    $('mute').setAttribute('aria-pressed', !o);
    $('mute').firstElementChild.style.opacity = o ? 1 : 0.35;
  };
  $('sens').value = M.sens;
  $('sens').oninput = () => {
    M.sens = +$('sens').value;
    Meta.save();
  };
  const hand = () => {
    document.body.dataset.l = M.left ? 1 : 0;
    $('lh').textContent = M.left ? 'Left-handed: on' : 'Left-handed: off';
    $('lh').setAttribute('aria-pressed', !!M.left);
  };
  $('lh').onclick = () => {
    M.left = M.left ? 0 : 1;
    Meta.save();
    hand();
  };
  hand();
  $('relearn').onclick = () => {
    M.lesson = 0;
    Meta.save();
    rival = null;
    start();
  };
  const Q = ['Low', 'Medium', 'High'];
  $('gfx').onclick = () => {
    const s = autoQ ? 0 : R.quality < 2 ? R.quality + 1 : -1;
    autoQ = s < 0;
    if (s >= 0) {
      R.quality = s;
      R.scale = 1;
    } else {
      R.quality = mob ? 1 : 2;
      R.scale = 1;
    }
    $('gfx').textContent = 'Graphics: ' + (autoQ ? 'Auto' : Q[s]);
  };
  const fromHash = () => {
    if (/^#r1-/.test(location.hash) && (mode == 'title' || mode == 'end' || mode == 'ghost'))
      join(location.hash.slice(1));
  };
  addEventListener('hashchange', fromHash);
  const mob = matchMedia('(pointer:coarse)').matches;
  R.quality = mob ? 1 : 2;
  document.body.dataset.t = mob ? '1' : '0';
  self.__game = {
    stage,
    get G() {
      return G;
    },
    run,
    start,
    scene,
    step,
    set mode(v) {
      mode = v;
      document.body.dataset.m = v;
    },
    get mode() {
      return mode;
    },
    get rival() {
      return rival;
    },
    join,
    daily,
  };
  start(true);
  fromHash();
  requestAnimationFrame(tick);
}
