// VEHICLE: raycast-suspension truck physics with sand, wet sand and water surfaces, plus the AI driver.
import * as THREE from 'three';
import { WHEEL_R } from './trucks.js';

const G = 11.0;            // a touch heavier than real gravity so jumps feel weighty
const L_FREE = 0.36;       // suspension free length (m)
export const REST_EXT = 0.2;
const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion();
const _f = new THREE.Vector3(), _l = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3();
const _fg = new THREE.Vector3(), _lg = new THREE.Vector3(), _a = new THREE.Vector3();
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export const SURFACES = {
  packed: { label: 'Packed sand', grip: 1.0, top: 1.0, rr: 0.25, dust: 1.0 },
  soft: { label: 'Soft sand', grip: 0.86, top: 0.0, rr: 0.9, dust: 1.6 },
  wet: { label: 'Wet sand', grip: 1.06, top: 1.0, rr: 0.2, dust: 0.25 },
  water: { label: 'Shallow water', grip: 0.82, top: 0.0, rr: 1.4, dust: 0.0 },
};

export class Vehicle {
  constructor(spec, model, world, isPlayer) {
    this.spec = spec; this.model = model; this.world = world; this.isPlayer = isPlayer;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.roll = 0; this.yawRate = 0; this.pitchRate = 0; this.rollRate = 0;
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0 };
    this.steerAngle = 0; this.boost = 0.5; this.boosting = false;
    this.wheelState = model.wheels.map(w => ({ c: 0, ext: L_FREE - 0.16, contact: false, spin: 0, gx: 0, gy: 0, gz: 0 }));
    this.grounded = 0; this.airTime = 0; this.lastLand = 0; this.slip = 0; this.speed = 0; this.vf = 0;
    this.surface = SURFACES.packed; this.surfaceKey = 'packed'; this.depth = 0;
    this.rpm = 0.3; this.gear = 1; this.upsideT = 0; this.stuckT = 0; this.deepT = 0;
    this.idx = 0; this.raceDist = 0; this.prevS = 0; this.lap = 0; this.finished = false; this.finishTime = 0;
    this.lapStart = 0; this.bestLap = Infinity; this.lastLap = 0; this.wrongT = 0;
    this.ai = null; this.events = [];
    model.body.position.y = -(WHEEL_R + REST_EXT);
  }

  place(i, lateral = 0, back = 0) {
    const T = this.world.track, N = T.N;
    const k = ((i - Math.round(back)) % N + N) % N;
    const nx = -T.tz[k], nz = T.tx[k];
    const x = T.x[k] + nx * lateral, z = T.z[k] + nz * lateral;
    this.pos.set(x, this.world.ground.height(x, z) + WHEEL_R + REST_EXT + 0.05, z);
    this.vel.set(0, 0, 0); this.yaw = Math.atan2(T.tx[k], T.tz[k]);
    this.pitch = this.roll = this.yawRate = this.pitchRate = this.rollRate = 0;
    this.idx = k; this.prevS = k;
    for (const w of this.wheelState) { w.c = 0.16; w.contact = true; }
  }

  axes() {
    _e.set(this.pitch, this.yaw, this.roll); _q.setFromEuler(_e);
    _f.set(0, 0, 1).applyQuaternion(_q); _l.set(1, 0, 0).applyQuaternion(_q); _u.set(0, 1, 0).applyQuaternion(_q);
  }

  step(dt, now) {
    const { ground } = this.world, S = this.spec.stats, inp = this.input;
    this.axes();
    const ws = this.model.wheels;
    let fy = 0, tP = 0, tR = 0, contacts = 0;
    const K = 19 * S.susp, D = 2.4;
    for (let i = 0; i < 4; i++) {
      const w = ws[i], st = this.wheelState[i];
      const ax = this.pos.x + _l.x * w.x + _f.x * w.z, ay = this.pos.y + _l.y * w.x + _f.y * w.z, az = this.pos.z + _l.z * w.x + _f.z * w.z;
      const hg = ground.height(ax, az);
      st.gx = ax; st.gz = az; st.gy = hg;
      const need = (ay - hg) / Math.max(_u.y, 0.35) - WHEEL_R;
      let c = L_FREE - need;
      if (c > 0) {
        const cv = clamp((c - st.c) / dt, -12, 12);
        let F = K * c + D * cv;
        if (c > L_FREE * 0.85) F += (c - L_FREE * 0.85) * K * 8;
        F = Math.max(0, F);
        fy += F; tP += -F * w.z; tR += F * w.x; contacts++;
        st.contact = true; st.ext = Math.max(-0.05, L_FREE - c);
      } else { st.contact = false; st.ext = Math.min(L_FREE, st.ext + dt * 2.5); c = 0; }
      st.c = c;
    }
    const gfrac = contacts / 4;
    // suspension force along the chassis up axis
    this.vel.addScaledVector(_u, fy * dt);
    this.vel.y -= G * dt;

    // surface under the truck
    const hc = ground.height(this.pos.x, this.pos.z);
    this.depth = Math.max(0, (this.world.swash ? this.world.swash(this.pos.x, now) : 0) - hc);
    const tw = ground.trackWeight(this.pos.x, this.pos.z);
    let key = 'soft';
    if (this.depth > 0.06) key = 'water'; else if (hc < 0.6) key = 'wet'; else if (tw > 0.5) key = 'packed';
    this.surfaceKey = key; const sf = SURFACES[key]; this.surface = sf;

    // boost meter
    const wantBoost = inp.boost > 0.5 && this.boost > 0.02 && inp.throttle > 0.1;
    this.boosting = wantBoost;
    if (wantBoost) this.boost = Math.max(0, this.boost - dt * 0.28);
    else this.boost = Math.min(1, this.boost + dt * (0.05 + (this.slip > 4 ? 0.22 : 0) + (contacts === 0 ? 0.3 : 0)));

    if (contacts > 0) {
      // ground normal from height gradient
      const e = 1.0;
      const hx = ground.height(this.pos.x + e, this.pos.z) - ground.height(this.pos.x - e, this.pos.z);
      const hz = ground.height(this.pos.x, this.pos.z + e) - ground.height(this.pos.x, this.pos.z - e);
      _n.set(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
      _fg.copy(_f).addScaledVector(_n, -_f.dot(_n)).normalize();
      _lg.crossVectors(_n, _fg).normalize(); // points to the truck's left
      let vf = this.vel.dot(_fg), vl = this.vel.dot(_lg);
      // engine and brakes
      let top = S.top * (sf.top ? 1 : (key === 'soft' ? S.soft : clamp(1 - this.depth * 1.1, 0.25, 0.85)));
      let acc = S.accel * 0.64;
      if (wantBoost) { top += 9; acc += 6.5; }
      let drive = 0;
      if (inp.throttle > 0 && vf > -1) drive = inp.throttle * acc * clamp(1 - Math.pow(Math.max(vf, 0) / top, 2.4), -0.6, 1);
      if (inp.throttle > 0 && vf < -1) drive += inp.throttle * 14;
      if (inp.brake > 0) {
        if (vf > 0.8) drive -= inp.brake * 15;
        else drive -= inp.brake * 7 * clamp(1 - Math.max(-vf, 0) / 11, 0, 1); // reverse
      }
      if (inp.handbrake > 0) drive -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, 3) * inp.handbrake;
      // rolling resistance and air drag
      const rr = sf.rr + 0.00042 * vf * vf + (this.depth > 0 ? this.depth * 3.5 : 0);
      drive -= Math.sign(vf) * Math.min(Math.abs(vf) / dt * 0.5, rr);
      vf += drive * dt * gfrac;
      // lateral grip, saturating into a slide
      const mu = 1.25 * S.grip * sf.grip * (inp.handbrake > 0 ? 0.42 : 1);
      const maxLat = mu * G * gfrac * dt;
      const want = -vl * Math.min(1, 14 * dt);
      const dl = clamp(want, -maxLat, maxLat);
      vl += dl;
      this.slip = Math.abs(vl);
      this.vel.addScaledVector(_fg, vf - this.vel.dot(_fg)).addScaledVector(_lg, vl - this.vel.dot(_lg));
      // steering
      const maxSteer = 0.62 * S.steer / (1 + Math.abs(vf) / 12);
      const target = inp.steer * maxSteer;
      this.steerAngle += clamp(target - this.steerAngle, -dt * 3.2, dt * 3.2);
      let yawT = -vf * Math.tan(this.steerAngle) / this.model.wheelbase;
      // the tyres can only turn the truck as fast as their grip allows
      const yawCap = (mu * G / Math.max(Math.abs(vf), 3)) * (inp.handbrake > 0 ? 2.3 : 1.12);
      if (inp.handbrake > 0) yawT *= 1.55;
      yawT = clamp(yawT, -yawCap, yawCap);
      const sliding = Math.abs(want) > maxLat * 0.98;
      const resp = sliding ? 3.2 : 9;
      this.yawRate += (yawT - this.yawRate) * Math.min(1, resp * dt * gfrac);
      this.vf = vf;
      // weight transfer
      this.pitchRate += -drive * 0.03 * dt;
      this.rollRate += this.yawRate * vf * 0.03 * dt;
    } else {
      this.yawRate *= Math.exp(-0.6 * dt);
      this.steerAngle += clamp(inp.steer * 0.3 - this.steerAngle, -dt * 3, dt * 3);
      // light air control: throttle lifts the nose, brake drops it
      const vh = Math.hypot(this.vel.x, this.vel.z);
      const flightPitch = -Math.atan2(this.vel.y, Math.max(vh, 4)) * 0.8;
      this.pitchRate += (flightPitch - this.pitch) * 2.2 * dt;
      this.rollRate += -this.roll * 1.8 * dt;
      if (this.isPlayer && !this.ai?.drive) this.pitchRate += (inp.brake - inp.throttle * 0.6) * 0.9 * dt;
      this.slip *= 0.95;
    }

    // body pitch and roll from the wheel forces
    this.pitchRate += (tP / 2.0) * dt; this.rollRate += (tR / 0.75) * dt;
    const angDamp = contacts ? 5.5 : 0.8;
    this.pitchRate *= Math.exp(-angDamp * dt); this.rollRate *= Math.exp(-angDamp * dt);

    this.pos.addScaledVector(this.vel, dt);
    this.yaw += this.yawRate * dt; this.pitch += this.pitchRate * dt; this.roll += this.rollRate * dt;
    this.pitch = clamp(this.pitch, -1.4, 1.4);

    // bump stops: never let a wheel or the belly sink into the sand
    this.axes();
    let deficit = 0;
    for (let i = 0; i < 4; i++) {
      const w = ws[i];
      const ax = this.pos.x + _l.x * w.x + _f.x * w.z, ay = this.pos.y + _l.y * w.x + _f.y * w.z, az = this.pos.z + _l.z * w.x + _f.z * w.z;
      const hg = ground.height(ax, az);
      const low = ay - (WHEEL_R - 0.06) - hg;
      if (low < 0) deficit = Math.max(deficit, -low);
    }
    const bellyY = this.pos.y - _u.y * 0.05, hb = ground.height(this.pos.x, this.pos.z);
    if (bellyY - hb < 0.12) deficit = Math.max(deficit, 0.12 - (bellyY - hb));
    if (deficit > 0) {
      this.pos.y += deficit;
      const vy = Math.min(deficit / dt, 16);
      if (this.vel.y < vy) this.vel.y = vy * 0.85 + this.vel.y * 0.15;
    }

    // landing events
    if (contacts > 0 && this.grounded === 0 && this.airTime > 0.35) this.events.push({ type: 'land', power: Math.min(1, this.airTime / 1.5), t: now });
    if (contacts === 0) this.airTime += dt; else this.airTime = 0;
    this.grounded = contacts;
    this.speed = Math.hypot(this.vel.x, this.vel.z);

    // gears and revs for the sound and the gauge
    const sp = Math.max(0, this.vf), cuts = [0, 9, 17, 25, 33, 41, 99];
    let g = 1; while (g < 6 && sp > cuts[g]) g++;
    const lo = cuts[g - 1], hi = cuts[g];
    const rTarget = contacts ? clamp(0.32 + 0.68 * (sp - lo) / (hi - lo), 0.25, 1) * (inp.throttle > 0 ? 1 : 0.85) : (inp.throttle > 0 ? 1 : 0.4);
    this.rpm += (rTarget - this.rpm) * Math.min(1, dt * 8);
    if (g !== this.gear) { this.gear = g; this.events.push({ type: 'shift', t: now }); }

    // wheel spin from ground speed
    for (const st of this.wheelState) st.spin += (contacts ? this.vf : (inp.throttle * 30)) / WHEEL_R * dt;

    // recovery: upside down, deep water, or wedged
    if (_u.y < 0.25) this.upsideT += dt; else this.upsideT = 0;
    if (this.depth > 0.95) this.deepT += dt; else this.deepT = 0;
    if (this.upsideT > 2.2 || this.deepT > 1.3) { this.events.push({ type: 'reset', reason: this.deepT > 1.3 ? 'water' : 'flip' }); this.resetToTrack(); }
  }

  resetToTrack() {
    this.place(this.idx, 0, 0); this.upsideT = 0; this.deepT = 0;
  }

  sync() {
    const m = this.model;
    m.root.position.copy(this.pos);
    m.root.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    for (let i = 0; i < 4; i++) {
      const w = m.wheels[i], st = this.wheelState[i];
      w.pivot.position.y = -st.ext;
      w.pivot.rotation.y = w.front ? this.steerAngle * 0.95 : 0;
      w.spin.rotation.x = st.spin;
    }
    m.flagU.uSpd.value = this.speed;
    m.steeringWheel.rotation.z = -this.steerAngle * 5;
  }
}

