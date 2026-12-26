/* The race: rules and numbers from delivery_kalesh.html, on the street from the testbed.
   DC.RaceView adds rivals, gates and pick-ups to the renderer. DC.Race replaces the free ride with the race. */
(function () {
  'use strict';
  const DC = self.DC;
  const V3 = THREE.Vector3;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const linear = (hex) => [16, 8, 0].map((s) => (((hex >> s) & 255) / 255) ** 2.2);

  // order = cells of the lettering sheet
  DC.BRANDS = [
    { id: 'BLINKSHIT', color: 0xfacc15 },
    { id: 'THWIGGY', color: 0xf97316 },
    { id: 'BHOMATO', color: 0xef4444 },
    { id: 'CHUPTO', color: 0xa855f7 },
    { id: 'CHHOTABASKET', color: 0x22c55e },
    { id: 'INSTAFART', color: 0x3b82f6 },
  ];
  DC.POWERUPS = [
    { id: 'chappal', name: 'Chappal', scale: 3.2 },
    { id: 'sutli', name: 'Sutli bomb', scale: 3.4 },
    { id: 'rocket', name: 'Rocket', scale: 3 },
  ];
  /* Routes: every entry of 'blocks' is [first block, kind]. A fork leaves the main road at the start of block 'at' and
     returns at the start of block 'to'; the gali itself is 'len' blocks long. No fork may span a gate (blocks 11 and 30). */
  const route = (o) => Object.assign(o, { kind: (n) => o.blocks.reduce((k, [from, name]) => (n >= from ? name : k), o.blocks[0][1]) });
  DC.ROUTES = [
    route({
      id: 'andheri',
      name: 'Andheri',
      line: 'Andheri West to Carter Road',
      blocks: [
        [0, 'street'],
        [4, 'metro'],
        [12, 'street'],
        [20, 'sea'],
      ],
      forks: [
        { at: 2, to: 7, kind: 'chawl', len: 3 },
        { at: 14, to: 20, kind: 'bazaar', len: 4 },
        { at: 24, to: 28, kind: 'chawl', len: 2 },
      ],
      bay: 0.0004,
    }),
    route({
      id: 'girgaon',
      name: 'Girgaon',
      line: 'Girgaon galis to Marine Drive',
      blocks: [
        [0, 'street'],
        [16, 'sea'],
      ],
      forks: [
        { at: 1, to: 6, kind: 'bazaar', len: 3 },
        { at: 7, to: 11, kind: 'chawl', len: 2 },
        { at: 12, to: 17, kind: 'bazaar', len: 3 },
        { at: 18, to: 23, kind: 'chawl', len: 3 },
      ],
      bay: 0.0009,
    }),
    route({
      id: 'sealink',
      name: 'Sea Link',
      line: 'Bandra to Worli over the Sea Link',
      blocks: [
        [0, 'sea'],
        [5, 'metro'],
        [13, 'link'],
        [24, 'street'],
      ],
      forks: [
        { at: 6, to: 11, kind: 'chawl', len: 3 },
        { at: 25, to: 29, kind: 'bazaar', len: 2 },
      ],
      bay: 0.0003,
    }),
  ];
  const GATE_X = -6.2; // middle of a gali's archway, on the left footpath side of the road
  const PIERS = [5, 30, 55, 80]; // metres into a metro block, from tools/areas.py
  const LANES = [-5.2, -1.8, 1.8, 5.2];

  const QUIPS = {
    hit: ['DHARTI PUTRA!', 'Side de bhai!', 'Oye Chappal Khaa!', 'Kya Chal Raha Hai?!'],
    crash: ['Arre Baap Re!', 'Delivery Late Hogi!', 'Andha hai kya?!'],
    steal: ['MERA PARCEL!', 'Wapas de, chor!', 'APNA TIME AAYA!'],
    lost: ['PARCEL GAYA!', 'CHHEEN LIYA!', 'Chor! Chor!'],
    gali: ['GALI MEIN GHUS!', 'SHORTCUT, BABY!', 'Side se, side se!'],
    fall: ['DHADAAM!', 'Gir Gaya Re!', 'Uthh Ja Bhai!', 'Sab Theek Hai!'],
    spit: ['THOO! VIMAL KI PICHKAARI!', 'Paan Ka Salaam!', 'Laal Rang Laga Diya!'],
    aim: ['VIMAL AA RAHA HAI!', 'PICHKAARI! HATT!'],
    dodge: ['Bach Gaya!', 'Missed, Chachu!'],
    pow: ['THWACK!', 'PATAAK!', 'DHISHUM!', 'CHATAAK!'],
  };
  const CLEAN = {
    hit: ['WHACK!', 'NICE SHOT!', 'OUT OF THE WAY!'],
    crash: ['OUCH!', 'WATCH THE ROAD!'],
    steal: ['GOT IT BACK!', 'MINE!'],
    lost: ['PARCEL STOLEN!', 'THEY HAVE IT!'],
    gali: ['SHORTCUT!', 'THROUGH THE GALI!'],
    fall: ['WIPEOUT!', 'BACK ON IT!'],
    spit: ['SPLAT! PAINT ATTACK!', "CAN'T SEE!"],
    aim: ['INCOMING SPLAT!', 'DODGE IT!'],
    dodge: ['DODGED!', 'MISSED ME!'],
    pow: ['THWACK!', 'POW!', 'WHAM!'],
  };
  /* what the customer writes while you ride */
  const CHAT = {
    start: ['Bhaiya kidhar ho?', 'App bol raha hai 2 min. Kaunse 2 min?', 'Lift band hai. 5th floor. Jaldi.'],
    got: ['Pickup ho gaya? Finally!', 'Ab seedha aana. No chai.'],
    lost: ['Dusra rider kyun call kar raha hai?!', 'Mera order kiske paas hai??'],
    back: ['Accha, wapas mil gaya. Phew.', 'Parcel hila toh nahi na?'],
    crash: ['Yeh kya awaaz thi?!', 'Glass item hai, bhaiya!'],
    gali: ['Map pe aap mere kitchen mein ho?', 'GPS bol raha hai aap naale mein ho.'],
    link: ['Sea Link pe scooter?! Aap toh gaye.'],
    challan: ['Challan ka paisa main nahi dungi.'],
    chai: ['Chai pee rahe ho?!', 'Main yahan bhookhi hoon, aap chai pe ho?'],
    near: ['Gate pe aa rahi hoon!', 'Building dikh raha hai? Pink wala!'],
  };

  const R = (DC.RULES = {
    gears: [22, 30, 42], // top speed of each gear in m/s; the dial shows 42, 57 and 80 km/h
    gear: 1, // the first race starts in the middle gear
    boostExtra: 20,
    brakeSpeed: 14,
    startSpeed: 20,
    parcelAt: 1120, // both gates stand clear of trees and lamps, 24 m into the block
    dropAt: 3020,
    kmh: 1.9,
    punchReach: 4.5,
    punchStun: 2,
    throwReach: 2.8,
    throwStun: 2.5,
    chaiReach: 2.1,
    boost: 2.4,
    spin: 0.75,
    edge: 6.7, // the kerb; the prototype let the scooter up to 7.5, onto it
    galiEdge: 2.35,
    snatchReach: 3.6, // how close a rival must stay to take the parcel
    windUp: 0.8, // seconds of warning before the hand comes
    carrier: 0.95, // a rival with the parcel is this much slower
    par: 62, // seconds in top gear before the customer starts taking stars off; lower gears get more
    fall: 1.5, // seconds from a comic fall to riding again
    falls: 0.5, // how often a crash throws the rider off
    spitAhead: [7, 30], // metres: how far ahead a rival can be to spit back at the player
    spitWarn: 0.75, // seconds between the warning and the spit
    spitFly: 0.55,
    spitMiss: 1.15, // metres across: step this far out of the aim and it misses
    splat: 3.4, // seconds the paan covers the screen
  });
  const START_GATE = 9; // metres ahead of the grid

  DC.RaceView = class extends DC.Renderer {
    constructor(canvas, assets, quality) {
      // the prototype's mix: 45 % autos, 27 % cars, 28 % buses, eight vehicles
      super(canvas, assets, quality, ['auto', 'taxi', 'auto', 'bus', 'auto', 'taxi', 'bus', 'auto']);
    }

    populate() {
      const { M } = this.assets;
      const pv = this.hero.pivots;
      this.rivals = [0, 1, 2].map(() => {
        const root = new THREE.Group();
        const lean = new THREE.Group();
        const near = new THREE.Group();
        const far = new THREE.Group();
        const wheels = ['wheelF', 'wheelR'].map((n) => {
          const g = new THREE.Group();
          g.position.copy(pv[n]);
          g.name = n;
          return g;
        });
        this.scene.add(root);
        root.add(lean);
        lean.add(near, far);
        near.add(...wheels);
        const r = { root, lean, near, far, wheels, tinted: [] };
        for (const p of M.hero) {
          if (p.node === 'rider') continue;
          const w = wheels.find((g) => g.name === p.node);
          const parent = w || (p.node === 'far' || p.node === 'proxy' ? far : near);
          const s = this.add(p.node === 'proxy' ? lean : parent, p, p.mat, { pivot: !w, order: -1, cast: p.node === 'proxy' });
          s.shadowOnly = p.node === 'proxy';
          if (s.shadowOnly) r.proxy = s;
          if (/B$/.test(p.mat)) r.tinted.push(s);
        }
        r.label = this.add(lean, this.bagLabel(0), 'label', { pivot: true, order: -1, cast: false });
        r.blob = this.mkBlob(0.72, 2.0);
        this.movers.push(root);
        this.lamps.push({ g: lean, k: DC.LAMPS.hero });
        return r;
      });

      const part = (node, scale, cast) => {
        const g = new THREE.Group();
        g.scale.setScalar(scale);
        g.visible = false;
        this.scene.add(g);
        this.movers.push(g);
        for (const p of M.race) if (p.node === node) this.add(g, p, p.mat, { order: -1, cast: !!cast });
        return g;
      };
      this.chai = [0, 1, 2, 3].map(() => part('chai', 1.15));
      this.parcel = part('parcel', 1, true);
      this.shots = [0, 1, 2, 3].map(() => {
        const g = new THREE.Group();
        const kinds = DC.POWERUPS.map((p) => {
          const k = part(p.id, p.scale);
          g.add(k);
          return k;
        });
        g.visible = false;
        this.scene.add(g);
        this.movers.push(g);
        return { g, kinds };
      });
      this.gates = [0, 1, 2, 4, 5].map((i) => {
        const g = part('gate', 1);
        const o = { geo: this.bannerGeo[i], offset: new V3(0, 5.85, 0.06), pivot: new V3(), scale: 1, tris: 2 };
        this.add(g, o, 'label', { order: -1, cast: false });
        g.children.forEach((m, k) => k < g.children.length - 1 && (m.position.y += 1.5)); // posts were modelled around 1.5 m
        return g;
      });
      // galis: things in the way, the archway that leads in, and the hanging saris
      const thing = (node, cast) => {
        const g = new THREE.Group();
        g.visible = false;
        this.scene.add(g);
        this.movers.push(g);
        for (const p of M.gali) if (p.node === node) this.add(g, p, p.mat, { order: -1, cast });
        return g;
      };
      const SIZE = { thela: [0.62, 1.15, 1.35], cow: [1.35, 0.5, 0.5], drums: [0.95, 0.75, 0.95], kids: [0, 0, 0] };
      this.obst = ['thela', 'cow', 'kids', 'thela', 'drums', 'cow', 'drums'].map((kind) => {
        const g = thing(kind, true);
        const [half, front, back] = SIZE[kind];
        return Object.assign(
          { kind, g, half, front, back, x: 0, z: 0, off: true },
          { blob: this.mkBlob(Math.max(1.5, half * 2.4), Math.max(1.2, (front + back) * 1.2)) },
        );
      });
      this.portals = [0, 1].map(() => {
        const g = thing('arch', true);
        const sign = { geo: this.bannerGeo[3], offset: new V3(0, 4.35, 0.12), pivot: new V3(), scale: 1, tris: 2 };
        g.sign = this.add(g, sign, 'label', { order: -1, cast: false }).mesh;
        g.saris = thing('saris', false);
        g.shutter = thing('shutter', false);
        return g;
      });
      this.exit = thing('arch', true);
      this.exit.scale.x = 1.32;
      this.exit.saris = thing('saris', false);
      this.exit.saris.scale.x = 1.32;

      // sparks: small glowing chips, drawn only while an impact lasts
      const chip = new THREE.OctahedronGeometry(1, 0);
      const n = chip.attributes.position.count;
      chip.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n).fill([0.75, 0.3, 0.06, 1]).flat(), 4));
      this.sparks = Array.from({ length: 16 }, () => {
        const g = new THREE.Group();
        g.visible = false;
        this.scene.add(g);
        this.movers.push(g);
        this.add(g, { geo: chip, offset: new V3(), pivot: new V3(), scale: 1, tris: 8 }, 'emit', { cast: false });
        return g;
      });
      // a gold marker turns above whoever has the parcel
      const gold = chip.clone();
      gold.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n).fill([0.75, 0.52, 0.04, 1]).flat(), 4));
      this.marker = new THREE.Group();
      this.scene.add(this.marker);
      this.movers.push(this.marker);
      this.add(this.marker, { geo: gold, offset: new V3(), pivot: new V3(), scale: 1, tris: 8 }, 'emit', { cast: false });
      // dizzy stars over a rider who was hit
      for (const r of this.rivals)
        r.stars = [0, 1, 2].map(() => {
          const g = new THREE.Group();
          g.visible = false;
          this.scene.add(g);
          this.movers.push(g);
          this.add(g, { geo: gold, offset: new V3(), pivot: new V3(), scale: 1, tris: 8 }, 'emit', {
            cast: false,
          });
          return g;
        });
      // paan: a string of red drops thrown back at the player
      const red = chip.clone();
      red.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n).fill([0.32, 0.012, 0.01, 1]).flat(), 4));
      this.spit = Array.from({ length: 7 }, () => {
        const g = new THREE.Group();
        g.visible = false;
        this.scene.add(g);
        this.movers.push(g);
        this.add(g, { geo: red, offset: new V3(), pivot: new V3(), scale: 1, tris: 8 }, 'emit', {
          cast: false,
        });
        return g;
      });
      // the rider thrown off: one model per pose, built when assets/area-falls.js has come
      this.faller = new THREE.Group();
      this.faller.visible = false;
      this.scene.add(this.faller);
      this.movers.push(this.faller);
    }

    /* the poses of a fall: stretch (dives), star (lies), runA and runB (runs back to the scooter) */
    addFalls() {
      if (this.poses) return;
      const P = (this.poses = {});
      this.fallSets = [];
      for (const p of this.assets.M.falls) {
        if (!P[p.node]) {
          P[p.node] = new THREE.Group();
          P[p.node].visible = false;
          this.faller.add(P[p.node]);
        }
        const s = this.add(P[p.node], p, p.mat, { tint: this.brand, order: -2 });
        this.fallSets.push(s);
      }
      // how far below the chest each pose's lowest point is, to stand it on the road
      for (const k in P) {
        const b = new THREE.Box3().setFromObject(P[k]);
        P[k].foot = -b.min.y;
      }
      this.refresh();
    }

    /* colours and lettering of the four scooters: the player's brand, then the first three others */
    dress(brand) {
      const H = this.hero;
      this.brand = linear(DC.BRANDS[brand].color);
      H.sets.forEach((s) => (s.opt.tint = this.brand));
      (this.fallSets || []).forEach((s) => (s.opt.tint = this.brand));
      H.label.mesh.geometry = this.brandGeo[brand];
      const others = DC.BRANDS.map((_, i) => i).filter((i) => i !== brand);
      this.rivals.forEach((r, i) => {
        r.brand = others[i];
        const tint = linear(DC.BRANDS[r.brand].color);
        r.tinted.forEach((s) => (s.opt.tint = tint));
        r.label.mesh.geometry = this.brandGeo[r.brand];
      });
      this.refresh();
      this.shadowDirty = true;
    }

    visibleSets(z) {
      super.visibleSets(z);
      const near = { cpu: 5.5, phone: 16, high: 30 }[this.quality];
      for (const r of this.rivals) {
        if (!r.root.visible) continue;
        const d = Math.abs(z - r.root.position.z);
        r.near.visible = d < near;
        r.far.visible = !r.near.visible;
        r.proxy.mesh.visible = false;
      }
    }
  };

  /* Every rider has a place s on the route, in metres of main road. The player's is 'dist'. A gali is shorter than the road it
     replaces, so inside one a metre ridden counts for more. Riders in another corridor are not drawn; they keep racing. */
  DC.Race = class extends DC.Sim {
    /* say(text, good), chat(text), sound(name), warp(dx), flash(), done(result) are filled in by the page */
    constructor(view) {
      super(view);
      this.say = this.chat = this.sound = this.warp = this.flash = this.done = this.splat = this.pop = () => {};
      this.gear = R.gear;
      this.unfiltered = true;
      this.route = DC.ROUTES[0];
      this.pier = { x: 0, half: 0.55, front: 0.95, back: 0.95, z: 0 };
    }

    reset() {
      super.reset();
      if (this.mode) this.grid('lobby', 7);
    }

    /* mode: 'lobby' (parked, traffic goes by), 'race', 'home' (it is over, coasting to a stop) */
    grid(mode, seed) {
      const V = this.view;
      const rnd = (this.rnd = DC.random(seed));
      const racing = mode === 'race';
      Object.assign(this, {
        mode,
        x: 0,
        z: -4,
        vx: 0,
        yaw: 0,
        lean: 0,
        steer: 0,
        speed: racing ? R.startSpeed : 0,
        prevSpeed: racing ? R.startSpeed : 0,
        dist: 0,
        clock: 0,
        boost: 0,
        spinning: 0,
        brake: false,
        input: 0,
        knockdowns: 0,
        chais: 0,
        power: 0,
        charge: -1,
        punch: 0,
        tired: 0,
        shake: 0,
        crashes: 0,
        lost: 0,
        steals: 0,
        galis: 0,
        challans: 0,
        lastFlash: -9,
        gali: null,
        ridden: 0, // metres into the gali
        curve: 0,
        phase: rnd() * 6.283,
        threat: null,
        nextChat: 3,
        bumped: null,
        said: {},
        pace: this.top / 42, // rivals ride at the pace of the player's gear
        paced: 0, // seconds of the race, counted at the pace of top gear
        fall: null,
        spit: null,
        spitCool: 9,
        splats: 0,
        freeze: 0,
      });
      this.forks = this.route.forks.map((f) => {
        const from = f.at * 100 - 2;
        const to = f.to * 100 + 4;
        return Object.assign({}, f, { from, end: to, long: f.len * 100, rate: (to - from) / (f.len * 100), saves: to - from - f.len * 100 });
      });
      // the one parcel: at its gate, held by 'me' or by a rival, or loose on the road
      this.parcel = { state: 'gate', holder: null, s: R.parcelAt, x: 0, gali: null, roll: 0, free: 0, last: null };
      V.hero.arm = null;
      V.traffic.forEach((v, i) => {
        v.phase = rnd() * 6;
        v.speed = { auto: 13 + rnd() * 6, taxi: 17 + rnd() * 7, bus: 11 + rnd() * 4 }[v.type];
        if (mode === 'lobby') v.speed *= 0.55;
        v.now = v.speed;
        v.z = this.z + (mode === 'lobby' ? 40 : -55) - i * 26;
        v.x = v.lane = this.lane(v);
        v.off = v.hit = v.honked = false;
      });
      V.obst.forEach((o) => (o.off = true));
      V.rivals.forEach((r, i) => {
        r.x = r.want = [-4, 2.6, 5][i];
        r.s = [5, 9, 1][i];
        r.now = R.startSpeed;
        r.cruise = 40.6 + i * 0.9;
        r.nerve = [0.35, 0.6, 0.8][i]; // how often it takes a gali
        r.stun = r.turn = r.tilt = r.vx = r.wind = r.sprint = r.knock = 0;
        r.cool = 2 + i;
        r.gali = r.plan = null;
        r.planned = -1;
        r.on = mode !== 'lobby';
      });
      V.chai.forEach((c, i) => {
        c.x = (rnd() - 0.5) * 10;
        c.z = this.z - 60 - i * 55;
        c.visible = mode !== 'lobby';
      });
      V.shots.forEach((s) => {
        s.life = 0;
        s.g.visible = false;
      });
      V.sparks.forEach((s) => ((s.life = 0), (s.visible = false)));
      V.spit.forEach((g) => (g.visible = false));
      V.faller.visible = false;
      V.hero.rider.visible = true;
      this.puffs.forEach((p) => (p.life = 0));
      this.place();
      this.blocks();
      V.envDirty = 6;
    }

    /* ---- the route */
    kind(n) {
      const k = this.route.kind(Math.max(0, n));
      return this.view.assets.M[k] ? k : 'street';
    }

    get here() {
      return Math.floor((this.dist + 4) / 100);
    }

    /* main-road block under a point of the drawn world */
    kindAt(z) {
      return this.kind(Math.floor((this.dist + 4 + this.z - z) / 100));
    }

    blocks() {
      const g = this.gali && (this.view.assets.M[this.gali.kind] ? this.gali.kind : DC.GALIS.find((k) => this.view.assets.M[k]) || 'street');
      const n = this.here;
      this.view.layout({ 2: g || this.kind(n - 2), 1: g || this.kind(n - 1), 0: g || this.kind(n), '-1': g || this.kind(n + 1), '-2': g || this.kind(n + 2) });
    }

    get rate() {
      return this.gali ? this.gali.rate : 1;
    }

    get edge() {
      return this.gali ? R.galiEdge : R.edge;
    }

    /* the next archway ahead, if one is near enough to matter */
    get fork() {
      return this.gali ? null : this.forks.find((f) => f.from > this.dist && f.from - this.dist < 230) || null;
    }

    zOf(s) {
      return this.z - (s - this.dist) / this.rate;
    }

    /* drawn position of the rivals and the parcel; far away when they are in another corridor */
    place() {
      for (const r of this.view.rivals) {
        r.seen = r.on && r.gali === this.gali && Math.abs(r.s - this.dist) < 260;
        r.z = r.seen ? this.zOf(r.s) : 9999;
      }
      const P = this.parcel;
      P.z = P.gali === this.gali ? this.zOf(P.s) : 9999;
    }

    lane(v) {
      // a free lane at this distance; the prototype picked blindly and stacked vehicles inside each other
      const s = this.dist + this.z - v.z;
      const arch = this.forks && this.forks.some((f) => [f.from, f.end - 6].some((p) => p - s > -12 && p - s < 200));
      const lanes = this.mode === 'race' ? LANES.slice(arch ? 1 : 0) : LANES.slice(0, 2); // otherwise the camera stands on the right
      const n = Math.floor(this.rnd() * lanes.length);
      // every lane taken here: wait further back, out of sight, rather than appear inside another vehicle
      for (let tries = 0; tries < 6; tries++, v.z -= 24)
        for (let k = 0; k < lanes.length; k++) {
          const x = lanes[(n + k) % lanes.length];
          if (!this.view.traffic.some((o) => o !== v && !o.off && Math.abs(o.x - x) < 1.4 && Math.abs(o.z - v.z) < 16)) return x;
        }
      return lanes[0];
    }

    pick(list) {
      return list[Math.floor(this.rnd() * list.length)];
    }

    quip(what) {
      return this.pick((this.unfiltered ? QUIPS : CLEAN)[what]);
    }

    /* the customer writes at most one message every few seconds, and never the same kind twice in a row */
    write(what, urgent) {
      if (!urgent && (this.nextChat > 0 || this.said.last === what)) return;
      this.said.last = what;
      this.nextChat = 6;
      this.chat(this.pick(CHAT[what]));
    }

    get top() {
      return R.gears[this.gear];
    }

    /* the gear dial: d is +1 or -1 */
    shift(d) {
      const g = clamp(this.gear + d, 0, R.gears.length - 1);
      if (g === this.gear) return false;
      this.gear = g;
      this.sound('tap');
      return true;
    }

    things() {
      const V = this.view;
      return [...V.traffic, ...V.obst, ...V.chai, ...V.shots, ...V.sparks, this.pier];
    }

    get mine() {
      return this.parcel.holder === 'me';
    }

    get stars() {
      return clamp(5 - Math.max(0, this.paced - R.par) * 0.06 - this.crashes * 0.2 - this.lost * 0.2 - this.challans * 0.3, 1, 5);
    }

    /* ---- player actions */
    hitOut() {
      if (this.mode !== 'race' || this.punch > 0.12 || this.tired > 0) return;
      let near = null;
      let best = 99;
      let hit = null;
      let got = false;
      for (const r of this.view.rivals) {
        const d = Math.hypot(r.x - this.x, r.z - this.z);
        if (d < best) ((best = d), (near = r));
        if (d < R.punchReach && r.stun <= 0) {
          if (this.parcel.holder === r) got = true;
          this.down(r, R.punchStun);
          hit = r;
        }
      }
      this.view.hero.arm = near && best < 8 ? (near.x < this.x ? 'L' : 'R') : this.view.hero.arm === 'L' ? 'R' : 'L';
      this.punch = 0.34;
      if (!hit) this.tired = 0.7; // a miss costs time, so hammering the button is no defence
      this.sound(hit ? 'hit' : 'whoosh');
      if (hit) {
        this.pop(this.quip('pow'), hit.x, 2.1, hit.z, false);
        this.freeze = 0.06;
      }
      if (got) this.take('me');
      else this.say(hit ? this.quip('hit') : 'WHOOSH!', !!hit);
    }

    hold() {
      if (this.mode === 'race' && this.charge < 0) this.charge = 0;
    }

    release() {
      if (this.charge < 0) return;
      const c = this.charge;
      this.charge = -1;
      if (this.mode !== 'race') return;
      const s = this.view.shots.find((q) => q.life <= 0) || this.view.shots[0];
      Object.assign(s, { kind: this.power, x: this.x, y: 1.8, z: this.z - 0.5, speed: 55 + c * 45, life: 2.2, age: 0 });
      this.sound(this.power === 2 ? 'rocket' : 'throw');
      this.say(this.power ? 'FIRE IN THE HOLE!' : 'CHAPPAL SHOT!', true);
      this.view.hero.arm = 'R';
      this.punch = 0.3;
      this.power = (this.power + 1) % DC.POWERUPS.length;
    }

    down(r, time) {
      r.stun = time;
      r.wind = 0;
      r.cool = 4;
      r.side = r.x < this.x ? -1 : 1;
      this.knockdowns++;
      this.burst(r.x, 1.1, r.z, 8, 5);
    }

    /* ---- the parcel */
    take(who) {
      const P = this.parcel;
      const first = P.state === 'gate';
      const was = P.holder;
      Object.assign(P, { state: 'held', holder: who, last: was, gali: null });
      if (who === 'me') {
        if (!first) this.steals++;
        this.view.rivals.forEach((r) => (r.cool = Math.max(r.cool, 2.6)));
        this.sound('parcel');
        this.say(first ? 'PARCEL IS YOURS! BHAGO!' : this.quip('steal'), true);
        this.write(first ? 'got' : 'back', true);
        return;
      }
      who.cool = 3;
      const mine = was === 'me' || (first && this.mode === 'race');
      if (was === 'me') this.lost++;
      if (mine) {
        this.sound('snatch');
        this.say(first ? DC.BRANDS[who.brand].id + ' GOT IT FIRST!' : this.quip('lost'));
        this.write('lost', true);
      } else this.say(DC.BRANDS[who.brand].id + ' HAS THE PARCEL!');
    }

    /* it flies on ahead of whoever lost it, so nobody has to turn round */
    spill(s, x, gali, last) {
      const P = this.parcel;
      const e = gali ? 1.8 : 4.8;
      Object.assign(P, { state: 'loose', holder: null, s, x: clamp(x, -e, e), gali, roll: 1.3, free: 0.5, last });
      this.sound('drop');
    }

    /* metres the parcel may not pass: the end of its gali, or the door */
    fence(P) {
      return P.gali ? P.gali.end - 24 * P.gali.rate : R.dropAt - 30;
    }

    loose(dt) {
      const P = this.parcel;
      const rate = P.gali ? P.gali.rate : 1;
      P.free -= dt;
      if (P.roll > 0) {
        P.roll -= dt;
        P.s = Math.min(this.fence(P), P.s + (18 + 52 * Math.max(0, P.roll)) * rate * dt);
      }
      const near = (s, x, gali, reach) => gali === P.gali && Math.abs(s - P.s) / rate < 2.6 && Math.abs(x - P.x) < reach;
      if (P.free <= 0) {
        if (this.spinning <= 0 && near(this.dist, this.x, this.gali, 2.3)) return this.take('me');
        for (const r of this.view.rivals) if (r.stun <= 0 && near(r.s, r.x, r.gali, 1.5)) return this.take(r);
      }
      // nobody left behind it at the door: the nearest rival goes back for it
      if (this.waiting && P.roll <= 0 && P.free < -2) {
        const back = this.view.rivals.filter((r) => r.stun <= 0).sort((a, b) => Math.abs(a.s - P.s) - Math.abs(b.s - P.s))[0];
        if (back) return this.take(back);
      }
      // everybody rode past: somebody on the footpath throws it on ahead of the leader
      const all = [{ s: this.dist, gali: this.gali }, ...this.view.rivals];
      const lead = all.reduce((a, b) => (b.s > a.s ? b : a));
      if (P.s < R.dropAt - 31 && all.every((q) => q.s > P.s + 10 || q.s < P.s - 160)) {
        P.gali = lead.gali;
        P.s = Math.min(this.fence(P), lead.s + 80);
        P.x = (this.rnd() - 0.5) * (P.gali ? 3 : 9);
        P.free = 0;
        this.say('CATCH, BHAI!', true);
      }
    }

    burst(x, y, z, n, speed, smoke = 4, shade = 1.4) {
      const rnd = this.rnd;
      const flow = -this.speed * 0.8; // impacts travel with the pack, or they would be gone in a frame
      for (const s of this.view.sparks) {
        if (n <= 0) break;
        if (s.life > 0) continue;
        n--;
        const a = rnd() * 6.283;
        const k = speed * (0.4 + 0.6 * rnd());
        Object.assign(s, { x, y, z, vx: Math.cos(a) * k, vy: 1.5 + rnd() * k * 0.8, vz: flow + Math.sin(a) * k, life: 0.45 + 0.3 * rnd() });
      }
      for (let i = 0; i < smoke; i++) this.puff(x + (rnd() - 0.5) * 0.8, y + (rnd() - 0.5) * 0.6, z, (rnd() - 0.5) * 3, 0.8, flow, 0.3, 1.6, 0.42, 0.8, shade);
    }

    crash(v, side) {
      this.bumped = v;
      this.throwTo = side;
      this.spinning = R.spin;
      this.speed *= 0.45;
      this.shake = 0.35;
      this.crashes++;
      this.burst((this.x + v.x) / 2, 0.8, this.z - 0.8, 10, 6, 6, 0.8);
      this.sound('crash');
      // now and then the rider goes over the handlebars, and is back on in a jiffy
      const fall = this.mode === 'race' && this.view.poses && this.rnd() < R.falls;
      if (fall) {
        this.fall = { t: 0, kind: this.pick(['dive', 'flip', 'wheel']), side: side || 1 };
        this.spinning = R.fall;
        this.speed = Math.max(this.speed, 14);
        this.sound('fall');
      }
      if (this.mine) {
        this.spill(this.dist, this.x, this.gali, 'me');
        this.say('PARCEL GIRA! PICK IT UP!');
        this.write('crash', true);
      } else {
        this.say(this.quip(fall ? 'fall' : 'crash'));
        this.write('crash');
      }
    }

    /* the scooter slides on its side while the rider flies, lands, gets up and runs back to it */
    falling(dt) {
      const F = this.fall;
      const t0 = F.t;
      F.t += dt;
      const t = F.t;
      const ease = (u) => 1 - (1 - u) * (1 - u);
      this.yaw = t < 1.22 ? F.side * 1.15 * ease(Math.min(1, t / 0.5)) : F.side * 1.15 * Math.max(0, 1 - (t - 1.22) / 0.14);
      if (t0 < 0.55 && t >= 0.55) {
        this.shake = 0.3;
        this.sound('drop');
        const P = this.fallAt();
        this.burst(P.x, 0.2, P.z, 4, 3, 6, 1.9);
      }
      if (t > 0.55 && t < 0.92) {
        const P = this.fallAt();
        this.source('slide', 26, dt, () =>
          this.puff(P.x + (this.rnd() - 0.5) * 0.6, 0.12, P.z + 0.3, (this.rnd() - 0.5) * 1.2, 0.5, -this.speed * 0.7, 0.12, 1.2, 0.36, 0.7, 1.9),
        );
      }
      if (t0 < 1.36 && t >= 1.36) this.sound('boing');
      if (t >= R.fall) {
        this.fall = null;
        this.spinning = 0;
      }
    }

    /* where the thrown rider is, relative to the scooter: x across, z along (ahead is negative), y of the chest,
       the pose, and its turns. Times as in falling(). */
    fallAt() {
      const F = this.fall;
      const t = F.t;
      const k = F.kind;
      const sm = (u) => u * u * (3 - 2 * u);
      const L = k === 'dive' ? -5.6 : k === 'flip' ? -4.6 : -3.8;
      const W = k === 'wheel' ? F.side * 2.2 : 0;
      const o = { x: 0, z: 0, y: 0, pose: 'star', rx: 0, ry: 0, rz: 0, lie: true };
      if (t < 0.55) {
        const u = t / 0.55;
        o.z = -0.4 + (L + 0.4) * (1 - (1 - u) * (1 - u));
        o.x = W * u;
        o.y = 1.2 + (0.17 - 1.2) * u + (k === 'flip' ? 2.3 : k === 'dive' ? 1.3 : 1.7) * Math.sin(Math.PI * u);
        if (k === 'dive') {
          o.pose = 'stretch';
          o.rx = (-Math.PI / 2) * Math.min(1, u * 2.4);
          o.rz = 0.25 * Math.sin(u * 9);
        } else if (k === 'flip') o.rx = (-7 * Math.PI * sm(u)) / 2;
        else {
          o.rz = F.side * -4 * Math.PI * sm(u);
          o.rx = (Math.PI / 2) * sm(Math.max(0, (u - 0.7) / 0.3));
        }
      } else if (t < 0.92) {
        const u = (t - 0.55) / 0.37;
        o.z = L - 1.3 * (1 - (1 - u) * (1 - u));
        o.x = W;
        o.y = 0.17 + (k === 'dive' ? 0 : 0.3 * Math.max(0, Math.sin(Math.PI * Math.min(1, u * 2.2))));
        if (k === 'dive') {
          o.pose = 'stretch';
          o.rx = -Math.PI / 2;
          o.rz = 0.12 * Math.sin(t * 40);
        } else o.rx = Math.PI / 2;
      } else {
        o.lie = false;
        const end = L - 1.3;
        const v = this.view.poses;
        if (t < 1.02) {
          const u = (t - 0.92) / 0.1;
          o.z = end;
          o.x = W;
          o.pose = 'runA';
          o.y = v.runA.foot + 0.35 * Math.sin(Math.PI * u);
        } else if (t < 1.36) {
          const u = sm((t - 1.02) / 0.34);
          o.z = end + (-0.7 - end) * u;
          o.x = W * (1 - u);
          o.pose = Math.floor(t * 11) % 2 ? 'runA' : 'runB';
          o.ry = Math.PI; // facing the scooter
          o.y = v.runA.foot + 0.06 * Math.abs(Math.sin(t * 34));
        } else {
          const u = Math.min(1, (t - 1.36) / (R.fall - 1.36));
          o.z = -0.7 * (1 - u);
          o.pose = 'runA';
          o.ry = Math.PI * (1 - sm(Math.min(1, u * 2)));
          o.y = v.runA.foot + (0.25 - v.runA.foot * 0.6) * u + 0.7 * Math.sin(Math.PI * u);
        }
      }
      o.x += this.x;
      o.z += this.z;
      return o;
    }

    /* ---- Vimal ki pichkari: a rival up ahead turns and spits paan back. Steer out of the aim, or ride blind. */
    spitting(dt) {
      const V = this.view;
      const S = this.spit;
      if (!S) {
        this.spitCool -= dt;
        if (this.spitCool > 0 || this.clock < 8 || this.waiting || this.fall) return;
        const r = V.rivals.find((q) => {
          const ahead = this.z - q.z;
          return q.seen && q.stun <= 0 && ahead > R.spitAhead[0] && ahead < R.spitAhead[1] && Math.abs(q.x - this.x) < 3.2;
        });
        if (!r || this.rnd() > dt * 0.7) return;
        this.spit = { r, t: 0, fly: false };
        this.spitCool = 10 + this.rnd() * 8;
        this.say(this.quip('aim'));
        this.sound('warn');
        return;
      }
      S.t += dt;
      const r = S.r;
      if (!S.fly) {
        if (r.stun > 0 || !r.seen) return void (this.spit = null); // knocked down before it could spit
        if (S.t < R.spitWarn) return;
        Object.assign(S, { fly: true, t: 0, ox: r.x, aim: this.x });
        this.sound('spit');
        return;
      }
      if (S.t < R.spitFly) return;
      this.spit = null;
      if (Math.abs(this.x - S.aim) < R.spitMiss && !this.fall) {
        this.splats++;
        this.splat();
        this.sound('splat');
        this.say(this.quip('spit'));
      } else this.say(this.quip('dodge'), true);
    }

    /* ---- in and out of the galis */
    enter(f) {
      this.gali = f;
      this.galis++;
      this.ridden = this.dist - f.from;
      const dx = clamp((this.x - GATE_X) * 0.8, -1.8, 1.8) - this.x;
      this.x += dx;
      this.view.traffic.forEach((v) => (v.off = true));
      let z = this.z - 38;
      for (const o of this.view.obst) {
        this.drop(o, z);
        z -= 30 + this.rnd() * 12;
      }
      this.view.chai.forEach((c, i) => this.serve(c, 24 + i * 52));
      this.swap(dx, 'gali');
      this.say(this.quip('gali'), true);
      this.write('gali');
    }

    leave() {
      const f = this.gali;
      this.gali = null;
      this.dist = f.end; // the archway is 5 m deep: come out at its far side
      this.z = -8;
      const dx = Math.max(-R.edge, GATE_X + this.x * 0.5) - this.x;
      this.x += dx;
      this.view.obst.forEach((o) => (o.off = true));
      this.view.traffic.forEach((v, i) => {
        v.off = v.hit = v.honked = false;
        v.z = this.z - 45 - i * 25;
        v.now = v.speed;
        v.x = v.lane = this.lane(v);
      });
      this.view.chai.forEach((c, i) => this.serve(c, 50 + i * 55));
      this.swap(dx, 'main');
    }

    swap(dx) {
      this.view.shots.forEach((s) => (s.life = 0));
      this.puffs.forEach((p) => (p.life = 0));
      this.place();
      this.blocks();
      this.view.envDirty = 6;
      this.sound('cloth');
      this.warp(dx);
    }

    /* put an obstacle somewhere that leaves room to pass */
    drop(o, z) {
      o.z = z;
      o.hit = false;
      o.flee = 0;
      o.side = this.rnd() < 0.5 ? -1 : 1;
      o.x = o.side * { thela: 1.35, cow: 1.3, drums: 1.35, kids: 0.2 }[o.kind];
      o.off = z < this.z - (this.gali.long - this.ridden) + 22;
    }

    serve(c, ahead) {
      c.z = this.z - ahead;
      c.x = (this.rnd() - 0.5) * (this.gali ? 3.2 : 10);
      if (!this.gali && Math.abs(c.x) < 1.4 && this.kindAt(c.z) === 'metro') c.x += c.x < 0 ? -1.6 : 1.6;
    }

    /* ---- one frame, in steps no longer than 1/60 s */
    step(dt) {
      if (!this.mode) return; // the base constructor steps nothing
      if (this.freeze > 0) {
        // hit-stop: the world all but stops for a blink when a chappal lands
        this.freeze -= dt;
        dt *= 0.12;
      }
      const n = Math.max(1, Math.ceil(dt * 60 - 0.2));
      for (let i = 0; i < n; i++) this.rules(dt / n);
      this.t += dt;
      this.wrap(this.things());
      this.place();
      this.blocks();
      if (this.speed > 2) this.splash();
      this.effects(dt);
      this.smoke(dt);
    }

    rules(dt) {
      const V = this.view;
      const racing = this.mode === 'race';
      // ---- player
      if (racing) {
        this.clock += dt;
        this.paced += (dt * this.top) / 42;
        this.nextChat -= dt;
        this.tired -= dt;
        if (this.charge >= 0) this.charge = Math.min(1, this.charge + dt * 1.15);
        if (this.clock > 2) this.said.start || ((this.said.start = 1), this.write('start', true));
      }
      // at the door without the parcel: stop there and ambush whoever brings it
      this.waiting = racing && !this.mine && this.dist >= R.dropAt;
      if (this.waiting) {
        this.boost = 0;
        this.speed *= Math.exp(-9 * dt);
        this.said.wait || ((this.said.wait = 1), this.say('WAIT FOR THE THIEF!'), this.sound('warn'));
      }
      const top = this.top;
      this.pace += (top / 42 - this.pace) * Math.min(1, dt * 1.5);
      let want = !racing || this.waiting ? 0 : this.brake ? Math.min(R.brakeSpeed, top) : this.boost > 0 ? top + R.boostExtra : top;
      const F = this.fall;
      if (F && F.t < 1.3) want = 6; // the scooter skids on without its rider
      this.boost -= dt;
      this.speed += (want - this.speed) * dt * 2.8;
      if (!racing && this.speed < 0.3) this.speed = 0;
      const steer = racing ? (F ? 0 : this.input) : clamp(-this.x * 0.5, -1, 1) * (this.speed > 2 ? 1 : 0);
      this.vx += (steer * (this.gali ? 10 : 14) - this.vx) * dt * 8;
      // bends carry the scooter outwards; on the bridge the wind takes over
      const turn = this.gali
        ? 0.0019 * Math.sin(this.ridden / 38 + this.phase)
        : 0.0009 * Math.sin(this.dist / 150 + this.phase) + 0.0005 * Math.sin(this.dist / 67) + (this.kind(this.here) === 'sea' ? this.route.bay : 0);
      this.curve += ((this.mode === 'lobby' ? 0.0006 : turn) - this.curve) * Math.min(1, dt * 1.6);
      let drift = -this.curve * this.speed * 22;
      const bridge = !this.gali && this.kind(this.here) === 'link';
      if (bridge) drift += Math.sin(this.t * 1.1) * Math.sin(this.t * 0.43 + 1) * 3.4;
      this.x += (this.vx + (racing ? drift : 0)) * dt;
      if (Math.abs(this.x) > this.edge) {
        this.x = Math.sign(this.x) * this.edge;
        this.vx = 0;
      }
      const go = this.speed * dt;
      const before = this.dist;
      this.z -= go;
      this.dist += go * this.rate;
      if (this.gali) this.ridden += go;

      if (this.spinning > 0) {
        this.spinning = Math.max(0, this.spinning - dt);
        // the bump throws the scooter clear of the vehicle, so it is never ridden through
        const v = this.bumped;
        const clear = v.half + 0.5;
        if (v && Math.abs(this.x - v.x) < clear && this.z - v.z < v.back + 1.4 && v.z - this.z < v.front + 1.4)
          this.x = clamp(this.x + this.throwTo * 9 * dt, -this.edge, this.edge);
        if (F) this.falling(dt);
        else {
          const u = 1 - this.spinning / R.spin;
          this.yaw = this.throwTo * -12.566 * (1 - (1 - u) * (1 - u));
        }
        if (!this.spinning) this.yaw = 0;
      } else this.yaw += (-this.vx * 0.018 - this.yaw) * Math.min(1, dt * 14);

      if (racing) this.ground(before, bridge);
      this.vehicles(dt, racing);
      if (this.gali) this.obstacles(dt, racing);
      this.place();
      for (const r of V.rivals) if (r.on) this.rival(r, dt, racing);
      this.place();
      if (racing) {
        this.contest(dt);
        this.pickups();
        this.spitting(dt);
        this.finish();
      }
      this.throws(dt);
      this.motion(dt);
    }

    /* what the road itself does to the player: archways, piers, cameras */
    ground(before, bridge) {
      if (this.gali) {
        if (this.ridden >= this.gali.long) this.leave();
        return;
      }
      for (const f of this.forks) {
        const to = f.from - this.dist;
        // close to an archway the scooter is guided either through it or past it, never into its wall
        if (to > -6 && to < 16) this.x += clamp((this.x < -4.1 ? GATE_X : Math.max(this.x, -3.2)) - this.x, -1, 1) * 0.16;
        if (before < f.from && this.dist >= f.from) {
          if (this.x < -4.1) return this.enter(f);
          this.x = Math.max(this.x, -3.2);
        }
        const out = f.end - 6 - this.dist; // the other end is shut from this side
        if (out > -6 && out < 26 && this.x < -3.2) this.x += Math.min(0.2, -3.2 - this.x);
      }
      this.x = clamp(this.x, -this.edge, this.edge);
      const kind = this.kind(this.here);
      if (kind === 'metro' && this.spinning <= 0 && Math.abs(this.x) < 0.95) {
        const y = (this.dist + 4) % 100;
        const p = PIERS.find((q) => q - y > -1 && q - y < 1.6);
        if (p !== undefined) {
          this.pier.z = this.z - (p - y);
          this.crash(this.pier, Math.sign(this.x || 1));
        }
      }
      if (bridge && !this.said.link) {
        this.said.link = 1;
        this.say('TWO-WHEELERS BANNED! BHAGO!');
        this.write('link', true);
      }
      if (bridge && this.boost > 0 && this.clock - this.lastFlash > 4) {
        const y = (this.dist + 4) % 50;
        const y0 = (before + 4) % 50;
        if (y0 < 25 && y >= 25) {
          this.lastFlash = this.clock;
          this.challans++;
          this.flash();
          this.sound('flash');
          this.say('CHALLAN! ₹1,000');
          this.write('challan', true);
        }
      }
    }

    vehicles(dt, racing) {
      const V = this.view;
      for (const v of V.traffic) {
        if (v.off) continue;
        let s = v.speed;
        // lanes move out round the metro piers, and the kerb lane ends at an archway
        let to = v.lane;
        if (Math.abs(to) < 3 && this.kindAt(v.z - 12) === 'metro') to = Math.sign(to) * 2.25;
        if (racing && v.lane < -4) {
          const at = this.dist + this.z - v.z;
          const arch = this.forks
            .map((f) => [f.from, f.end - 6])
            .flat()
            .find((p) => p - at > -8 && p - at < 45);
          if (arch !== undefined) {
            const free = !V.traffic.some(
              (o) => o !== v && !o.off && o.x < 0.5 && (o.x > -4 || o.lane > -4) && Math.abs(o.z - v.z) < (o.front + v.front) * 1.1 + 4,
            );
            if (free) v.lane = to = -1.8;
            else if (arch - at < v.front + 12) s = 0;
          }
        }
        v.x += clamp(to - v.x, -3 * dt, 3 * dt);
        for (const o of V.traffic)
          if (o !== v && !o.off && Math.abs(o.x - v.x) < 1.6 && v.z > o.z && v.z - o.z < o.back + v.front + 5) s = Math.min(s, Math.max(0, o.now - 0.4));
        v.now += (s - v.now) * Math.min(1, dt * (s ? 2 : 5));
        v.z -= v.now * dt;
        if (this.mode !== 'lobby') {
          if (v.z > this.z + 18) {
            v.z = this.z - 210 - this.rnd() * 40;
            v.hit = v.honked = false;
            v.x = v.lane = this.lane(v);
            v.now = v.speed;
          }
        } else if (v.z < this.z - 150) {
          v.z = this.z + 58;
          v.x = v.lane = this.lane(v);
        }
        if (!racing || this.waiting) continue;
        const dx = Math.abs(v.x - this.x);
        const dz = Math.abs(v.z - this.z);
        if (!v.hit && this.spinning <= 0 && dx < v.half * 1.3 && dz < (v.front + v.back) * 0.6) {
          v.hit = true;
          this.crash(v, Math.abs(v.x) > 4 ? -Math.sign(v.x) : Math.sign(this.x - v.x || 1));
        } else if (!v.honked && !v.hit && dx < v.half + 1.1 && dz < 1) {
          v.honked = true; // squeezed past
          this.sound(v.type === 'bus' ? 'horn-bus' : 'horn');
        }
      }
    }

    obstacles(dt, racing) {
      const list = this.view.obst;
      for (const o of list) {
        if (o.kind === 'kids' && !o.off) {
          // children always get out of the way in time
          if (this.z - (o.z - 0) > -1 && this.z - o.z < 30 && !o.flee) {
            o.flee = this.x > o.x ? -1 : 1;
            this.sound('ping');
          }
          if (o.flee) o.x += clamp(o.flee * 2.15 - o.x, -7 * dt, 7 * dt);
          // whichever wall they reach, the scooter is kept off it
          if (racing && Math.abs(o.z - this.z) < 2.2 && Math.sign(o.x) === Math.sign(this.x) && Math.abs(this.x) > 0.55) this.x -= Math.sign(this.x) * 12 * dt;
        }
        if (o.z > this.z + 9) {
          const last = list.reduce((a, b) => (b.z < a ? b.z : a), this.z - 30);
          this.drop(o, last - 30 - this.rnd() * 12);
        }
        if (!racing || o.off || o.hit || !o.half || this.spinning > 0) continue;
        if (Math.abs(o.x - this.x) < o.half + 0.22 && o.z - this.z < o.front + 0.7 && this.z - o.z < o.back + 0.7) {
          o.hit = true;
          this.crash(o, -o.side);
        }
      }
    }

    /* ---- rivals: they race, choose their way, chase the parcel and take it */
    rival(r, dt, racing) {
      const V = this.view;
      const P = this.parcel;
      const has = P.holder === r;
      const gap = r.s - this.dist;
      const rate = r.gali ? r.gali.rate : 1;
      const lost = this.mode !== 'race';
      r.cool -= dt;
      r.sprint -= dt;
      r.knock = Math.max(0, r.knock - dt);
      if (r.stun > 0) {
        r.stun -= dt;
        r.turn += dt * 15;
        r.now += (12 - r.now) * Math.min(1, dt * 3.5);
        r.vx *= Math.exp(-3 * dt);
        r.x += r.side * 1.6 * dt;
      } else {
        const whole = Math.round(r.turn / 6.2832) * 6.2832;
        r.turn = Math.abs(whole - r.turn) < 0.02 ? 0 : r.turn + (whole - r.turn) * Math.min(1, dt * 10);
        // ---- how fast
        const p = this.pace;
        let v = r.cruise * p * (r.gali ? 0.92 : 1);
        if (gap > 35) v *= 1 - Math.min(0.24, (gap - 35) * 0.0035) * (this.dist > R.dropAt - 500 ? 0.55 : 1);
        if (gap < -20) v *= 1 + Math.min(0.4, (-20 - gap) * 0.006);
        if (r.sprint > 0) v += 13 * p;
        else if (racing && this.rnd() < dt * 0.045) r.sprint = 2;
        // a thief breaks away in front of the player, then tires: always catchable, never left behind
        if (has) v = gap < 14 && racing ? clamp(this.speed + 9 * p, 34 * p, 56 * p) : Math.min(v, r.cruise * p) * R.carrier;
        const door = R.dropAt - r.s;
        if (has && gap < -40) v = 56 * p;
        if (has && door < 45) v = 17; // looking for the house number
        if (racing && !has && !this.mine && door < 28) v = 0; // the rest loiter at the door
        const hunter = racing && this.mine && r.seen && this.hunter === r;
        if (hunter) v = clamp(this.speed + clamp(-gap * 1.5, -9, 15), 12, 66);
        if (lost) v = has ? 34 : 22;

        // ---- which way
        const f = racing && !r.gali && this.forks.find((q) => q.from > r.s && q.from - r.s < 110);
        if (f && r.planned !== f.from) {
          r.planned = f.from;
          // whoever hunts the player follows; the rest go by nerve
          r.plan = this.rnd() < (has ? r.nerve * 0.6 : r.nerve) ? f : null;
        }
        const g = r.gali || null;
        const busy = (x) => {
          if (V.rivals.some((o) => o !== r && o.gali === g && Math.abs(o.x - x) < 0.9 && Math.abs(o.s - r.s) < 4)) return true;
          if (!r.seen) return false;
          if (g) return V.obst.some((o) => !o.off && o.half && Math.abs(o.x - x) < o.half + 0.4 && r.z - o.z > -o.front - 1 && r.z - o.z < 20);
          if (Math.abs(x) < 1.1 && this.kindAt(r.z - 14) === 'metro') return true;
          if (x < -3.4 && !r.plan && this.forks.some((q) => [q.from, q.end - 6].some((p) => p - r.s > -7 && p - r.s < 30))) return true;
          return V.traffic.some((t) => !t.off && Math.abs(t.x - x) < t.half + 0.55 && r.z - t.z > -t.front - 1.6 && r.z - t.z < 24);
        };
        if (r.plan && r.plan.from - r.s < 60) r.want = GATE_X;
        else if (P.state === 'loose' && P.gali === g && P.s > r.s && P.s - r.s < 90 * rate) r.want = P.x;
        else if (hunter) r.want = clamp(this.x + (r.x < this.x ? -1.5 : 1.5), -this.edge, this.edge);
        else if (g && Math.abs(r.want) > 2.2) r.want = 0;
        if (busy(r.want)) {
          const free = (g ? [-2, -1, 0, 1, 2] : [-6.2, -3.5, -1.8, 0, 1.8, 3.5, 6.2]).filter((x) => (!lost || x < -3) && !busy(x));
          if (free.length) r.want = free.sort((a, b) => Math.abs(a - r.x) - Math.abs(b - r.x))[0];
          else v = Math.min(v, 20);
        }
        r.now += (v - r.now) * Math.min(1, dt * 2.6);
        r.vx += (clamp((r.want - r.x) * 4, -9, 9) - r.vx) * Math.min(1, dt * 7);
        r.x += r.vx * dt;
        const dx = r.x - this.x;
        if (r.seen && Math.abs(dx) < 0.85 && Math.abs(r.z - this.z) < 1.8) r.x += Math.sign(dx || 1) * 4 * dt;
      }
      const e = r.gali ? 2.2 : 6.4;
      r.x = clamp(r.x, -e, e);
      r.tilt += ((r.stun > 0 ? r.side * -0.85 : r.wind > 0 ? Math.sign(r.x - this.x) * 0.38 : clamp(-r.vx * 0.045, -0.4, 0.4)) - r.tilt) * Math.min(1, dt * 9);

      // ---- along the route, in and out of galis
      r.s += r.now * rate * dt;
      if (r.plan && r.s >= r.plan.from) {
        const f = r.plan;
        r.plan = null;
        if (r.x < -3.6 || !r.seen) {
          r.gali = f;
          r.x = r.want = (this.rnd() - 0.5) * 2;
        }
      }
      if (r.gali && r.s >= r.gali.end) {
        r.gali = null;
        r.x = GATE_X;
        r.want = -3.5;
      }
      // a rival left far behind drops in again out of sight; it never does so with the parcel
      if (racing && !has && r.s < this.dist - 170) {
        r.s = this.dist - 60;
        r.gali = null;
        r.stun = r.turn = 0;
      }
    }

    /* who may reach for the player's parcel, and when the hand comes */
    contest(dt) {
      const V = this.view;
      const P = this.parcel;
      this.threat = null;
      if (P.state === 'gate') {
        const all = V.rivals.filter((r) => r.s >= R.parcelAt).sort((a, b) => b.s - a.s);
        if (this.dist >= R.parcelAt && (!all.length || this.dist >= all[0].s)) this.take('me');
        else if (all.length) this.take(all[0]);
      } else if (P.state === 'loose') this.loose(dt);
      if (!this.mine) {
        this.hunter = null;
        V.rivals.forEach((r) => (r.wind = 0));
        return;
      }
      const able = V.rivals.filter((r) => r.seen && r.stun <= 0 && r.cool <= 0 && Math.abs(r.s - this.dist) < 90);
      if (!able.includes(this.hunter)) this.hunter = able.sort((a, b) => Math.abs(a.s - this.dist) - Math.abs(b.s - this.dist))[0] || null;
      const r = this.hunter;
      if (!r) return;
      const close = (k) => Math.abs(r.x - this.x) < R.snatchReach * k && Math.abs(r.z - this.z) < R.snatchReach * k;
      if (r.wind > 0) {
        r.wind -= dt;
        this.threat = { side: r.x < this.x ? 'left' : 'right', r };
        if (r.wind > 0) return;
        r.wind = 0;
        if (close(1)) {
          this.speed *= 0.72;
          this.shake = 0.3;
          this.burst((this.x + r.x) / 2, 1.2, this.z, 6, 4);
          this.take(r);
        } else {
          r.cool = 3;
          this.say('MISSED YOU!', true);
        }
      } else if (close(0.85) && this.spinning <= 0) {
        r.wind = R.windUp;
        this.sound('warn');
      }
    }

    pickups() {
      const V = this.view;
      for (const c of V.chai) {
        if (c.z > this.z + 15) this.serve(c, 200 + this.rnd() * 50);
        if (Math.hypot(c.x - this.x, c.z - this.z) < R.chaiReach * (this.gali ? 0.6 : 1)) {
          this.boost = R.boost;
          this.chais++;
          this.burst(this.x, 1.2, this.z - 1, 6, 3, 3, 1.9);
          this.sound('boost');
          this.say('GARAM CHAI BOOST!', true);
          this.write('chai');
          this.serve(c, 220);
        }
      }
    }

    finish() {
      const V = this.view;
      const P = this.parcel;
      const thief = V.rivals.find((r) => P.holder === r && r.s >= R.dropAt + 6);
      if (!(this.mine && this.dist >= R.dropAt) && !thief) {
        if (R.dropAt - this.dist < 420 && this.mine) this.said.near || ((this.said.near = 1), this.write('near', true));
        return;
      }
      const won = this.mine && !thief;
      this.mode = 'home';
      this.charge = -1;
      this.spinning = 0;
      this.yaw = 0;
      this.fall = this.spit = null;
      this.threat = this.hunter = null;
      if (this.gali) this.leave(); // beaten while in a gali: stop on the main road
      if (won) this.burst(this.x, 1.6, this.z - 2, 16, 7, 8, 1.9);
      this.sound(won ? 'done' : 'lose');
      V.chai.forEach((c) => (c.visible = false));
      // whoever is still behind passes on the left of the parked scooter
      for (const v of V.traffic) if (v.z > this.z && v.x > 0) v.x = v.lane = this.lane(v);
      for (const r of V.rivals) if (r.s < this.dist) r.x = r.want = -3.5;
      this.done({
        won,
        by: thief ? thief.brand : -1,
        time: this.clock,
        stars: won ? this.stars : 1,
        knockdowns: this.knockdowns,
        steals: this.steals,
        chais: this.chais,
        crashes: this.crashes,
        galis: this.galis,
        challans: this.challans,
      });
    }

    /* throws fly at their own speed on top of the rider's */
    throws(dt) {
      const V = this.view;
      for (const s of V.shots) {
        if (!(s.life > 0)) continue;
        s.life -= dt;
        s.age += dt;
        if (s.back) {
          // a chappal that landed bounces off the helmet, spinning, and drops behind
          s.vy -= 22 * dt;
          s.y = Math.max(0.05, s.y + s.vy * dt);
          s.z -= (this.speed - 5) * dt;
          s.x += s.vx * dt;
          continue;
        }
        s.z -= (this.speed + s.speed) * dt;
        const kind = DC.POWERUPS[s.kind].id;
        if (kind === 'sutli') s.y = Math.max(0.4, 1.8 + 5.5 * s.age - 9 * s.age * s.age);
        else s.y += (1.25 - s.y) * dt * 3;
        if (kind === 'rocket') {
          // it wants the parcel first
          const ahead = V.rivals.filter((r) => r.seen && r.z < s.z);
          const t = ahead.find((r) => this.parcel.holder === r) || ahead.sort((a, b) => b.z - a.z)[0];
          if (t) s.x += clamp((t.x - s.x) * 8, -22, 22) * dt;
          this.puff(s.x, s.y, s.z + 1.2, 0, 0.2, -this.speed - s.speed * 0.6, 0.14, 1.1, 0.5, 0.55, 1.5);
        }
        for (const r of V.rivals)
          if (s.life > 0 && r.seen && Math.hypot(r.x - s.x, r.z - s.z) < R.throwReach) {
            s.life = 0;
            const had = this.parcel.holder === r;
            this.down(r, R.throwStun);
            r.knock = 0.8; // thrown up and over
            if (s.kind) this.burst(r.x, 0.9, r.z, s.kind === 2 ? 16 : 12, s.kind === 2 ? 11 : 8, s.kind === 2 ? 12 : 9, s.kind === 2 ? 1.5 : 0.6);
            else {
              Object.assign(s, { back: true, life: 0.8, vy: 7.5, vx: (this.rnd() - 0.5) * 6 });
              this.burst(r.x, 1.6, r.z, 14, 9, 7, 1.8);
              this.freeze = 0.11;
              this.shake = Math.max(this.shake, 0.22);
            }
            this.pop(s.kind ? (s.kind === 2 ? 'BOOM!' : 'DHAMAKA!') : this.quip('pow'), r.x, 2.3, r.z, true);
            this.sound(s.kind ? 'blast' : 'thwack');
            if (had) this.spill(r.s, r.x, r.gali, r);
            this.say(had ? 'PARCEL GIRA! GRAB IT!' : this.quip('hit'), true);
          }
      }
    }

    /* lean, suspension and wheels of the hero, from the same state the rules moved */
    motion(dt) {
      const k = this.speed / 42;
      const F = this.fall;
      if (F) this.lean += ((F.t > 0.06 && F.t < 1.26 ? F.side * 1.36 : 0) - this.lean) * Math.min(1, dt * (F.t < 1.26 ? 9 : 16));
      else
        this.lean +=
          (clamp(-this.vx * 0.034, -0.48, 0.48) + (this.spinning > 0 ? this.throwTo * 0.3 : -this.curve * this.speed * 4) - this.lean) * Math.min(1, dt * 11);
      this.steer += (clamp(-this.vx * 0.012, -0.2, 0.2) - this.steer) * Math.min(1, dt * 10);
      this.spin -= (this.speed / 0.235) * dt;
      const rough = Math.sin(this.dist * 0.9) * Math.sin(this.dist * 0.31) + 0.5 * Math.sin(this.dist * 2.1);
      this.vb += (-this.bounce * 260 - this.vb * 17 + rough * (this.gali ? 2.6 : 1.6) * Math.min(1, k * 2)) * dt;
      this.bounce += this.vb * dt;
      const acc = (this.speed - this.prevSpeed) / dt;
      this.prevSpeed = this.speed;
      this.pitch += (clamp(acc * 0.0035, -0.06, 0.05) + this.vb * 0.05 - this.pitch) * Math.min(1, dt * 8);
      this.shake = Math.max(0, this.shake - dt);
      this.punch -= dt;
      if (this.punch <= 0) this.view.hero.arm = null;
    }

    effects(dt) {
      for (const s of this.view.sparks) {
        if (!(s.life > 0)) continue;
        s.life -= dt;
        s.vy -= 14 * dt;
        s.x += s.vx * dt;
        s.y = Math.max(0.03, s.y + s.vy * dt);
        s.z += s.vz * dt;
      }
      if (this.boost > 0 && this.mode === 'race')
        this.source('boost', 22, dt, () =>
          this.puff(this.x + 0.2, 0.32, this.z + 1, (this.rnd() - 0.5) * 0.8, 0.3, -this.speed * 0.7, 0.1, 1.1, 0.4, 0.5, 1.8),
        );
      for (const r of this.view.rivals)
        if (r.seen && r.stun > 0) this.source('stun', 10, dt, () => this.puff(r.x, 0.2, r.z + 0.4, 0, 0.6, -this.speed * 0.5, 0.2, 1.1, 0.3, 0.6, 1.2));
    }

    pose() {
      super.pose();
      const V = this.view;
      const t = this.t;
      V.U.uBend.value.set(this.curve, 0, this.z - 1, 0);
      if (V.pal.night && this.mode !== 'race') V.U.uHead.value.w = 0.4; // seen from outside, the lamp would bleach the paint
      for (const r of V.rivals) {
        r.root.visible = r.blob.visible = !!r.seen;
        r.root.position.z = 9999; // the lamps of a hidden scooter must not light the road
        if (!r.seen) continue;
        r.root.position.set(r.x, 0, r.z);
        r.root.rotation.y = r.turn - r.vx * 0.018;
        r.lean.rotation.z = r.tilt;
        r.lean.position.y = Math.abs(r.tilt) > 0.5 ? 0.06 : 0;
        if (r.knock > 0) {
          // a chappal throws the rider and scooter up into a barrel roll
          const u = 1 - r.knock / 0.8;
          r.lean.position.y += 1.5 * Math.sin(Math.PI * Math.min(1, u * 1.15));
          r.lean.rotation.z += (r.side || 1) * -6.2832 * (1 - (1 - u) * (1 - u));
        }
        r.wheels.forEach((w) => (w.rotation.x -= 0.9));
        r.blob.position.set(r.x, 0.011, r.z);
        // dizzy stars round the helmet while it is down
        const dizzy = r.stun > 0 && r.knock <= 0;
        const hx = r.x - Math.sin(r.tilt) * 1.55;
        const hy = 0.25 + Math.cos(r.tilt) * 1.55;
        r.stars.forEach((g, i) => {
          g.visible = dizzy;
          if (!dizzy) return;
          const a = t * 7 + i * 2.094;
          g.position.set(hx + Math.cos(a) * 0.38, hy + 0.1 * Math.sin(a * 2), r.z + Math.sin(a) * 0.38);
          g.rotation.set(0, t * 9, t * 5);
          g.scale.setScalar(0.085);
        });
      }
      for (const r of V.rivals) if (!r.seen) r.stars.forEach((g) => (g.visible = false));

      // the paan: a red blob swells at the spitter's mouth, then a string of drops arcs back to the player
      const Q = this.spit;
      V.spit.forEach((g, i) => {
        g.visible = !!Q && Q.r.seen && (Q.fly || i === 0);
        if (!g.visible) return;
        if (!Q.fly) {
          g.position.set(Q.r.x, 1.75, Q.r.z + 0.35);
          g.scale.setScalar(0.07 + 0.05 * Math.abs(Math.sin(t * 16)));
          return;
        }
        const u = clamp(Q.t / R.spitFly - i * 0.045, 0, 1);
        g.visible = u > 0 && u < 1;
        g.position.set(Q.ox + (Q.aim - Q.ox) * u, 1.75 + (1.5 - 1.75) * u + 1.1 * Math.sin(Math.PI * u), Q.r.z + (this.z - 0.6 - Q.r.z) * u);
        g.rotation.set(t * 11 + i, t * 7, 0);
        g.scale.set(0.11 - i * 0.008, 0.08, 0.13 - i * 0.008);
      });

      // a rider thrown off the scooter
      const H = V.hero;
      const F = this.fall;
      const off = !!F && !!V.poses && F.t > 0.05 && F.t < R.fall - 0.04;
      H.rider.visible = !off;
      V.faller.visible = off;
      if (off) {
        const o = this.fallAt();
        for (const k in V.poses) V.poses[k].visible = k === o.pose;
        V.faller.position.set(o.x, o.y, o.z);
        V.faller.rotation.set(o.rx, o.ry, o.rz, o.ry ? 'YXZ' : 'XZY');
      }
      for (const v of V.traffic) if (v.off) v.g.position.z = 9999;
      for (const c of V.chai) {
        c.position.set(c.x, 1.4 + 0.08 * Math.sin(t * 2.4 + c.x), c.z);
        c.rotation.y = t * 3 + c.x;
        c.scale.setScalar(this.gali ? 0.8 : 1.15);
      }
      for (const o of V.obst) {
        o.g.visible = o.blob.visible = !o.off && !!this.gali;
        if (!o.g.visible) continue;
        const hop = o.flee && Math.abs(o.x) < 2 ? 0.14 * Math.abs(Math.sin(t * 13)) : 0;
        o.g.position.set(o.x, hop, o.z);
        o.g.rotation.y = o.kind === 'cow' ? (o.side < 0 ? Math.PI : 0) + 0.06 * Math.sin(t * 0.7 + o.z) : 0;
        o.blob.position.set(o.x, 0.011, o.z);
      }
      for (const s of V.shots) {
        s.g.visible = s.life > 0;
        if (!s.g.visible) continue;
        s.kinds.forEach((k, i) => (k.visible = i === s.kind));
        s.g.position.set(s.x, s.y, s.z);
        s.g.rotation.set(s.kind === 2 ? 0 : s.age * -13, s.kind === 0 ? s.age * 9 : 0, s.kind === 2 ? s.age * 8 : 0);
      }
      for (const s of V.sparks) {
        s.visible = s.life > 0;
        if (!s.visible) continue;
        s.position.set(s.x, s.y, s.z);
        s.rotation.set(s.life * 20, s.life * 13, 0);
        s.scale.setScalar(0.045 * Math.min(1, s.life * 3));
      }
      const bridge = this.route.blocks.find((b) => b[1] === 'link');
      [START_GATE, R.parcelAt, R.dropAt, bridge ? bridge[0] * 100 + 4 : -999, bridge ? -999 : 2220].forEach((at, i) => {
        const d = at - this.dist;
        V.gates[i].visible = !this.gali && d > -14 && d < 230 && this.mode !== 'lobby';
        V.gates[i].position.set(0, 0, this.z - d);
      });
      // archways: the next way in has saris, the next way out is shut
      const doors = this.forks.flatMap((f) => [
        [f.from, true],
        [f.end - 6, false],
      ]);
      const near = this.gali || this.mode === 'lobby' ? [] : doors.filter(([s]) => s - this.dist > -14 && s - this.dist < 230).slice(0, 2);
      V.portals.forEach((g, i) => {
        const d = near[i];
        g.visible = !!d;
        g.saris.visible = !!d && d[1];
        g.shutter.visible = !!d && !d[1];
        g.sign.visible = !!d && d[1];
        if (!d) return;
        for (const q of [g, g.saris, g.shutter]) q.position.set(GATE_X, 0, this.z - (d[0] - this.dist));
      });
      const end = this.gali ? this.gali.long - this.ridden : 999;
      for (const q of [V.exit, V.exit.saris]) {
        q.visible = end < 200;
        q.position.set(0, 0, this.z - end);
      }

      // the carton waits under its gate, tumbles along the road, or rides on top of somebody's bag
      const P = V.parcel;
      const S = this.parcel;
      const M = V.marker;
      M.visible = false;
      const mark = (x, y, z, k) => {
        M.visible = true;
        M.position.set(x, y + 0.12 * Math.sin(t * 5), z);
        M.rotation.y = t * 3;
        M.scale.set(0.22 * k, 0.34 * k, 0.22 * k);
      };
      if (S.state === 'held') {
        const r = S.holder;
        const top = r === 'me' ? V.hero.rider : r.lean;
        P.visible = r === 'me' ? !(this.mode === 'home' && this.speed < 14) : r.seen;
        if (P.visible) {
          (r === 'me' ? top : r.root).updateMatrixWorld(true);
          P.scale.setScalar(0.62);
          P.position.set(0, r === 'me' ? 0.7 : 1.52, r === 'me' ? 0.265 : 0.365).applyMatrix4(top.matrixWorld);
          P.rotation.set(0, r === 'me' ? V.hero.root.rotation.y : r.root.rotation.y, r === 'me' ? this.lean * 0.78 : r.tilt);
          if (r !== 'me') mark(r.x, 2.75, r.z, 1);
        }
      } else {
        const d = (this.z - S.z) / 1;
        P.visible = this.mode !== 'lobby' && d < 200 && d > -20;
        if (S.state === 'gate') {
          const pull = clamp(1 - d / 34, 0, 1);
          P.scale.setScalar(1.7 - 0.95 * pull);
          P.position.set(this.x * pull, 1.45 + 0.1 * Math.sin(t * 3) + 0.15 * pull, S.z);
          P.rotation.set(0, t * 1.8 * (1 - pull), 0);
        } else {
          const roll = Math.max(0, S.roll);
          P.scale.setScalar(1.15);
          P.position.set(S.x, 0.3 + Math.abs(Math.sin(roll * 7)) * roll * 0.9, S.z);
          P.rotation.set(-roll * 9, 0.4 + roll * 5, 0);
          if (P.visible) mark(S.x, 1.7, S.z, 1.3);
        }
      }
    }
  };
})();
