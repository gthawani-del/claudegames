// Reads the models that the other games build or decode at load, without a browser, and writes them as plain JSON
// for library.py. Usage: node import.mjs <out dir>
// Every part: { node, mat, P, N, C, U } flat arrays, unindexed or with I. Colours are linear, U = (roughness, metalness).
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const out = process.argv[2],
  games = new URL('../games/', import.meta.url),
  src = (f) => readFileSync(new URL(f, games), 'utf8');
const save = (id, parts) => {
  writeFileSync(`${out}/${id}.json`, JSON.stringify(parts));
  console.log(id, parts.map((p) => `${p.mat} ${(p.I || p.P).length / (p.I ? 3 : 9)}`).join(', '));
};
const part = (mat, node = 'main') => ({ node, mat, P: [], N: [], C: [], U: [] });

// ---- Raftaar: its light car and its whale are torn when seen up close, so they stay there. Packed vertices, with colours that its shader picks from the material number and the position
{
  const c = vm.createContext({});
  c.self = c;
  vm.runInContext(src('raftaar/js/models.js'), c);
  const PAL = {
    10: [0.8, 0.8, 0.76, 0.35],
    12: [0.035, 0.035, 0.035, 0.7],
    13: [0.022, 0.026, 0.034, 0.7],
    14: [0.12, 0.4, 0.44, 0.7],
    15: [0.42, 0.23, 0.14, 0.6],
    16: [0.85, 0.16, 0.05, 0.35],
  };
  // the zones of the car, as in the shader (uKind 0): true where the body colour shows
  const RF = [
      0.8, 0.878, 0.949, 1.012, 1.067, 1.115, 1.156, 1.185, 1.202, 1.204, 1.179, 1.101, 0.997,
      0.878, 0.751, 0.62,
    ],
    CB = [
      0.36, 0.423, 0.486, 0.545, 0.604, 0.656, 0.695, 0.722, 0.741, 0.755, 0.761, 0.757, 0.742,
      0.711, 0.663, 0.58,
    ];
  const isPaint = ([x, y, z], [nx, ny, nz], dark) => {
    const ax = Math.abs(x),
      t = Math.min(14.99, Math.max(0, ((z + 2.1) / 3.5) * 15)),
      i = t | 0,
      rr = RF[i] + (RF[i + 1] - RF[i]) * (t - i),
      cw = CB[i] + (CB[i + 1] - CB[i]) * (t - i) - 0.42 * (y - 0.84);
    if (dark || y < 0.2 || (z < -2 && y < 0.47 && nz < -0.2) || (z < -2.02 && y > 0.62 && y < 0.79))
      return false;
    if (y > 0.87 && ax < cw + 0.05 && z < 1.05 && z > -2)
      return !(
        (z > -0.02 && nz > 0.18 && ax < cw - 0.06 && y > 0.89 && y < 1.15) ||
        (Math.abs(nx) > 0.55 &&
          y > 0.92 &&
          y < rr - 0.08 &&
          z > -1.15 &&
          z < 0.78 &&
          Math.abs(z + 0.43) > 0.03) ||
        (z < -0.72 && ny > 0.3 && ax < 0.44 && z > -1.64)
      );
    return true; // the lamps in the nose are finer than the triangles, so they are left out
  };
  const board = ({ p: [x, y, z], n }) =>
    y < -0.06
      ? [0.03, 0.03, 0.03, 0.5]
      : n[1] > 0.2
        ? z < 0.25
          ? [0.06, 0.06, 0.06, 0.7]
          : Math.abs(x) < 0.07
            ? PAL[16]
            : PAL[10]
        : z > -0.2 && z < 0.75 && z * 2.2 - Math.floor(z * 2.2) < 0.5
          ? PAL[16]
          : PAL[10];
  const tri = (g, P, N, col, r) => {
    for (let i = 0; i < 3; i++) {
      g.P.push(...P[i]);
      g.N.push(...N[i]);
      g.C.push(...col, 1);
      g.U.push(r, 0);
    }
  };
  // the wheel profile of render.js, put at the four corners
  const wheels = (g, N) => {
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
    ];
    for (const s of [-1, 1])
      for (const z of [1.34, -1.28])
        for (let i = 0; i + 1 < pr.length; i++)
          for (let k = 0; k < N; k++) {
            const at = (j, q) => {
              const a = (q / N) * 6.2832;
              return [
                s * (0.835 + pr[j][0]),
                0.35 + pr[j][1] * Math.cos(a),
                z + pr[j][1] * Math.sin(a),
              ];
            };
            const m = (pr[i][1] + pr[i + 1][1]) / 2,
              dx = pr[i + 1][0] - pr[i][0],
              dr = pr[i + 1][1] - pr[i][1],
              l = Math.hypot(dx, dr),
              nn = (q) => [
                (-dr / l) * s,
                (dx / l) * Math.cos((q / N) * 6.2832),
                (dx / l) * Math.sin((q / N) * 6.2832),
              ],
              col =
                m > 0.262
                  ? [0.022, 0.022, 0.022]
                  : m > 0.2 || k % 4 < 2
                    ? [0.3, 0.3, 0.31]
                    : [0.05, 0.05, 0.05];
            const Q = [at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)],
              M = [nn(k), nn(k + 1), nn(k + 1), nn(k)],
              o =
                s > 0
                  ? [
                      [0, 1, 2],
                      [0, 2, 3],
                    ]
                  : [
                      [0, 2, 1],
                      [0, 3, 2],
                    ];
            for (const f of o)
              tri(
                g,
                f.map((x) => Q[x]),
                f.map((x) => M[x]),
                col,
                m > 0.262 ? 0.8 : 0.3,
              );
          }
  };
  // the sail, both sides, with the colour bands of the shader
  const sail = (g) => {
    const q = c.MODELS.sail,
      [U, V] = q.n,
      P = (i, j) => q.p.slice((j * U + i) * 3, (j * U + i) * 3 + 3);
    for (let j = 0; j + 1 < V; j++)
      for (let i = 0; i + 1 < U; i++) {
        const v = (j + 0.5) / (V - 1),
          u = (i + 0.5) / (U - 1),
          b = v + 0.34 * u,
          col =
            u < 0.1
              ? [0.02, 0.045, 0.1]
              : b > 1.02
                ? [0.88, 0.16, 0.06]
                : b > 0.93
                  ? [0.95, 0.55, 0.05]
                  : b > 0.5
                    ? [0.8, 0.8, 0.8]
                    : b > 0.42
                      ? [0.88, 0.16, 0.06]
                      : [0.02, 0.045, 0.1];
        const Q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)],
          e = [0, 1, 2].map((a) => Q[1][a] - Q[0][a]),
          f = [0, 1, 2].map((a) => Q[3][a] - Q[0][a]);
        let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
        const l = Math.hypot(...n) || 1;
        n = n.map((x) => x / l);
        const m = n.map((x) => -x);
        for (const [o, w] of [
          [[0, 1, 2], n],
          [[0, 2, 3], n],
          [[2, 1, 0], m],
          [[3, 2, 0], m],
        ])
          tri(
            g,
            o.map((x) => Q[x]),
            [w, w, w],
            col,
            0.6,
          );
      }
  };
  for (const [k, id] of Object.entries({ car: 'race-car', rider: 'windsurfer' })) {
    const q = c.MODELS[k],
      b = Buffer.from(q.d, 'base64'),
      body = part('paintB'),
      rest = part('solid');
    const vert = (i) => {
      const o = i * 12;
      return {
        p: [0, 2, 4].map((s) => (b.readInt16LE(o + s) / 32767) * q.S),
        n: [6, 7, 8].map((s) => b.readInt8(o + s) / 127),
        m: b[o + 9],
        ao: b[o + 10] / 255,
      };
    };
    for (let i = 0; i < q.i; i += 3) {
      const t = [0, 1, 2].map((s) => vert(b.readUInt16LE(q.v * 12 + (i + s) * 2))),
        mid = [0, 1, 2].map((a) => (t[0].p[a] + t[1].p[a] + t[2].p[a]) / 3),
        nor = [0, 1, 2].map((a) => (t[0].n[a] + t[1].n[a] + t[2].n[a]) / 3),
        paint = k === 'car' && isPaint(mid, nor, t[0].m > 0),
        g = paint ? body : rest;
      for (const v of t) {
        let col = [1, 1, 1, 0.3];
        if (k === 'rider') col = v.m === 10 ? board(v) : PAL[v.m];
        else if (!paint) col = [0.012, 0.012, 0.014, v.p[1] < 0.2 ? 0.7 : 0.1];
        g.P.push(...v.p);
        g.N.push(...v.n);
        g.C.push(col[0], col[1], col[2], k === 'rider' ? 1 : v.ao);
        g.U.push(col[3], 0);
      }
    }
    if (k === 'car') wheels(rest, 22);
    if (k === 'rider') sail(rest);
    save(
      id,
      [body, rest].filter((g) => g.P.length),
    );
  }
}