// ---------- track progress ----------
export function updateProgress(v, track, dt) {
  const N = track.N;
  let best = 1e9, bi = v.idx;
  for (let k = -25; k <= 70; k++) {
    const i = (v.idx + k + N) % N;
    const d = (track.x[i] - v.pos.x) ** 2 + (track.z[i] - v.pos.z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  if (best > 45 * 45) {
    for (let i = 0; i < N; i += 3) { const d = (track.x[i] - v.pos.x) ** 2 + (track.z[i] - v.pos.z) ** 2; if (d < best) { best = d; bi = i; } }
  }
  let delta = bi - v.idx;
  if (delta > N / 2) delta -= N; if (delta < -N / 2) delta += N;
  const maxD = v.speed * dt * 1.6 + 3;
  delta = clamp(delta, -maxD, maxD);
  v.raceDist += delta; v.idx = bi; v.offTrack = Math.sqrt(best);
  // wrong-way check
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  const dot = fx * track.tx[bi] + fz * track.tz[bi];
  if (dot < -0.4 && v.speed > 5) v.wrongT += dt; else v.wrongT = Math.max(0, v.wrongT - dt * 2);
}

// ---------- AI driver ----------
export function makeAI(rnd, skill) {
  return { skill, lane: (rnd() - 0.5) * 5, laneT: 0, boostT: rnd() * 5, stuck: 0, rev: 0, rnd };
}

export function aiDrive(v, track, cars, dt, player, active) {
  const ai = v.ai, N = track.N, inp = v.input;
  if (!active) { inp.throttle = 0; inp.brake = 1; inp.steer = 0; inp.boost = 0; return; }
  const sp = v.speed;
  ai.laneT -= dt;
  if (ai.laneT < 0) { ai.laneT = 3 + ai.rnd() * 4; ai.lane = clamp(ai.lane + (ai.rnd() - 0.5) * 4, -4.5, 4.5); }
  // avoid the car ahead
  let laneAdj = 0;
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  for (const o of cars) {
    if (o === v) continue;
    const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z;
    const ahead = dx * fx + dz * fz, side = dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw);
    if (ahead > 0 && ahead < 16 && Math.abs(side) < 3.2) laneAdj += side > 0 ? 2.5 : -2.5;
  }
  const look = 9 + sp * 0.55;
  const ti = (v.idx + Math.round(look)) % N;
  const half = track.half[ti] - 2.5;
  const lane = clamp(ai.lane + laneAdj, -half, half);
  const tx = track.x[ti] - track.tz[ti] * lane, tz = track.z[ti] + track.tx[ti] * lane;
  const dx = tx - v.pos.x, dz = tz - v.pos.z;
  const fwd = dx * fx + dz * fz, left = dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw);
  const ang = Math.atan2(left, fwd);
  inp.steer = clamp(-ang * 2.4, -1, 1);
  // speed plan from the curvature ahead
  let maxK = 0; const range = Math.round(sp * 1.7 + 25);
  for (let k = 5; k < range; k += 3) maxK = Math.max(maxK, Math.abs(track.curv[(v.idx + k) % N]));
  let rubber = 1;
  if (player) { const gap = v.raceDist - player.raceDist; rubber = clamp(1 - gap / 1600, 0.93, 1.06); }
  const skill = ai.skill * rubber;
  const vT = Math.min(v.spec.stats.top * 1.05 * skill, Math.sqrt(12.5 * skill / Math.max(maxK, 1e-4)));
  inp.throttle = sp < vT ? 1 : (sp < vT + 2 ? 0.3 : 0);
  inp.brake = sp > vT + 3.5 ? 1 : 0;
  inp.handbrake = 0;
  ai.boostT -= dt;
  inp.boost = (maxK < 0.005 && v.boost > 0.45 && ai.boostT < 0) ? 1 : 0;
  if (inp.boost && v.boost < 0.1) ai.boostT = 4 + ai.rnd() * 6;
  // un-stick: reverse briefly, then reset
  if (sp < 1.5 && v.grounded) ai.stuck += dt; else ai.stuck = Math.max(0, ai.stuck - dt);
  if (ai.stuck > 2.0) { ai.rev = 1.0; ai.stuck = 0; ai.fails = (ai.fails || 0) + 1; }
  if (ai.rev > 0) { ai.rev -= dt; inp.throttle = 0; inp.brake = 1; inp.steer = -inp.steer; }
  if ((ai.fails || 0) > 2 || v.offTrack > 40) { v.resetToTrack(); ai.fails = 0; }
}

