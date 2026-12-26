/* Ride model: hero scooter with counter-steer, lean and suspension; same-direction traffic; puddle impulses; smoke. */
(function () {
  'use strict';
  const DC = self.DC;
  DC.random = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  DC.Sim = class {
    constructor(view) {
      this.view = view;
      this.reset();
    }

    reset() {
      const rnd = (this.rnd = DC.random(7));
      Object.assign(this, {
        t: 0,
        x: 1.75,
        z: -4,
        vx: 0,
        speed: 13.5,
        dist: 0,
        lean: 0,
        steer: 0,
        bounce: 0,
        vb: 0,
        pitch: 0,
        spin: 0,
        input: 0,
        throttle: 0,
        touched: -99,
        target: 1.75,
        imp: 0,
        lastImp: [-9, -9],
        prevSpeed: 13.5,
      });
      const slots = [
        [-1.75, 16],
        [5.25, 27],
        [1.75, 48],
        [-5.25, 40],
        [5.25, 74],
        [-1.75, 90],
      ];
      this.view.traffic.forEach((v, i) => {
        v.x = slots[i % 6][0];
        v.z = this.z - slots[i % 6][1];
        v.speed = v.type === 'bus' ? 7.5 : 8.5 + rnd() * 2;
        v.phase = rnd() * 6;
      });
      this.puffs = Array.from({ length: this.view.maxPuffs }, () => ({ life: 0, max: 1 }));
      this.next = 0;
      this.emit = {};
      this.view.U.uImp.value.forEach((v) => v.set(0, 0, -99, 0));
    }

    puddle(x, z) {
      const { data, w, h } = this.view.assets.T.roadmap.userData;
      const u = Math.floor(clamp(x / 15 + 0.5, 0, 0.999) * w);
      const v = Math.floor(((((-z / 100) % 1) + 1) % 1) * h);
      return data[(v * w + u) * 4] / 255;
    }

    step(dt) {
      this.t += dt;
      const V = this.view;
      const auto = this.t - this.touched > 4;
      // ---- hero
      if (auto) {
        // weave to the freest lane when something slow is ahead
        const block = (lx) => V.traffic.some((v) => Math.abs(v.x - lx) < 2 && this.z - v.z > -4 - v.back && this.z - v.z < 26);
        if (block(this.target)) {
          const free = DC.LANES.filter((l) => !block(l) && Math.abs(l - this.x) < 4.5);
          if (free.length) this.target = free.sort((a, b) => Math.abs(a - this.x) - Math.abs(b - this.x))[0];
        }
        this.input = clamp((this.target - this.x) * 0.55 - this.vx * 0.32, -1, 1);
      }
      const want = 13.5 + this.throttle * 6;
      this.speed += clamp(want - this.speed, -9, 4.5) * dt * 0.9;
      const lat = this.input * (4.2 + this.speed * 0.08);
      const ax = (lat - this.vx) * 3.4;
      this.vx += ax * dt;
      this.x += this.vx * dt;
      if (Math.abs(this.x) > 6.7) {
        this.x = Math.sign(this.x) * 6.7;
        this.vx = 0;
      }
      this.z -= this.speed * dt;
      this.dist += this.speed * dt;
      // lean balances the lateral acceleration; the bar first turns the other way (counter-steer)
      const leanTo = clamp(-(ax * 0.55 + this.vx * 0.32) / 9.8, -0.55, 0.55) * 1.35;
      const dl = (leanTo - this.lean) * 6;
      this.lean += dl * dt;
      this.steer += (clamp(-this.vx * 0.045 - dl * 0.05, -0.35, 0.35) - this.steer) * Math.min(1, dt * 10);
      this.spin -= (this.speed / 0.235) * dt;
      // suspension: spring-damper kicked by road noise and wet patches
      const rough = Math.sin(this.dist * 2.3) * Math.sin(this.dist * 0.71) + 0.6 * Math.sin(this.dist * 5.9);
      this.vb += (-this.bounce * 260 - this.vb * 17 + rough * 1.5) * dt;
      this.bounce += this.vb * dt;
      const acc = (this.speed - this.prevSpeed) / dt;
      this.prevSpeed = this.speed;
      this.pitch += (clamp(acc * 0.008, -0.05, 0.04) + this.vb * 0.05 - this.pitch) * Math.min(1, dt * 8);

      // ---- traffic, all in the rider's direction
      for (const v of V.traffic) {
        let s = v.speed;
        for (const o of V.traffic) if (o !== v && Math.abs(o.x - v.x) < 2 && v.z > o.z && v.z - o.z < o.back + v.front + 5) s = Math.min(s, o.speed - 0.4);
        v.now = (v.now || s) + (s - (v.now || s)) * Math.min(1, dt * 2);
        v.z -= v.now * dt;
        if (v.z > this.z + 22) {
          let far = this.z - 95;
          for (const o of V.traffic) if (o !== v) far = Math.min(far, o.z - 22);
          v.z = Math.max(far, this.z - 170);
          v.x = DC.LANES[Math.floor(this.rnd() * 4)];
          if (v.type === 'bus') v.x = this.rnd() < 0.5 ? -5 : 5;
        }
        // never ride through a vehicle: fall in behind it
        const gap = this.z - v.z;
        if (Math.abs(v.x - this.x) < v.half + 0.36 && gap > 0 && gap < v.back + 1.3) {
          this.speed = Math.min(this.speed, v.now);
          this.z = v.z + v.back + 1.3;
        } else if (Math.abs(v.x - this.x) < v.half + 0.36 && gap <= 0 && gap > -v.front - 1) {
          this.x = v.x + Math.sign(this.x - v.x || 1) * (v.half + 0.36);
          this.vx = 0;
        }
      }

      this.wrap(V.traffic);
      this.splash();
      this.smoke(dt);
    }

    /* the block repeats every 100 m, so everything steps back together and floats stay small */
    wrap(things) {
      if (this.z > -DC.BLOCK) return;
      this.z += DC.BLOCK;
      things.forEach((v) => (v.z += DC.BLOCK));
      this.puffs.forEach((p) => p.life > 0 && (p.z += DC.BLOCK));
      this.view.U.uImp.value.forEach((v) => (v.y += DC.BLOCK));
      this.wrapped = true;
    }

    splash() {
      const V = this.view;
      // ---- technique 7: wheels write impulses into the ring buffer when they cross water
      const wet = V.pal.wet > 0.9 ? 0.2 : 0.42;
      [-0.64, 0.62].forEach((o, i) => {
        if (this.t - this.lastImp[i] < 0.13 || this.puddle(this.x, this.z + o) < wet) return;
        this.lastImp[i] = this.t;
        V.U.uImp.value[this.imp++ % 8].set(this.x, this.z + o, this.t, 0.5 + this.speed * 0.02);
        for (let k = 0; k < 2; k++)
          this.puff(this.x + (k ? 0.14 : -0.14), 0.1, this.z + o, (k ? 1 : -1) * 1.1, 1.5, -this.speed * 0.25, 0.1, 0.5, 0.32, 0.5, 2.3);
      });
    }

    puff(x, y, z, vx, vy, vz, size, grow, alpha, max, shade) {
      const p = this.puffs[this.next++ % this.view.q.smoke];
      Object.assign(p, { x, y, z, vx, vy, vz, size, grow, alpha, max, life: max, rot: this.rnd() * 6.28, dr: this.rnd() - 0.5, shade });
    }

    source(id, rate, dt, fn) {
      this.emit[id] = (this.emit[id] || 0) + rate * dt;
      while (this.emit[id] > 1) {
        this.emit[id] -= 1;
        fn();
      }
    }

    smoke(dt) {
      const r = this.rnd;
      const cold = this.view.pal.night;
      this.source('hero', 7, dt, () => this.puff(this.x + 0.2, 0.3, this.z + 0.98, 0.15, 0.25, -this.speed * 0.55, 0.05, 0.5, 0.17, 0.8, 0.9));
      this.view.traffic.forEach((v, i) => {
        if (v.off || v.type === 'taxi' || v.z > this.z + 8 || v.z < this.z - 55) return;
        const big = v.type === 'bus';
        this.source('t' + i, big ? 7 : 5, dt, () =>
          this.puff(
            v.x + (big ? 0.8 : -0.2),
            0.42,
            v.z + v.back,
            (r() - 0.5) * 0.4,
            0.45,
            -v.now * 0.6,
            big ? 0.22 : 0.12,
            big ? 0.85 : 0.6,
            big ? 0.42 : 0.3,
            1.7,
            big ? 0.42 : 0.7,
          ),
        );
      });
      // chai stalls: steam in both palettes, heavier on a cold wet night
      [
        [8.9, 1.35, -29.2 + 0.35],
        [-8.95, 1.35, -48 - 0.35],
      ].forEach(([x, y, z0], i) => {
        for (const k of [0, -1]) {
          if (this.view.slots[k] !== 'street') continue;
          const z = z0 + k * 100;
          if (z > this.z + 6 || z < this.z - 45) continue;
          this.source('c' + i + k, cold ? 9 : 6, dt, () =>
            this.puff(x + (r() - 0.5) * 0.2, y, z + (r() - 0.5) * 0.2, 0.18, 0.75, 0.1, 0.13, 0.5, cold ? 0.36 : 0.24, 2.0, 1.7),
          );
        }
      });
      const P = this.view.puffPos.array;
      const D = this.view.puffData.array;
      const cz = this.view.camera.position.z;
      const live = this.puffs;
      for (const p of live) {
        if (p.life <= 0) continue;
        p.life -= dt;
        const drag = Math.exp(-2.2 * dt);
        p.vx = p.vx * drag + 0.25 * dt;
        p.vz *= drag;
        p.vy = p.vy * Math.exp(-0.7 * dt) + 0.18 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rot += p.dr * dt;
        p.size += p.grow * dt;
      }
      const order = live.filter((p) => p.life > 0).sort((a, b) => a.z - b.z || 0);
      for (let i = 0; i < this.view.maxPuffs; i++) {
        const p = order[i];
        if (!p || p.z > cz) {
          D[i * 4] = P[i * 4 + 3] = 0;
          continue;
        }
        const a = p.life / p.max;
        P.set([p.x, p.y, p.z, p.size], i * 4);
        D.set([p.alpha * Math.min(1, (1 - a) * 8) * a * a, p.rot, p.shade, 0], i * 4);
      }
      this.view.puffPos.needsUpdate = this.view.puffData.needsUpdate = true;
    }

    /* copy the state into the scene graph */
    pose() {
      const V = this.view;
      const H = V.hero;
      const P = H.pivots;
      V.U.uTime.value = this.t;
      H.root.position.set(this.x, 0, this.z);
      H.root.rotation.y = this.yaw == null ? -this.vx * 0.045 : this.yaw;
      H.lean.rotation.z = this.lean;
      H.body.position.y = this.bounce - 0.012;
      H.body.rotation.x = this.pitch;
      H.rider.rotation.z = -this.lean * 0.22;
      H.rider.rotation.x = -this.pitch * 0.8;
      H.steer.position.y = P.steer.y;
      H.steer.rotation.y = this.steer;
      H.wheelF.rotation.x = this.spin;
      H.wheelR.rotation.x = this.spin;
      H.blob.position.set(this.x, 0.012, this.z);
      for (const v of V.traffic) {
        v.g.position.set(v.x + 0.08 * Math.sin(this.t * 0.4 + v.phase), 0.008 * Math.sin(this.t * 13 + v.phase), v.z);
        v.g.rotation.y = 0.012 * Math.cos(this.t * 0.4 + v.phase);
        v.blob.position.set(v.x, 0.01, v.z + (v.back - v.front) / 2);
        // 1/48 s shutter, relative to the moving camera
        v.vel.value.set(0, 0, clamp((v.now - this.speed) * -0.021, -0.5, 0.5));
      }
      const rpm = clamp((this.speed - 4) / 6, 0, 1);
      V.spin.value = rpm;
      H.root.updateMatrixWorld(true);
      H.discs.forEach((d) => {
        d.wheel.updateMatrixWorld(true);
        d.m.position.setFromMatrixPosition(d.wheel.matrixWorld);
        d.m.rotation.set(0, H.root.rotation.y + (d.wheel === H.wheelF ? this.steer : 0), this.lean, 'YXZ');
      });
      V.U.uHead.value.set(this.x, 0.98, this.z - 0.55, V.pal.night ? 1.5 : 0);
      V.U.uCamVel.value.set(0, 0, -this.speed);
    }
  };
})();
