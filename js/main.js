/* SAFINA DUNE RALLY — brief
   Subject: four original rally trucks (two pickups, two SUVs, ~5 m long, 1.96 m wide, 0.44 m wheels) modelled from the user's photos.
   Environment: a 2.8 km closed course: beach straight through the wash zone, wet sand, then inland through
   transverse dunes with three jumps, back down to the sea. Seeded procedural heightfield, sea with foam bands, crowd, flags, barriers, camels.
   Effects: dust from rear wheels (scaled by speed, slip and surface), sea spray, tyre tracks, landing bursts, dust build-up on paint.
   Rendering: ACES in a post pass, cascaded sun shadows, baked dune self-shadowing, sky reflections, fog, heat haze.
   PC high adds: parallax sand ripples, live cube-map reflections on the player's truck, a GPU ripple simulation in the
   shallows, soft lit dust drawn against scene depth, god rays and per-object motion blur.
   Sound: synthesised engine, sand hiss, wind, water, hits, optional groove.
   Controls: keyboard, gamepad, touch (steer pad + pedals). Cameras: chase, far chase, hood, cockpit.
   Device target: desktop browser at High, mid-range Android at Phone quality. */
import * as THREE from 'three';
import { loadTruckGLBs } from './truckglb.js';
import { selectTech, postExt } from './tech/index.js';
import { PROFILE } from './profiles.js';
import './tech/all.js';
import {
  buildTrack, buildHeightfield, makeGround, setErosion, makeTerrainMaterial, buildTerrainMesh, buildOuterTerrain, bakeShadow, naturalHeight,
  makeSky, makeSea, makeSkyUniforms, SUN_PRESETS, sunVector, buildProps, mulberry32, SKY_GLSL,
} from './world.js';
import { TRUCKS, buildTruck, drawGauge, WHEEL_R } from './trucks.js';
import { Vehicle, updateProgress, makeAI, aiDrive, collideCars, collideStatic, makeColliderGrid } from './vehicle.js';
import { Particles, TyreTracks } from './fx.js';
import { AudioSys } from './audio.js';
import { Input } from './input.js';
import { makeSandTexture, makeWaterTexture, makeHeightTexture, bakeCurvature } from './textures.js';
import { swashLevel, TERRAIN } from './world.js';
import { CSM } from '../lib/CSM.js';
import { Post } from './post.js';
import { Ripples } from './ripples.js';
import { buildFlora } from './flora.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');

// ---------- settings (remembered on this device) ----------
const store = { get(k, d) { try { const v = localStorage.getItem('safina.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('safina.' + k, JSON.stringify(v)); } catch { } } };
const S = { truck: store.get('truck', 0), laps: store.get('laps', 3), tod: store.get('tod', 'midday'), q: store.get('q', 'auto'), diff: store.get('diff', 'normal'), gas: store.get('gas', 'hold'), sound: store.get('sound', true), music: store.get('music', true) };
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ ...S }));

function pickTier(q) {
  if (PROFILE) return { high: PROFILE.high, profile: PROFILE.key };
  if (q === 'low') return { high: false };
  if (q === 'high') return { high: true };
  return { high: !isTouch && (navigator.hardwareConcurrency || 4) >= 6 };
}
let tier = pickTier(S.q);

// ---------- renderer, scene ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
function applyTier() {
  renderer.setPixelRatio(PROFILE ? PROFILE.scale : Math.min(devicePixelRatio, tier.high ? (tier.reduced ? 1.25 : 2) : 1));
  resize();
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 4500);
const shared = { uTime: { value: 0 }, uDust: { value: 0 } };
let sun = null, csm = null, post = null, ripples = null, cubeRT = null, cubeCam = null, lastFov = 0, frameNo = 0;

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  if (post) post.setSize(w, h, renderer.getPixelRatio());
  if (csm) csm.updateFrustums();
  if (fx) fx.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}
addEventListener('resize', resize);

const loadBar = $('loadBar').firstElementChild, loadTxt = $('loadTxt');
const tick = (p, t) => new Promise(r => { loadBar.style.width = p + '%'; loadTxt.textContent = t; setTimeout(r, 16); });

// ---------- world state ----------
let track, hf, ground, terrain, outer, terrainMat, sky, sea, skyU, colliders, colGrid, envRT = null, pmrem, envScene;
let fx, treads, audio, input;
const cars = [];
let player = null;
const W = {};
// Phase 3 techniques (js/tech/): chosen once per page load, see js/features.js for the switches
let TECH = [];
const TX = { THREE, renderer, scene, camera, shared, W, store, cars, get tier() { return tier; }, get player() { return player; }, get G() { return G; }, resize: () => resize(), setupCSM: (m) => setupCSM(m) };
const techCall = (fn, ...a) => { for (const m of TECH) if (m[fn]) { try { m[fn](TX, ...a); } catch (e) { console.error('[tech ' + m.id + '] ' + fn, e); } } };