// ---- Santa Mech: the mesh builder runs as it is; Mesh is replaced by one that keeps the arrays
{
  const c = vm.createContext({ console });
  c.window = c.self = c;
  const engine = src('santa-mech/src/1_engine.js').replace(
    /class Mesh\{[\s\S]*?\n(?=\/\/ scene\.draws)/,
    'class Mesh{constructor(b){this.v=b.v}}\n',
  );
  vm.runInContext(
    [
      engine,
      src('santa-mech/src/2_models.js'),
      src('santa-mech/src/3_rig.js'),
      `const rest=(s,w)=>{const r=newRig(s,w);return solve(r,0,0,0,0).b};
       const kidB=()=>{const k={x:0,z:0,yaw:0,b:new Float32Array(28*16)};solveKid(k,0);return k.b};
       const id=()=>{const b=new Float32Array(28*16);for(let i=0;i<28;i++)b.set(I4(),i*16);return b};
       const S=buildSanta(),Kd=buildKid();
       self.OUT={'santa-mech':[[S.mesh,S.fur],rest(1)],'robot-grunt':[[buildBot(0)],rest(1)],'robot-fast':[[buildBot(1)],rest(1,.8)],
         'robot-boss':[[buildBot(2)],rest(1,1.15)],'mira':[[Kd.mesh,Kd.fur],kidB()],'christmas-tree':[[buildTree()],id()],'toy-car':[[buildCars(1)],id()]};`,
    ].join('\n;'),
    c,
  );
  for (const [id, [meshes, B]] of Object.entries(c.OUT)) {
    const solid = part('solid'),
      emit = part('emit');
    for (const { v } of meshes.filter(Boolean)) {
      for (let i = 0; i < v.length; i += 11) {
        const [r, g, b] = v[i + 8],
          [metal, rough, , kind] = v[i + 9],
          [b0, b1, w] = v[i + 10],
          pos = [0, 0, 0],
          nor = [0, 0, 0];
        for (const [bone, k] of [
          [b0, 1 - (w || 0)],
          [b1, w || 0],
        ]) {
          if (!k) continue;
          const m = B.subarray(bone * 16, bone * 16 + 16);
          for (let a = 0; a < 3; a++) {
            pos[a] += k * (m[a] * v[i] + m[4 + a] * v[i + 1] + m[8 + a] * v[i + 2] + m[12 + a]);
            nor[a] += k * (m[a] * v[i + 3] + m[4 + a] * v[i + 4] + m[8 + a] * v[i + 5]);
          }
        }
        const l = Math.hypot(...nor) || 1,
          lit = kind === 12 || kind === 13 || kind === 8 || kind === 3,
          o = lit ? emit : solid,
          pine = kind === 7;
        o.P.push(...pos);
        o.N.push(...nor.map((x) => x / l));
        o.C.push(r * r, g * g, b * b, pine ? 0.4 + 0.6 * v[i + 7] : 1);
        o.U.push(rough, metal);
      }
    }
    save(
      id,
      [solid, emit].filter((g) => g.P.length),
    );
  }
}

// ---- Surf: meshed from distance fields. Colours as in its shader: 1 suit, 2 top, 3 skin, 4 hair
{
  const c = vm.createContext({});
  c.self = c;
  vm.runInContext(src('surf/js/wave.js') + ';' + src('surf/js/models.js'), c);
  const { board, rider } = c.Models.build(),
    COL = [0, [0.013, 0.016, 0.021], [0.1, 0.3, 0.33], [0.36, 0.19, 0.115], [0.035, 0.018, 0.01]],
    deck = (x, y, z) =>
      y < -0.045
        ? [0.02, 0.02, 0.02]
        : y > 0 && z < -0.42
          ? [0.05, 0.055, 0.06]
          : Math.abs(x + 0.1 * (z - 0.3)) < 0.035
            ? [0.8, 0.115, 0.045]
            : z > 0.62 && z < 0.8
              ? [0.012, 0.03, 0.075]
              : [0.82, 0.82, 0.78];
  const g = (q, col, r) => ({
    node: 'main',
    mat: 'solid',
    P: q.P,
    N: q.N,
    I: q.T.flat(),
    C: Array.from({ length: q.P.length / 3 }, (_, i) => [...col(i), 1]).flat(),
    U: Array.from({ length: q.P.length / 3 }, () => [r, 0]).flat(),
  });
  save('surfboard', [g(board, (i) => deck(...board.P.slice(i * 3, i * 3 + 3)), 0.25)]);
  save('surfer', [g(rider, (i) => COL[rider.mat[i]], 0.6)]);
}
