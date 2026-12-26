// One ride, stepped at a fixed 60 Hz. No DOM, no clock and no unseeded randomness: same seed and inputs, same score.
self.Sim = (() => {
  const { ss, clamp } = Wave,
    { sin, cos, abs, max, min, floor, sign } = Math;
  const HZ = 60,
    DT = 1 / HZ,
    RUN = 45,
    MAXH = 1.3; // steepest heading up or down the face
  const PUSH = 3.4, // drive from the steep part of the face, m/s2
    DRAG = PUSH / (12.5 * 12.5), // so trimming settles at the film's 12.5 m/s
    G = 5,
    VJ = 8.6, // strongest launch and air gravity, from scene.cpp
    GJ = 8.2;

  function create(seed) {
    const wave = Wave.make(seed);
    const s = {
      seed,
      wave,
      n: 0,
      t: 0,
      u: 7, // metres in front of the crest
      z: 0, // metres along the crest
      h: 0, // heading: 0 along the wave, + down the face, - up it
      v: 11,
      st: 0, // smoothed steer
      air: false,
      hop: 0, // height above the water
      vy: 0,
      airT: 0,
      pump: 0,
      cd: 0,
      caught: 0,
      slow: 0,
      turn: { dir: 0, sum: 0, top: 99, wait: 0 },
      dist: 0,
      turnPts: 0,
      airPts: 0,
      turns: 0,
      airs: 0,
      over: false,
      win: false,
      why: '',
      after: 0,
      events: [],
    };
    s.score = () => floor(s.dist * 10) + s.turnPts + s.airPts;
    s.left = () => max(0, RUN - s.t);
    s.gap = () => s.z - wave.breakZ(s.t);
    s.step = (steer, pump) => step(s, wave, clamp(steer, -1.6, 1.6), !!pump);
    return s;
  }

  function wipe(s, why) {
    s.over = true;
    s.why = why;
    s.events.push({ k: 'wipe', text: why });
  }

  // A turn counts when the board swings far enough one way, paid when it ends
  function endTurn(s) {
    const q = s.turn,
      a = abs(q.sum);
    if (a > 1.1 && q.wait <= 0 && !s.air) {
      const size = clamp((a - 1.1) / 1.4) * clamp((s.v - 6) / 8),
        pts = 100 + Math.round(size * 40) * 10,
        up = q.sum < 0;
      s.turnPts += pts;
      s.turns++;
      q.wait = 0.9;
      s.events.push({
        k: 'turn',
        pts,
        text: up ? 'Bottom turn' : q.top < 3.2 ? 'Off the lip' : 'Cutback',
      });
    }
    q.sum = 0;
    q.top = 99;
  }

  function step(s, w, steer, pump) {
    s.n++;
    s.t = s.n * DT;
    if (s.over) {
      s.after += DT;
      s.v *= 0.97;
      s.z += s.v * DT * 0.5;
      s.u += (6 - s.u) * 0.02;
      s.hop = max(0, s.hop - 4 * DT);
      return;
    }
    s.st += (steer - s.st) * 0.22;
    s.cd = max(0, s.cd - DT);
    s.pump = max(0, s.pump - DT * 2.6);
    s.turn.wait -= DT;

    const h0 = s.h;
    let rate = s.st * (s.air ? 2.7 : 2.15 * clamp(14 / max(s.v, 7), 0.8, 1.35));
    if (!s.air && abs(steer) < 0.05) rate -= s.h * 1.5; // let go and the board finds its line
    s.h += rate * DT;
    if (!s.air) s.h = clamp(s.h, -MAXH, MAXH);

    if (s.air) {
      s.airT += DT;
      s.vy -= GJ * DT;
      const y0 = w.ridge(s.u, s.z, s.t);
      s.u += 2.6 * DT;
      s.z += s.v * 0.8 * DT;
      s.hop += s.vy * DT + (y0 - w.ridge(s.u, s.z, s.t)); // the face drops away below
      if (s.hop <= 0) {
        s.hop = 0;
        s.air = false;
        s.events.push({ k: 'land', big: s.airT });
        s.h -= Math.round(s.h / (2 * Math.PI)) * 2 * Math.PI; // a full spin lands straight
        if (s.airT > 0.6 && (s.h < -0.3 || s.h > 1.75)) return wipe(s, 'Bad landing');
        s.h = clamp(s.h, -0.4, MAXH);
        s.v = max(s.v, 9.5);
        if (s.airT > 0.45) {
          const pts = floor(s.airT * 200);
          s.airPts += pts;
          s.airs++;
          s.events.push({ k: 'air', pts, text: s.airT > 1.6 ? 'Huge air' : 'Air' });
        }
        s.turn.sum = 0;
      }
    } else {
      const slope = (w.ridge(s.u + 0.2, s.z, s.t) - w.ridge(s.u - 0.2, s.z, s.t)) / 0.4, // < 0 on the face
        steep = clamp(-slope / 0.8, 0, 1.15);
      let a = PUSH * steep - G * slope * sin(s.h);
      a -= DRAG * s.v * s.v * (1 + 1.6 * ss(11, 15, s.u)) + abs(s.st) * 0.75;
      if (pump && s.cd <= 0) {
        s.cd = 0.5;
        s.pump = 1;
        const gain = 1.7 * steep * steep * (s.h > 0.1 ? 1.15 : 0.85) * clamp(1 - (s.v - 11) / 8);
        s.v += gain;
        s.events.push({ k: 'pump' });
      }
      s.v = max(2.5, s.v + a * DT);
      // out on the flat there is no slope left to drop down, so the board stops running away
      const flat = s.h > 0 ? 1 - 0.85 * ss(10, 16, s.u) : 1,
        du = s.v * sin(s.h) * 0.62 * flat,
        dz = s.v * cos(s.h);
      s.u += du * DT;
      s.z += dz * DT;
      if (s.u > 0 && s.u < 13) s.dist += max(0, dz * DT);

      const q = s.turn,
        dh = s.h - h0,
        dir = abs(steer) > 0.15 ? sign(steer) : 0;
      if (dir !== q.dir) {
        endTurn(s);
        q.dir = dir;
      }
      if (dir && dh * dir > 0) q.sum += dh;
      q.top = min(q.top, s.u);

      if (s.u < 1.3 && du < 0) {
        const vy = min(VJ, -du * 1.05 + 0.6);
        if (vy > 3.1) {
          s.air = true;
          s.airT = 0;
          s.vy = vy;
          s.hop = 0.01;
          q.sum = 0;
          s.events.push({ k: 'jump' });
        } else if (s.u < -2.2) return wipe(s, 'Over the back');
      }
      s.slow = s.v < 4.8 || s.u > 17 ? s.slow + DT : 0;
      if (s.slow > 1.5) return wipe(s, 'Lost the wave');
      s.caught = w.broken(s.z, s.t) > 0.62 ? s.caught + DT : max(0, s.caught - DT);
      if (s.caught > 0.3) return wipe(s, 'Caught by the break');
    }
    if (s.t >= RUN - 1e-9) {
      endTurn(s);
      s.over = s.win = true;
      s.why = 'Clean ride';
      s.events.push({ k: 'win' });
    }
  }

  // Rides behind the menu, and in the tests
  function pilot(s) {
    if (s.air) return { steer: clamp((0.5 - s.h) * 3, -1, 1), pump: false };
    const gap = s.gap(),
      calm = gap < 19,
      goal = calm ? 6 : 6.3 + 3.4 * sin(s.t * 1.9),
      want = clamp((goal - s.u) * 0.42, -1.1, 1.1);
    return { steer: clamp((want - s.h) * 2.4, -1, 1), pump: gap < 34 && s.u > 2 && s.u < 11 };
  }
  return { create, pilot, HZ, DT, RUN };
})();
