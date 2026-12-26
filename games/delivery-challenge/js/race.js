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
  const UNFILTERED = ['DHARTI PUTRA!', 'Side de bhai!', 'Oye Chappal Khaa!', 'Kya Chal Raha Hai?!', 'Arre Baap Re!', 'Delivery Late Hogi!'];
  const CLEAN = ['WHACK!', 'NICE SHOT!', 'GARAM CHAI BOOST!', 'WATCH THE SIGNAL!', 'OUT OF THE WAY!', 'ZOOM!'];

  const R = (DC.RULES = {
    maxSpeed: 42,
    boostSpeed: 62,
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
      this.gates = [0, 1, 2].map((i) => {
        const g = part('gate', 1);
        const o = { geo: this.bannerGeo[i], offset: new V3(0, 5.85, 0.06), pivot: new V3(), scale: 1, tris: 2 };
        this.add(g, o, 'label', { order: -1, cast: false });
        g.children.forEach((m, k) => k < g.children.length - 1 && (m.position.y += 1.5)); // posts were modelled around 1.5 m
        return g;
      });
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
    }

    /* colours and lettering of the four scooters: the player's brand, then the first three others */
    dress(brand) {
      const H = this.hero;
      this.brand = linear(DC.BRANDS[brand].color);
      H.sets.forEach((s) => (s.opt.tint = this.brand));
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

  DC.Race = class extends DC.Sim {
    /* say(text), sound(name), done(result) are filled in by the page */
    constructor(view) {
      super(view);
      this.say = this.sound = this.done = () => {};
      this.unfiltered = true;
    }

    reset() {
      super.reset();
      if (this.mode) this.grid('lobby', 7);
    }

    /* mode: 'lobby' (parked, traffic goes by), 'race', 'home' (delivered, coasting to a stop) */
    grid(mode, seed) {
      const V = this.view;
      const rnd = (this.rnd = DC.random(seed));
      Object.assign(this, {
        mode,
        x: 0,
        z: -4,
        vx: 0,
        yaw: 0,
        lean: 0,
        steer: 0,
        speed: mode === 'race' ? R.startSpeed : 0,
        prevSpeed: mode === 'race' ? R.startSpeed : 0,
        dist: 0,
        clock: 0,
        boost: 0,
        spinning: 0,
        brake: false,
        input: 0,
        parcel: false,
        knockdowns: 0,
        chais: 0,
        power: 0,
        charge: -1,
        punch: 0,
        shake: 0,
        crashes: 0,
      });
      V.hero.arm = null;
      V.traffic.forEach((v, i) => {
        v.phase = rnd() * 6;
        v.speed = { auto: 13 + rnd() * 6, taxi: 17 + rnd() * 7, bus: 11 + rnd() * 4 }[v.type];
        if (mode === 'lobby') v.speed *= 0.55;
        v.now = v.speed;
        v.z = this.z + (mode === 'lobby' ? 40 : -35) - i * 26;
        v.x = this.lane(v);
        v.hit = v.honked = false;
      });
      V.rivals.forEach((r, i) => {
        r.x = r.want = -4 + i * 4;
        r.z = this.z - (mode === 'lobby' ? 9999 : 18 + i * 24);
        r.speed = 30 + i * 2.5;
        r.stun = r.turn = r.tilt = r.vx = 0;
        r.root.visible = mode !== 'lobby';
      });
      V.chai.forEach((c, i) => {
        c.x = (rnd() - 0.5) * 10;
        c.z = this.z - 50 - i * 55;
        c.visible = mode !== 'lobby';
      });
      V.shots.forEach((s) => {
        s.life = 0;
        s.g.visible = false;
      });
      V.sparks.forEach((s) => ((s.life = 0), (s.visible = false)));
      V.parcel.visible = false;
      this.puffs.forEach((p) => (p.life = 0));
    }

    lane(v) {
      // a free lane at this distance; the prototype picked blindly and stacked vehicles inside each other
      const lanes = this.mode === 'race' ? [-5.2, -1.8, 1.8, 5.2] : [-5.2, -1.8]; // otherwise the camera stands on the right
      const n = Math.floor(this.rnd() * lanes.length);
      for (let k = 0; k < lanes.length; k++) {
        const x = lanes[(n + k) % lanes.length];
        if (!this.view.traffic.some((o) => o !== v && Math.abs(o.x - x) < 1 && Math.abs(o.z - v.z) < 16)) return x;
      }
      return -5.2;
    }

    quip() {
      const l = this.unfiltered ? UNFILTERED : CLEAN;
      return l[Math.floor(this.rnd() * l.length)];
    }

    things() {
      const V = this.view;
      return [...V.traffic, ...V.rivals, ...V.chai, ...V.shots, ...V.sparks];
    }

    /* ---- player actions */
    hitOut() {
      if (this.mode !== 'race' || this.punch > 0.12) return;
      let near = null;
      let best = 99;
      let hit = false;
      for (const r of this.view.rivals) {
        const d = Math.hypot(r.x - this.x, r.z - this.z);
        if (d < best) ((best = d), (near = r));
        if (d < R.punchReach && r.stun <= 0) {
          this.down(r, R.punchStun);
          hit = true;
        }
      }
      this.view.hero.arm = near && best < 8 ? (near.x < this.x ? 'L' : 'R') : this.view.hero.arm === 'L' ? 'R' : 'L';
      this.punch = 0.34;
      this.sound(hit ? 'hit' : 'whoosh');
      this.say(hit ? this.quip() : 'WHOOSH!', hit);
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
      r.side = r.x < this.x ? -1 : 1;
      this.knockdowns++;
      this.burst(r.x, 1.1, r.z, 8, 5);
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

    /* ---- one frame, in steps no longer than 1/60 s */
    step(dt) {
      if (!this.mode) return; // the base constructor steps nothing
      const n = Math.max(1, Math.ceil(dt * 60 - 0.2));
      for (let i = 0; i < n; i++) this.rules(dt / n);
      this.t += dt;
      this.wrap(this.things());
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
        if (this.charge >= 0) this.charge = Math.min(1, this.charge + dt * 1.15);
      }
      const want = this.mode === 'lobby' ? 0 : !racing ? 0 : this.brake ? R.brakeSpeed : this.boost > 0 ? R.boostSpeed : R.maxSpeed;
      this.boost -= dt;
      this.speed += (want - this.speed) * dt * 2.8;
      if (!racing && this.speed < 0.3) this.speed = 0;
      const steer = racing ? this.input : clamp(-this.x * 0.5, -1, 1) * (this.speed > 2 ? 1 : 0);
      this.vx += (steer * 14 - this.vx) * dt * 8;
      this.x += this.vx * dt;
      if (Math.abs(this.x) > R.edge) {
        this.x = Math.sign(this.x) * R.edge;
        this.vx = 0;
      }
      const go = this.speed * dt;
      this.z -= go;
      this.dist += go;

      if (this.spinning > 0) {
        this.spinning = Math.max(0, this.spinning - dt);
        // the bump throws the scooter clear of the vehicle, so it is never ridden through
        const v = this.bumped;
        const clear = v.half + 0.5;
        if (v && Math.abs(this.x - v.x) < clear && this.z - v.z < v.back + 1.4 && v.z - this.z < v.front + 1.4) this.x += this.throwTo * 9 * dt;
        const u = 1 - this.spinning / R.spin;
        this.yaw = this.throwTo * -12.566 * (1 - (1 - u) * (1 - u));
        if (!this.spinning) this.yaw = 0;
      } else this.yaw += (-this.vx * 0.018 - this.yaw) * Math.min(1, dt * 14);

      // ---- traffic, all in the rider's direction
      for (const v of V.traffic) {
        let s = v.speed;
        for (const o of V.traffic) if (o !== v && Math.abs(o.x - v.x) < 1 && v.z > o.z && v.z - o.z < o.back + v.front + 5) s = Math.min(s, o.now - 0.4);
        v.now += (s - v.now) * Math.min(1, dt * 2);
        v.z -= v.now * dt;
        if (this.mode !== 'lobby') {
          if (v.z > this.z + 18) {
            v.z = this.z - 210 - this.rnd() * 40;
            v.hit = v.honked = false;
            v.x = this.lane(v);
          }
        } else if (v.z < this.z - 150) {
          v.z = this.z + 58;
          v.x = this.lane(v);
        }
        if (!racing) continue;
        const dx = Math.abs(v.x - this.x);
        const dz = Math.abs(v.z - this.z);
        if (!v.hit && this.spinning <= 0 && dx < v.half * 1.3 && dz < (v.front + v.back) * 0.6) {
          v.hit = true;
          this.bumped = v;
          this.throwTo = Math.abs(v.x) > 4 ? -Math.sign(v.x) : Math.sign(this.x - v.x || 1);
          this.spinning = R.spin;
          this.speed *= 0.45;
          this.shake = 0.35;
          this.crashes++;
          this.burst((this.x + v.x) / 2, 0.8, this.z - 0.8, 10, 6, 6, 0.8);
          this.sound('crash');
          this.say(this.quip());
        } else if (!v.honked && !v.hit && dx < v.half + 1.1 && dz < 1) {
          v.honked = true; // squeezed past
          this.sound(v.type === 'bus' ? 'horn-bus' : 'horn');
        }
      }

      // ---- rivals keep the prototype's relative motion; steering round the traffic is new
      for (const r of V.rivals) {
        if (this.mode === 'lobby') break;
        r.z -= (this.speed - (this.speed - (racing ? r.speed : 24)) * (racing ? 0.35 : 1)) * dt;
        if (r.stun > 0) {
          r.stun -= dt;
          r.turn += dt * 15;
          r.z += 12 * dt;
          r.vx *= Math.exp(-3 * dt);
          r.x = clamp(r.x + r.side * 1.6 * dt, -6.3, 6.3);
        } else {
          const whole = Math.round(r.turn / 6.2832) * 6.2832;
          r.turn = Math.abs(whole - r.turn) < 0.02 ? 0 : r.turn + (whole - r.turn) * Math.min(1, dt * 10);
          const busy = (x) =>
            V.traffic.some((v) => Math.abs(v.x - x) < v.half + 0.55 && r.z - v.z > -v.front - 1.6 && r.z - v.z < 24) ||
            V.rivals.some((o) => o !== r && Math.abs(o.x - x) < 0.9 && Math.abs(o.z - r.z) < 4);
          if (busy(r.want)) {
            const free = [-6.2, -3.5, -1.8, 0, 1.8, 3.5, 6.2].filter((x) => (racing || x < -3) && !busy(x));
            if (free.length) r.want = free.sort((a, b) => Math.abs(a - r.x) - Math.abs(b - r.x))[0];
          }
          r.vx += (clamp((r.want - r.x) * 4, -9, 9) - r.vx) * Math.min(1, dt * 7);
          const dx = r.x - this.x;
          if (Math.abs(dx) < 0.85 && Math.abs(r.z - this.z) < 1.8) r.x += Math.sign(dx || 1) * 4 * dt;
          r.x = clamp(r.x + r.vx * dt, -6.4, 6.4);
        }
        r.tilt += ((r.stun > 0 ? r.side * -0.85 : clamp(-r.vx * 0.045, -0.4, 0.4)) - r.tilt) * Math.min(1, dt * 9);
        if (r.z > this.z + 25) {
          r.z = this.z - 90;
          r.stun = r.turn = 0;
        }
        if (r.z < this.z - 120) r.z = this.z - 120; // the prototype jumped them back to 30 m in plain sight
      }

      if (racing) {
        // ---- chai
        for (const c of V.chai) {
          if (c.z > this.z + 15) {
            c.z = this.z - 200 - this.rnd() * 50;
            c.x = (this.rnd() - 0.5) * 10;
          }
          if (Math.hypot(c.x - this.x, c.z - this.z) < R.chaiReach) {
            this.boost = R.boost;
            this.chais++;
            this.burst(this.x, 1.2, this.z - 1, 6, 3, 3, 1.9);
            this.sound('boost');
            this.say('GARAM CHAI BOOST!', true);
            c.z = this.z - 220;
            c.x = (this.rnd() - 0.5) * 10;
          }
        }

        // ---- the parcel
        if (!this.parcel && this.dist >= R.parcelAt) {
          this.parcel = true;
          this.sound('parcel');
          this.say('PARCEL GRABBED! DELIVER IT!', true);
        }
        if (this.parcel && this.dist >= R.dropAt) {
          this.mode = 'home';
          this.charge = -1;
          this.spinning = 0;
          this.yaw = 0;
          this.burst(this.x, 1.6, this.z - 2, 16, 7, 8, 1.9);
          this.sound('done');
          V.chai.forEach((c) => (c.visible = false));
          // whoever is still behind passes on the left of the parked scooter
          for (const v of V.traffic) if (v.z > this.z && v.x > 0) v.x = this.lane(v);
          for (const r of V.rivals) if (r.z > this.z) r.x = r.want = -3.5;
          this.done({ time: this.clock, knockdowns: this.knockdowns, chais: this.chais, crashes: this.crashes });
        }
      }

      // ---- throws fly at their own speed on top of the rider's
      for (const s of V.shots) {
        if (!(s.life > 0)) continue;
        s.life -= dt;
        s.age += dt;
        s.z -= (this.speed + s.speed) * dt;
        const kind = DC.POWERUPS[s.kind].id;
        if (kind === 'sutli') s.y = Math.max(0.4, 1.8 + 5.5 * s.age - 9 * s.age * s.age);
        else s.y += (1.25 - s.y) * dt * 3;
        if (kind === 'rocket') {
          const t = V.rivals.filter((r) => r.z < s.z).sort((a, b) => b.z - a.z)[0];
          if (t) s.x += clamp((t.x - s.x) * 8, -22, 22) * dt;
          this.puff(s.x, s.y, s.z + 1.2, 0, 0.2, -this.speed - s.speed * 0.6, 0.14, 1.1, 0.5, 0.55, 1.5);
        }
        for (const r of V.rivals)
          if (s.life > 0 && Math.hypot(r.x - s.x, r.z - s.z) < R.throwReach) {
            s.life = 0;
            this.down(r, R.throwStun);
            if (s.kind) this.burst(r.x, 0.9, r.z, s.kind === 2 ? 16 : 12, s.kind === 2 ? 11 : 8, s.kind === 2 ? 12 : 9, s.kind === 2 ? 1.5 : 0.6);
            this.sound(s.kind ? 'blast' : 'hit');
            this.say(this.quip(), true);
          }
      }
      this.motion(dt);
    }

    /* lean, suspension and wheels of the hero, from the same state the rules moved */
    motion(dt) {
      const k = this.speed / 42;
      this.lean += (clamp(-this.vx * 0.034, -0.48, 0.48) + (this.spinning > 0 ? this.throwTo * 0.3 : 0) - this.lean) * Math.min(1, dt * 11);
      this.steer += (clamp(-this.vx * 0.012, -0.2, 0.2) - this.steer) * Math.min(1, dt * 10);
      this.spin -= (this.speed / 0.235) * dt;
      const rough = Math.sin(this.dist * 0.9) * Math.sin(this.dist * 0.31) + 0.5 * Math.sin(this.dist * 2.1);
      this.vb += (-this.bounce * 260 - this.vb * 17 + rough * 1.6 * Math.min(1, k * 2)) * dt;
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
        if (r.stun > 0) this.source('stun', 10, dt, () => this.puff(r.x, 0.2, r.z + 0.4, 0, 0.6, -this.speed * 0.5, 0.2, 1.1, 0.3, 0.6, 1.2));
    }

    pose() {
      super.pose();
      const V = this.view;
      const t = this.t;
      if (V.pal.night && this.mode !== 'race') V.U.uHead.value.w = 0.4; // seen from outside, the lamp would bleach the paint
      for (const r of V.rivals) {
        r.root.position.set(r.x, 0, r.z);
        r.root.rotation.y = r.turn - r.vx * 0.018;
        r.lean.rotation.z = r.tilt;
        r.lean.position.y = Math.abs(r.tilt) > 0.5 ? 0.06 : 0;
        r.wheels.forEach((w) => (w.rotation.x -= 0.9));
        r.blob.visible = r.root.visible;
        r.blob.position.set(r.x, 0.011, r.z);
      }
      for (const c of V.chai) {
        c.position.set(c.x, 1.4 + 0.08 * Math.sin(t * 2.4 + c.x), c.z);
        c.rotation.y = t * 3 + c.x;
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
      [START_GATE, R.parcelAt, R.dropAt].forEach((at, i) => {
        const d = at - this.dist;
        V.gates[i].visible = d > -14 && d < 230 && this.mode !== 'lobby';
        V.gates[i].position.set(0, 0, this.z - d);
      });
      // the carton waits under its gate, slides to the rider, then rides on top of the bag
      const P = V.parcel;
      const d = R.parcelAt - this.dist;
      P.visible = this.mode !== 'lobby' && (this.parcel || d < 200);
      if (!this.parcel) {
        const pull = clamp(1 - d / 34, 0, 1);
        P.scale.setScalar(1.7 - 0.95 * pull);
        P.position.set(this.x * pull, 1.45 + 0.1 * Math.sin(t * 3) + 0.15 * pull, this.z - d);
        P.rotation.set(0, t * 1.8 * (1 - pull), 0);
      } else if (this.mode === 'home' && this.speed < 14) {
        P.visible = false; // handed over
      } else {
        V.hero.rider.updateMatrixWorld(true);
        P.scale.setScalar(0.62);
        P.position.set(0, 0.7, 0.265).applyMatrix4(V.hero.rider.matrixWorld);
        P.rotation.set(0, V.hero.root.rotation.y, this.lean * 0.78);
      }
    }
  };
})();
