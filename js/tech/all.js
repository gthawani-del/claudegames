// Imports every technique module so it registers itself. Order matters only for shader patches that chain.
// Phase 5 optimisations (image-neutral)
import './sky_last.js';
import './sea_mask.js';
import './lite_terrain.js';
import './blob_shadows.js';
// group A_terrain
import './lightmap.js';
import './triplanar.js';
import './splatmap.js';
import './height_fog.js';
import './volumetric_fog.js';
// group B_water
import './planar_reflection.js';
import './caustics.js';
import './reflection_probes.js';
// group C_trucks
import './rim_light.js';
import './roughness_split.js';
import './truck_dirt.js';
import './flag_sss.js';
import './bloom.js';
import './exhaust_haze.js';
// group D_groundfx
import './tyre_tracks.js';
import './sand_deform.js';
import './wind_sand.js';
// group E_perf
import './impostors.js';
import './terrain_chunks.js';
import './lod.js';
import './distance_cull.js';
import './dynamic_res.js';
import './truck_batch.js';
import './lite_trucks.js';
import './lite_sky.js';
import './diag.js';