async function build() {
  TECH = selectTech(tier.high); W.tech = TECH.map(m => m.id); W.profile = PROFILE;
  if (PROFILE && !PROFILE.shadows) renderer.shadowMap.enabled = false;
  if (PROFILE && PROFILE.hudBlur === false) document.body.classList.add('noblur');
  techCall('early');
  await Promise.race([Promise.all([document.fonts.load('900 40px "Archivo Black"'), document.fonts.load('700 40px "Noto Naskh Arabic"', 'سفينة')]), new Promise(r => setTimeout(r, 2500))]).catch(() => { });
  await tick(8, 'Laying out the course…');
  track = buildTrack();
  await tick(18, 'Shaping the dunes…');
  // baked erosion is on unless the page is opened with ?erosion=0 or the setting is stored as off
  if (!/[?&]erosion=0/.test(location.search) && store.get('erosion', true)) {
    try { const r = await fetch('assets/terrain/erosion_delta_441.i16'); if (r.ok) { const a = new Int16Array(await r.arrayBuffer()); if (a.length === 441 * 441) { setErosion({ V: 441, D: Float32Array.from(a, v => v / 100) }); W.erosion = true; } } } catch (e) { }
  }
  hf = buildHeightfield(track);
  ground = makeGround(hf);
  W.track = track; W.ground = ground;
  await tick(42, 'Pouring the sea…');
  skyU = makeSkyUniforms(); skyU.uTime = shared.uTime;
  sky = makeSky(skyU); scene.add(sky);
  hf.C = new Float32Array(hf.V * hf.V); bakeCurvature(hf, hf.V, hf.C);
  const tex = { sand: makeSandTexture(256), water: makeWaterTexture(256), height: makeHeightTexture(hf, hf.V) };
  W.swash = swashLevel;
  post = new Post(renderer, scene, camera, tier.high, postExt(TECH)); TX.post = post; TX.tex = tex; TX.hf = hf; TX.track = track; TX.ground = ground;
  if (tier.high) ripples = new Ripples(renderer);
  terrainMat = makeTerrainMaterial(shared, tex, { pom: tier.high });
  terrain = buildTerrainMesh(hf, track, terrainMat, PROFILE ? PROFILE.terrainStride : (tier.high ? 1 : 2)); scene.add(terrain);
  if (tier.high) { W.reflTerrain = buildTerrainMesh(hf, track, terrainMat, 4); W.reflTerrain.layers.set(4); scene.add(W.reflTerrain); }
  outer = buildOuterTerrain(terrainMat); scene.add(outer);
  sea = makeSea(skyU, shared, tex, ripples); scene.add(sea);
  scene.fog = new THREE.FogExp2(0xc8d2dc, 0.00042);
  // cascaded shadows: crisp near the truck, softer over the far dunes
  csm = new CSM({ camera, parent: scene, cascades: tier.high ? 4 : 2, maxFar: tier.high ? 520 : 170, mode: 'practical',
    shadowMapSize: tier.high ? 2048 : 1024, lightDirection: new THREE.Vector3(-0.5, -1, -0.5).normalize(), lightIntensity: 3, lightMargin: 120, lightFar: 900 });
  csm.fade = true;
  for (const l of csm.lights) { l.shadow.bias = -0.0003; l.shadow.normalBias = 0.05; }
  sun = { color: new THREE.Color(), intensity: 3 };
  tex.tierTex = tex;
  W.tex = tex;
  pmrem = new THREE.PMREMGenerator(renderer);
  envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: SKY_GLSL + 'varying vec3 vDir; void main(){ gl_FragColor = vec4(skyColor(normalize(vDir)), 1.0); }',
  }));
  envScene.add(envSky);
  await tick(55, 'Planting flags and barriers…');
  const rnd = mulberry32(4242);
  ({ colliders } = buildProps(scene, track, ground, tier, rnd));
  buildFlora(scene, track, ground, tier, rnd, colliders);
  colGrid = makeColliderGrid(colliders);
  await tick(66, 'Building the trucks…');
  const glbTrucks = (!/[?&]glbtrucks=0/.test(location.search) && store.get('glbTrucks', true)) ? await loadTruckGLBs(TRUCKS, { lite: !tier.high || /[?&]glblite=1/.test(location.search) }) : null;
  W.glbTrucks = !!glbTrucks;
  for (const spec of TRUCKS) {
    const model = buildTruck(spec, { high: tier.high, shared, glb: glbTrucks && glbTrucks[spec.id] });
    model.eyeAnchor = new THREE.Object3D(); model.eyeAnchor.position.set(0.42, 1.48, 0.0); model.body.add(model.eyeAnchor);
    scene.add(model.root);
    cars.push(new Vehicle(spec, model, W, false));
  }
  fx = new Particles(scene, PROFILE ? PROFILE.particles : (tier.high ? 3200 : 1400), { soft: tier.high, depth: post.rt.depthTexture, noise: W.tex.water, uTime: shared.uTime });
  post.registerCars(cars.map(c => c.model.root));
  if (tier.high) {
    cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    cubeCam = new THREE.CubeCamera(1.5, 1500, cubeRT);
    // reflections see a light version of the world: sky, sea, far dunes, a coarse course mesh and the other trucks
    for (const o of [sky, sea, outer]) o.layers.enable(4);
    for (const c of cars) c.model.root.traverse(o => o.layers.enable(4));
    cubeCam.children.forEach(cam => cam.layers.set(4));
  }
  Object.assign(TX, { terrain, terrainMat, outer, sea, sky, skyU, csm, colliders, fx, sun });
  techCall('init');
  // every lit material joins the cascaded shadows
  const seen = new Set();
  scene.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) if (m.isMeshStandardMaterial && !seen.has(m)) { seen.add(m); setupCSM(m); } });
  treads = new TyreTracks(scene, cars.length * 2, tier.high ? 700 : 380, ground);
  await tick(80, 'Setting the sun…');
  applyTime(S.tod);
  audio = new AudioSys(); audio.on = S.sound; audio.musicOn = S.music;
  input = new Input(); input.bindTouch($('touch')); input.autoGas = S.gas === 'auto';
  bindInput();
  applyTier();
  await tick(96, 'Lining up on the beach…');
  setupGrid();
  buildMenu();
  initMinimap();
  $('load').classList.add('hide');
  showMenu();
  last = performance.now();
  requestAnimationFrame(loop);
}

