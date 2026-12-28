// One entry per numbered prompt in 12-prompts-mumbai.txt. Each feature is off until its
// own prompt is built, and then stays behind this switch. apply(on) wires the feature into
// the scene; nothing beyond registration happens here until a later prompt fills it in.
export const FEATURES = [
  { id: 'noise', label: '1. Procedural noise', on: false, apply: null },
  { id: 'normalMap', label: '2. Normal map', on: false, apply: null },
  { id: 'roughnessMap', label: '3. Roughness map', on: false, apply: null },
  { id: 'ao', label: '4. Ambient occlusion', on: false, apply: null },
  { id: 'hdriSky', label: '5. HDRI sky', on: false, apply: null },
  { id: 'softShadows', label: '6. Soft shadows', on: false, apply: null },
  { id: 'rayTracing', label: '7. Ray tracing', on: false, apply: null },
  { id: 'emissive', label: '8. Emissive lights', on: false, apply: null },
  { id: 'particles', label: '9. Particles', on: false, apply: null },
  { id: 'volumetricLight', label: '10. Volumetric light', on: false, apply: null },
  { id: 'motionBlur', label: '11. Motion blur', on: false, apply: null },
  { id: 'colorGrade', label: '12. Color grade', on: false, apply: null },
];

export function featureById(id) {
  return FEATURES.find((f) => f.id === id);
}

export function setFeature(id, on) {
  const f = featureById(id);
  if (!f) return;
  f.on = on;
  if (f.apply) f.apply(on);
}

export function currentFlags() {
  const flags = {};
  for (const f of FEATURES) flags[f.id] = f.on;
  return flags;
}

// Bonus: when a feature switches on, call this to sweep a ring outward from the rickshaw.
export function waveReveal(scene, originGetter, onProgress) {
  const start = performance.now();
  const duration = 900;
  function step(now) {
    const t = Math.min(1, (now - start) / duration);
    onProgress(t, originGetter());
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

export function buildFeaturePanel(container) {
  const panel = document.createElement('div');
  panel.id = 'feature-panel';
  panel.innerHTML = FEATURES.map(
    (f) =>
      `<label data-id="${f.id}"><input type="checkbox" ${f.on ? 'checked' : ''} ${f.apply ? '' : 'disabled'} />${f.label}</label>`,
  ).join('');
  panel.addEventListener('change', (e) => {
    const label = e.target.closest('label');
    if (!label) return;
    setFeature(label.dataset.id, e.target.checked);
  });
  container.appendChild(panel);
  return panel;
}
