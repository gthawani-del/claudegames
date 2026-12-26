// CPU PROFILES (Phase 5). One choice sets the tier, render scale, shadows, post pass, particle budget and which
// techniques run. Pick with ?profile=perf|balanced|cinematic or localStorage safina.profile; no profile = the old
// Phone / PC high tiers. ?fx= and ?nofx= still override single techniques on top of a profile.
const ALL_OFF = ['lightmap', 'triplanar', 'splatmap', 'height_fog', 'volumetric_fog', 'planar_reflection', 'caustics', 'reflection_probes',
  'rim_light', 'roughness_split', 'truck_dirt', 'flag_sss', 'bloom', 'exhaust_haze', 'tyre_tracks', 'sand_deform', 'wind_sand',
  'impostors', 'terrain_chunks', 'lod', 'distance_cull', 'dynamic_res', 'lite_terrain', 'blob_shadows', 'truck_batch', 'lite_trucks', 'lite_sky'];
const set = (on) => Object.fromEntries(ALL_OFF.map(id => [id, on.includes(id)]).concat([['sky_last', true], ['sea_mask', true]]));
export const PROFILES = {
  perf: {
    label: 'CPU Performance', hudBlur: false, liteVertex: true, liteWorld: true, liteSky: true, high: false, scale: 0.4, shadows: false, post: false, particles: 500, terrainStride: 2,
    fx: set(['lite_terrain', 'lite_trucks', 'lite_sky', 'blob_shadows', 'truck_batch', 'reflection_probes', 'lod', 'distance_cull', 'impostors']),
  },
  balanced: {
    label: 'CPU Balanced', hudBlur: false, high: false, scale: 0.6, shadows: false, post: true, particles: 1000, terrainStride: 2,
    fx: set(['lite_terrain', 'lite_sky', 'blob_shadows', 'truck_batch', 'lightmap', 'height_fog', 'reflection_probes', 'caustics', 'rim_light', 'truck_dirt', 'flag_sss', 'tyre_tracks', 'lod', 'distance_cull', 'impostors']),
  },
  cinematic: {
    label: 'CPU Cinematic', high: true, scale: 1, shadows: true, post: true, particles: 3200, terrainStride: 1,
    fx: set(['lightmap', 'triplanar', 'splatmap', 'height_fog', 'volumetric_fog', 'reflection_probes', 'planar_reflection', 'caustics',
      'rim_light', 'roughness_split', 'truck_dirt', 'flag_sss', 'bloom', 'exhaust_haze', 'tyre_tracks', 'sand_deform', 'wind_sand',
      'impostors', 'lod', 'distance_cull']),
  },
};
const q = new URLSearchParams(location.search);
let key = q.get('profile');
if (key === null) { try { key = JSON.parse(localStorage.getItem('safina.profile') || 'null'); } catch { key = null; } }
export const PROFILE = PROFILES[key] ? { key, ...PROFILES[key] } : null;
// experiment override: ?pscale=0.4 changes the render scale of the chosen profile
if (PROFILE && q.has('pstride')) PROFILE.terrainStride = Math.max(1, Math.min(8, +q.get('pstride') | 0));
if (PROFILE && q.has('pscale')) PROFILE.scale = Math.min(1, Math.max(0.2, +q.get('pscale') || PROFILE.scale));
// benchmark overrides: ?pshadows=0|1, ?ppost=0|1 switch real-time shadow maps and the post-processing chain
if (PROFILE && q.has('pshadows')) PROFILE.shadows = q.get('pshadows') === '1';
if (PROFILE && q.has('ppost')) PROFILE.post = q.get('ppost') === '1';