// ---------- collisions ----------
export function collideCars(cars) {
  const R = 1.15;
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
    const A = cars[a], B = cars[b];
    if ((A.pos.x - B.pos.x) ** 2 + (A.pos.z - B.pos.z) ** 2 > 49) continue;
    for (const oa of [1.25, -1.25]) for (const ob of [1.25, -1.25]) {
      const ax = A.pos.x + Math.sin(A.yaw) * oa, az = A.pos.z + Math.cos(A.yaw) * oa;
      const bx = B.pos.x + Math.sin(B.yaw) * ob, bz = B.pos.z + Math.cos(B.yaw) * ob;
      let dx = bx - ax, dz = bz - az; const d = Math.hypot(dx, dz);
      if (d < R * 2 && d > 1e-4 && Math.abs(A.pos.y - B.pos.y) < 1.6) {
        dx /= d; dz /= d; const pen = (R * 2 - d) * 0.5;
        A.pos.x -= dx * pen; A.pos.z -= dz * pen; B.pos.x += dx * pen; B.pos.z += dz * pen;
        const rv = (B.vel.x - A.vel.x) * dx + (B.vel.z - A.vel.z) * dz;
        if (rv < 0) {
          const j = -rv * 0.6;
          A.vel.x -= dx * j; A.vel.z -= dz * j; B.vel.x += dx * j; B.vel.z += dz * j;
          A.yawRate += oa * 0.08 * j * 0.2; B.yawRate -= ob * 0.08 * j * 0.2;
          if (j > 2) { A.events.push({ type: 'hit', power: Math.min(1, j / 10) }); B.events.push({ type: 'hit', power: Math.min(1, j / 10) }); }
        }
      }
    }
  }
}