// ---------- time of day ----------
function applyTime(key) {
  const p = SUN_PRESETS[key], dir = sunVector(p);
  skyU.uSunDir.value.copy(dir);
  skyU.uZenith.value.setRGB(...p.zenith); skyU.uHorizon.value.setRGB(...p.horizon);
  skyU.uSunCol.value.setRGB(...p.sun); skyU.uGroundCol.value.setRGB(...p.ground);
  sun.color.setRGB(...p.sun); sun.intensity = p.sunI;
  if (csm) { csm.lightDirection.copy(dir).negate(); for (const l of csm.lights) { l.color.setRGB(...p.sun); l.intensity = p.sunI; } }
  W.haze = key === 'golden' ? 0.55 : 1.0; W.god = key === 'golden' ? 1.0 : 0.3;
  scene.fog.color.setRGB(...p.fog);
  renderer.toneMappingExposure = p.exposure;
  W.sunDir = dir;
  // dune self-shadowing baked per vertex
  bakeShadow(terrain.geometry.attributes.position.array, dir, ground.height, terrain.geometry.attributes.aShade.array);
  terrain.geometry.attributes.aShade.needsUpdate = true;
  if (W.reflTerrain) { bakeShadow(W.reflTerrain.geometry.attributes.position.array, dir, ground.height, W.reflTerrain.geometry.attributes.aShade.array); W.reflTerrain.geometry.attributes.aShade.needsUpdate = true; }
  bakeShadow(outer.geometry.attributes.position.array, dir, (x, z) => naturalHeight(x, z) - 2, outer.geometry.attributes.aShade.array);
  outer.geometry.attributes.aShade.needsUpdate = true;
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(envScene, 0, 0.1, 500);
  scene.environment = envRT.texture; scene.environmentIntensity = p.env;
  if (fx) fx.uniforms.uLight.value.setRGB(...p.sun).multiplyScalar(key === 'golden' ? 0.85 : 1.0);
}

// ---------- grid and race ----------
const START = 10;
const G = { mode: 'menu', t: 0, raceT: 0, count: 0, cam: 0, paused: false, finishOrder: [], shake: 0, msgT: 0, finishT: 0, camYaw: 0, camY: 0, lastHud: 0 };
const NAMES = TRUCKS.map(t => t.name);

function setupGrid() {
  const slots = [[14, -3.6], [14, 3.6], [27, -3.6], [27, 3.6]];
  // player starts from the back of the grid, like a proper chase
  const order = cars.map((c, i) => i).filter(i => i !== S.truck);
  const diff = { easy: [0.84, 0.88, 0.91], normal: [0.92, 0.96, 0.99], hard: [0.98, 1.01, 1.04] }[S.diff];
  const rnd = mulberry32(99 + S.truck);
  player = cars[S.truck];
  cars.forEach(c => { c.isPlayer = c === player; c.model.cockpit.visible = false; });
  if (cubeRT && !W.skipLiveCube) for (const c of cars) for (const m of [c.model.paintMat, c.model.glassMat]) {
    const want = c === player ? cubeRT.texture : null;
    if (m.envMap !== want) { m.envMap = want; m.needsUpdate = true; }
  }
  order.forEach((ci, k) => {
    const c = cars[ci]; c.ai = makeAI(rnd, diff[k]);
    c.place(START, slots[k][1], slots[k][0]);
  });
  player.ai = makeAI(rnd, 0.95);
  player.place(START, slots[3][1], slots[3][0]);
  for (const c of cars) {
    c.raceDist = -((START - c.idx + track.N) % track.N); c.lap = 0; c.finished = false; c.finishTime = 0;
    c.bestLap = Infinity; c.lapStart = 0; c.boost = 0.5; c.wrongT = 0; c.events.length = 0;
    c.sync();
  }
  shared.uDust.value = 0;
  G.finishOrder = [];
  fx?.clear(); treads?.clear();
  G.camYaw = player.yaw; G.camY = player.pos.y + 2.5;
}

