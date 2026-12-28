import * as THREE from '../vendor/three.module.js';
import { Street, buildRickshaw } from './world.js';
import { buildFeaturePanel } from './features.js';

const SPEED_KMH = 60;
const SPEED_MPS = SPEED_KMH / 3.6;
const STEP = 1 / 60;

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x202024);

const camera = new THREE.PerspectiveCamera(55, 9 / 16, 0.1, 300);

const rickshaw = buildRickshaw();
scene.add(rickshaw);

const street = new Street(scene);

function resize() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let w, h;
  if (vw / vh > 9 / 16) {
    h = vh;
    w = Math.round(h * (9 / 16));
  } else {
    w = vw;
    h = Math.round(w * (16 / 9));
  }
  renderer.setSize(w, h, true);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

buildFeaturePanel(document.getElementById('hud'));

let travelled = 0;
let acc = 0;
let lastTime = performance.now();

function tick() {
  travelled -= SPEED_MPS * STEP;
  rickshaw.position.z = travelled;
  street.update(travelled);

  camera.position.set(0, rickshaw.position.y + 2.5, rickshaw.position.z + 5.5);
  camera.lookAt(0, rickshaw.position.y + 0.9, rickshaw.position.z - 8);
}

function frame(now) {
  requestAnimationFrame(frame);
  acc += Math.min(now - lastTime, 250);
  lastTime = now;
  while (acc >= STEP * 1000) {
    tick();
    acc -= STEP * 1000;
  }
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
