/* Delivery Challenge testbed: palettes, quality presets, technique list. */
(function () {
  'use strict';
  const dir = (az, el) => {
    const a = (az * Math.PI) / 180;
    const e = (el * Math.PI) / 180;
    return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  };
  const c = (r, g, b) => new THREE.Vector3(r, g, b);

  const DC = (self.DC = {});

  /* Phase 2 benchmark palettes. Colours are linear, before ACES at exposure 1.0. */
  DC.PALETTES = {
    golden: {
      name: 'Golden Hour',
      night: false,
      sky: 'sky_golden',
      sunDir: dir(-10, 21),
      sun: c(6.6, 3.5, 1.4),
      skyAmb: c(0.5, 0.62, 0.9),
      gndAmb: c(0.42, 0.29, 0.18),
      fog: c(0.62, 0.45, 0.32),
      fogSun: c(1.2, 0.68, 0.3),
      fogDen: 0.0036,
      wet: 0.34,
      skyGain: 0.72,
      emit: 1.0,
      glow: 0.3,
      lamp: 0,
      rain: 0,
      smoke: c(0.62, 0.5, 0.4),
    },
    monsoon: {
      name: 'Monsoon Wet Night',
      night: true,
      sky: 'sky_monsoon',
      sunDir: dir(38, 52),
      sun: c(0.13, 0.16, 0.24),
      skyAmb: c(0.075, 0.088, 0.13),
      gndAmb: c(0.07, 0.05, 0.035),
      fog: c(0.06, 0.05, 0.05),
      fogSun: c(0.06, 0.05, 0.05),
      fogDen: 0.0075,
      wet: 1,
      skyGain: 0.9,
      emit: 2.6,
      glow: 2.6,
      lamp: 1,
      rain: 1,
      smoke: c(0.1, 0.085, 0.075),
    },
  };

  /* scale = drawing-buffer pixels per CSS pixel. far = metres at which blocks switch to the light shader. */
  DC.PRESETS = {
    cpu: {
      name: 'CPU',
      split: true,
      scale: 0.6,
      min: 0.38,
      max: 0.75,
      taps: 1,
      pom: 4,
      pomFar: 16,
      smoke: 60,
      rain: 220,
      far: 32,
      propNear: -99,
      propFar: 48,
      carNear: 14,
      end: 160,
      shadowEvery: 1,
      farEvery: 8,
      planar: false,
      live: false,
    },
    phone: {
      name: 'Phone',
      scale: 1.4,
      min: 0.7,
      max: 1.6,
      taps: 4,
      pom: 5,
      pomFar: 25,
      smoke: 72,
      rain: 420,
      far: 75,
      propNear: 25,
      propFar: 85,
      carNear: 30,
      end: 230,
      shadowEvery: 1,
      farEvery: 3,
      planar: true,
      live: false,
    },
    high: {
      name: 'High',
      scale: 2,
      min: 1,
      max: 2,
      taps: 4,
      pom: 6,
      pomFar: 25,
      smoke: 90,
      rain: 700,
      far: 130,
      propNear: 60,
      propFar: 140,
      carNear: 60,
      end: 260,
      shadowEvery: 1,
      farEvery: 2,
      planar: true,
      live: true,
    },
  };

  /* The 11 techniques of the handover, in its order. flag = shader define, or a scene switch when null. */
  /* lamp positions on each vehicle: [half spacing, height, z], forward is -z */
  DC.LAMPS = {
    hero: { tail: [0, 0.672, 0.88], head: [0, 0.985, -0.52], size: 0.34, beam: [9, 1.25, 1] },
    auto: { tail: [0.5, 0.62, 1.33], head: [0, 0.74, -1.32], size: 0.62, beam: [8, 1.15, 0.8] },
    taxi: { tail: [0.64, 0.74, 1.84], head: [0.53, 0.6, -1.8], size: 0.75, beam: [9, 1.2, 0.7] },
    bus: { tail: [0.98, 1.05, 4.64], head: [0.86, 0.84, -4.64], size: 0.9, beam: [11, 1.5, 0.8] },
  };
  DC.NIGHT_ONLY = ['beam'];
  DC.DAY_ONLY = ['haze'];

  DC.TECHNIQUES = [
    { id: 'scan', n: 1, name: 'Photoscanned assets', flag: 'SCAN' },
    { id: 'clear', n: 2, name: 'Clearcoat flakes', flag: 'CLEAR' },
    { id: 'refl', n: 3, name: 'Dynamic reflections', flag: 'REFL' },
    { id: 'pom', n: 4, name: 'Parallax occlusion', flag: 'POM' },
    { id: 'leaf', n: 5, name: 'Leaf translucency', flag: 'TRANS' },
    { id: 'csm', n: 6, name: 'Cascaded shadows', flag: 'CSM' },
    { id: 'ripple', n: 7, name: 'Ripple simulation', flag: 'RIPPLE' },
    { id: 'smoke', n: 8, name: 'Volumetric smoke', flag: null },
    { id: 'haze', n: 9, name: 'Heat haze', flag: null },
    { id: 'rays', n: 10, name: 'God rays', flag: null },
    { id: 'blur', n: 11, name: 'Motion blur', flag: null },
    { id: 'glow', n: 12, name: 'Light glow', flag: null },
    { id: 'cloth', n: 13, name: 'Cloth translucency', flag: 'CLOTHT' },
    { id: 'beam', n: 14, name: 'Headlight beams', flag: null },
  ];

  /* lamps the shader lights each kind of street with: distance from the middle, height, power; and its width against a main road */
  DC.POLES = { main: [5.9, 8.25, 520, 1], gali: [1.9, 4.6, 95, 0.3] };
  DC.GALIS = ['chawl', 'bazaar'];
  DC.BLOCK = 100;
  DC.LANES = [-5.25, -1.75, 1.75, 5.25];
})();
