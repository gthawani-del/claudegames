import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { BYSTANDER_MAN_GLB, COW_GLB, TAXI_GLB } from './assets.js';

// Models pulled from the shared asset workshop (../../workshop), exported with
// `export.py --to three` and base64-embedded by tools/gen-assets.mjs (see js/assets.js).
// GLTFLoader.parse() takes an ArrayBuffer directly — never .load(), which does a fetch()
// that CORS blocks when this game is opened as file://. Each exported .glb is a
// self-contained GLB (embedded buffers and images, no external URIs), so parse() needs no
// base path either.
const SOURCES = {
  cow: COW_GLB,
  pedestrian: BYSTANDER_MAN_GLB,
  car: TAXI_GLB,
};

function base64ToArrayBuffer(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

// These models come in with glTF-default MeshStandardMaterial, which only shows anything
// once a light is in the scene. Cow/pedestrian/car are dressing in this game's own
// convention (same as trees, stalls, windows): always visible whatever the noise/normal/
// roughness/HDRI toggles are doing, not gated behind the lit-material system. So each
// loaded material is flattened to a MeshBasicMaterial that keeps its colour map and base
// colour, dropping the channels (normal/roughness/metalness) that only matter when lit.
function flattenToBasic(root) {
  const converted = new Map();
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const src = obj.material;
    if (!converted.has(src)) {
      converted.set(
        src,
        new THREE.MeshBasicMaterial({
          map: src.map || null,
          color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
          // The workshop paints body colour as a per-vertex COLOR_0 attribute, not a
          // material colour or texture (see workshop/blender/glb.py) — GLTFLoader already
          // sets this on the parsed material and tags the geometry; without carrying it
          // over, the new MeshBasicMaterial ignores that attribute and renders flat white.
          vertexColors: !!src.vertexColors,
          transparent: src.transparent,
          opacity: src.opacity,
          side: src.side,
        }),
      );
    }
    obj.material = converted.get(src);
  });
}

const loader = new GLTFLoader();
const templates = {};

function parseOne(key, base64) {
  return new Promise((resolve, reject) => {
    loader.parse(
      base64ToArrayBuffer(base64),
      '',
      (gltf) => {
        flattenToBasic(gltf.scene);
        templates[key] = gltf.scene;
        resolve();
      },
      reject,
    );
  });
}

export async function loadModelAssets() {
  await Promise.all(Object.entries(SOURCES).map(([key, b64]) => parseOne(key, b64)));
}

// Every spawn (a cow, a pedestrian, the car option) clones the one parsed template —
// cheap (geometry/material are shared, only the node graph and transforms are copied) and
// avoids re-parsing the same GLB over and over.
export function cloneModel(key) {
  return templates[key].clone(true);
}
