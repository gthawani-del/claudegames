// The wave, ported from surf/scene.cpp (sea, breakAt, initSea) and engine/core.h (noise, Rng).
// A pure function of seed, position and time. render.js holds the same formula in GLSL: change both together.
self.Wave = (() => {
  const { sin, cos, exp, sqrt, floor, PI, max, min } = Math;
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const mix = (a, b, t) => a + (b - a) * t;
  const ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

  // ---- integer hash noise, bit for bit the same as core.h
  const hu = (x) => {
    x ^= x >>> 16;
    x = Math.imul(x, 0x7feb352d);
    x ^= x >>> 15;
    x = Math.imul(x, 0x846ca68b);
    x ^= x >>> 16;
    return x >>> 0;
  };
  const h1 = (x) => (hu(x) >>> 8) / 16777216;
  const h2 = (x, y) => h1(Math.imul(x, 73856093) ^ Math.imul(y, 19349663));
  const n2 = (x, y) => {
    const i = floor(x),
      j = floor(y);
    x -= i;
    y -= j;
    x = x * x * (3 - 2 * x);
    y = y * y * (3 - 2 * y);
    return mix(mix(h2(i, j), h2(i + 1, j), x), mix(h2(i, j + 1), h2(i + 1, j + 1), x), y);
  };
  const fbm = (x, y, o) => {
    let s = 0,
      a = 0.5,
      t = 0;
    for (let i = 0; i < o; i++) {
      s += a * n2(x, y);
      t += a;
      a *= 0.5;
      const nx = 1.6 * x + 1.2 * y + 3.1;
      y = -1.2 * x + 1.6 * y + 7.7;
      x = nx;
    }
    return s / t;
  };
  const rng = (seed) => {
    let s = (Math.imul(seed, 2654435761) + 1) >>> 0;
    const f = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return h1(s);
    };
    f.range = (a, b) => a + (b - a) * f();
    return f;
  };

  // Swell lengths and heights from scene.cpp
  const LEN = [74, 53, 38, 27, 19.5, 14, 10.2, 7.4, 5.4, 3.9];
  const AMP = [1.45, 1.05, 0.78, 0.52, 0.36, 0.25, 0.175, 0.12, 0.082, 0.055];
  const N = LEN.length;

  function make(seed) {
    const r = rng(seed);
    const g = LEN.map((L, i) => {
      const a = (r() - 0.5) * (1 + 0.09 * i) + 0.12,
        k = (2 * PI) / L;
      return { dx: cos(a), dz: sin(a), k, w: sqrt(9.81 * k), A: AMP[i], ph: r() * 6.28 };
    });
    const w = {
      seed,
      g,
      H: r.range(7.8, 8.8), // ridge height; the film shot uses 8.4
      c: 6.2, // ridge speed across the sea
      p1: r() * 6.28,
      p2: r() * 6.28,
      pE: r() * 6.28,
    };
    // Where the wave is breaking. In the film the break is tied to the rider; here it has its own pace.
    const s = [0, 1, 2].map((i) => ({
      a: r.range(2.2, 4.2) / (1 + i * 0.6),
      w: r.range(0.28, 0.42) * (1 + i * 0.75),
      p: r() * 6.28,
    }));
    w.breakZ = (t) => {
      let z = -24 + 11.5 * t + 0.008 * t * t;
      for (const q of s) z += q.a * (sin(q.w * t + q.p) - sin(q.p));
      return z;
    };
    w.crestX = (z, t) => w.c * t + 3.5 * sin(z * 0.021 + w.p1) + 1.2 * sin(z * 0.063 + w.p2);
    // height factor along the crest: full near the break, lower out on the shoulder
    const along = (z, d) => (0.86 + 0.14 * sin(z * 0.045 + w.pE)) * mix(1, 0.62, ss(26, 85, d));
    const broken = (d) => ss(1.5, -12, d);
    const collapsed = (d) => ss(-19, -47, d);
    w.broken = (z, t) => broken(z - w.breakZ(t));

    // Height of the main ridge only, u metres in front of the crest. This is what drives the board.
    w.ridge = (u, z, t) => {
      const d = z - w.breakZ(t),
        q = u > 0 ? 8.2 : 17;
      return (
        w.H * along(z, d) * exp((-u * u) / (q * q)) * (1 - 0.45 * collapsed(d)) -
        0.1 * w.H * exp(-(((u - 15) / 9) ** 2))
      );
    };

    // Surface point for rest position (x, z). Writes x, y, z, foam into out.
    w.sea = (x, z, t, out = []) => {
      const u = x - w.crestX(z, t),
        d = z - w.breakZ(t);
      const rid = exp(-((u / (u > 0 ? 8.2 : 17)) ** 2)),
        calm = 1 - 0.6 * exp((-u * u) / 900);
      let px = x,
        py = 0,
        pz = z,
        jx = 1,
        jz = 1,
        jc = 0;
      for (let i = 0; i < N; i++) {
        const q = g[i],
          ph = q.k * (q.dx * x + q.dz * z) - q.w * t + q.ph,
          sn = sin(ph),
          cs = cos(ph),
          A = q.A * (i < 4 ? calm : 1),
          k = q.k * A * 0.8 * cs;
        px -= 0.8 * A * q.dx * sn;
        pz -= 0.8 * A * q.dz * sn;
        py += A * cs;
        jx -= k * q.dx * q.dx;
        jz -= k * q.dz * q.dz;
        jc -= k * q.dx * q.dz;
      }
      const br = broken(d),
        col = collapsed(d),
        open = br * (1 - col),
        cr = ss(0.62, 1, rid),
        lip = (cr * cr * w.H) / 7;
      py += w.H * along(z, d) * rid * (1 - 0.45 * col) - 0.1 * w.H * exp(-(((u - 15) / 9) ** 2));
      px += (1.1 + 4.6 * open) * lip;
      py -= 1.9 * open * lip * ss(-1.5, 3, u);
      const tb = max(col * ss(26, 2, u) * ss(-9, 0, u), br * ss(0.9, 1, rid) * 0.5);
      if (tb > 0) {
        py += tb * (fbm(x * 0.55 - t * 0.8, z * 0.55, 3) - 0.35) * 2.8;
        px += tb * (fbm(x * 0.6 + 9, z * 0.6 + t, 3) - 0.5) * 2.2;
      }
      let f = max(col * ss(24, 8, u) * ss(-16, -2, u) * 1.1, br * ss(0.86, 0.985, rid) * 1.05);
      f = max(f, 0.62 * ss(0.965, 1, rid) * (0.4 + 0.9 * n2(z * 0.35, t * 0.7)));
      f = max(f, ss(0.6, 0.2, jx * jz - jc * jc));
      out[0] = px;
      out[1] = py;
      out[2] = pz;
      out[3] = f;
      return out;
    };

    // Height of the water at a world position, by the same fixed-point search as seaY
    w.heightAt = (X, Z, t) => {
      let x = X,
        z = Z;
      const q = [];
      for (let i = 0; i < 7; i++) {
        w.sea(x, z, t, q);
        x += (X - q[0]) * 0.8;
        z += (Z - q[2]) * 0.8;
      }
      return q[1];
    };
    return w;
  }
  return { make, rng, n2, fbm, h1, ss, mix, clamp, N, min };
})();
