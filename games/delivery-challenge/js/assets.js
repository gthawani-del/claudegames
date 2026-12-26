/* Unpacks assets/pack.js: textures (height maps go into the albedo's alpha) and quantised GLB models. */
(function () {
  'use strict';
  const DC = self.DC;
  const PACK = self.DC_PACK;

  const image = (key) =>
    new Promise((ok, fail) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => fail(new Error('Could not decode texture ' + key));
      im.src = PACK[key];
    });

  function pixels(im) {
    const c = document.createElement('canvas');
    c.width = im.width;
    c.height = im.height;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0);
    return x.getImageData(0, 0, im.width, im.height).data;
  }

  let bytes = 0;
  function finish(t, w, h, o) {
    t.wrapS = t.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = o.flat ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = !o.flat;
    t.flipY = false;
    t.needsUpdate = true;
    bytes += w * h * 4 * (o.flat ? 1 : 4 / 3);
    return t;
  }

  async function texture(key, o = {}) {
    const im = await image(key);
    const { width: w, height: h } = im;
    if (!o.alpha) return finish(new THREE.Texture(im), w, h, o);
    const d = pixels(im);
    const a = pixels(await image(o.alpha));
    const out = new Uint8Array(d);
    for (let i = 3; i < out.length; i += 4) out[i] = a[i - 3];
    const t = finish(new THREE.DataTexture(out, w, h, THREE.RGBAFormat), w, h, o);
    t.userData = { data: out, w, h };
    return t;
  }

  /* average linear colour, shown when photoscans are switched off */
  function mean(t) {
    const { data, w, h } = t.userData;
    const m = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < w * h * 4; i += 4 * 37, n++) for (let k = 0; k < 3; k++) m[k] += (data[i + k] / 255) ** 2;
    return new THREE.Vector3(m[0] / n, m[1] / n, m[2] / n);
  }

  /* soft smoke puff: normal.xy and density from layered noise */
  function puff() {
    const n = 64;
    const den = new Float32Array(n * n);
    const h = (x, y) => {
      const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return s - Math.floor(s);
    };
    const noise = (x, y) => {
      const i = Math.floor(x);
      const j = Math.floor(y);
      const u = (x - i) ** 2 * (3 - 2 * (x - i));
      const v = (y - j) ** 2 * (3 - 2 * (y - j));
      return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
    };
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const r = Math.hypot(x - 31.5, y - 31.5) / 31.5;
        const f = noise(x / 14, y / 14) * 0.55 + noise(x / 7 + 9, y / 7) * 0.3 + noise(x / 3.5, y / 3.5 + 5) * 0.15;
        const e = Math.max(0, 1 - r);
        den[y * n + x] = Math.min(1, Math.max(0, e * e * 1.9 * (0.25 + 1.4 * f)));
      }
    const d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const g = (a, b) => den[Math.min(n - 1, Math.max(0, b)) * n + Math.min(n - 1, Math.max(0, a))];
        let nx = (g(x - 2, y) - g(x + 2, y)) * 1.6 + (x - 31.5) / 60;
        let ny = (g(x, y - 2) - g(x, y + 2)) * 1.6 + (y - 31.5) / 60;
        const l = Math.max(1, Math.hypot(nx, ny));
        nx /= l;
        ny /= l;
        d.set([nx * 127 + 128, ny * 127 + 128, den[y * n + x] * 255, 255], (y * n + x) * 4);
      }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
    return finish(t, n, n, { clamp: true });
  }

  function model(b64) {
    const s = atob(b64);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return new Promise((ok, fail) =>
      new THREE.GLTFLoader().parse(
        b.buffer,
        '',
        (g) => {
          const parts = [];
          for (const m of g.scene.children) {
            const pivot = new THREE.Vector3().fromArray(m.userData.pivot || [0, 0, 0]);
            // GLTFLoader strips dots from node names, so the material name is split off by the known list
            const mat = KINDS.find((k) => m.name.endsWith(k));
            if (!mat) throw new Error('Unknown part ' + m.name);
            const g2 = m.geometry;
            parts.push({
              node: m.name.slice(0, m.name.length - mat.length).replace(/\.$/, ''),
              mat,
              geo: g2,
              pivot,
              offset: m.position.clone().sub(pivot),
              scale: m.scale.x,
              tris: g2.index.count / 3,
            });
          }
          ok(parts);
        },
        fail,
      ),
    );
  }
  // longest first: 'paintB' must win over 'paint'
  const KINDS = [
    'concrete',
    'fabricB',
    'plaster',
    'clothB',
    'cloth2',
    'paintB',
    'brick',
    'cloth',
    'glass',
    'paint',
    'paver',
    'solid',
    'atlas',
    'bark',
    'sea',
    'emit',
    'lamp',
    'leaf',
    'rim',
  ];

  DC.load = async function () {
    const T = {};
    const M = {};
    const jobs = [];
    const tx = (n, k, o) => jobs.push(texture(k, o).then((t) => (T[n] = t)));
    for (const n of ['asphalt', 'paver', 'plaster', 'brick', 'concrete']) {
      tx(n + 'A', n + '_a', { alpha: n + '_h' });
      tx(n + 'N', n + '_n');
    }
    tx('roadmap', 'roadmap_a', { alpha: 'roadmap_h' });
    tx('leafA', 'leaf_a', { alpha: 'leaf_h', clamp: true });
    tx('leafN', 'leaf_n', { clamp: true });
    for (const s of ['A', 'N', 'E']) tx('atlas' + s, 'atlas_' + s.toLowerCase(), { clamp: true });
    tx('labels', 'labels_a', { clamp: true });
    tx('riderA', 'rider_a');
    tx('riderN', 'rider_n');
    tx('sky_golden', 'sky_golden', { flat: true });
    tx('sky_monsoon', 'sky_monsoon', { flat: true });
    for (const n of ['hero', 'punchL', 'punchR', 'race', 'gali', 'auto', 'taxi', 'bus', 'street']) jobs.push(model(PACK[n + '.glb']).then((m) => (M[n] = m)));
    await Promise.all(jobs);
    T.puff = puff();
    T.flatN = finish(new THREE.DataTexture(new Uint8Array([128, 128, 150, 255]), 1, 1, THREE.RGBAFormat), 1, 1, { flat: true });
    const signs = self.DC_PACK.signs;
    self.DC_PACK = null; // the base64 strings are no longer needed
    return { T, M, mean, bytes, signs: { street: signs } };
  };

  /* one more 100 m block, from its own script file, so that the first picture does not wait for it */
  const areas = {};
  DC.loadArea = (assets, name) =>
    (areas[name] =
      areas[name] ||
      (assets.M[name]
        ? Promise.resolve()
        : new Promise((ok, fail) => {
            const s = document.createElement('script');
            s.src = 'assets/area-' + name + '.js';
            s.onload = ok;
            s.onerror = () => fail(new Error('Could not load the area ' + name));
            document.head.append(s);
          }).then(async () => {
            const a = self.DC_AREA[name];
            delete self.DC_AREA[name];
            assets.M[name] = await model(a.glb);
            assets.signs[name] = a.signs;
          })
      ).catch((e) => {
        delete areas[name]; // the next try asks again
        throw e;
      }));
})();