function startRace() {
  audio.init(); audio.setOn(S.sound); audio.setMusic(S.music);
  setupGrid();
  G.mode = 'countdown'; G.count = 3.6; G.raceT = 0; G.paused = false;
  $('menu').classList.add('hide'); $('results').classList.add('hide'); $('pause').classList.add('hide');
  $('hud').classList.remove('hide'); if (isTouch) $('touch').classList.remove('hide');
  G.lastBeep = 4;
}
function showMenu() {
  G.mode = 'menu'; G.paused = false;
  $('menu').classList.remove('hide'); $('hud').classList.add('hide'); $('touch').classList.add('hide');
  $('results').classList.add('hide'); $('pause').classList.add('hide');
  setupGrid();
  refreshMenu();
}
function setPause(p) {
  if (G.mode !== 'race' && G.mode !== 'countdown') return;
  G.paused = p; $('pause').classList.toggle('hide', !p);
  $('pSound').textContent = S.sound ? 'Sound on' : 'Sound off'; $('pMusic').textContent = S.music ? 'Music on' : 'Music off';
}

function bindInput() {
  input.on('camera', () => { G.cam = (G.cam + 1) % 4; flash(['Chase view', 'Far chase view', 'Hood view', 'Cockpit view'][G.cam], 1.0, true); });
  input.on('reset', () => { if (G.mode === 'race' && player && !player.finished) { player.resetToTrack(); flash('Back on track', 1.0, true); } });
  input.on('pause', () => { if (G.mode === 'race' || G.mode === 'countdown') setPause(!G.paused); });
  input.on('music', () => { S.music = !S.music; store.set('music', S.music); audio.init(); audio.setMusic(S.music); flash(S.music ? 'Music on' : 'Music off', 1, true); });
  input.on('enter', () => { if (G.mode === 'menu') startRace(); });
  $('goBtn').onclick = startRace;
  $('pResume').onclick = () => setPause(false);
  $('pRestart').onclick = () => startRace();
  $('pMenu').onclick = () => showMenu();
  $('pSound').onclick = () => { S.sound = !S.sound; store.set('sound', S.sound); audio.setOn(S.sound); setPause(true); };
  $('pMusic').onclick = () => { S.music = !S.music; store.set('music', S.music); audio.setMusic(S.music); setPause(true); };
  $('rAgain').onclick = () => startRace();
  $('rMenu').onclick = () => showMenu();
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true); });
}

// ---------- menu ----------
function statBars(st) {
  const rows = [['Top speed', (st.top - 40) / 10], ['Pickup', (st.accel - 11.5) / 3.5], ['Grip', (st.grip - 0.9) / 0.2], ['Soft sand', (st.soft - 0.68) / 0.2]];
  return rows.map(([n, v]) => `<div class="stat"><span>${n}</span><b><i style="width:${Math.round(clamp(0.15 + v * 0.85, 0.08, 1) * 100)}%"></i></b></div>`).join('');
}
function buildMenu() {
  $('cards').innerHTML = TRUCKS.map((t, i) => `<button class="card" data-i="${i}"><div class="top"><span class="chip" style="background:${t.paint}"></span>${t.name}<span class="num">#${t.number}</span></div>${statBars(t.stats)}</button>`).join('');
  $('cards').onclick = e => { const b = e.target.closest('.card'); if (!b) return; S.truck = +b.dataset.i; store.set('truck', S.truck); setupGrid(); refreshMenu(); };
  const seg = (id, key, after) => { $(id).onclick = e => { const b = e.target.closest('button'); if (!b) return; let v = b.dataset.v; if (key === 'laps') v = +v; S[key] = v; store.set(key, v); after?.(v); refreshMenu(); }; };
  seg('optLaps', 'laps'); seg('optDiff', 'diff', () => setupGrid());
  seg('optTod', 'tod', v => applyTime(v));
  seg('optQ', 'q', () => { $('loadTxt').textContent = 'Switching graphics…'; $('load').classList.remove('hide'); setTimeout(() => location.reload(), 60); });
  seg('optGas', 'gas', v => { input.autoGas = v === 'auto'; });
  if (!isTouch) $('optGasRow').classList.add('hide');
  if (isTouch) $('helpKeys').innerHTML = 'Drag the left side of the screen to steer. Hold GAS and BRAKE on the right, tap BOOST for speed and DRIFT to slide. Boost refills while you drift and while you are in the air.';
}
function refreshMenu() {
  document.querySelectorAll('.card').forEach(c => c.classList.toggle('sel', +c.dataset.i === S.truck));
  for (const [id, key] of [['optLaps', 'laps'], ['optTod', 'tod'], ['optQ', 'q'], ['optDiff', 'diff'], ['optGas', 'gas']])
    $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', String(S[key]) === b.dataset.v));
  $('blurb').textContent = TRUCKS[S.truck].blurb;
  const best = store.get(`best.${TRUCKS[S.truck].id}.lap`, null);
  $('bestTxt').textContent = best ? `Your best lap in the ${TRUCKS[S.truck].name}: ${fmt(best)}` : '';
}

