// Board and rider, meshed at load from distance fields ported from surf/scene.cpp and engine/mesh.h.
// The sail, mast, boom, helmet, harness pose and foot straps are gone; arms, stance and board outline are new.
self.Models = (() => {
  const { abs, max, min, sqrt, exp, hypot, sin, floor, ceil } = Math,
    { ss, mix, clamp } = Wave;
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
    sub = (a, b) => add(a, b, -1),
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ],
    len = (a) => hypot(a[0], a[1], a[2]),
    norm = (a) => {
      const l = 1 / max(1e-9, len(a));
      return [a[0] * l, a[1] * l, a[2] * l];
    },
    lerp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  const smin = (a, b, k) => {
    const h = max(k - abs(a - b), 0) / k;
    return min(a, b) - h * h * k * 0.25;
  };

  // Naive surface nets: port of surfNet()
  function surfNet(f, a, b, h) {
    const n = [0, 1, 2].map((i) => ceil((b[i] - a[i]) / h) + 2),
      [nx, ny, nz] = n;
    const g = new Float32Array(nx * ny * nz),
      id = new Int32Array(g.length).fill(-1),
      I = (i, j, k) => (k * ny + j) * nx + i;
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) g[I(i, j, k)] = f([a[0] + i * h, a[1] + j * h, a[2] + k * h]);
    const P = [],
      N = [],
      T = [];
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const c = [];
          let m = 0;
          for (let q = 0; q < 8; q++) {
            c[q] = g[I(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))];
            if (c[q] < 0) m |= 1 << q;
          }
          if (m === 0 || m === 255) continue;
          const s = [0, 0, 0];
          let w = 0;
          for (let q = 0; q < 8; q++)
            for (let x = 0; x < 3; x++) {
              const o = q ^ (1 << x);
              if (o < q || c[q] < 0 === c[o] < 0) continue;
              const t = c[q] / (c[q] - c[o]);
              for (let y = 0; y < 3; y++) s[y] += mix((q >> y) & 1, (o >> y) & 1, t);
              w++;
            }
          id[I(i, j, k)] = P.length;
          P.push([a[0] + (i + s[0] / w) * h, a[1] + (j + s[1] / w) * h, a[2] + (k + s[2] / w) * h]);
        }
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const c = g[I(i, j, k)];
          for (let x = 0; x < 3; x++) {
            const o = [i, j, k];
            o[x]++;
            if (c < 0 === g[I(...o)] < 0) continue;
            const u = (x + 1) % 3,
              v = (x + 2) % 3,
              at = (du, dv) => {
                const z = [i, j, k];
                z[u] -= du;
                z[v] -= dv;
                return id[I(...z)];
              };
            const q = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
            if (min(...q) < 0) continue;
            T.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          }
        }
    const e = h * 0.3;
    for (const p of P) {
      const d = (x) => {
        const u = p.slice(),
          v = p.slice();
        u[x] += e;
        v[x] -= e;
        return f(u) - f(v);
      };
      N.push(norm([d(0), d(1), d(2)]));
    }
    return { P, N, T };
  }

  // ---- board: the film's outline, narrower and shorter, with three fins and no straps
  const boardSDF = (p) => {
    const z = p[2] / 0.86;
    const hw = 0.255 * max(0, 1 - abs((z - 0.02) / 1.19) ** 2.6) ** (z > 0 ? 0.62 : 0.5);
    const rk = 0.16 * max(0, (z - 0.15) / 1.05) ** 2.4 + 0.02 * max(0, (-z - 0.6) / 0.6) ** 2;
    const th = 0.03 * ss(1.22, 0.7, abs(z)) + 0.011;
    let d = -smin(-(abs(p[0]) - hw), -(abs(p[1] - rk) - th), 0.04);
    d = max(d, abs(z) - 1.2);
    for (const [fx, fz, s] of [
      [0, -0.92, 1],
      [0.13, -0.66, 0.85],
      [-0.13, -0.66, 0.85],
    ]) {
      const x = p[0] - fx,
        y = p[1] + 0.1 * s,
        q = p[2] - fz - y * 0.5;
      d = min(d, max(abs(x) - 0.009, abs(y) - 0.09 * s, abs(q) - (0.055 + 0.35 * y) * s));
    }
    return d;
  };

  // ---- rider: joints solved in board space, limb lengths and radii from bones() in scene.cpp
  const ik = (a, b, l1, l2, hint) => {
    let d = sub(b, a);
    const L = min(len(d), (l1 + l2) * 0.995);
    d = norm(d);
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L),
      n = norm(add(hint, d, -dot(hint, d)));
    return add(add(a, d, x), n, sqrt(max(0, l1 * l1 - x * x)));
  };
  // o: crouch 0..1, lean -1..1 (carve), air 0..1, fall 0..1, t seconds. Regular stance, facing +x.
  function bones(o) {
    const { crouch: c, lean, air, fall, t } = o;
    const f1 = [0.02, 0.07, 0.3],
      f2 = [-0.02, 0.07, -0.5];
    const up = mix(0.8, 0.5, c),
      bob = 0.012 * sin(t * 6.3);
    const hip = [-0.13 - 0.1 * c + 0.05 * lean, up + bob, -0.12 + 0.04 * lean],
      ch = [0.02 + 0.13 * c + 0.12 * lean, up + 0.45 - 0.05 * c + bob * 1.5, -0.03 + 0.07 * c];
    const sp = norm(sub(ch, hip)),
      tw = 0.45 + 0.35 * lean,
      w0 = [-tw, 0, 1];
    const wd = norm(add(w0, sp, -dot(w0, sp)));
    let fr = norm(cross(sp, wd));
    if (fr[0] < 0) fr = [-fr[0], -fr[1], -fr[2]];
    const s1 = add(ch, wd, 0.185),
      s2 = add(ch, wd, -0.185),
      wh = norm([-0.12, 0, 1]),
      p1 = add(hip, wh, 0.095),
      p2 = add(hip, wh, -0.095);
    const an = [0, 0.07, 0],
      a1 = add(f1, an),
      a2 = add(f2, an);
    const k1 = ik(p1, a1, 0.43, 0.43, [1, 0.35, 0.45]),
      k2 = ik(p2, a2, 0.43, 0.43, [1, 0.35, -0.1]);
    const sw = 0.05 * sin(t * 2.7);
    let h1 = add(s1, [0.12 + 0.12 * lean, -0.1 - 0.12 * lean + 0.25 * air + sw, 0.5]),
      h2 = add(s2, [0.02 - 0.2 * lean, 0.02 + 0.2 * lean + 0.22 * air - sw, -0.52]);
    h1 = lerp(h1, add(s1, [0.1 + 0.2 * sin(t * 9), 0.5, 0.15]), fall);
    h2 = lerp(h2, add(s2, [0.2 * sin(t * 8 + 2), 0.45, -0.2]), fall);
    const e1 = ik(s1, h1, 0.3, 0.29, [0.1, -1, 0]),
      e2 = ik(s2, h2, 0.3, 0.29, [-0.1, -1, 0]);
    const hu = norm(add(sp, [0.05, 0.35, 0.05])),
      head = add(add(ch, sp, 0.115), hu, 0.105),
      hf = norm([0.55, -0.02, 1]);
    const B = [],
      b = (a, c_, ra, rb, part) => B.push({ a, b: c_, ra, rb, part });
    b(add(hip, sp, 0.02), add(ch, sp, -0.1), 0.118, 0.145, 1);
    b(p1, p2, 0.1, 0.1, 2);
    b(add(add(s1, wd, -0.03), sp, -0.03), add(add(s2, wd, 0.03), sp, -0.03), 0.088, 0.088, 1);
    b(p1, k1, 0.096, 0.064, 3);
    b(k1, a1, 0.064, 0.042, 3);
    b(p2, k2, 0.096, 0.064, 3);
    b(k2, a2, 0.064, 0.042, 3);
    b(add(f1, [-0.07, 0.015, 0]), add(f1, [0.13, 0, 0.03]), 0.038, 0.028, 6);
    b(add(f2, [-0.07, 0.015, 0]), add(f2, [0.13, 0, 0]), 0.038, 0.028, 6);
    b(s1, e1, 0.064, 0.047, 8);
    b(e1, h1, 0.047, 0.032, 5);
    b(s2, e2, 0.064, 0.047, 8);
    b(e2, h2, 0.047, 0.032, 5);
    b(h1, add(h1, norm(sub(h1, e1)), 0.09), 0.038, 0.028, 6);
    b(h2, add(h2, norm(sub(h2, e2)), 0.09), 0.038, 0.028, 6);
    b(add(ch, sp, 0.02), add(head, hu, -0.03), 0.07, 0.056, 7);
    b(head, add(head, hf, 0.1), 0.09, 0.09, 9); // the head; its shape comes from headSDF
    return { B, head, hu, hf };
  }
  const cap = (p, b) => {
    const d = sub(b.b, b.a),
      q = sub(p, b.a),
      h = clamp(dot(q, d) / dot(d, d));
    return len(add(q, d, -h)) - mix(b.ra, b.rb, h);
  };
  const headAt = (p, r) => {
    const q = sub(p, r.head),
      s = norm(cross(r.hu, r.hf)),
      f = cross(s, r.hu);
    return [dot(q, s), dot(q, r.hu), dot(q, f)];
  };
  const headSDF = (p, r) => {
    const l = headAt(p, r);
    const skull = (hypot(l[0] / 0.08, l[1] / 0.115, l[2] / 0.098) - 1) * 0.085;
    const hair = hypot(l[0] / 0.09, (l[1] - 0.02) / 0.112, (l[2] + 0.018) / 0.105) - 1;
    return min(skull, max(hair * 0.09, l[2] - 0.045 - l[1] * 0.5));
  };

  // A frame that follows a bone: columns side, dir, other; origin at its start
  const frame = (b, out, o) => {
    const y = norm(sub(b.b, b.a)),
      h = abs(y[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1],
      x = norm(add(h, y, -dot(h, y))),
      z = cross(x, y);
    out.set([...x, 0, ...y, 0, ...z, 0, ...b.a, 1], o);
  };

  const REST = { crouch: 0.35, lean: 0, air: 0, fall: 0, t: 0 };
  function build() {
    // board: material 0 deck and hull
    const bd = surfNet(boardSDF, [-0.3, -0.24, -1.08], [0.3, 0.24, 1.08], 0.017);
    // rider: skinned to its bones, so it is meshed once instead of every frame
    const r = bones(REST);
    const body = r.B.slice(0, -1);
    const sdf = (p) => {
      let d = 1e9;
      for (const b of body)
        d = smin(d, cap(p, b), b.part === 6 || b.part === 7 ? 0.02 : b.part === 8 ? 0.07 : 0.05);
      return smin(d, headSDF(p, r), 0.02);
    };
    const rd = surfNet(sdf, [-0.6, -0.02, -0.95], [0.6, 1.62, 0.95], 0.027);
    const F = new Float32Array(16 * r.B.length);
    r.B.forEach((b, i) => frame(b, F, i * 16));
    const n = rd.P.length,
      ids = new Uint8Array(n * 4),
      wts = new Float32Array(n * 4),
      mat = new Float32Array(n);
    rd.P.forEach((p, i) => {
      const ds = r.B.map((b, j) => [j === r.B.length - 1 ? headSDF(p, r) : cap(p, b), j]);
      ds.sort((a, b) => a[0] - b[0]);
      let s = 0;
      for (let k = 0; k < 4; k++) {
        const w = exp(-max(0, ds[k][0] - ds[0][0]) * 38);
        ids[i * 4 + k] = ds[k][1];
        wts[i * 4 + k] = w;
        s += w;
      }
      for (let k = 0; k < 4; k++) wts[i * 4 + k] /= s;
      const part = r.B[ds[0][1]].part;
      // 1 dark suit, 2 teal top, 3 skin, 4 hair
      let m = part === 1 || part === 8 ? 2 : part === 6 ? 3 : 1;
      if (part === 7) m = p[1] > r.head[1] - 0.1 ? 3 : 1;
      if (part === 9) {
        const l = headAt(p, r);
        m = l[2] < 0.05 + l[1] * 0.45 && l[1] > -0.045 - 0.03 * (l[2] < 0) ? 4 : 3;
      }
      mat[i] = m;
    });
    return {
      board: { P: bd.P.flat(), N: bd.N.flat(), T: bd.T },
      rider: { P: rd.P.flat(), N: rd.N.flat(), T: rd.T, ids, wts, mat, n: r.B.length, F },
    };
  }

  // Matrices that carry each vertex from the rest pose to the current pose
  function pose(o, rest, out) {
    const { B } = bones(o),
      A = new Float32Array(16);
    B.forEach((b, i) => {
      frame(b, A, 0);
      const R = i * 16;
      for (let c = 0; c < 3; c++)
        for (let k = 0; k < 3; k++)
          out[R + c * 4 + k] =
            A[k] * rest[R + c] + A[4 + k] * rest[R + 4 + c] + A[8 + k] * rest[R + 8 + c];
      for (let k = 0; k < 3; k++)
        out[R + 12 + k] =
          A[12 + k] -
          (out[R + k] * rest[R + 12] +
            out[R + 4 + k] * rest[R + 13] +
            out[R + 8 + k] * rest[R + 14]);
      out[R + 3] = out[R + 7] = out[R + 11] = 0;
      out[R + 15] = 1;
    });
    return out;
  }
  return { build, pose, add, sub, dot, cross, norm, len, lerp, floor };
})();
