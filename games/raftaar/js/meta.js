// What lasts between runs: settings, coins, paints, missions, the daily route, and ghosts that travel inside a link.
self.Meta = (() => {
  const KEY = 'raftaar2',
    ARTIFACT = 'https://claude.ai/artifact/5zdZxs3qcpFe3VqkM3LcYq';
  // Race links open the copy being played. Inside Claude (or any frame) the page's own address is not one a friend can open, so use the artifact's.
  const URL_ =
    /^https?:$/.test(location.protocol) &&
    self === top &&
    !/(^|\.)(claude\.ai|claude\.com|claudeusercontent\.com)$/.test(location.hostname)
      ? location.origin + location.pathname
      : ARTIFACT;
  let s = {
    sens: 1,
    left: 0,
    coins: 0,
    own: [0],
    paint: 0,
    lesson: 0,
    done: 0,
    name: '',
    day: null,
    streak: 0,
    last: 0,
  };
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const k in s)
      if (o[k] !== undefined && (s[k] === null || typeof o[k] == typeof s[k])) s[k] = o[k];
    if (!Array.isArray(s.own)) s.own = [0];
  } catch (e) {}
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch (e) {}
  };
  const PAINT = [
    ['Laal', 0, [0.52, 0.01, 0.016], [0.85, 0.85, 0.82]],
    ['Haldi', 300, [0.8, 0.4, 0.01], [0.03, 0.03, 0.035]],
    ['Neel', 600, [0.012, 0.07, 0.5], [0.95, 0.55, 0.04]],
    ['Mor', 1000, [0.0, 0.24, 0.22], [0.62, 0.12, 0.6]],
    ['Kaala', 1600, [0.014, 0.014, 0.018], [0.95, 0.1, 0.03]],
    ['Chandi', 2400, [0.62, 0.64, 0.68], [0.52, 0.01, 0.016]],
  ];
  // missions: [stat, base target, words]
  const POOL = [
    ['near', 8, (n) => `${n} close passes`],
    ['coins', 50, (n) => `Collect ${n} coins`],
    ['drift', 5, (n) => `${n} drift boosts`],
    ['over', 5, (n) => `Overtake ${n} rivals`],
    ['worlds', 4, (n) => `Reach world ${n}`],
    ['boost', 15, (n) => `Boost for ${n} seconds`],
    ['clean', 2, (n) => `${n} worlds without a crash`],
    ['air', 3, (n) => `${n} big jumps`],
  ];
  function missions(r) {
    const lv = Math.min(4, (s.done / 3) | 0),
      p = POOL.slice(),
      o = [];
    while (o.length < 3) {
      const [k, b, f] = p.splice((r() * p.length) | 0, 1)[0];
      let n = Math.round(b * (1 + lv * 0.3));
      if (k == 'worlds') n = Math.min(9, n);
      if (k == 'clean') n = Math.min(6, n);
      o.push({ k, n, text: f(n), ok: false });
    }
    return o;
  }
  const today = () => {
    const d = new Date();
    return d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate();
  };
  const dayBefore = (n) => {
    const d = new Date((n / 1e4) | 0, (((n / 100) | 0) % 100) - 1, (n % 100) - 1);
    return d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate();
  };
  // ---- ghosts: one position a second, two letters each, so a whole run fits in a link
  const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
    DS = 1.6;
  const clean = (n) =>
    String(n || '')
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 12);
  function encode(g) {
    let x = '',
      at = 0;
    for (const [z, u] of g.p) {
      const d = Math.min(61, Math.max(0, Math.round((z - at) / DS)));
      at += d * DS;
      x += A[d] + A[Math.min(61, Math.max(0, Math.round(((u + 18) / 36) * 61)))];
    }
    return [
      'r1',
      g.seed.toString(36),
      Math.round(g.score).toString(36),
      Math.round(g.T * 10).toString(36),
      clean(g.name) || 'Ghost',
      g.route.join(''),
      x,
    ].join('-');
  }
  function decode(str) {
    const m =
      /r1-([0-9a-z]{1,8})-([0-9a-z]{1,7})-([0-9a-z]{1,4})-([A-Za-z0-9]{1,12})-(0[1-8]{0,8})-((?:[A-Za-z0-9]{2}){1,600})(?![A-Za-z0-9])/.exec(
        String(str || ''),
      );
    if (!m) return null;
    const route = [...m[5]].map(Number);
    if (new Set(route).size != route.length || (route.includes(8) && route.length < 9)) return null;
    const T = parseInt(m[3], 36) / 10,
      n = m[6].length / 2;
    if (Math.abs(T - n) > 1.6) return null;
    let at = 0;
    const p = [];
    for (let i = 0; i < n; i++) {
      at += A.indexOf(m[6][i * 2]) * DS;
      p.push([at, (A.indexOf(m[6][i * 2 + 1]) / 61) * 36 - 18]);
    }
    return prep({
      seed: parseInt(m[1], 36),
      score: parseInt(m[2], 36),
      T,
      name: m[4],
      route,
      p,
      code: m[0],
    });
  }
  function prep(g) {
    const z = [0];
    for (const w of g.route) z.push(z[z.length - 1] + WORLDS[w].len);
    g.z = z;
    g.q = [[0, 0], ...g.p];
    g.pr = g.q.map((a) => prog(g, a[0]));
    g.end = g.pr[g.pr.length - 1];
    g.win = g.route.length == 9 && g.end > 8.985;
    return g;
  }
  function prog(g, s) {
    let k = 0;
    while (k < g.route.length - 1 && s >= g.z[k + 1]) k++;
    return k + Math.min(1, Math.max(0, (s - g.z[k]) / WORLDS[g.route[k]].len));
  }
  function at(g, t) {
    const n = g.q.length - 1;
    if (t >= g.T) return null;
    const i = Math.min(n - 1, t | 0),
      len = i == n - 1 ? Math.max(0.05, g.T - (n - 1)) : 1,
      f = Math.min(1, (t - i) / len),
      a = g.q[Math.max(0, i - 1)],
      b = g.q[i],
      c = g.q[i + 1],
      d = g.q[Math.min(n, i + 2)],
      cr = (j) =>
        0.5 *
        (2 * b[j] +
          (c[j] - a[j]) * f +
          (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * f * f +
          (3 * b[j] - a[j] - 3 * c[j] + d[j]) * f * f * f);
    const s = Math.min(c[0], Math.max(b[0], cr(0)));
    let k = 0;
    while (k < g.route.length - 1 && s >= g.z[k + 1]) k++;
    return { w: g.route[k], k, rel: s - g.z[k], u: cr(1), v: c[0] - b[0] };
  }
  function when(g, p) {
    const q = g.pr;
    if (p >= q[q.length - 1]) return null;
    let i = 0;
    while (i < q.length - 2 && q[i + 1] <= p) i++;
    return (
      i +
      ((p - q[i]) / Math.max(1e-6, q[i + 1] - q[i])) *
        (i == q.length - 2 ? Math.max(0.05, g.T - i) : 1)
    );
  }
  return {
    s,
    save,
    PAINT,
    missions,
    today,
    dayBefore,
    encode,
    decode,
    prep,
    prog,
    at,
    when,
    clean,
    link: (c) => URL_ + '#' + c,
  };
})();
