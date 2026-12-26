/* Scene, passes and the 11 technique switches. Frame order:
   shadow cascades -> planar mirror -> opaque (near to far) -> sky -> heat haze -> decals, blur, rays, smoke, rain. */
(function () {
  'use strict';
  const DC = self.DC;
  const V3 = THREE.Vector3;
  const OPAQUE = 0;
  const BLOCKS = [2, 1, 0, -1, -2]; // block k spans z = k*100 .. (k-1)*100

  DC.Renderer = class {
    constructor(canvas, assets, quality, pool) {
      this.canvas = canvas;
      this.pool = pool || ['auto', 'taxi', 'auto', 'bus', 'taxi', 'auto'];
      this.assets = assets;
      this.on = {};
      DC.TECHNIQUES.forEach((t) => (this.on[t.id] = true));
      this.dynamicRes = true;
      this.frame = 0;
      const r = (this.r = new THREE.WebGLRenderer({
        canvas,
        antialias: quality !== 'cpu',
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      }));
      r.autoClear = false;
      r.info.autoReset = false;
      r.setPixelRatio(1);
      r.outputEncoding = THREE.LinearEncoding;
      r.toneMapping = THREE.NoToneMapping;
      r.setOpaqueSort((a, b) => a.renderOrder - b.renderOrder || a.z - b.z);
      if (!r.capabilities.isWebGL2) throw new Error('This testbed needs WebGL 2.');

      this.scene = new THREE.Scene();
      this.fx = new THREE.Scene();
      this.hazeScene = new THREE.Scene();
      this.scene.autoUpdate = this.fx.autoUpdate = this.hazeScene.autoUpdate = false;
      this.camera = new THREE.PerspectiveCamera(58, 1, 0.12, 320);
      this.mats = new Map();
      this.sets = [];
      this.uniforms();
      this.targets();
      this.build();
      this.setQuality(quality);
      this.setPalette('golden');
    }

    uniforms() {
      const T = this.assets.T;
      const v = (value) => ({ value });
      this.U = {
        uTime: v(0),
        uSunDir: v(new V3(0, 1, 0)),
        uSun: v(new V3()),
        uSkyAmb: v(new V3()),
        uGndAmb: v(new V3()),
        uFog: v(new V3()),
        uFogSun: v(new V3()),
        uFogDen: v(0),
        uWet: v(0),
        uGlow: v(1),
        uLamp: v(0),
        uLinear: v(0),
        uPlanar: v(0),
        uProbe: v(new V3(0, 2.2, 0)),
        uRes: v(new THREE.Vector2(1, 1)),
        uEnd: v(200),
        uImp: v(Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -99, 0))),
        uHead: v(new THREE.Vector4(0, 1, 0, 0)),
        uBend: v(new THREE.Vector4()),
        uPole: v(new THREE.Vector4(...DC.POLES.main)),
        uS0: v(new THREE.Matrix4()),
        uS1: v(new THREE.Matrix4()),
        tS0: v(null),
        tS1: v(null),
        tEnv: v(null),
        tPlanar: v(null),
        tMap: v(T.roadmap),
        uSkyGain: v(1),
        tSky: v(T.sky_golden),
        uSmoke: v(new V3()),
        tPuff: v(T.puff),
        uRay: v(new V3()),
        uCamVel: v(new V3()),
        uView: v(new THREE.Vector2()),
      };
    }

    targets() {
      const mk = () => {
        const t = new THREE.WebGLRenderTarget(1024, 1024, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, stencilBuffer: false });
        t.depthTexture = new THREE.DepthTexture(1024, 1024, THREE.UnsignedIntType);
        t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.LinearFilter;
        return t;
      };
      this.shadow = [mk(), mk()];
      this.U.tS0.value = this.shadow[0].depthTexture;
      this.U.tS1.value = this.shadow[1].depthTexture;
      this.lightCam = [0, 1].map(() => new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 160));
      const gl = this.r.getContext();
      this.shadow.forEach((t) => {
        this.r.setRenderTarget(t);
        this.r.clear();
        const tex = this.r.properties.get(t.depthTexture).__webglTexture;
        this.r.state.activeTexture(gl.TEXTURE0);
        this.r.state.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
        this.r.state.unbindTexture();
      });
      this.r.setRenderTarget(null);

      const cube = (n) =>
        new THREE.WebGLCubeRenderTarget(n, {
          format: THREE.RGBAFormat,
          type: THREE.HalfFloatType,
          generateMipmaps: n > 1,
          minFilter: n > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
        });
      this.cube = cube(128);
      this.blank = cube(1);
      this.probe = new THREE.CubeCamera(0.3, 200, this.cube);
      new THREE.CubeCamera(0.1, 1, this.blank).update(this.r, new THREE.Scene());
      this.U.tEnv.value = this.cube.texture;

      this.planar = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false });
      this.planarCam = new THREE.PerspectiveCamera();
      this.U.tPlanar.value = this.planar.texture;
    }

    /* ---------------------------------------------------------------- materials */
    kind(name) {
      const T = this.assets.T;
      const K = {
        road: { d: { TEXTURED: 1, FACEUV: 1, K_ROAD: 1, POMABLE: 1, TEXEL: '380.', POMDEPTH: '.0085' }, t: ['asphaltA', 'asphaltN'], flat: 1 },
        paver: { d: { TEXTURED: 1, FACEUV: 1, POMABLE: 1, TEXEL: '470.', POMDEPTH: '.016' }, t: ['paverA', 'paverN'], flat: 1 },
        brick: { d: { TEXTURED: 1, FACEUV: 1, K_WALL: 1, POMABLE: 1, TEXEL: '235.', POMDEPTH: '.011' }, t: ['brickA', 'brickN'], flat: 1 },
        plaster: { d: { TEXTURED: 1, FACEUV: 1, K_WALL: 1 }, t: ['plasterA', 'plasterN'], flat: 1 },
        concrete: { d: { TEXTURED: 1, FACEUV: 1 }, t: ['concreteA', 'concreteN'], flat: 1 },
        atlas: { d: { TEXTURED: 1, K_ATLAS: 1 }, t: ['atlasA', 'atlasN', 'atlasE'], flat: [0.2, 0.19, 0.18] },
        label: { d: { TEXTURED: 1, K_LABEL: 1 }, t: ['labels', 'flatN'], flat: [0.5, 0.45, 0.4] },
        cloth: { d: { TEXTURED: 1 }, t: ['riderA', 'riderN'], flat: [0.42, 0.4, 0.38] },
        clothB: { d: { TEXTURED: 1, K_TINT: 1 }, t: ['riderA', 'riderN'], flat: [0.42, 0.4, 0.38] },
        leaf: { d: { TEXTURED: 1, K_LEAF: 1 }, t: ['leafA', 'leafN'], flat: [0.05, 0.1, 0.02], side: THREE.DoubleSide },
        paint: { d: { PLAIN: 1, K_PAINT: 1 } },
        paintB: { d: { PLAIN: 1, K_PAINT: 1, K_TINT: 1 } },
        fabricB: { d: { PLAIN: 1, K_TINT: 1 } },
        cloth2: { d: { PLAIN: 1, K_CLOTH2: 1 } },
        glass: { d: { PLAIN: 1, K_GLASS: 1 } },
        sea: { d: { PLAIN: 1, K_SEA: 1 } },
        emit: { d: { PLAIN: 1, K_EMIT: 1 }, emit: 1 },
        lamp: { d: { PLAIN: 1, K_EMIT: 1 }, emit: 2 },
      };
      return K[name] || { d: { PLAIN: 1 } }; // solid, bark, rim
    }

    /* Materials are cached per switch combination, so flipping a toggle twice costs no recompilation. */
    mat(name, o = {}) {
      const k = this.kind(name);
      const d = Object.assign({ FLIPB: '1.', TAPS: this.q.taps, STEPS: this.q.pom, POMFAR: this.q.pomFar + '.' }, k.d);
      if (this.q.split) d.SPLIT = 1;
      if (o.lite) d.LITE = 1;
      if (o.stretch) d.STRETCH = 1;
      for (const t of DC.TECHNIQUES) if (t.flag && this.on[t.id]) d[t.flag] = 1;
      const key = name + JSON.stringify(d) + (o.tint ? o.tint.join() : '') + (o.key || '');
      let m = this.mats.get(key);
      if (m) return m;
      const T = this.assets.T;
      const u = Object.assign({}, this.U, {
        tA: { value: null },
        tN: { value: null },
        tE: { value: null },
        uTint: { value: new V3(...(o.tint || [1, 1, 1])) },
        uFlat: { value: new V3(1, 1, 1) },
        uEmit: k.emit === 2 ? this.lampPower : this.emitPower,
      });
      if (o.vel) u.uVel = o.vel;
      if (k.t) {
        u.tA.value = T[k.t[0]];
        u.tN.value = T[k.t[1]];
        if (k.t[2]) u.tE.value = T[k.t[2]];
        if (k.flat === 1) u.uFlat.value = T[k.t[0]].userData.mean || (T[k.t[0]].userData.mean = this.assets.mean(T[k.t[0]]));
        else u.uFlat.value.set(...k.flat);
      }
      m = new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: DC.VERT,
        fragmentShader: DC.FRAG,
        defines: d,
        uniforms: u,
        side: k.side || THREE.FrontSide,
      });
      if (o.stretch) Object.assign(m, { transparent: true, depthWrite: false });
      m.name = name;
      this.mats.set(key, m);
      return m;
    }

    raw(def, uniforms, o = {}) {
      return new THREE.RawShaderMaterial(
        Object.assign(
          {
            glslVersion: THREE.GLSL3,
            vertexShader: def.vert,
            fragmentShader: def.frag,
            uniforms: Object.assign({}, this.U, uniforms || {}),
            transparent: true,
            depthWrite: false,
          },
          o,
        ),
      );
    }

    /* ---------------------------------------------------------------- scene */
    add(parent, part, name, o = {}) {
      const m = new THREE.Mesh(part.geo, undefined);
      m.position.copy(part.offset);
      if (o.pivot) m.position.add(part.pivot);
      m.scale.setScalar(part.scale);
      m.renderOrder = o.order || OPAQUE;
      parent.add(m);
      const s = { mesh: m, name, opt: o, tris: part.tris };
      this.sets.push(s);
      if (o.cast !== false) m.userData.cast = name === 'leaf' ? 2 : 1;
      return s;
    }

    build() {
      const { M, T } = this.assets;
      this.emitPower = { value: 1 };
      this.lampPower = { value: 1 };
      // street blocks, four 25 m sections each: 'static' always, 'detail' close by, 'props' in a full and a light version
      this.halves = [];
      this.slots = {}; // which kind of block stands in place k
      BLOCKS.forEach((k) => (this.slots[k] = 'street'));
      const roadGeo = new THREE.PlaneGeometry(15, 25, 1, 3).rotateX(-Math.PI / 2);
      const white = new Float32Array(roadGeo.attributes.position.count * 4).fill(1);
      for (let i = 0; i < white.length; i++) if (i % 4 < 3) white[i] = Math.SQRT1_2;
      roadGeo.setAttribute('color', new THREE.BufferAttribute(white, 4));
      this.roadGeo = roadGeo;
      this.addBlock('street');

      // hero: root (position, yaw) > lean > { wheelR, body > { main, rider }, steer > wheelF }
      const H = (this.hero = {
        root: new THREE.Group(),
        lean: new THREE.Group(),
        body: new THREE.Group(),
        steer: new THREE.Group(),
        wheelF: new THREE.Group(),
        wheelR: new THREE.Group(),
        rider: new THREE.Group(),
        sets: [],
      });
      this.scene.add(H.root);
      H.root.add(H.lean);
      H.lean.add(H.body, H.steer, H.wheelR);
      H.body.add(H.rider);
      H.steer.add(H.wheelF);
      const pv = {};
      M.hero.forEach((p) => (pv[p.node.replace(/L$/, '')] = p.pivot));
      H.steer.position.copy(pv.steer);
      H.steer.rotation.order = 'YXZ';
      H.wheelF.position.copy(pv.wheelF).sub(pv.steer);
      H.wheelR.position.copy(pv.wheelR);
      H.rider.position.copy(pv.rider);
      H.pivots = pv;
      this.brand = [0.95, 0.17, 0.008]; // THWIGGY #f97316, linear
      for (const p of [...M.hero, ...M.punchL, ...M.punchR]) {
        if (p.node === 'far') continue; // the whole scooter as one light model, for rivals
        const arm = (/^punch(.)/.exec(p.node) || [])[1];
        const parent = arm ? H.rider : p.node === 'main' || p.node === 'proxy' ? H.body : H[p.node.replace(/L$/, '')];
        const proxy = p.node === 'proxy'; // 1.4k triangles that only the shadow cascades see
        const s = this.add(parent, p, p.mat, { tint: this.brand, order: -2, cast: proxy });
        s.proxy = proxy;
        s.arm = arm;
        s.level = p.node === 'riderL' ? 1 : p.node === 'rider' ? 2 : 0;
        s.rim = p.mat === 'rim' && p.node.startsWith('wheel');
        H.sets.push(s);
      }
      this.labels();
      H.label = this.add(H.rider, this.bagLabel(1), 'label', { order: -2, cast: false });
      H.triangles = M.hero.reduce((a, p) => a + (/proxy|far|L$/.test(p.node) ? 0 : p.tris), 0);

      // traffic pool
      this.traffic = [];
      const L = { auto: [0.62, 2.7, 0.21], taxi: [0.83, 4.0, 0.29], bus: [1.25, 9.6, 0.48] };
      for (const type of this.pool) {
        const g = new THREE.Group();
        const vel = { value: new V3(0, 0, 0.3) };
        this.scene.add(g);
        const v = { type, g, sets: [], ghost: [], vel, w: L[type][0], len: L[type][1], z: 0, lane: 0, speed: 8 };
        const ghost = (v.gg = new THREE.Group());
        this.fx.add(ghost);
        for (const p of M[type]) {
          const low = p.node === type + 'L';
          const s = this.add(g, p, p.mat, { order: -1, pivot: true, cast: low });
          s.low = low;
          v.sets.push(s);
          if (low && p.mat !== 'glass' && p.mat !== 'emit')
            v.ghost.push(this.add(ghost, p, p.mat, { stretch: true, vel, key: 'v' + this.traffic.length, cast: false, pivot: true }));
        }
        this.traffic.push(v);
      }
      for (const v of this.traffic) {
        const box = new THREE.Box3();
        v.g.updateMatrixWorld(true);
        v.sets.forEach((s) => {
          // the loader already set boundingBox in normalised units; recomputing it would read raw int16
          box.union(s.mesh.geometry.boundingBox.clone().applyMatrix4(s.mesh.matrixWorld));
        });
        v.front = -box.min.z;
        v.back = box.max.z;
        v.half = Math.max(box.max.x, -box.min.x);
      }

      // sky
      const sky = (this.sky = new THREE.Mesh(
        new THREE.SphereGeometry(50, 24, 12),
        this.raw(DC.SKY, null, { transparent: false, depthWrite: false, side: THREE.BackSide, depthFunc: THREE.LessEqualDepth }),
      ));
      sky.frustumCulled = false;
      sky.renderOrder = 100;
      this.scene.add(sky);

      // contact shadows
      const quad = new THREE.PlaneGeometry(2, 2);
      const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      this.dark = { value: 0.6 };
      const blob = this.raw(DC.BLOB, { uDark: this.dark }, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const mkBlob = (this.mkBlob = (w, l) => {
        const m = new THREE.Mesh(flat, blob);
        m.scale.set(w, 1, l);
        m.renderOrder = 0;
        this.fx.add(m);
        return m;
      });
      H.blob = mkBlob(0.72, 2.0);
      this.traffic.forEach((v) => (v.blob = mkBlob(v.half * 2.3, (v.front + v.back) * 1.12)));

      // technique 11: blurred wheel discs. Hero wheels swap spokes for a disc; traffic wheels get one over the hub.
      this.spin = { value: 0 };
      this.tspin = { value: 0 };
      const disc = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI / 2);
      const wm = this.raw(DC.WHEEL, { uSpin: this.spin }, { side: THREE.DoubleSide });
      const tm = this.raw(DC.WHEEL, { uSpin: this.tspin }, { side: THREE.DoubleSide });
      this.discs = [];
      H.discs = ['wheelF', 'wheelR'].map((n) => {
        const m = new THREE.Mesh(disc, wm);
        m.scale.set(1, 0.335, 0.335);
        m.renderOrder = 3;
        this.fx.add(m);
        this.discs.push(m);
        return { m, wheel: H[n] };
      });
      const hubs = {
        auto: [[0.6, 0.9, 0.21, 0.26]],
        taxi: [
          [0.845, 1.3, 0.29, 0.34],
          [0.845, -1.2, 0.29, 0.34],
        ],
        bus: [
          [1.27, 3, 0.48, 0.55],
          [1.27, -2.6, 0.48, 0.55],
        ],
      };
      this.traffic.forEach((v) => {
        v.hubs = new THREE.Group();
        for (const [x, z, y, d] of hubs[v.type])
          for (const s of [-1, 1]) {
            const m = new THREE.Mesh(disc, tm);
            m.position.set(s * x, y, z);
            m.scale.set(1, d, d);
            m.renderOrder = 2;
            v.hubs.add(m);
          }
        this.fx.add(v.hubs);
      });

      // technique 10: shafts through the canopies by day, lamp cones by night
      const tree = [
        [8.35, 6.5, 7.6, 3.4],
        [8.35, 34, 8.4, 3.9],
        [8.35, 50.5, 6.6, 2.9],
        [8.35, 68.5, 8.8, 4.2],
        [8.35, 88, 7.4, 3.2],
        [-8.35, 18.5, 8.2, 3.8],
        [-8.35, 38.5, 7.4, 3.4],
        [-8.35, 57, 8.6, 4],
        [-8.35, 77, 7.6, 3.6],
        [-8.35, 95, 7, 3],
      ];
      const inst = (rows, per) => {
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute('position', quad.attributes.position);
        g.setIndex(quad.index);
        per.forEach((n, i) => g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => r[i])), 4)));
        g.instanceCount = rows.length;
        return g;
      };
      const sd = DC.PALETTES.golden.sunDir;
      const RN = 100;
      const blank = Array.from({ length: RN }, () => [
        [0, 0, 0, 0],
        [0, -1, 0, 1],
      ]);
      this.placeRays = () => {
        const day = [];
        const night = [];
        const gali = DC.GALIS.includes(this.slots[0]);
        const [px, py] = DC.POLES[gali ? 'gali' : 'main'];
        for (const k of [1, 0, -1]) {
          const kind = this.slots[k];
          if (kind === 'street')
            tree.forEach(([x, y, h, sp], i) => {
              for (let n = 0; n < 2; n++) {
                const f = (((i * 7 + n * 13) % 10) / 10 - 0.45) * sp * 1.2;
                const o = [x - Math.sign(x) * sp * (0.2 + 0.35 * n), h * (0.86 - 0.16 * n), k * 100 - y + f];
                day.push([
                  [...o, 0.55 + 0.2 * ((i + n) % 3)],
                  [-sd.x, -sd.y, -sd.z, (o[1] - 0.1) / sd.y],
                ]);
              }
            });
          else if (gali)
            for (let i = 0; i < 12; i++)
              day.push([
                [0.9 * Math.sin(i * 2.4) + 0.5, 6.4, k * 100 - 5 - i * 8.3, 0.3 + 0.12 * (i % 3)],
                [-sd.x, -sd.y, -sd.z, 6.2 / sd.y],
              ]);
          for (let i = 0; i < 4; i++) {
            const x = i % 2 ? -px : px;
            const z = k * 100 - 12.5 - 25 * i;
            night.push([
              [x, py - 0.05, z, gali ? 0.9 : 2],
              [0, -1, 0, py - 0.15],
            ]);
            night.push([
              [x, py - 0.05, z, gali ? 0.8 : 1.5],
              [0, 0, 0, 0],
            ]);
          }
        }
        [day, night].forEach((rows, i) => {
          const g = this.rays[i].geometry;
          rows.length = Math.min(rows.length, RN);
          rows.forEach((r, j) => (g.attributes.aPos.array.set(r[0], j * 4), g.attributes.aAxis.array.set(r[1], j * 4)));
          g.attributes.aPos.needsUpdate = g.attributes.aAxis.needsUpdate = true;
          g.instanceCount = rows.length;
        });
      };
      const rm = this.raw(DC.RAYS, null, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      this.rays = [new THREE.Mesh(inst(blank, ['aPos', 'aAxis']), rm), new THREE.Mesh(inst(blank, ['aPos', 'aAxis']), rm)];
      this.rays.forEach((m) => {
        m.frustumCulled = false;
        m.renderOrder = 6;
        this.fx.add(m);
      });

      this.placeRays();

      this.movers = [H.root, ...this.traffic.map((v) => v.g)]; // left out of the reflection probe
      this.lamps = [{ g: H.body, k: DC.LAMPS.hero }, ...this.traffic.map((v) => ({ g: v.g, k: DC.LAMPS[v.type] }))];
      this.populate();
      this.lights(quad);
      this.sets.forEach((s) => this.widen(s.mesh.geometry, s.mesh.scale.x, 5));

      // technique 8
      const N = (this.maxPuffs = 90);
      const sg = new THREE.InstancedBufferGeometry();
      sg.setAttribute('position', quad.attributes.position);
      sg.setIndex(quad.index);
      this.puffPos = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
      this.puffData = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
      sg.setAttribute('aPos', this.puffPos);
      sg.setAttribute('aData', this.puffData);
      this.smoke = new THREE.Mesh(sg, this.raw(DC.SMOKE));
      this.smoke.frustumCulled = false;
      this.smoke.renderOrder = 7;
      this.fx.add(this.smoke);

      // rain
      const R = 700;
      const rp = new Float32Array(R * 6);
      const re = new Float32Array(R * 2);
      const rnd = DC.random(5);
      for (let i = 0; i < R; i++) {
        const p = [rnd(), rnd(), rnd()];
        rp.set([...p, ...p], i * 6);
        re[i * 2 + 1] = 1;
      }
      const rg = new THREE.BufferGeometry();
      rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
      rg.setAttribute('aEnd', new THREE.BufferAttribute(re, 1));
      this.rain = new THREE.LineSegments(rg, this.raw(DC.RAIN));
      this.rain.frustumCulled = false;
      this.rain.renderOrder = 8;
      this.fx.add(this.rain);

      // technique 9: two localised patches - exhaust plume and road mirage
      this.hazeZones = [
        { mesh: new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.0)), amp: 0.004 },
        { mesh: new THREE.Mesh(new THREE.PlaneGeometry(14, 1.5)), amp: 0.0024 },
      ];
      this.hazeZones.forEach((h) => {
        const size = 512;
        h.tex = new THREE.DataTexture(new Uint8Array(size * size * 3), size, size, THREE.RGBFormat);
        h.tex.minFilter = h.tex.magFilter = THREE.LinearFilter;
        h.tex.needsUpdate = true;
        h.rect = new THREE.Vector4();
        h.mesh.material = this.raw(
          DC.HAZE,
          { tCopy: { value: h.tex }, uRect: { value: h.rect }, uAmp: { value: h.amp } },
          { transparent: false, depthWrite: false },
        );
        h.mesh.frustumCulled = false;
        this.hazeScene.add(h.mesh);
      });

      const depth = (leaf) =>
        new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: DC.DVERT,
          fragmentShader: DC.DFRAG,
          defines: leaf ? { K_LEAF: 1 } : {},
          uniforms: { uTime: this.U.uTime, uBend: this.U.uBend, tA: { value: T.leafA } },
          side: THREE.DoubleSide,
          colorWrite: false,
        });
      this.depthMat = [null, depth(false), depth(true)];
    }

    /* five copies of a 100 m block, one for each place it can stand; layout() picks which are drawn */
    addBlock(kind) {
      const roadGeo = this.roadGeo;
      const from = this.sets.length;
      for (const k of BLOCKS)
        for (const h of [0, 1, 2, 3]) {
          const g = new THREE.Group();
          g.position.z = k * DC.BLOCK;
          this.scene.add(g);
          const half = { kind, g, z0: k * DC.BLOCK - h * 25, sets: [], detail: [], wire: [], props: [], propsL: [], k, h };
          for (const p of this.assets.M[kind]) {
            if (p.node === 'static' + h) half.sets.push(this.add(g, p, p.mat, { cast: !/paver|atlas|lamp|sea/.test(p.mat) }));
            if (p.node === 'detail' + h) half.detail.push(this.add(g, p, p.mat, { cast: false }));
            if (p.node === 'wire' + h) half.wire.push(this.add(g, p, p.mat, { cast: false }));
            if (p.node === 'props' + h) half.props.push(this.add(g, p, p.mat, { cast: false }));
            if (p.node === 'propsL' + h) half.propsL.push(this.add(g, p, p.mat));
          }
          const road = { geo: roadGeo, offset: new V3(0, 0, -12.5 - 25 * h), pivot: new V3(), scale: 1, tris: 6 };
          half.road = this.add(g, road, 'road', { cast: false });
          half.sets.push(half.road);
          this.halves.push(half);
        }
      // blocks never move: their matrices are computed once
      this.halves.filter((h) => h.kind === kind).forEach((h) => h.g.traverse((o) => (o.updateMatrix(), (o.matrixAutoUpdate = false))));
      this.sets.slice(from).forEach((s) => this.widen(s.mesh.geometry, s.mesh.scale.x, 16));
      if (this.glow) this.refresh();
    }

    /* the curve is drawn by the shader, so culling must allow for parts that it moves into view */
    widen(geo, scale, metres) {
      if (geo.userData.wide) return;
      geo.userData.wide = true;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      geo.boundingSphere.radius += metres / scale;
    }

    /* kinds: name of the block in each place, { 2, 1, 0, -1, -2 } */
    layout(kinds) {
      if (BLOCKS.every((k) => this.slots[k] === kinds[k])) return;
      Object.assign(this.slots, kinds);
      const gali = DC.GALIS.includes(this.slots[0]);
      this.U.uPole.value.set(...DC.POLES[gali ? 'gali' : 'main']);
      this.placeSigns();
      this.placeRays();
      this.shadowDirty = true;
    }

    /* the race adds its rivals, gates and pick-ups here */
    populate() {}

    /* flat panels cut from the lettering sheet, facing the rider behind (+z). Brands are 384 px cells, banners 128 px rows. */
    labels() {
      const cut = (w, h, u0, v0, u1, v1) => {
        const g = new THREE.PlaneGeometry(w, h);
        g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u0, v1, u1, v1], 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(4).fill([Math.SQRT1_2, Math.SQRT1_2, Math.SQRT1_2, 1]).flat(), 4));
        return g;
      };
      const e = 0.004;
      this.brandGeo = [0, 1, 2, 3, 4, 5].map((i) => {
        const x = (i % 3) / 3;
        const y = Math.floor(i / 3) / 4;
        return cut(0.33, 0.3, x + e, y + e, x + 1 / 3 - e, y + 1 / 4 - e);
      });
      this.bannerGeo = [0, 1, 2, 3, 4, 5].map((i) => cut(...(i === 3 ? [4.7, 0.66] : [14.4, 1.6]), 0.001, (6 + i) / 12 + 0.001, 0.999, (7 + i) / 12 - 0.001));
    }

    bagLabel(i) {
      return { geo: this.brandGeo[i], offset: new V3(0, 0.315, 0.4255), pivot: new V3(0, 0.82, 0.1), scale: 1, tris: 2 };
    }

    /* ---------------------------------------------------------------- state */
    setQuality(q) {
      this.quality = q;
      this.q = DC.PRESETS[q];
      this.scale = this.q.scale;
      // a CPU renderer pays for every texel: one mip level instead of two, no anisotropy
      for (const t of Object.values(this.assets.T)) {
        if (!t.generateMipmaps) continue;
        const f = q === 'cpu' ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter;
        const a = q === 'cpu' ? 1 : Math.min(q === 'high' ? 8 : 4, this.r.capabilities.getMaxAnisotropy());
        if (t.minFilter !== f || t.anisotropy !== a) Object.assign(t, { minFilter: f, anisotropy: a, needsUpdate: true });
      }
      this.refresh();
      this.resize();
    }

    setPalette(name) {
      const P = (this.pal = DC.PALETTES[name]);
      this.palette = name;
      const U = this.U;
      U.uSunDir.value.copy(P.sunDir);
      U.uSun.value.copy(P.sun);
      U.uSkyAmb.value.copy(P.skyAmb);
      U.uGndAmb.value.copy(P.gndAmb);
      U.uFog.value.copy(P.fog);
      U.uFogSun.value.copy(P.fogSun);
      U.uFogDen.value = P.fogDen;
      U.uWet.value = P.wet;
      U.uGlow.value = P.glow;
      U.uLamp.value = P.lamp;
      U.uSkyGain.value = P.skyGain;
      U.uSmoke.value.copy(P.smoke);
      U.tSky.value = this.assets.T[P.sky];
      U.uRay.value.set(...(P.night ? [0.3, 0.17, 0.07] : [0.26, 0.155, 0.07]));
      this.emitPower.value = P.emit;
      this.lampPower.value = P.night ? 7 : 0.25;
      this.dark.value = P.night ? 0.5 : 0.55;
      this.envDirty = 6;
      this.shadowDirty = true;
    }

    setTechnique(id, on) {
      if (this.on[id] === on) return;
      this.on[id] = on;
      this.refresh();
      if (id === 'csm') this.shadowDirty = true;
      if (id === 'refl') this.envDirty = 6;
    }

    /* point every mesh at the material for the current switches */
    refresh() {
      for (const s of this.sets) {
        s.full = this.mat(s.name, s.opt.stretch ? Object.assign({ lite: true }, s.opt) : s.opt);
        s.lite = s.opt.stretch ? s.full : this.mat(s.name, Object.assign({}, s.opt, { lite: true }));
        s.mesh.material = s.full;
      }
    }

    resize() {
      const w = this.canvas.clientWidth || innerWidth;
      const h = this.canvas.clientHeight || innerHeight;
      this.css = [w, h];
      const dpr = this.quality === 'cpu' ? 1 : Math.min(devicePixelRatio || 1, 2) / 2;
      const k = this.quality === 'cpu' ? this.scale : Math.max(1, this.scale * Math.max(dpr, 0.5));
      const W = Math.max(160, Math.round(w * k));
      const H = Math.max(160, Math.round(h * k));
      this.size = [W, H];
      this.r.setSize(W, H, false);
      this.U.uRes.value.set(W, H);
      this.U.uView.value.set(W, H);
      this.camera.aspect = W / H;
      this.planar.setSize(W >> 1, H >> 1);
    }

    /* ---------------------------------------------------------------- passes */
    visibleSets(z) {
      // choose sections, detail levels and the light shader for the far ones. z is the camera's position on the road.
      const q = this.q;
      const fz = -this.camera.matrixWorld.elements[10]; // -1 looking up the road, +1 looking back
      const put = (list, show, m) => {
        for (const s of list) {
          s.mesh.visible = show;
          if (show) s.mesh.material = m === 'lite' ? s.lite : s.full;
        }
      };
      for (const h of this.halves) {
        const ahead = z - h.z0; // metres to the section in riding direction, and against it; negative inside
        const back = h.z0 - 25 - z;
        const near = Math.max(ahead, back);
        const show = this.slots[h.k] === h.kind && near < q.end && (ahead < 8 || fz < 0.5) && (back < 8 || fz > -0.5);
        h.g.visible = show;
        if (!show) continue;
        const m = near > q.far ? 'lite' : 'full';
        put(h.sets, true, m);
        put(h.detail, near < q.propFar * 0.7, m);
        put(h.wire, this.quality !== 'cpu', m); // thinner than a pixel at CPU resolution, where it breaks into dashes
        put(h.props, near < q.propNear, m);
        put(h.propsL, near >= q.propNear && near < q.propFar, m);
      }
      for (const v of this.traffic) {
        const d = Math.abs(z - v.g.position.z);
        const low = d > q.carNear;
        v.g.visible = d < q.end && !v.off;
        for (const s of v.sets) {
          s.mesh.visible = s.low === low;
          s.mesh.material = low && d > q.far ? s.lite : s.full;
        }
      }
    }

    shadows(target) {
      const D = this.U.uSunDir.value;
      // CPU tier: cascade 0 holds only the hero and vehicles around it, every frame; the street lives in cascade 1.
      const split = this.q.split;
      const list = [split ? [5.2, 1.5, 1] : [11.5, 8.5, this.q.shadowEvery], [44, 38, this.q.farEvery]];
      const slow = this.pal.night ? 4 : 1; // moonlight shadows are barely visible: refresh them rarely
      let ran = false;
      list.forEach(([rad, ahead, every], i) => {
        if (!this.shadowDirty && (this.frame + i) % (every * slow)) return;
        const c = this.lightCam[i];
        const up = new V3(0, 1, 0);
        const zx = new V3().copy(D);
        const xx = new V3().crossVectors(up, zx).normalize();
        const yx = new V3().crossVectors(zx, xx);
        const ctr = new V3(target.x * 0.4, 1.5, target.z - ahead);
        const tx = (rad * 2) / 1024;
        const a = Math.round(ctr.dot(xx) / tx) * tx; // snap to whole texels, so edges do not crawl
        const b = Math.round(ctr.dot(yx) / tx) * tx;
        const d = ctr.dot(zx);
        c.position
          .set(0, 0, 0)
          .addScaledVector(xx, a)
          .addScaledVector(yx, b)
          .addScaledVector(zx, d + 90);
        c.left = c.bottom = -rad;
        c.right = c.top = rad;
        c.near = 10;
        c.far = 90 + rad + 30;
        c.updateProjectionMatrix();
        c.matrixAutoUpdate = false;
        c.matrix.makeBasis(xx, yx, zx).setPosition(c.position);
        c.matrixWorld.copy(c.matrix);
        c.matrixWorldInverse.copy(c.matrix).invert();
        if (!ran) this.swap(true);
        ran = true;
        if (split) {
          this.halves.forEach((h) => ((h.keep = h.g.visible), (h.g.visible = h.keep && !!i)));
          this.halves.forEach((h) => i && h.propsL.forEach((s) => (s.mesh.visible = false)));
        }
        this.r.setRenderTarget(this.shadow[i]);
        this.r.clear(false, true, false);
        this.r.render(this.scene, c);
        if (split && !i) this.halves.forEach((h) => (h.g.visible = h.keep));
        const m = this.U['uS' + i].value;
        m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
      });
      if (ran) {
        this.swap(false);
        this.r.setRenderTarget(null);
      }
      this.shadowDirty = false;
    }

    swap(depth) {
      if (depth) {
        this.sky.visible = false;
        for (const s of this.sets) {
          if (s.opt.stretch) continue;
          s.keepM = s.mesh.material;
          s.keepV = s.mesh.visible;
          const c = s.mesh.userData.cast;
          s.mesh.visible = !!c;
          if (c) s.mesh.material = this.depthMat[c];
        }
      } else {
        this.sky.visible = true;
        for (const s of this.sets) {
          if (s.opt.stretch) continue;
          s.mesh.material = s.keepM;
          s.mesh.visible = s.keepV;
        }
      }
    }

    /* technique 3a: the street seen from the hero's place, one cube face per frame so a palette switch never stalls */
    environment(target) {
      const faces = this.probe.children;
      const face = this.envDirty ? 6 - this.envDirty : this.frame % 12 ? -1 : (this.frame / 12) % 6;
      if (face < 0 || (!this.envDirty && !this.q.live)) return;
      const U = this.U;
      this.probe.position.set(0, U.uProbe.value.y, target.z - 3);
      this.probe.updateMatrixWorld(true);
      const hidden = this.movers;
      const vis = hidden.map((g) => g.visible);
      hidden.forEach((g) => (g.visible = false));
      for (const s of this.sets) if (!s.opt.stretch) ((s.keepM = s.mesh.material), (s.mesh.material = s.lite));
      const lin = U.uLinear.value;
      const bend = U.uBend.value.clone();
      U.uBend.value.set(0, 0, 0, 0);
      U.uLinear.value = 1;
      U.tEnv.value = this.blank.texture;
      const cam = faces[face];
      this.cube.texture.generateMipmaps = true;
      this.r.setRenderTarget(this.cube, face);
      this.r.clear();
      this.r.render(this.scene, cam);
      this.r.setRenderTarget(null);
      U.tEnv.value = this.cube.texture;
      U.uLinear.value = lin;
      U.uBend.value.copy(bend);
      for (const s of this.sets) if (!s.opt.stretch) s.mesh.material = s.keepM;
      hidden.forEach((g, i) => (g.visible = vis[i]));
      if (this.envDirty) this.envDirty--;
    }

    /* techniques 12 and 14: one instanced draw each. Vehicle lamps come first in the buffers and move; sign boards stay. */
    lights(quad) {
      const attr = (g, name, data, n) => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(data), n);
        g.setAttribute(name, a);
        return a;
      };
      const A = [];
      const B = [];
      const C = [];
      const D = [];
      const O = [];
      const X = [];
      const G = [];
      const pairs = (p) => (p[0] ? [-1, 1] : [1]);
      this.lampPts = [];
      this.headPts = [];
      for (const l of this.lamps) {
        for (const [end, col, gain, dir] of [
          ['tail', [1, 0.09, 0.025], 1.25, 1],
          ['head', [1, 0.86, 0.62], 1.4, -1],
        ])
          for (const s of pairs(l.k[end])) {
            const at = new V3(l.k[end][0] * s, l.k[end][1], l.k[end][2]);
            this.lampPts.push({ l, at });
            A.push(0, 0, 0, l.k.size * (dir < 0 ? 1.5 : 1));
            B.push(0, 0, 0, 0);
            C.push(...col, gain);
            D.push(0, 0, dir);
            if (dir < 0) {
              this.headPts.push({ l, at });
              O.push(0, 0, 0, l.k.beam[0]);
              X.push(0, -0.045, -0.999, l.k.beam[1]);
              G.push(l.k.beam[2]);
            }
          }
      }
      const first = A.length / 4;
      const room = 45 * BLOCKS.length; // no block has more boards and lamps than that
      for (let i = 0; i < room; i++) {
        A.push(0, 0, 0, 0);
        B.push(0, 0, 0, 1);
        C.push(0, 0, 0, 0);
        D.push(0, 0, 1);
      }
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', quad.attributes.position);
      g.setIndex(quad.index);
      this.glowA = attr(g, 'aA', A, 4);
      this.glowB = attr(g, 'aB', B, 4);
      const aC = attr(g, 'aC', C, 4);
      const aD = attr(g, 'aD', D, 3);
      this.placeSigns = () => {
        let i = first;
        for (const k of BLOCKS)
          for (const [x, y, z0, z1, ...c] of this.assets.signs[this.slots[k]] || []) {
            const lamp = z0 === z1;
            this.glowA.setXYZW(i, x, y, z0 + k * DC.BLOCK + (lamp ? 0 : 0.3), lamp ? 0.9 : 1.5);
            this.glowB.setXYZW(i, x, y, z1 + k * DC.BLOCK - (lamp ? 0 : 0.3), 1);
            aC.setXYZW(i, ...c, lamp ? 0.9 : 0.62);
            aD.setXYZ(i, lamp ? 0 : -Math.sign(x), 0, lamp ? 1 : 0);
            i++;
          }
        [this.glowA, this.glowB, aC, aD].forEach((a) => (a.needsUpdate = true));
        g.instanceCount = i;
      };
      this.placeSigns();
      this.glowK = { value: new THREE.Vector2() };
      this.glow = new THREE.Mesh(g, this.raw(DC.GLOW, { uGlowK: this.glowK }, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));

      // unit cone along +z: a side wall and a far cap
      const n = 14;
      const pos = [];
      const idx = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI;
        pos.push(Math.cos(a), Math.sin(a), 0, Math.cos(a), Math.sin(a), 1);
        const j = (i + 1) % n;
        idx.push(i * 2, i * 2 + 1, j * 2, j * 2, i * 2 + 1, j * 2 + 1); // the shader's basis is left-handed
        if (i > 1) idx.push(1, i * 2 + 1, i * 2 - 1);
      }
      const b = new THREE.InstancedBufferGeometry();
      b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      b.setIndex(idx);
      this.beamO = attr(b, 'aO', O, 4);
      attr(b, 'aX', X, 4);
      attr(b, 'aGain', G, 1);
      b.instanceCount = G.length;
      this.beams = new THREE.Mesh(b, this.raw(DC.BEAM, null, { blending: THREE.AdditiveBlending }));
      for (const m of [this.glow, this.beams]) {
        m.frustumCulled = false;
        m.renderOrder = 6;
        this.fx.add(m);
      }
    }

    moveLights() {
      const p = new V3();
      const put = (list, bufs) => {
        list.forEach(({ l, at }, i) => {
          p.copy(at).applyMatrix4(l.g.matrixWorld);
          for (const b of bufs) b.setXYZ(i, p.x, p.y, p.z);
        });
        bufs.forEach((b) => (b.needsUpdate = true));
      };
      const night = this.pal.night;
      this.glowK.value.set(night ? 1 : 0.22, night ? 1 : 0); // sign boards are switched off by day
      put(this.lampPts, [this.glowA, this.glowB]);
      if (night) put(this.headPts, [this.beamO]);
    }

    /* technique 3b: half-resolution mirror of the street in the road plane */
    mirror() {
      const c = this.camera;
      const p = this.planarCam;
      const x = new V3();
      const y = new V3();
      const z = new V3();
      c.matrixWorld.extractBasis(x, y, z);
      const R = (v) => ((v.y = -v.y), v);
      R(x).negate();
      R(y);
      R(z);
      p.matrixAutoUpdate = false;
      p.matrix.makeBasis(x, y, z).setPosition(c.position.x, -c.position.y, c.position.z);
      p.matrixWorld.copy(p.matrix);
      p.matrixWorldInverse.copy(p.matrix).invert();
      p.projectionMatrix.copy(c.projectionMatrix);
      p.projectionMatrixInverse.copy(c.projectionMatrixInverse);
      const keep = [];
      this.halves.forEach((h) => (keep.push(h.road.mesh.visible), (h.road.mesh.visible = false)));
      for (const s of this.sets) if (!s.opt.stretch) ((s.keepM = s.mesh.material), (s.mesh.material = s.lite));
      this.U.uLinear.value = 2;
      this.r.setRenderTarget(this.planar);
      this.r.clear();
      this.r.render(this.scene, p);
      this.r.setRenderTarget(null);
      this.U.uLinear.value = 0;
      for (const s of this.sets) if (!s.opt.stretch) s.mesh.material = s.keepM;
      this.halves.forEach((h, i) => (h.road.mesh.visible = keep[i]));
    }

    haze(sim) {
      const [W, H] = this.size;
      const cam = this.camera;
      const z = this.hazeZones;
      z[0].mesh.position.set(sim.x + 0.18, 0.62, sim.z + 1.15);
      z[1].mesh.position.set(0, 0.62, cam.position.z - 46);
      const p = new V3();
      let any = false;
      z.forEach((h, i) => {
        h.mesh.quaternion.copy(i ? new THREE.Quaternion() : cam.quaternion);
        h.mesh.updateMatrixWorld(true);
        let x0 = 1,
          y0 = 1,
          x1 = -1,
          y1 = -1,
          ok = true;
        for (const [a, b] of [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ]) {
          const g = h.mesh.geometry.parameters;
          p.set((a * g.width) / 2, (b * g.height) / 2, 0).applyMatrix4(h.mesh.matrixWorld);
          if (p.clone().applyMatrix4(cam.matrixWorldInverse).z > -0.3) ok = false;
          p.project(cam);
          x0 = Math.min(x0, p.x);
          x1 = Math.max(x1, p.x);
          y0 = Math.min(y0, p.y);
          y1 = Math.max(y1, p.y);
        }
        const L = Math.max(0, Math.floor((x0 * 0.5 + 0.5) * W) - 3);
        const B = Math.max(0, Math.floor((y0 * 0.5 + 0.5) * H) - 3);
        const w = Math.min(512, Math.min(W, Math.ceil((x1 * 0.5 + 0.5) * W) + 3) - L);
        const t = Math.min(512, Math.min(H, Math.ceil((y1 * 0.5 + 0.5) * H) + 3) - B);
        ok = ok && w > 6 && t > 6;
        h.mesh.visible = ok;
        if (!ok) return;
        h.rect.set(L, B, w, t);
        this.r.state.activeTexture(this.gl.TEXTURE0);
        this.r.state.bindTexture(this.gl.TEXTURE_2D, this.r.properties.get(h.tex).__webglTexture || this.prime(h.tex));
        this.gl.copyTexSubImage2D(this.gl.TEXTURE_2D, 0, 0, 0, L, B, w, t);
        this.r.state.unbindTexture();
        any = true;
      });
      if (any) this.r.render(this.hazeScene, cam);
    }

    get gl() {
      return this.r.getContext();
    }

    prime(tex) {
      this.r.initTexture(tex);
      return this.r.properties.get(tex).__webglTexture;
    }

    render(sim) {
      const r = this.r;
      const U = this.U;
      const on = this.on;
      r.info.reset();
      this.scene.updateMatrixWorld();
      this.fx.updateMatrixWorld();
      this.camera.updateMatrixWorld();
      const cz = this.camera.position.z;
      this.sky.position.copy(this.camera.position);
      U.uEnd.value = this.q.end;
      this.visibleSets(cz);
      const spokes = !(on.blur && this.spin.value > 0.97);
      const arm = this.hero.arm; // 'L' or 'R' while a punch is out
      const level = this.quality === 'cpu' ? 1 : 2;
      this.hero.sets.forEach((s) => (s.mesh.visible = !s.proxy && (!s.rim || spokes) && (s.arm ? s.arm === arm : !s.level || (!arm && s.level === level))));

      if (on.csm) this.shadows(sim);
      if (on.refl) this.environment(sim);
      const mirror = on.refl && this.q.planar;
      if (mirror) this.mirror();
      U.uPlanar.value = mirror ? 1 : 0;

      r.setRenderTarget(null);
      r.clear();
      r.render(this.scene, this.camera);

      // hazard-free order: refraction reads only the opaque picture
      if (on.haze && !this.pal.night) this.haze(sim);

      const night = this.pal.night;
      this.rays[0].visible = on.rays && !night;
      this.rays[1].visible = on.rays && night;
      this.glow.visible = on.glow;
      this.beams.visible = on.beam && night;
      if (on.glow || this.beams.visible) this.moveLights();
      this.smoke.visible = on.smoke;
      this.smoke.geometry.instanceCount = this.q.smoke;
      this.rain.visible = !!this.pal.rain;
      this.rain.geometry.setDrawRange(0, this.q.rain * 2);
      this.discs.forEach((m) => (m.visible = on.blur && this.spin.value > 0.05));
      this.tspin.value = 0.9;
      this.traffic.forEach((v) => {
        v.blob.visible = !v.off;
        v.hubs.visible = on.blur && !v.off && Math.abs(v.g.position.z - cz) < 45;
        if (v.hubs.visible) {
          v.hubs.position.copy(v.g.position);
          v.hubs.updateMatrixWorld(true);
        }
        v.gg.visible = on.blur && !v.off && Math.abs(v.vel.value.z) > 0.03 && Math.abs(v.g.position.z - cz) < 30;
        if (v.gg.visible) {
          v.gg.position.copy(v.g.position);
          v.gg.rotation.copy(v.g.rotation);
          v.gg.updateMatrixWorld(true);
        }
      });
      r.render(this.fx, this.camera);
      this.frame++;
    }

    memory() {
      const [W, H] = this.size;
      return this.assets.bytes + 2 * 1024 * 1024 * 8 + 128 * 128 * 6 * 8 * 1.33 + (this.q.planar ? W * H * 2 : 0) + 2 * 512 * 512 * 3;
    }
  };
})();
