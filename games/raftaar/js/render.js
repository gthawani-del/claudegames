// Renderer: raw WebGL 2, no libraries.
self.Render = (() => {
  const cv = document.getElementById('c');
  const gl = cv.getContext('webgl2', {
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  });
  if (!gl) return null;
  const HDR =
    !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');
  const S = Math.sin,
    C = Math.cos,
    ss = (a, b, x) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
  const RX = (z) => 22 * S(z / 110) + 8 * S(z / 47 + 1),
    RXd = (z) => 0.2 * C(z / 110) + 0.170213 * C(z / 47 + 1),
    RXdd = (z) => (-22 / 12100) * S(z / 110) - (8 / 2209) * S(z / 47 + 1),
    RY = (z) => 3 * S(z / 130) + 1.2 * S(z / 61 + 2),
    RYd = (z) => (3 / 130) * C(z / 130) + (1.2 / 61) * C(z / 61 + 2);
  const HW = (z, R) =>
    7 +
    9 *
      Math.max(z <= R[1] + 1 ? ss(R[1] - 270, R[1] - 140, z) : 0, 1 - ss(R[0] + 25, R[0] + 170, z));
  const wf = (p) => 2 * Math.pow(0.5 + 0.5 * S(p), 1.7) - 1;
  const wave = (u, z, t, R) => {
    const a = ss(R[0], R[0] + 70, z) * (1 - ss(R[1] - 95, R[1] - 15, z)),
      c = 0.25 + 0.75 * a;
    return (
      -0.35 +
      c *
        (1.75 * a * wf((z + 8 * t) * 0.136 + 0.6 * S(u * 0.05)) +
          0.75 * wf((z * 0.98 + u * 0.35 + 7 * t) * 0.21) +
          0.36 * wf((z * 0.9 - u * 0.5 + 6 * t) * 0.36) +
          0.13 * wf((u * 0.9 + z * 0.4 + 3 * t) * 0.66))
    );
  };
  // ---- programs
  const P = {},
    ATT = { aP: 0, aN: 1, aC: 2, aM: 2, iA: 3, iB: 4, iC: 5 };
  function prog(n) {
    const [v, f] = SH[n],
      p = gl.createProgram();
    for (const [t, s] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      const h = gl.createShader(t);
      gl.shaderSource(h, s);
      gl.compileShader(h);
      if (!gl.getShaderParameter(h, gl.COMPILE_STATUS))
        throw new Error(n + ' shader: ' + gl.getShaderInfoLog(h));
      gl.attachShader(p, h);
    }
    for (const a in ATT)
      if (new RegExp('in vec\\d [^;]*\\b' + a + '\\b').test(v)) gl.bindAttribLocation(p, ATT[a], a);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(n + ' link: ' + gl.getProgramInfoLog(p));
    const u = {},
      k = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < k; i++) {
      const a = gl.getActiveUniform(p, i);
      u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name);
    }
    P[n] = { p, u };
  }
  for (const n in SH) prog(n);
  const buf = (d, t = gl.ARRAY_BUFFER, m = gl.STATIC_DRAW) => {
    const b = gl.createBuffer();
    gl.bindBuffer(t, b);
    gl.bufferData(t, d, m);
    return b;
  };
  const vao = (f) => {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    const r = f();
    gl.bindVertexArray(null);
    return Object.assign({ v }, r);
  };
  const at = (i, n, t, no, st, o, dv) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, n, t, no, st, o);
    if (dv) gl.vertexAttribDivisor(i, dv);
  };
  const F = gl.FLOAT;
  const quad = vao(() => {
    buf(new Float32Array([-1, -1, 3, -1, -1, 3]));
    at(0, 2, F, 0, 0, 0);
    return { n: 3 };
  });
  function grid(us, zs) {
    return vao(() => {
      const d = [],
        x = [],
        n = us.length;
      for (const z of zs) for (const u of us) d.push(u, z);
      for (let j = 0; j + 1 < zs.length; j++)
        for (let i = 0; i + 1 < n; i++) {
          const a = j * n + i;
          x.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
        }
      buf(new Float32Array(d));
      at(0, 2, F, 0, 0, 0);
      buf(new Uint16Array(x), gl.ELEMENT_ARRAY_BUFFER);
      return { n: x.length, el: 1 };
    });
  }
  const steps = (a, l) => {
    const o = [a];
    for (const [d, e] of l) while (o[o.length - 1] < e) o.push(o[o.length - 1] + d);
    return o;
  };
  const sym = (l) => {
    const p = steps(0, l).slice(1);
    return [...p.map((x) => -x).reverse(), 0, ...p];
  };
  const ZR = steps(-28, [
    [4, 132],
    [8, 260],
    [16, 420],
    [36, 760],
  ]);
  const gTerr = grid(
      sym([
        [2.2, 17.6],
        [5, 48],
        [12, 110],
        [32, 350],
      ]),
      ZR,
    ),
    gRoad = grid([-1, -0.6, -0.2, 0.2, 0.6, 1], ZR),
    gSea = grid(
      sym([
        [1.6, 24],
        [4, 60],
        [14, 130],
        [50, 340],
      ]),
      steps(-21, [
        [1.5, 69],
        [3, 160],
        [8, 320],
        [30, 760],
      ]),
    );
  // ---- procedural props: pos3 normal3 color3 emissive1
  const mk = () => ({
    d: [],
    tri(a, b, c, col, e = 0, n) {
      if (!n) {
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
          v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(...n) || 1;
        n = n.map((x) => x / l);
      }
      for (const p of [a, b, c]) this.d.push(...p, ...(n[0].length ? n : n), ...col, e);
    },
    quad(a, b, c, d, col, e) {
      this.tri(a, b, c, col, e);
      this.tri(a, c, d, col, e);
    },
    box(x0, y0, z0, x1, y1, z1, col, e) {
      const p = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
      for (const [a, b, c, d, n] of [
        [0, 2, 3, 1, [0, 0, -1]],
        [4, 5, 7, 6, [0, 0, 1]],
        [0, 4, 6, 2, [-1, 0, 0]],
        [1, 3, 7, 5, [1, 0, 0]],
        [0, 1, 5, 4, [0, -1, 0]],
        [2, 6, 7, 3, [0, 1, 0]],
      ]) {
        this.tri(p(a), p(b), p(c), col, e, n);
        this.tri(p(a), p(c), p(d), col, e, n);
      }
      return this;
    },
    cyl(x, z, y0, y1, r0, r1, n, col, e) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283,
          b = ((i + 1) / n) * 6.283,
          A = [x + C(a) * r0, y0, z + S(a) * r0],
          B = [x + C(b) * r0, y0, z + S(b) * r0],
          D = [x + C(a) * r1, y1, z + S(a) * r1],
          E = [x + C(b) * r1, y1, z + S(b) * r1];
        const m = (a + b) / 2,
          sl = (r0 - r1) / Math.max(0.01, y1 - y0),
          n_ = [C(m), sl, S(m)],
          l = Math.hypot(...n_);
        const q = n_.map((v) => v / l);
        this.tri(A, B, E, col, e, q);
        this.tri(A, E, D, col, e, q);
      }
      return this;
    },
  });
  const rng = (s) => {
    s = (s * 2654435761 + 1013904223) >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      let x = s;
      x ^= x >>> 16;
      x = Math.imul(x, 0x7feb352d);
      x ^= x >>> 15;
      return (x >>> 0) / 4294967296;
    };
  };
  const MS = {};
  {
    let m;
    MS.box = mk().box(-0.5, 0, -0.5, 0.5, 1, 0.5, [1, 1, 1]);
    MS.glow = mk().box(-0.5, 0, -0.5, 0.5, 1, 0.5, [1, 1, 1], 3.2);
    m = MS.rock = mk();
    {
      const r = rng(5),
        n = 7,
        h = 5,
        p = [];
      for (let j = 0; j <= h; j++) {
        p[j] = [];
        for (let i = 0; i < n; i++) {
          const a = ((i + 0.3 * (j & 1)) / n) * 6.283,
            b = (j / h) * 2.2 - 0.65,
            k = 0.78 + 0.34 * r();
          p[j][i] = [
            C(a) * Math.cos(b) * k,
            Math.max(-0.3, S(b) * k * 0.9),
            S(a) * Math.cos(b) * k,
          ];
        }
      }
      for (let j = 0; j < h; j++)
        for (let i = 0; i < n; i++) {
          const k = (i + 1) % n;
          m.quad(p[j][i], p[j + 1][i], p[j + 1][k], p[j][k], [1, 1, 1]);
        }
      for (let q = 0; q < m.d.length; q += 10) {
        const d = m.d;
        if (d[q] * d[q + 3] + (d[q + 1] - 0.2) * d[q + 4] + d[q + 2] * d[q + 5] < 0) {
          d[q + 3] *= -1;
          d[q + 4] *= -1;
          d[q + 5] *= -1;
        }
      }
    }
    m = MS.pine = mk().cyl(0, 0, -0.5, 1.6, 0.2, 0.16, 5, [0.09, 0.06, 0.045]);
    for (let i = 0; i < 5; i++) {
      const y = 1 + i * 1.55,
        r = 2.3 * Math.pow(1 - i / 5.6, 1.05);
      m.cyl(0, 0, y, y + 2.2, r, 0.12, 7, [0.035, 0.085, 0.062]);
    }
    m = MS.palm = mk();
    for (let i = 0; i < 4; i++)
      m.cyl(
        0.13 * i * i * 0.7,
        0,
        i * 2 - 0.2,
        i * 2 + 2,
        0.24 - 0.03 * i,
        0.21 - 0.03 * i,
        5,
        [0.24, 0.17, 0.11],
      );
    {
      const r = rng(8);
      for (let k = 0; k < 11; k++) {
        const a = k * 2.4,
          el = 0.1 + 0.8 * r();
        let p = [0.95, 7.8, 0],
          q;
        for (let i = 1; i <= 4; i++) {
          const f = i / 4,
            L = 3.3;
          q = [
            0.95 + C(a) * L * f * Math.cos(el * 0.7),
            7.8 + L * (f * S(el) - 0.95 * f * f),
            S(a) * L * f * Math.cos(el * 0.7),
          ];
          const w = [0.55, 0.8, 0.62, 0.05][i - 1],
            w0 = [0.12, 0.55, 0.8, 0.62][i - 1],
            s = [-S(a), 0, C(a)];
          const A = (P, W, y) => [P[0] + s[0] * W, P[1] - y, P[2] + s[2] * W];
          m.quad(p, q, A(q, w, 0.25), A(p, w0, 0.2), [0.06, 0.13, 0.03]);
          m.quad(p, q, A(q, -w, 0.25), A(p, -w0, 0.2), [0.05, 0.11, 0.025]);
          p = q;
        }
      }
    }
    m = MS.cactus = mk()
      .cyl(0, 0, -0.2, 4.2, 0.3, 0.27, 7, [0.1, 0.19, 0.07])
      .cyl(0, 0, 4.2, 4.5, 0.27, 0.02, 7, [0.1, 0.19, 0.07]);
    for (const [s, y, h] of [
      [-1, 1.7, 1.5],
      [1, 2.3, 1.1],
    ]) {
      m.box(
        Math.min(0, s * 0.95),
        y - 0.14,
        -0.14,
        Math.max(0, s * 0.95),
        y + 0.14,
        0.14,
        [0.09, 0.17, 0.06],
      );
      m.cyl(s * 0.9, 0, y - 0.14, y + h, 0.18, 0.15, 6, [0.1, 0.19, 0.07]);
    }
    MS.lamp = mk()
      .cyl(0, 0, 0, 8, 0.12, 0.07, 5, [0.05, 0.05, 0.06])
      .box(0, 7.95, -0.05, 2.6, 8.08, 0.05, [0.05, 0.05, 0.06])
      .box(1.5, 7.86, -0.16, 2.9, 7.95, 0.16, [1, 1, 1], 6);
    m = MS.taxi = mk()
      .box(-0.82, 0.28, -2.05, 0.82, 0.86, 2.05, [0.02, 0.02, 0.022])
      .box(-0.72, 1.28, -1.0, 0.72, 1.42, 0.75, [0.95, 0.58, 0.03])
      .box(-0.7, 0.86, -1.2, 0.7, 1.28, 0.95, [0.03, 0.035, 0.045])
      .box(-0.2, 1.42, -0.2, 0.2, 1.56, 0.05, [1, 0.75, 0.2], 1.6);
    for (const s of [-1, 1]) {
      m.box(s * 0.62 - 0.16, 0.58, -2.09, s * 0.62 + 0.16, 0.74, -2.04, [1, 0.05, 0.02], 3);
      m.box(s * 0.6 - 0.14, 0.56, 2.04, s * 0.6 + 0.14, 0.74, 2.08, [1, 0.88, 0.62], 2.4);
      for (const z of [-1.25, 1.25])
        m.box(s * 0.74 - 0.11, 0, z - 0.31, s * 0.74 + 0.11, 0.6, z + 0.31, [0.015, 0.015, 0.015]);
    }
    MS.barrier = mk()
      .box(-1.35, 0.35, -0.14, 1.35, 1.05, 0.14, [1, 1, 1])
      .box(-1.1, 0, -0.3, -0.9, 1.05, 0.3, [1, 1, 1])
      .box(0.9, 0, -0.3, 1.1, 1.05, 0.3, [1, 1, 1]);
    m = MS.ramp = mk();
    {
      const c = [0.95, 0.55, 0.05],
        k = [0.03, 0.03, 0.035];
      for (let i = 0; i < 6; i++) {
        const a = i / 6,
          b = (i + 1) / 6,
          y = (q) => 1.5 * q * q;
        m.quad(
          [-2.1, y(a), -3 + a * 6],
          [-2.1, y(b), -3 + b * 6],
          [2.1, y(b), -3 + b * 6],
          [2.1, y(a), -3 + a * 6],
          i & 1 ? c : k,
          i & 1 ? 0.5 : 0,
        );
        for (const s of [-2.1, 2.1])
          m.quad(
            [s, 0, -3 + a * 6],
            [s, 0, -3 + b * 6],
            [s, y(b), -3 + b * 6],
            [s, y(a), -3 + a * 6],
            k,
          );
      }
      m.quad([-2.1, 0, 3], [2.1, 0, 3], [2.1, 1.5, 3], [-2.1, 1.5, 3], c, 0.4);
    }
    m = MS.coin = mk();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283,
        b = ((i + 1) / 12) * 6.283,
        p = (t, r, z) => [C(t) * r, S(t) * r + 1, z];
      for (const z of [-0.06, 0.06])
        m.quad(p(a, 0.5, z), p(b, 0.5, z), p(b, 0.27, z), p(a, 0.27, z), [1, 0.68, 0.12], 1.5);
      m.quad(
        p(a, 0.5, -0.06),
        p(b, 0.5, -0.06),
        p(b, 0.5, 0.06),
        p(a, 0.5, 0.06),
        [1, 0.72, 0.18],
        1.5,
      );
    }
    m = MS.buoy = mk()
      .cyl(0, 0, -0.6, 0.5, 0.75, 0.75, 8, [0.9, 0.14, 0.04])
      .cyl(0, 0, 0.5, 1.9, 0.55, 0.2, 8, [0.92, 0.92, 0.9])
      .cyl(0, 0, 1.9, 2.2, 0.2, 0.2, 6, [1, 0.35, 0.05], 3);
    m = MS.ring = mk();
    {
      const N = 44,
        B = 6;
      for (let i = 0; i < N; i++)
        for (let k = 0; k < B; k++) {
          const p = (i, k) => {
            const a = (i / N) * 6.2832,
              b = (k / B) * 6.2832,
              r = 1 + 0.055 * C(b);
            return [C(a) * r, S(a) * r, 0.07 * S(b)];
          };
          const inn = k == 2 || k == 3;
          m.quad(
            p(i, k),
            p(i + 1, k),
            p(i + 1, k + 1),
            p(i, k + 1),
            inn ? [1, 1, 1] : i % 4 == 0 ? [1, 1, 1] : [0.1, 0.1, 0.12],
            inn ? 5 : i % 4 == 0 ? 2.4 : 0,
          );
        }
    }
    m = MS.rib = mk();
    {
      const N = 16,
        pt = (i, r) => [-C((i / N) * Math.PI) * (10.8 + r), S((i / N) * Math.PI) * (13.5 + r), 0];
      for (let i = 0; i < N; i++) {
        const a = pt(i, 0),
          b = pt(i + 1, 0),
          c = pt(i + 1, 0.4),
          d = pt(i, 0.4);
        for (const z of [-0.16, 0.16])
          m.quad(
            [a[0], a[1], z],
            [b[0], b[1], z],
            [c[0], c[1], z],
            [d[0], d[1], z],
            [0.06, 0.07, 0.08],
          );
        m.quad(
          [a[0], a[1], -0.16],
          [b[0], b[1], -0.16],
          [b[0], b[1], 0.16],
          [a[0], a[1], 0.16],
          [0.1, 0.8, 1],
          i % 3 == 1 ? 1.6 : 0,
        );
      }
      for (const i of [4, 8, 12]) {
        const a = pt(i, 0.2);
        m.box(a[0] - 0.07, a[1] - 0.07, -7, a[0] + 0.07, a[1] + 0.07, 7, [0.06, 0.07, 0.08]);
      }
    }
    m = MS.coral = mk();
    {
      const r = rng(3);
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4,
          R = 0.25 * Math.sqrt(i),
          h = 0.6 + r() * 1.3,
          x = C(a) * R * 1.6,
          z = S(a) * R * 1.6;
        m.cyl(x, z, -0.2, h, 0.1, 0.17, 5, [1, 1, 1]);
        m.cyl(x, z, h, h + 0.12, 0.17, 0.05, 5, [1, 1, 1], 1.6);
      }
    }
    m = MS.kelp = mk();
    for (let k = 0; k < 4; k++) {
      const x = C(k * 1.9) * 0.8,
        z = S(k * 1.9) * 0.8;
      let p = [x, -0.3, z];
      for (let i = 1; i <= 6; i++) {
        const q = [x + 0.5 * S(i * 0.9 + k), i * 1.5, z + 0.5 * C(i * 0.8 + k)];
        m.quad(
          [p[0] - 0.18, p[1], p[2]],
          [q[0] - 0.18, q[1], q[2]],
          [q[0] + 0.18, q[1], q[2]],
          [p[0] + 0.18, p[1], p[2]],
          [0.1, 0.17, 0.04],
        );
        p = q;
      }
    }
    m = MS.tun = mk();
    {
      const X = [-9, -9, -8.7, -7.6, -5, 0, 5, 7.6, 8.7, 9, 9],
        Y = [-0.1, 3.4, 4.9, 6.3, 7.4, 7.8, 7.4, 6.3, 4.9, 3.4, -0.1];
      for (let i = 0; i < 10; i++) {
        const n = [-(Y[i] - Y[i + 1]), 0, 0];
        const nx = -(Y[i + 1] - Y[i]),
          ny = X[i + 1] - X[i];
        const l = Math.hypot(nx, ny),
          nn = [(-nx / l) * -1, -ny / l, 0];
        const a = [X[i], Y[i], -4.2],
          b = [X[i + 1], Y[i + 1], -4.2],
          c = [X[i + 1], Y[i + 1], 4.2],
          d = [X[i], Y[i], 4.2];
        m.tri(a, b, c, [1, 1, 1], 0, nn);
        m.tri(a, c, d, [1, 1, 1], 0, nn);
      }
      for (const s of [-1, 1])
        m.box(
          Math.min(s * 8, s * 9),
          -0.05,
          -4.2,
          Math.max(s * 8, s * 9),
          0.6,
          4.2,
          [0.3, 0.28, 0.25],
        );
    }
    MS.gate = mk()
      .box(-9.6, -0.3, -0.35, -9.1, 8.2, 0.35, [0.12, 0.12, 0.14])
      .box(9.1, -0.3, -0.35, 9.6, 8.2, 0.35, [0.12, 0.12, 0.14])
      .box(-9.6, 7.8, -0.35, 9.6, 8.3, 0.35, [0.12, 0.12, 0.14])
      .box(-9.1, 7.7, -0.42, 9.1, 7.82, -0.32, [1, 1, 1], 3)
      .box(-9.12, 0.4, -0.42, -9.02, 7.7, -0.32, [1, 1, 1], 3)
      .box(9.02, 0.4, -0.42, 9.12, 7.7, -0.32, [1, 1, 1], 3);
    m = MS.finish = mk()
      .box(-8.6, -0.3, -0.4, -7.9, 10.6, 0.4, [0.12, 0.12, 0.14])
      .box(7.9, -0.3, -0.4, 8.6, 10.6, 0.4, [0.12, 0.12, 0.14]);
    for (let i = 0; i < 18; i++)
      for (let j = 0; j < 3; j++)
        m.box(
          -8.1 + i * 0.9,
          7.8 + j * 0.9,
          -0.2,
          -7.2 + i * 0.9,
          8.7 + j * 0.9,
          0.2,
          (i + j) & 1 ? [0.95, 0.95, 0.95] : [0.02, 0.02, 0.02],
          (i + j) & 1 ? 1.1 : 0,
        );
    m = MS.arch = mk();
    {
      const r = rng(21),
        N = 14,
        B = 7,
        p = [];
      for (let i = 0; i <= N; i++) {
        p[i] = [];
        const a = (i / N) * Math.PI;
        for (let k = 0; k < B; k++) {
          const b = (k / B) * 6.283,
            R = (2.7 + 2.8 * Math.pow(Math.abs(C(a)), 1.5)) * (0.8 + 0.4 * r());
          p[i][k] = [-C(a) * (18 + C(b) * R), -2 + S(a) * 17 + C(b) * R * S(a), S(b) * R];
        }
      }
      for (let i = 0; i < N; i++)
        for (let k = 0; k < B; k++) {
          const q = (k + 1) % B;
          m.quad(p[i][k], p[i + 1][k], p[i + 1][q], p[i][q], [1, 1, 1]);
        }
    }
  }
  const MB = {};
  for (const k in MS) {
    MB[k] = { b: buf(new Float32Array(MS[k].d)), n: MS[k].d.length / 10 };
  }
  // ---- props per 40 m cell
  const CELL = 40,
    cache = new Map();
  const NEO = [
    [1, 0.08, 0.4],
    [0.06, 0.75, 1],
    [1, 0.36, 0.06],
    [0.5, 0.16, 1],
    [0.12, 1, 0.55],
  ];
  const PLA = [
    [0.5, 0.44, 0.34],
    [0.38, 0.45, 0.36],
    [0.48, 0.35, 0.29],
    [0.46, 0.45, 0.42],
    [0.34, 0.41, 0.45],
    [0.5, 0.4, 0.23],
  ];
  const h2 = (x, y) => {
    let v = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
    v ^= v >>> 16;
    v = Math.imul(v, 0x7feb352d) >>> 0;
    v ^= v >>> 15;
    v = Math.imul(v, 0x846ca68b) >>> 0;
    v ^= v >>> 16;
    return ((v >>> 0) >>> 8) / 16777216;
  };
  const n2 = (x, y) => {
      const i = Math.floor(x),
        j = Math.floor(y);
      x -= i;
      y -= j;
      x = x * x * (3 - 2 * x);
      y = y * y * (3 - 2 * y);
      const a = h2(i, j),
        b = h2(i + 1, j),
        c = h2(i, j + 1),
        d = h2(i + 1, j + 1);
      return a + (b - a) * x + (c + (d - c) * x - (a + (b - a) * x)) * y;
    },
    fb2 = (x, y) => (n2(x, y) * 2 + n2(1.6 * x + 1.2 * y + 3.1, -1.2 * x + 1.6 * y + 7.7)) / 3;
  const riv = (u, z) =>
    u > 0 ? 23 + 6 * S(z * 0.021) + 3 * S(z * 0.053) : 26 + 7 * S(z * 0.017 + 2) + 3 * S(z * 0.047);
  function terr(w, u, z) {
    const au = Math.abs(u),
      sg = u < 0 ? -1 : 1,
      s = ss(8.6, 14, au);
    u = sg * au;
    let h = -0.04;
    if (w == 1) {
      h += s * 1.5 * fb2(u * 0.05, z * 0.05);
      const e = 28 + 34 * n2(z * 0.011, sg * 3 + 9),
        q = ss(e, e + 26, au),
        H = (16 + 42 * n2(sg * 5 + 9, z * 0.013)) * q,
        k = Math.floor(H / 7);
      return h + (k + ss(0.5, 0.95, H / 7 - k)) * 7;
    }
    if (w == 2) {
      h += s * 0.5 * n2(u * 0.12, z * 0.12) + ss(8.6, 10.2, au) * 0.3;
      if (u > 0)
        h += ss(12, 60, au) * 20 + Math.max(0, au - 40) * 0.45 * (0.5 + n2(u * 0.012, z * 0.012));
      else h -= ss(12, 70, au) * 16;
      return h + ss(130, 330, au) * 190 * Math.pow(fb2(u * 0.0065 + 3, z * 0.0065 + 3), 1.5);
    }
    if (w == 4)
      return (
        h -
        ss(9.8, 16, au) * 3 +
        s * 2.4 * (n2(u * 0.045, z * 0.045) - 0.45) +
        ss(26, 110, au) * 34 * Math.pow(fb2(u * 0.018, z * 0.018), 1.6)
      );
    if (w == 5) {
      const d = Math.abs(au - riv(u, z)) + 1.4 * (n2(u * 0.25, z * 0.25) - 0.5);
      h +=
        s * (1.9 * fb2(u * 0.09, z * 0.09) - 0.3) +
        ss(36, 140, au) * 60 * Math.pow(fb2(u * 0.016, z * 0.016), 1.4);
      return -2.6 + (h + 2.6) * ss(5.6, 8.6, d);
    }
    if (w == 8) {
      const n = 1 - Math.abs(2 * n2(u * 0.06, z * 0.06) - 1);
      return (
        h +
        ss(9, 24, au) * (1.6 * n2(u * 0.09, z * 0.09) - 1.2 * n * n + 0.6) +
        ss(80, 300, au) * 85 * Math.pow(fb2(u * 0.011, z * 0.011), 1.5)
      );
    }
    return h;
  }
  function cell(w, i) {
    const key = w * 1e5 + i;
    let c = cache.get(key);
    if (c) return c;
    c = {};
    const r = rng(i * 131 + w * 7919 + 7),
      z0 = i * CELL,
      R = (a, b) => a + (b - a) * r();
    const p = (m, u, y, z, yaw, sx, sy, sz, k = 0, col = [1, 1, 1], sd = r()) => {
      (c[m] = c[m] || []).push(u, y, z, yaw, sx, sy, sz, k, col[0], col[1], col[2], sd);
    };
    const sc = (m, n, a, b, s0, s1, k, col, sink = 0.1) => {
      for (let j = 0; j < n; j++) {
        const u = (r() < 0.5 ? -1 : 1) * (a + (b - a) * Math.pow(r(), 1.7)),
          z = z0 + r() * CELL,
          s = R(s0, s1);
        p(
          m,
          u,
          terr(w, u, z) - sink * s,
          z,
          r() * 6.28,
          s * R(0.85, 1.15),
          s * R(0.85, 1.2),
          s * R(0.85, 1.15),
          k,
          typeof col == 'function' ? col() : col,
        );
      }
    };
    if (w == 0) {
      for (const s of [-1, 1]) {
        for (const [o, a, b] of [
          [0, 14, 50],
          [1, 40, 120],
        ])
          for (let k = 0; k < 2; k++) {
            const d = 18,
              wd = R(16, 19),
              h = R(a, b);
            const u = s * (13 + d / 2 + o * 27 + R(0, 2));
            p('box', u, -0.5, z0 + 10 + k * 20, 0, d, h, wd, 1);
            if (!o) {
              const cc = NEO[(r() * 4.99) | 0];
              if (r() < 0.8)
                p('box', s * 11.6, R(5, 8), z0 + k * 20 + R(5, 15), 0, 2.4, R(5, 13), 0.4, 3, cc);
              if (r() < 0.5)
                p(
                  'box',
                  s * 12.8,
                  R(4.5, 6),
                  z0 + 10 + k * 20,
                  0,
                  0.4,
                  R(3, 6),
                  R(6, 11),
                  3,
                  NEO[(r() * 4.99) | 0],
                );
            }
          }
      }
      p('lamp', -9.6, 0, z0 + 10, 0, 1, 1, 1, 0, [0.45, 0.8, 1]);
      p('lamp', 9.6, 0, z0 + 30, Math.PI, 1, 1, 1, 0, [1, 0.62, 0.34]);
      if (i % 3 == 0) {
        p('gate', 0, 0, z0 + 20, 0, 1, 1.05, 1, 0, NEO[((i / 3) | 0) % 5]);
        p('box', i % 2 ? 3 : -3, 8.6, z0 + 19.7, 0, 8, 2.8, 0.3, 3, NEO[(i + 2) % 5]);
      }
    }
    if (w == 1) {
      sc('rock', 5, 9.5, 46, 0.4, 2.2, 6, [0.52, 0.22, 0.11]);
      sc('cactus', 3, 10.5, 42, 0.7, 1.3, 6, [1, 1, 1], 0);
      if (i % 9 == 4) p('arch', 0, 0, z0 + 20, 0, 1, 1, 1, 6, [0.56, 0.23, 0.11]);
      for (const s of [-1, 1]) p('box', s * 7.9, -0.1, z0 + 20, 0, 0.14, 1.1, 0.14, 5);
    }
    if (w == 2) {
      sc('pine', 13, 11.5, 90, 0.8, 1.7, 7, [1, 1, 1], 0);
      sc('rock', 2, 10, 30, 0.5, 1.8, 6, [0.2, 0.2, 0.22]);
      for (const s of [-1, 1])
        for (let k = 0; k < 4; k++)
          p('box', s * 8, 0.45, z0 + 5 + k * 10, 0, 0.1, 0.34, 9.6, 0, [0.34, 0.35, 0.38]);
    }
    if (w == 3) {
      sc('rock', 2, 42, 150, 3, 11, 6, [0.2, 0.17, 0.15], 0.2);
      if (i % 2 == 0) for (const s of [-1, 1]) p('buoy', s * 19, -0.2, z0 + 20, 0, 1.1, 1.1, 1.1);
    }
    if (w == 4) {
      for (let k = 0; k < 3; k++) p('rib', 0, 0, z0 + k * 13.33, 0, 1, 1, 1);
      sc(
        'coral',
        9,
        12.5,
        40,
        1,
        2.6,
        0,
        () =>
          [
            [1, 0.18, 0.35],
            [0.1, 0.85, 0.75],
            [1, 0.5, 0.12],
            [0.6, 0.25, 0.95],
          ][(r() * 3.99) | 0],
        0,
      );
      sc('kelp', 4, 13, 48, 0.8, 1.3, 0, [1, 1, 1], 0);
      sc('rock', 2, 14, 50, 0.8, 3, 6, [0.22, 0.24, 0.22]);
    }
    if (w == 5) {
      sc('rock', 9, 9.5, 50, 0.4, 2.2, 6, [0.05, 0.043, 0.043]);
      for (let k = 0; k < 4; k++) {
        const s = r() < 0.5 ? -1 : 1,
          u = s * R(36, 64),
          z = z0 + r() * CELL,
          h = R(5, 17);
        p(
          'rock',
          u,
          terr(5, u, z),
          z,
          r() * 6,
          R(1.4, 3.6),
          h,
          R(1.4, 3.6),
          6,
          [0.045, 0.038, 0.04],
        );
      }
      for (const s of [-1, 1])
        p('glow', s * 7.9, 0.7, z0 + 20, 0, 0.18, 0.14, 0.18, 0, [1, 0.3, 0.05]);
    }
    if (w == 6) {
      for (let k = 0; k < 2; k++) {
        const h = R(16, 33),
          cc = PLA[(r() * 5.99) | 0],
          sd = r(),
          z = z0 + 10 + k * 20;
        p('box', -21.5, -0.5, z, 0, 16, h, 19, 2, cc, sd);
        p('box', -13.1, h - 3, z, 0, 1.6, R(4, 7), 3, 0, cc);
        if (r() < 0.5) p('box', -19, h, z + R(-4, 4), 0, 3, 2.4, 3, 0, [0.09, 0.09, 0.09]);
        if (r() < 0.5)
          p(
            'box',
            -12.7,
            5,
            z + R(-4, 4),
            0,
            0.3,
            1.6,
            R(5, 9),
            3,
            r() < 0.5 ? [1, 0.45, 0.08] : [0.1, 0.75, 0.65],
          );
      }
      p('lamp', -9.6, 0.1, z0 + 10, 0, 1, 1, 1, 0, [1, 0.62, 0.26]);
      p('lamp', 9.6, 0.1, z0 + 30, Math.PI, 1, 1, 1, 0, [1, 0.62, 0.26]);
      for (let k = 0; k < 4; k++)
        if (r() < 0.6)
          p('taxi', -9.4, 0.12, z0 + k * 10 + R(1, 6), r() < 0.5 ? 0 : Math.PI, 1, 1, 1);
      p('box', 13.5, 0, z0 + 20, 0, 0.6, 1.05, 40.4, 0, [0.42, 0.39, 0.34]);
      p('palm', 11.4, 0.1, z0 + R(2, 38), r() * 6, 0.95, 0.95, 0.95);
      p('palm', 11.4, 0.1, z0 + R(2, 38), r() * 6, 0.8, 0.8, 0.8);
    }
    if (w == 7) {
      for (let k = 0; k < 5; k++) {
        p('tun', 0, 0, z0 + 4 + k * 8, 0, 1, 1, 1, 4);
        for (const s of [-1, 1])
          p('glow', s * 4.6, 7.2, z0 + 4 + k * 8, 0, 0.45, 0.14, 3.6, 0, [1, 0.5, 0.13]);
      }
      if (i % 2 == 0)
        p('box', (i % 4 ? -1 : 1) * 8.7, 2.7, z0 + 12, 0, 0.2, 0.7, 1.5, 3, [0.1, 1, 0.4]);
    }
    if (w == 8) {
      sc('rock', 9, 9.5, 60, 0.3, 2.4, 6, [0.27, 0.265, 0.28]);
      if (i % 2 == 0)
        p('gate', 0, 0, z0 + 20, 0, 0.92, 1, 1, 0, i % 4 ? [0.1, 0.75, 1] : [1, 0.32, 0.08]);
    }
    for (const m in c) c[m] = new Float32Array(c[m]);
    cache.set(key, c);
    if (cache.size > 140) cache.delete(cache.keys().next().value);
    return c;
  }
  const ST = 48;
  function instVao(m, ib) {
    return vao(() => {
      gl.bindBuffer(gl.ARRAY_BUFFER, MB[m].b);
      at(0, 3, F, 0, 40, 0);
      at(1, 3, F, 0, 40, 12);
      at(2, 4, F, 0, 40, 24);
      gl.bindBuffer(gl.ARRAY_BUFFER, ib);
      at(3, 4, F, 0, ST, 0, 1);
      at(4, 4, F, 0, ST, 16, 1);
      at(5, 4, F, 0, ST, 32, 1);
      return {};
    });
  }
  const slots = {};
  function slot(n) {
    return (slots[n] = slots[n] || { key: '', m: {} });
  }
  function fill(sl, lists) {
    for (const m in sl.m) sl.m[m].n = 0;
    for (const m in lists) {
      let q = sl.m[m];
      if (!q) {
        const b = gl.createBuffer();
        q = sl.m[m] = { b, vao: instVao(m, b), n: 0 };
      }
      const L = lists[m];
      let t = 0;
      for (const a of L) t += a.length;
      const d = new Float32Array(t);
      t = 0;
      for (const a of L) {
        d.set(a, t);
        t += a.length;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, q.b);
      gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
      q.n = t / 12;
    }
  }
  function batch(name, w, z0, z1) {
    const a = Math.floor(z0 / CELL),
      b = Math.floor(z1 / CELL),
      sl = slot(name),
      key = w + ':' + a + ':' + b;
    if (sl.key != key) {
      sl.key = key;
      const L = {};
      for (let i = a; i <= b; i++) {
        const c = cell(w, i);
        for (const m in c) (L[m] = L[m] || []).push(c[m]);
      }
      fill(sl, L);
    }
    return sl;
  }
  // ---- vehicle models from the film
  const b64 = (s) => {
    const b = atob(s),
      a = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return a;
  };
  const MD = {};
  for (const k of ['car', 'carlo', 'rider', 'whale']) {
    const q = MODELS[k],
      d = b64(q.d);
    MD[k] = vao(() => {
      buf(d.subarray(0, q.v * 12));
      at(0, 3, gl.SHORT, true, 12, 0);
      at(1, 3, gl.BYTE, true, 12, 6);
      at(2, 3, gl.UNSIGNED_BYTE, true, 12, 9);
      buf(d.slice(q.v * 12), gl.ELEMENT_ARRAY_BUFFER);
      return { n: q.i, S: q.S };
    });
  }
  {
    const q = MODELS.sail,
      [U, V] = q.n,
      S0 = 6,
      d = new ArrayBuffer(U * V * 12),
      v = new DataView(d),
      x = [],
      P = (i, j) => {
        const k = (j * U + i) * 3;
        return [q.p[k], q.p[k + 1], q.p[k + 2]];
      };
    for (let j = 0; j < V; j++)
      for (let i = 0; i < U; i++) {
        const o = (j * U + i) * 12,
          p = P(i, j),
          a = P(Math.min(i + 1, U - 1), j),
          b = P(Math.max(i - 1, 0), j),
          c = P(i, Math.min(j + 1, V - 1)),
          e = P(i, Math.max(j - 1, 0)),
          s = [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
          t = [c[0] - e[0], c[1] - e[1], c[2] - e[2]];
        let n = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
        const l = Math.hypot(...n);
        for (let k = 0; k < 3; k++) {
          v.setInt16(o + k * 2, (p[k] / S0) * 32767, true);
          v.setInt8(o + 6 + k, (n[k] / l) * 127);
        }
        v.setUint8(o + 9, 11);
        v.setUint8(o + 10, (j / (V - 1)) * 255);
        v.setUint8(o + 11, (i / (U - 1)) * 255);
        if (i + 1 < U && j + 1 < V) {
          const A = j * U + i;
          x.push(A, A + 1, A + U + 1, A, A + U + 1, A + U);
        }
      }
    MD.sail = vao(() => {
      buf(d);
      at(0, 3, gl.SHORT, true, 12, 0);
      at(1, 3, gl.BYTE, true, 12, 6);
      at(2, 3, gl.UNSIGNED_BYTE, true, 12, 9);
      buf(new Uint16Array(x), gl.ELEMENT_ARRAY_BUFFER);
      return { n: x.length, S: S0 };
    });
  }
  {
    const pr = [
        [-0.145, 0.25],
        [-0.14, 0.31],
        [-0.09, 0.35],
        [0.09, 0.35],
        [0.14, 0.31],
        [0.14, 0.262],
        [0.09, 0.24],
        [0.07, 0.1],
        [0.09, 0.01],
      ],
      N = 22,
      d = [],
      x = [];
    pr.forEach(([X, R], i) => {
      for (let k = 0; k < N; k++) {
        const a = (k / N) * 6.2832,
          p = pr[Math.max(0, i - 1)],
          q = pr[Math.min(pr.length - 1, i + 1)],
          dx = q[0] - p[0],
          dr = q[1] - p[1],
          l = Math.hypot(dx, dr);
        d.push(X, R * C(a), R * S(a), -dr / l, (dx / l) * C(a), (dx / l) * S(a));
        if (i + 1 < pr.length) {
          const A = i * N + k,
            B = i * N + ((k + 1) % N);
          x.push(A, B, B + N, A, B + N, A + N);
        }
      }
    });
    MD.wheel = vao(() => {
      buf(new Float32Array(d));
      at(0, 3, F, 0, 24, 0);
      at(1, 3, F, 0, 24, 12);
      gl.vertexAttrib3f(2, 0, 1, 0);
      buf(new Uint16Array(x), gl.ELEMENT_ARRAY_BUFFER);
      return { n: x.length, S: 1 };
    });
  }
  const disc = vao(() => {
    const d = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * 6.2832,
        b = ((i + 1) / 48) * 6.2832;
      d.push(0, 0, 0, C(a), S(a), 0, C(b), S(b), 0);
    }
    buf(new Float32Array(d));
    at(0, 3, F, 0, 0, 0);
    return { n: d.length / 3 };
  });
  const ptsB = gl.createBuffer(),
    pts = vao(() => {
      gl.bindBuffer(gl.ARRAY_BUFFER, ptsB);
      at(0, 4, F, 0, 32, 0);
      at(1, 4, F, 0, 32, 16);
      return {};
    });
  gl.bindVertexArray(pts.v);
  {
    const l = gl.getAttribLocation(P.pts.p, 'aC');
    gl.disableVertexAttribArray(1);
    gl.bindBuffer(gl.ARRAY_BUFFER, ptsB);
    at(l, 4, F, 0, 32, 16);
  }
  gl.bindVertexArray(null);
  const rainV = vao(() => {
    const d = [];
    for (let i = 0; i < 900; i++) d.push(i, 0, i, 1);
    buf(new Float32Array(d));
    at(0, 2, F, 0, 0, 0);
    return { n: 1800 };
  });
  // ---- targets
  let W = 0,
    H = 0,
    sc = 1,
    q = 2,
    T = {};
  const tex = (w, h) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      HDR ? gl.RGBA16F : gl.RGBA8,
      w,
      h,
      0,
      gl.RGBA,
      HDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
      null,
    );
    for (const [a, b] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, a, b);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  };
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, q > 1 ? 2 : 1.5) * sc,
      w = Math.max(160, Math.round(innerWidth * dpr)),
      h = Math.max(160, Math.round(innerHeight * dpr));
    if (w == W && h == H && T.q == q) return;
    W = w;
    H = h;
    cv.width = W;
    cv.height = H;
    for (const k in T) {
      const x = T[k];
      if (x && x.t) {
        gl.deleteTexture(x.t);
        gl.deleteFramebuffer(x.f);
      }
    }
    if (T.ms) {
      gl.deleteFramebuffer(T.ms);
      gl.deleteRenderbuffer(T.c);
    }
    if (T.d) gl.deleteRenderbuffer(T.d);
    T = { q, s: tex(W, H) };
    const bw = Math.max(8, W >> 2),
      bh = Math.max(8, H >> 2);
    T.a = tex(bw, bh);
    T.b = tex(bw, bh);
    T.e = tex(bw >> 2 || 4, bh >> 2 || 4);
    T.g = tex(bw >> 2 || 4, bh >> 2 || 4);
    const n = q > 1 ? Math.min(4, gl.getParameter(gl.MAX_SAMPLES)) : 0;
    T.d = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, T.d);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH24_STENCIL8, W, H);
    if (n) {
      T.ms = gl.createFramebuffer();
      T.c = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, T.c);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, HDR ? gl.RGBA16F : gl.RGBA8, W, H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, T.c);
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, T.s.f);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, T.d);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) != gl.FRAMEBUFFER_COMPLETE && q > 1) {
      q = 1;
      W = 0;
      resize();
    }
  }
  // ---- frame
  let cam,
    VP = new Float32Array(16),
    tm = 0;
  function use(n, w, R, clip, mir = 1, z0 = 0, fork = 1) {
    const p = P[n],
      u = p.u,
      D = WORLDS[w];
    gl.useProgram(p.p);
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, VP);
    if (u.uCam) gl.uniform3fv(u.uCam, cam.p);
    if (u.uW) gl.uniform1i(u.uW, w);
    if (u.uT) gl.uniform1f(u.uT, tm);
    if (u.uR) gl.uniform2f(u.uR, R[0], R[1]);
    if (u.uClip) gl.uniform2f(u.uClip, clip[0], clip[1]);
    if (u.uMir) gl.uniform1f(u.uMir, mir);
    if (u.uZ0) gl.uniform1f(u.uZ0, z0);
    if (u.uFork) gl.uniform1f(u.uFork, fork);
    if (u.uSun) gl.uniform3fv(u.uSun, D.sun);
    if (u.uSunC) gl.uniform3fv(u.uSunC, D.sunC);
    if (u.uZen) gl.uniform3fv(u.uZen, D.zen);
    if (u.uHor) gl.uniform3fv(u.uHor, D.hor);
    if (u.uGnd) gl.uniform3fv(u.uGnd, D.gnd);
    if (u.uFogC) gl.uniform3fv(u.uFogC, D.fogC);
    if (u.uFog) gl.uniform1f(u.uFog, D.fog);
    return u;
  }
  const draw = (g) => {
    gl.bindVertexArray(g.v);
    g.el !== undefined || g.S
      ? gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_SHORT, 0)
      : gl.drawArrays(gl.TRIANGLES, 0, g.n);
  };
  function sky(w, R) {
    const u = use('sky', w, R, [0, 0]);
    gl.uniform3fv(u.uF, cam.f);
    gl.uniform3fv(u.uRt, cam.r);
    gl.uniform3fv(u.uUp, cam.u);
    gl.uniform2f(u.uTan, cam.tx, cam.ty);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    draw(quad);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }
  function props(sl, w, R, clip, mir) {
    use('prop', w, R, clip, mir);
    for (const m in sl.m) {
      const b = sl.m[m];
      if (b.n) {
        gl.bindVertexArray(b.vao.v);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, MB[m].n, b.n);
      }
    }
  }
  function model(u, k, M, kind) {
    gl.uniformMatrix4fv(u.uMod, false, M);
    gl.uniform1f(u.uS, MD[k].S);
    gl.uniform1i(u.uKind, kind);
    draw(MD[k]);
  }
  const mat = (p, yaw, pit, rol, s = 1) => {
    const cy = C(yaw),
      sy = S(yaw),
      cp = C(pit),
      sp = S(pit),
      cr = C(rol),
      sr = S(rol); // columns x,y,z
    const f = [sy * cp, sp, cy * cp],
      r0 = [cy, 0, -sy],
      u0 = [-sy * sp, cp, -cy * sp];
    const r = [0, 1, 2].map((i) => r0[i] * cr + u0[i] * sr),
      u = [0, 1, 2].map((i) => u0[i] * cr - r0[i] * sr);
    return [
      r[0] * s,
      r[1] * s,
      r[2] * s,
      0,
      u[0] * s,
      u[1] * s,
      u[2] * s,
      0,
      f[0] * s,
      f[1] * s,
      f[2] * s,
      0,
      p[0],
      p[1],
      p[2],
      1,
    ];
  };
  const mm = (A, B) => {
    const o = [];
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o.push(
          A[r] * B[c * 4] +
            A[4 + r] * B[c * 4 + 1] +
            A[8 + r] * B[c * 4 + 2] +
            A[12 + r] * B[c * 4 + 3],
        );
    return o;
  };
  function vehicles(list, w, R, clip, mir) {
    const u = use('model', w, R, clip, mir);
    gl.uniform1f(u.uHL, WORLDS[w].night ? 1 : 0.25);
    for (const v of list) {
      gl.uniform3fv(u.uC1, v.c1 || [1, 1, 1]);
      gl.uniform3fv(u.uC2, v.c2 || [1, 1, 1]);
      gl.uniform1f(u.uFl, v.fl || 0);
      const M = mat(v.p, v.yaw, v.pit || 0, v.rol || 0, v.s || 1);
      if (v.k == 'board') {
        model(u, 'rider', M, 2);
        model(u, 'sail', M, 2);
      } else if (v.k == 'whale') model(u, 'whale', M, 3);
      else {
        model(u, v.lod ? 'carlo' : 'car', M, 0);
        if (v.lod < 2 || !v.lod)
          for (let k = 0; k < 4; k++) {
            const s = k & 1 ? 1 : -1,
              z = k & 2 ? 1.34 : -1.28;
            const L = mat(
              [s * 0.835, 0.35, z],
              (k & 2 ? v.st || 0 : 0) + (s > 0 ? 0 : Math.PI),
              0,
              0,
            );
            const a = (s > 0 ? 1 : -1) * v.spin,
              q = [1, 0, 0, 0, 0, C(a), S(a), 0, 0, -S(a), C(a), 0, 0, 0, 0, 1];
            model(u, 'wheel', mm(M, mm(L, q)), 1);
          }
      }
    }
  }
  function ground(w, R, clip, z, fork) {
    const b4 = Math.floor(z / 4) * 4;
    if (w == 3) {
      use('sea', 3, R, clip, 1, Math.floor(z / 1.5) * 1.5);
      draw(gSea);
      return;
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const u = use('road', w, R, clip, 1, b4, fork);
    gl.uniform1f(u.uWet, WORLDS[w].wet * (q ? 1 : 0.6));
    draw(gRoad);
    gl.disable(gl.BLEND);
    use('terr', w, R, clip, 1, b4);
    draw(gTerr);
  }
  function frame(s) {
    // s: scene description from the game
    resize();
    tm = s.t;
    const asp = W / H,
      ty = Math.tan((s.cam.fov * Math.PI) / 360),
      tx = ty * asp;
    cam = s.cam;
    cam.tx = tx;
    cam.ty = ty;
    const N = 0.25,
      Fz = 1400,
      A = (Fz + N) / (Fz - N),
      B = (-2 * Fz * N) / (Fz - N),
      { r, u: up, f } = cam;
    for (let i = 0; i < 3; i++) {
      VP[i * 4] = r[i] / tx;
      VP[i * 4 + 1] = up[i] / ty;
      VP[i * 4 + 2] = f[i] * A;
      VP[i * 4 + 3] = f[i];
    }
    VP[12] = VP[13] = 0;
    VP[14] = B;
    VP[15] = 0;
    const z = cam.p[2],
      w = s.w,
      R = s.R,
      all = [-1e9, 1e9],
      view = q ? 500 : 340;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms || T.s.f);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 1);
    gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.depthFunc(gl.LEQUAL);
    const clip = [-1e9, s.rings.length ? s.rings[0].z + 0.05 : 1e9];
    const main = batch('main', w, z - 14, Math.min(z + view, clip[1] + 20));
    const dyn = slot('dyn');
    fill(dyn, s.dyn);
    sky(w, R);
    if (q > 0 && WORLDS[w].wet > 0.3) {
      props(main, w, R, clip, -1);
      props(dyn, w, R, all, -1);
      vehicles(s.cars, w, R, all, -1);
    }
    ground(w, R, clip, z, s.fork);
    props(main, w, R, clip, 1);
    vehicles(s.cars, w, R, all, 1);
    // rings: draw the next world inside each disc
    for (let i = 0; i < s.rings.length; i++) {
      const g = s.rings[i];
      if (g.z < z + 0.3 || g.z - z > 420) continue;
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.ALWAYS, i + 1, 255);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.colorMask(false, false, false, false);
      gl.depthMask(false);
      let u = use('flat', w, R, all);
      gl.uniform4f(u.uAt, g.u, g.y, g.z, 0);
      gl.uniform1f(u.uRad, g.r);
      gl.uniform4f(u.uCol, 0, 0, 0, -1);
      draw(disc);
      gl.stencilFunc(gl.EQUAL, i + 1, 255);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      gl.depthMask(true);
      gl.depthFunc(gl.ALWAYS);
      gl.depthRange(1, 1);
      draw(disc);
      gl.depthRange(0, 1);
      gl.depthFunc(gl.LEQUAL);
      gl.colorMask(true, true, true, true);
      const R2 = [s.fork ? g.z : -1e6, 1e9],
        c2 = [g.z, 1e9];
      sky(g.w, R2);
      if (g.z - z < (q ? 300 : 150)) {
        ground(g.w, R2, c2, z, 0);
        props(batch('ring' + i, g.w, g.z - 10, g.z + (q > 1 ? 260 : 130)), g.w, R2, c2, 1);
      }
      u = use('flat', w, R, all);
      gl.uniform4f(u.uAt, g.u, g.y, g.z - 0.02, 0);
      gl.uniform1f(u.uRad, g.r);
      gl.uniform4f(u.uCol, ...WORLDS[g.w].ring, 1);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.disable(gl.DEPTH_TEST);
      draw(disc);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.STENCIL_TEST);
    }
    props(dyn, w, R, all, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    if (s.pts.length) {
      const u = use('pts', w, R, all);
      gl.uniform1f(u.uPx, (H / ty) * 0.5);
      gl.bindBuffer(gl.ARRAY_BUFFER, ptsB);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.pts), gl.DYNAMIC_DRAW);
      gl.bindVertexArray(pts.v);
      gl.drawArrays(gl.POINTS, 0, s.pts.length / 8);
    }
    const wx = {
      0: [[1, -15, 0], [16, 12, 30], 0.045, [0.45, 0.52, 0.72, 0.4], 900],
      2: [[1.4, -2, 0], [18, 11, 30], 0.014, [0.95, 1, 1.1, 0.75], 700],
      5: [[1, 2.4, 0], [22, 12, 40], 0.02, [2.6, 0.6, 0.08, 0.7], 260],
      6: [[1, -16, 0], [16, 12, 30], 0.05, [0.52, 0.5, 0.5, 0.45], 900],
    }[w];
    if (wx) {
      const u = use('rain', w, R, [0, s.v / 18]);
      gl.uniform3fv(u.uVel, wx[0]);
      gl.uniform3fv(u.uBox, wx[1]);
      gl.uniform1f(u.uLen, wx[2]);
      gl.uniform4fv(u.uCol, wx[3]);
      gl.bindVertexArray(rainV.v);
      gl.drawArrays(gl.LINES, 0, Math.round(wx[4] * (q ? 1 : 0.5)) * 2);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
    if (T.ms) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.s.f);
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    const pass = (src, dst, dx, dy, m) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f);
      gl.viewport(0, 0, dst.w, dst.h);
      const u = P.bright.u;
      gl.useProgram(P.bright.p);
      gl.bindTexture(gl.TEXTURE_2D, src.t);
      gl.uniform1i(u.uTex, 0);
      gl.uniform2f(u.uD, dx, dy);
      gl.uniform1f(u.uM, m);
      draw(quad);
    };
    gl.activeTexture(gl.TEXTURE0);
    pass(T.s, T.a, 1 / W, 1 / H, 1);
    pass(T.a, T.b, 1 / T.a.w, 0, 0);
    pass(T.b, T.a, 0, 1 / T.a.h, 0);
    pass(T.a, T.e, 1.4 / T.e.w, 0, 0);
    pass(T.e, T.g, 0, 1.4 / T.e.h, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(P.post.p);
    const u = P.post.u;
    [T.s, T.a, T.g].forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t.t);
    });
    gl.uniform1i(u.uTex, 0);
    gl.uniform1i(u.uB1, 1);
    gl.uniform1i(u.uB2, 2);
    gl.uniform1f(u.uBl, s.blur);
    gl.uniform1f(u.uFade, s.fade);
    gl.uniform1f(u.uExp, WORLDS[w].night ? 1.35 : w == 3 ? 0.74 : 0.95);
    gl.uniform4fv(u.uFlash, s.flash);
    gl.uniform2f(u.uCtr, 0.5, 0.56);
    draw(quad);
    gl.enable(gl.DEPTH_TEST);
  }
  return {
    frame,
    gl,
    RX,
    RXd,
    RXdd,
    RY,
    RYd,
    HW,
    wave,
    rng,
    ss,
    n2,
    set quality(v) {
      q = v;
      W = 0;
    },
    get quality() {
      return q;
    },
    set scale(v) {
      sc = v;
    },
    get scale() {
      return sc;
    },
    get size() {
      return [W, H];
    },
  };
})();