// ---------- HUD ----------
const fmt = t => { if (!isFinite(t)) return '–'; const d = Math.round(t * 10), m = Math.floor(d / 600), s = (d - m * 600) / 10; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`; };
const ord = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : (n % 10 < 4 ? n % 10 : 0)]);
let msgUntil = 0;
function flash(text, dur = 1.5, small = false, sub = '') {
  const m = $('msg'), s = $('sub');
  if (small) { s.textContent = text; m.textContent = ''; } else { m.textContent = text; s.textContent = sub; }
  m.style.opacity = 1; msgUntil = G.t + dur;
}
let mini = null;
function initMinimap() {
  const c = $('minimap'), ctx = c.getContext('2d');
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < track.N; i++) { x0 = Math.min(x0, track.x[i]); x1 = Math.max(x1, track.x[i]); z0 = Math.min(z0, track.z[i]); z1 = Math.max(z1, track.z[i]); }
  const pad = 16, sc = Math.min((c.width - pad * 2) / (x1 - x0), (c.height - pad * 2) / (z1 - z0));
  const ox = (c.width - (x1 - x0) * sc) / 2, oz = (c.height - (z1 - z0) * sc) / 2;
  const P = (x, z) => [ox + (x - x0) * sc, c.height - (oz + (z - z0) * sc)];
  const base = document.createElement('canvas'); base.width = c.width; base.height = c.height;
  const b = base.getContext('2d');
  // sea edge hint
  b.fillStyle = 'rgba(63,208,196,0.25)'; b.beginPath();
  for (let x = x0 - 200; x <= x1 + 200; x += 10) { const [px, pz] = P(x, -300 + 35 * Math.sin(x * 0.006 + 1) + 18 * Math.sin(x * 0.017 + 0.4) - 6); if (x === x0 - 200) b.moveTo(px, pz); else b.lineTo(px, pz); }
  b.lineTo(c.width, c.height); b.lineTo(0, c.height); b.fill();
  b.lineJoin = 'round'; b.lineCap = 'round';
  for (const [w, col] of [[10, 'rgba(0,0,0,0.45)'], [5, '#f3e6cf']]) {
    b.strokeStyle = col; b.lineWidth = w; b.beginPath();
    for (let i = 0; i <= track.N; i += 4) { const [px, pz] = P(track.x[i % track.N], track.z[i % track.N]); if (!i) b.moveTo(px, pz); else b.lineTo(px, pz); }
    b.stroke();
  }
  const [sx, sz] = P(track.x[START], track.z[START]); b.fillStyle = '#ff5a1f'; b.fillRect(sx - 2, sz - 8, 4, 16);
  mini = { ctx, base, P };
}
function drawMinimap() {
  const { ctx, base, P } = mini;
  ctx.clearRect(0, 0, base.width, base.height); ctx.drawImage(base, 0, 0);
  for (const c of cars) {
    const [px, pz] = P(c.pos.x, c.pos.z);
    ctx.fillStyle = c.spec.paint; ctx.strokeStyle = '#fff'; ctx.lineWidth = c === player ? 3 : 2;
    ctx.beginPath(); ctx.arc(px, pz, c === player ? 8 : 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}
function standings() {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1; if (b.finished) return 1;
    return b.raceDist - a.raceDist;
  });
}
function updateHUD() {
  const order = standings(), pos = order.indexOf(player) + 1;
  $('pos').innerHTML = `${pos}<sup>${ord(pos).replace(/\d+/, '')}</sup><small>/${cars.length}</small>`;
  $('lap').innerHTML = `${clamp(player.lap, 1, S.laps)}<small>/${S.laps}</small>`;
  $('time').textContent = fmt(G.mode === 'countdown' ? 0 : (player.finished ? player.finishTime : G.raceT));
  $('bestLap').textContent = 'Best lap ' + fmt(player.bestLap);
  const kmh = Math.round(Math.max(0, player.vf) * 3.6);
  $('speed').innerHTML = `${kmh}<small>km/h</small>`;
  $('gear').textContent = player.vf < -0.5 ? 'R' : player.gear;
  $('surf').textContent = player.grounded ? player.surface.label : 'Airborne';
  $('boostBar').firstElementChild.style.width = (player.boost * 100).toFixed(0) + '%';
  $('warn').classList.toggle('hide', !(player.wrongT > 1.2 && G.mode === 'race'));
  const L = track.length;
  $('standings').innerHTML = order.map((c, i) => {
    let gap = '';
    if (c !== player) { const d = (c.raceDist - player.raceDist); const sp = Math.max(player.speed, 15); gap = (d > 0 ? '+' : '−') + Math.abs(d / sp).toFixed(1) + 's'; if (c.finished) gap = 'done'; }
    return `<div class="${c === player ? 'me' : ''}"><span>${i + 1}</span><i style="background:${c.spec.paint}"></i><span>${c === player ? 'You' : c.spec.name}</span><span>${gap}</span></div>`;
  }).join('');
  void L;
  drawMinimap();
}

function showResults() {
  const order = standings(), L = track.length;
  $('resTitle').textContent = `You finished ${ord(order.indexOf(player) + 1)}`;
  $('resBody').innerHTML = order.map((c, i) => {
    let t = c.finished ? c.finishTime : G.raceT + Math.max(0, S.laps * L - c.raceDist) / Math.max(c.speed, 18);
    return `<tr class="${c === player ? 'me' : ''}"><td>${i + 1}</td><td><i style="background:${c.spec.paint}"></i>${c === player ? 'You · ' : ''}${c.spec.name}</td><td>${c.finished ? fmt(t) : '~' + fmt(t)}</td><td>${fmt(c.bestLap)}</td></tr>`;
  }).join('');
  $('results').classList.remove('hide'); $('touch').classList.add('hide');
  const key = `best.${player.spec.id}.lap`, prev = store.get(key, null);
  if (isFinite(player.bestLap) && (!prev || player.bestLap < prev)) store.set(key, player.bestLap);
}

// ---------- per-frame race logic ----------
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _look = new THREE.Vector3();
let dustAcc = new Float32Array(16);

function simulate(dt) {
  const racing = G.mode === 'race' || G.mode === 'finish';
  const inp = input.read(dt);
  for (const c of cars) {
    if (c === player && G.mode === 'race' && !c.finished && !G.auto) Object.assign(c.input, inp);
    else if (c === player && G.mode === 'countdown') { Object.assign(c.input, inp); c.input.brake = 1; c.input.boost = 0; }
    else if (c === player && G.mode === 'menu') { c.input.throttle = 0; c.input.brake = 1; c.input.steer = 0; }
    else aiDrive(c, track, cars, dt, player, racing);
  }
  const sub = 3, h = dt / sub;
  for (let s = 0; s < sub; s++) {
    for (const c of cars) {
      if (G.mode === 'countdown' || G.mode === 'menu') { c.vel.x *= 0.9; c.vel.z *= 0.9; }
      c.step(h, G.t);
    }
    collideCars(cars);
  }
  for (const c of cars) { collideStatic(c, colGrid); updateProgress(c, track, dt); }
  if (G.mode === 'race' || G.mode === 'finish') {
    const L = track.length;
    for (const c of cars) {
      const lapNow = Math.floor(c.raceDist / L) + 1;
      if (lapNow > c.lap) {
        if (c.lap >= 1) {
          const lt = G.raceT - c.lapStart; c.bestLap = Math.min(c.bestLap, lt);
          if (c === player && lapNow <= S.laps) flash(lapNow === S.laps ? 'Final lap' : `Lap ${lapNow}`, 1.8, false, `Lap time ${fmt(lt)}`);
        }
        c.lapStart = G.raceT; c.lap = lapNow;
        if (lapNow > S.laps && !c.finished) {
          c.finished = true; c.finishTime = G.raceT; G.finishOrder.push(c);
          if (c === player) { G.mode = 'finish'; G.finishT = 0; flash(ord(G.finishOrder.length), 3, false, 'Finished'); player.ai.skill = 0.7; }
        }
      }
    }
  }
}

function effects(dt) {
  const now = G.t;
  cars.forEach((c, ci) => {
    const sf = c.surface, fwdx = Math.sin(c.yaw), fwdz = Math.cos(c.yaw);
    for (let k = 0; k < 4; k++) {
      const st = c.wheelState[k], w = c.model.wheels[k];
      const rear = !w.front;
      if (rear) treads.add(ci * 2 + (k - 2), st.gx, st.gz, fwdx, fwdz, st.contact, c.depth > 0.05 ? 0 : (c.surfaceKey === 'soft' ? 1 : c.surfaceKey === 'wet' ? 0.95 : 0.6), now);
      if (!st.contact) continue;
      // sand dust
      if (rear && sf.dust > 0) {
        const rate = (c.speed * 1.1 + c.slip * 7 + (c.input.throttle > 0 && c.speed < 6 ? 12 : 0)) * sf.dust * (tier.high ? 1 : 0.5);
        dustAcc[ci * 4 + k] += rate * dt;
        while (dustAcc[ci * 4 + k] >= 1) {
          dustAcc[ci * 4 + k] -= 1;
          const r = Math.random;
          const big = clamp(c.speed / 30, 0.3, 1.3);
          fx.emit(st.gx + (r() - 0.5) * 0.4, st.gy + 0.25, st.gz + (r() - 0.5) * 0.4,
            -fwdx * c.speed * 0.2 + (r() - 0.5) * 2.5 + c.vel.x * 0.3, 0.8 + r() * 1.6, -fwdz * c.speed * 0.2 + (r() - 0.5) * 2.5 + c.vel.z * 0.3,
            1.3 + r() * 1.4, 0.7, (3 + r() * 3) * big, 0.62, 0.5, 0.36, 0.32, -0.25, 1.1);
        }
      }
      // sea spray
      if (c.depth > 0.03 && c.speed > 3) {
        const n = Math.min(6, c.speed * c.depth * 1.2 * dt * 60 * (tier.high ? 1 : 0.5));
        for (let i = 0; i < n; i++) {
          const r = Math.random, side = w.x > 0 ? 1 : -1, lx = Math.cos(c.yaw) * side, lz = -Math.sin(c.yaw) * side;
          fx.emit(st.gx, 0.15, st.gz, lx * (2 + c.speed * 0.12 * r()) - fwdx * c.speed * 0.1, 2.5 + r() * (2 + c.speed * 0.1), lz * (2 + c.speed * 0.12 * r()) - fwdz * c.speed * 0.1,
            0.6 + r() * 0.4, 0.25, 1.2 + r(), 0.85, 0.9, 0.92, 0.55, 9.5, 0.5);
        }
      }
    }
    if (c.boosting && Math.random() < 0.7) {
      const ex = c.pos.x - fwdx * 2.7, ez = c.pos.z - fwdz * 2.7;
      fx.emit(ex, c.pos.y - 0.1, ez, -fwdx * 6, 0.5, -fwdz * 6, 0.35, 0.3, 1.0, 1.0, 0.72, 0.42, 0.5, 0, 2);
    }
    for (const e of c.events) {
      if (e.type === 'land') {
        for (let i = 0; i < 30 * e.power * (tier.high ? 1 : 0.5); i++) { const a = Math.random() * 6.28, s = 3 + Math.random() * 5; fx.emit(c.pos.x + Math.cos(a) * 1.5, c.pos.y - 0.4, c.pos.z + Math.sin(a) * 1.5, Math.cos(a) * s, 0.8 + Math.random(), Math.sin(a) * s, 1.6 + Math.random(), 1, 5 + Math.random() * 3, 0.62, 0.5, 0.36, 0.35, -0.2, 1.4); }
        if (c === player) { audio.land(e.power); G.shake = Math.max(G.shake, 0.35 * e.power); }
        else if (c.pos.distanceTo(player.pos) < 40) audio.land(e.power * 0.4);
      } else if (e.type === 'hit') { if (c === player) { audio.hit(e.power); G.shake = Math.max(G.shake, 0.2 * e.power); } }
      else if (e.type === 'reset' && c === player) flash(e.reason === 'water' ? 'Too deep. Back on track' : 'Back on track', 1.2, true);
      else if (e.type === 'shift' && c === player) audio.shift();
    }
    c.events.length = 0;
  });
  fx.update(dt);
  treads.uTime.value = now;
}

// ---------- camera ----------
function updateCamera(dt) {
  const c = player, m = c.model;
  for (const k of cars) k.model.cockpit.visible = false;
  if (G.dbgCam) { camera.position.set(...G.dbgCam.pos); camera.up.set(0, 1, 0); camera.lookAt(...G.dbgCam.look); camera.fov = G.dbgCam.fov || 55; camera.updateProjectionMatrix(); return; }
  if (G.mode === 'menu') {
    const a = G.t * 0.12;
    const r = 8.5, tgt = c.pos;
    _v.set(tgt.x + Math.sin(a) * r, 0, tgt.z + Math.cos(a) * r);
    _v.y = Math.max(ground.height(_v.x, _v.z) + 1.6, tgt.y + 1.4);
    camera.position.copy(_v); camera.up.set(0, 1, 0);
    _look.set(tgt.x, tgt.y + 0.4, tgt.z);
    // shift framing to the right so the truck sits beside the menu panel on wide screens
    camera.lookAt(_look);
    if (innerWidth > 820) { const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0); camera.position.addScaledVector(right, -2.8); }
    camera.fov = 45; camera.near = 0.1; camera.updateProjectionMatrix();
    return;
  }
  // yaw follows heading with a little lag, blended with the travel direction while drifting
  let hy = c.yaw;
  if (c.speed > 4) { const vy = Math.atan2(c.vel.x, c.vel.z); let d = vy - c.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (c.vf > 0) hy = c.yaw + d * 0.35; }
  let dy = hy - G.camYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  G.camYaw += dy * Math.min(1, dt * 5);
  const speedK = clamp(c.speed / 45, 0, 1.3);
  let fov = 60 + speedK * 12 + (c.boosting ? 7 : 0);
  G.shake = Math.max(0, G.shake - dt * 1.2);
  const sh = G.shake, shx = (Math.sin(G.t * 53) + Math.sin(G.t * 31)) * sh * 0.15, shy = Math.sin(G.t * 47) * sh * 0.15;
  if (G.cam <= 1) {
    const dist = G.cam === 0 ? 7.4 + speedK * 0.8 : 11.5, hgt = G.cam === 0 ? 2.5 : 4.3;
    const tx = c.pos.x - Math.sin(G.camYaw) * dist, tz = c.pos.z - Math.cos(G.camYaw) * dist;
    const wantY = c.pos.y + hgt;
    G.camY += (wantY - G.camY) * Math.min(1, dt * (c.grounded ? 6 : 3));
    const gy = ground.height(tx, tz) + 1.0;
    camera.position.set(tx + shx, Math.max(G.camY, gy) + shy, tz);
    camera.up.set(0, 1, 0);
    _look.set(c.pos.x + Math.sin(G.camYaw) * 5, c.pos.y + 1.0, c.pos.z + Math.cos(G.camYaw) * 5);
    camera.lookAt(_look); camera.near = 0.2;
  } else {
    const cock = G.cam === 3;
    if (cock) { m.cockpit.visible = true; m.eyeAnchor.getWorldPosition(_v); fov = 68 + speedK * 6; }
    else { _v.set(0, 1.3, 0.9); m.root.localToWorld(_v); fov += 6; }
    camera.position.set(_v.x + shx * 0.3, _v.y + shy * 0.3, _v.z);
    _w.set(cock ? 0.25 : 0, cock ? 0.5 : 0.8, 30); m.root.localToWorld(_w);
    camera.up.set(0, 1, 0).applyQuaternion(m.root.quaternion).lerp(new THREE.Vector3(0, 1, 0), 0.5).normalize();
    camera.lookAt(_w); camera.near = cock ? 0.05 : 0.1;
  }
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
  camera.updateProjectionMatrix();
  fx.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}

// ---------- main loop ----------
let last = 0, frames = 0, slowFrames = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000; last = now;
  if (!(dt > 0)) dt = 0.016; dt = Math.min(dt, 1 / 25);
  if (!G.paused) update(dt, now); else audio.idle();
  draw();
}
const DIAG_NORENDER = /[?&]norender=1/.test(location.search);
function draw() {
  const v = W.sunDir.clone().transformDirection(camera.matrixWorldInverse);
  fx.uniforms.uSunV.value.copy(v); fx.uniforms.uNear.value = camera.near; fx.uniforms.uFar.value = camera.far;
  if (post.dustRT) fx.uniforms.uRes.value.set(post.dustRT.width, post.dustRT.height);
  const full = tier.high && !tier.reduced;
  if (DIAG_NORENDER) { renderer.setRenderTarget(null); renderer.clear(); return; }   // diagnostic: frame cost without the scene (?norender=1)
  if (PROFILE && !PROFILE.post) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
  post.render({ time: G.t, haze: W.haze, god: full ? W.god : 0, mb: full && G.mode !== 'menu' ? 0.65 : 0, sunDir: W.sunDir, sunCol: sun.color });
}
function setupCSM(m) {
  const own = m.onBeforeCompile && m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? m.onBeforeCompile : null;
  csm.setupMaterial(m);
  const csmCb = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { csmCb(sh, r); if (own) own.call(m, sh, r); };
  const k0 = m.customProgramCacheKey.bind(m);   // keep keys that technique modules extended
  m.customProgramCacheKey = () => k0() + '|' + (own ? own.toString() : 'plain') + '|csm';
}
function update(dt, now) {
  G.t += dt; shared.uTime.value = G.t;
  // auto quality: drop to phone graphics if the first seconds run slow
  if (S.q === 'auto' && tier.high && !tier.reduced && frames < 240) { frames++; if (dt > 0.03) slowFrames++; if (frames === 240 && slowFrames > 120) { tier.reduced = true; applyTier(); } }
  if (G.mode === 'countdown') {
    G.count -= dt;
    const n = Math.ceil(G.count - 0.6);
    if (n !== G.lastBeep && n >= 1 && n <= 3) { G.lastBeep = n; flash(String(n), 0.9); audio.beep(false); }
    if (G.count <= 0.6) { G.mode = 'race'; G.raceT = 0; flash('GO', 1.0); audio.beep(true); }
  } else if (G.mode === 'race') G.raceT += dt;
  else if (G.mode === 'finish') { G.raceT += dt; G.finishT += dt; if (G.finishT > 4 && $('results').classList.contains('hide')) showResults(); }
  simulate(dt);
  for (const c of cars) c.sync();
  if (G.mode !== 'menu') shared.uDust.value = clamp(G.raceT / (track.length / 32 * S.laps), 0, 1);
  effects(dt);
  updateCamera(dt);
  // shadows follow the camera; truck crews hide when you sit in the driver's seat
  for (const c of cars) c.model.driver.visible = !(c === player && G.cam === 3 && G.mode !== 'menu');
  if (Math.abs(camera.fov - lastFov) > 0.4) { lastFov = camera.fov; csm.updateFrustums(); }
  csm.update();
  techCall('frame', dt);
  frameNo++;
  if (ripples && !tier.reduced) ripples.step(player.pos.x, player.pos.z, cars.map(c => ({ x: c.pos.x + Math.sin(c.yaw) * 1.6, z: c.pos.z + Math.cos(c.yaw) * 1.6, speed: c.speed, depth: c.depth })));
  if (cubeCam && !tier.reduced && !W.skipLiveCube && frameNo % 6 === 0) {
    player.model.root.visible = false;
    cubeCam.position.set(player.pos.x, player.pos.y + 1.2, player.pos.z);
    cubeCam.update(renderer, scene); cubeRT.texture.needsPMREMUpdate = true;
    player.model.root.visible = true;
  }
  if (G.mode !== 'menu') {
    let rival = null, best = 1e9;
    for (const c of cars) if (c !== player) { const d = c.pos.distanceTo(player.pos); if (d < best) { best = d; rival = { rpm: c.rpm, dist: d }; } }
    audio.update({ rpm: player.rpm, gear: player.gear, throttle: player.input.throttle, speed: player.speed, slip: player.slip, grounded: player.grounded ? 1 : 0, soft: player.surfaceKey === 'soft', water: player.depth > 0.03, boost: player.boosting }, rival, dt);
    if (now - G.lastHud > 60) { G.lastHud = now; updateHUD(); }
    if (G.cam === 3) { const g = player.model.gauge; g.t -= dt; if (g.t <= 0) { g.t = 1 / 15; drawGauge(g, Math.max(0, player.vf) * 3.6, player.rpm, player.gear, player.boost); } }
  } else audio?.idle();
  if (G.t > msgUntil) $('msg').style.opacity = 0, $('sub').textContent = '';
}

window.__game = { G, cars, renderer, scene, get post() { return post; }, sim(sec, h = 1 / 60) { for (let t = 0; t < sec; t += h) update(h, performance.now()); }, get player() { return player; }, startRace, S, camera, get track() { return track; }, get ground() { return ground; }, W, TX, get tech() { return TECH.map(m => m.id); } };
build().catch(e => { console.error(e); loadTxt.textContent = 'Could not start: ' + e.message; });
void WHEEL_R; void TERRAIN;