export function makeColliderGrid(colliders) {
  const C = 16, map = new Map();
  for (const c of colliders) { const k = Math.floor(c.x / C) + ',' + Math.floor(c.z / C); let a = map.get(k); if (!a) map.set(k, a = []); a.push(c); }
  return { C, map };
}
export function collideStatic(v, grid) {
  const { C, map } = grid, R = 1.1;
  for (const o of [1.3, -1.3, 0]) {
    const px = v.pos.x + Math.sin(v.yaw) * o, pz = v.pos.z + Math.cos(v.yaw) * o;
    const cx = Math.floor(px / C), cz = Math.floor(pz / C);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = map.get((cx + i) + ',' + (cz + j)); if (!a) continue;
      for (const c of a) {
        let dx = px - c.x, dz = pz - c.z; const d = Math.hypot(dx, dz), min = R + c.r;
        if (d < min && d > 1e-4) {
          dx /= d; dz /= d;
          if (c.soft) { v.vel.multiplyScalar(0.985); continue; }
          v.pos.x += dx * (min - d); v.pos.z += dz * (min - d);
          const vn = v.vel.x * dx + v.vel.z * dz;
          if (vn < 0) { v.vel.x -= dx * vn * 1.3; v.vel.z -= dz * vn * 1.3; if (-vn > 3) { v.vel.multiplyScalar(0.85); v.events.push({ type: 'hit', power: Math.min(1, -vn / 15) }); } else v.vel.multiplyScalar(0.995); }
        }
      }
    }
  }
  const B = 715;
  for (const ax of ['x', 'z']) if (Math.abs(v.pos[ax]) > B) { v.pos[ax] = Math.sign(v.pos[ax]) * B; v.vel[ax] *= -0.3; }
}
