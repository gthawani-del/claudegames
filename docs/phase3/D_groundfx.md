# Phase 3, group D_groundfx: persistent tyre tracks, local sand displacement, wind-driven sand

Builder group D_groundfx, 26 Dec 2026, branch `dev` (no git commands run, nothing installed, nothing downloaded).
No frame-rate numbers here (the brief forbids them). Draw calls and triangles come from `tools/fxcheck.mjs` (Q=low)
and from my stills script (Q=high, see "Counts"). CPU times per simulation step are given once, measured on a shared
4-core machine at load average 12 to 17, inside `window.__game.sim()` (no rendering between steps): treat them as
indicative only.

## Summary

| # | id | Default Phone / PC high | Status |
|---|----|----|----|
| 22 | `tyre_tracks` | on / on | PASS |
| 23 | `sand_deform` | off / on | PASS on PC high; Phone only forced (see limits) |
| 32 | `wind_sand` | on / on | PARTIAL: works and is cheap, but the effect is subtle in stills |

Switches: `?fx=<id>` / `?nofx=<id>` (js/features.js). All three are independent: each one alone, any pair, and all
off were run. `sand_deform` works without `tyre_tracks` (it then stamps its own CPU-only field).

Errors: zero page errors and zero console errors from these modules in every run. Some runs in the afternoon
showed shader errors `'uTD_Mode' : undeclared identifier` on truck materials (tyre, paint): those come from group C's
`truck_dirt` while it was being edited (prefix `uTD_`), not from these modules, and they did not occur in the
`fxall=0&fx=...` runs below. The last run with every group's defaults (Q=high, 40 s, all 22 modules active including
these three) had zero errors and warnings.

Stills: working copies in `/tmp/fxcheck/D/`; the ones cited below are kept in `tools/bake/tyre_tracks/stills/`
(1 MB). Comparisons from two page loads include a small pose shift (see note 3 for the lead); the sand_deform
comparisons are same-page, same-frame A/Bs.

## Counts (one frame)

Q=low, `tools/fxcheck.mjs`, 1280x720, chase camera at 18.6 s, `fxall=0` plus the technique (repeatable on Q=low):

| Run | calls | triangles | change |
|---|---|---|---|
| fxall=0 | 118 | 378,882 | |
| fx=tyre_tracks | 117 | 372,802 | -1 call, -6,080 tris (the old strip-track mesh is hidden) |
| fx=sand_deform (forced on Phone) | 119 | 411,650 | +1 call, +32,768 tris (128 x 128 quad patch) |
| fx=wind_sand | 119 | 379,162 | +1 call, +280 tris (140 ribbons) |

Q=high: fxcheck timed out on its 30 s screenshot under the machine load (PC high frames took longer than that in
SwiftShader), so the PC high counts come from `tools/bake/tyre_tracks/stills.mjs` (same build and sim, fixed
"behind" debug camera, `fxall=0` plus the technique):

| Run (PC high, behind camera, 18.6 s) | calls | triangles |
|---|---|---|
| fxall=0 | 276 | 1,842,144 |
| fx=tyre_tracks | 269 | 1,824,536 |
| fx=sand_deform | 271 | 1,886,936 |
| fx=wind_sand | 271 | 1,836,536 |
| fx=tyre_tracks,sand_deform,wind_sand | 271 | 1,876,536 |

The PC high frame itself varies by several calls and tens of thousands of triangles from frame to frame with nothing
of mine on (the live cube map and shadow cascades do not update every frame; group A saw 257 to 386 calls), so this
table cannot isolate my deltas; wind_sand even shows fewer triangles than the baseline. Expected deltas by construction
are below. sand_deform alone and all three together are 45,000 and 34,000 triangles above the baseline, which fits
the 51,200-triangle patch minus the hidden strips (11,200 triangles on PC high) within that noise.

By construction: tyre_tracks adds no geometry (two texture fetches for the tile lookup, five atlas taps per terrain
pixel, only where a tile exists); sand_deform adds one draw call of 51,200 triangles on PC high (161 x 161 vertices);
wind_sand adds one instanced draw call of 2 triangles per ribbon (400 on PC high).

## 1. tyre_tracks (technique 22): PASS

What it does
- Every simulation step, each wheel in contact (all four wheels of all four trucks) stamps its contact patch into a
  world-space track field kept on the CPU: a capsule from where a "lag point" was to where it is now. The lag point
  follows the wheel 0.35 m behind (string pull), so the rut starts just behind the tyre and the tyre never floats over
  its own groove. Half width 0.13 m at full depth plus a 0.1 m soft edge; strength by surface (soft 1.0, wet 0.8,
  packed 0.7, in the water 0), a little wider and deeper when sliding. One byte per texel; repeated passes keep the
  deepest value (max), so overlapping stamps do not bead.
- The field is a set of 64 x 64 texel tiles allocated only where wheels go (an indirection texture maps world tile to
  atlas slot; the least recently stamped slot is reused if the atlas fills). PC high: 0.15 m texels, tiles of 9.6 m,
  2048 x 2048 atlas (1024 slots, 4 MB). Phone: 0.25 m texels, tiles of 16 m, 2048 x 1024 atlas (512 slots, 2 MB).
  Measured use after 40 s of racing: 184 to 221 tiles on PC high, 108 on Phone, 0 evictions. The course is 2.8 km
  and 40 s at the autopilot's pace is very roughly 1 km of it (my estimate, not measured), so one lap would need
  roughly 2.5 to 3 times as many tiles, about 550 to 650 on PC high (of 1024) and 300 on Phone (of 512); later laps
  mostly reuse the same tiles. I did not run a full race, so this is unverified; if the atlas fills, the oldest tiles
  are reused (the tracks there disappear) rather than anything breaking.
- Upload: only the changed rectangle of each changed tile, packed tightly and sent with `gl.texSubImage2D` on the
  atlas's own GL texture every second step (`?tt_every=2`). I first used `renderer.copyTextureToTexture`, which reads
  five pixel-store values back with `gl.getParameter`; measured with it, single calls took up to 5.7 s on Phone (each
  read-back waits for the GPU process). After the change: see timing below.
- Terrain material (chained onto A's and B's patches, anchors kept, uniforms `uTT_*`, functions `tt_*`): one tile
  lookup plus five taps give the depth and its gradient. In the rut the sand is darkened a little (more when damp),
  roughness drops slightly on damp sand, the ripple normal is pressed flat and the normal is tilted along the depth
  gradient (the rut walls, depth 9 cm at full value), and indirect light is reduced by up to 22 %. Fades out
  between 150 and 280 m.
- Persistence: no fade. The field is cleared when a race starts (countdown) and on the first frame.
- Wash-out: tiles whose sand dips below 0.42 m keep per-texel heights; two such tiles per step (round robin) lose depth
  (rate 1.6/s) wherever the moving swash (`swashLevel`) is above the sand. Tracks above the high-water line stay.
  `?tt_wash=0` turns this off for comparison. Checked by count, not by eye (on the beach stretch the course runs in
  the swash, so the sea surface covers the ruts in every still I took): after 20 s on PC high, texels pressed deeper
  than 8/255 were 38,438 with the wash-out and 44,575 with `?tt_wash=0` (same sim, 70 tiles, 68 of them reachable by
  the swash); the 14 % difference is the sand the water covered since the trucks passed.

Old strip tracks: hidden while this is on. I set `ctx.W.hideStripTracks = true` in init and, on the first frame,
hide the strip mesh (found by its `aBirth`/`aStr` attributes). `?tt_strips=1` keeps them. The strips still get
`treads.add()` calls every frame (CPU only; three.js does not upload a hidden mesh). To save that, the lead can add in
`js/main.js`: after `treads = new TyreTracks(...)` in `build()`, `if (W.hideStripTracks) treads.mesh.visible = false;`
and in `effects()`, `if (rear && !W.hideStripTracks) treads.add(...)`.

Default: both tiers (one cheap lookup per terrain pixel; no geometry). Switch `?fx=tyre_tracks` / `?nofx=tyre_tracks`.

Stills checked (PC high, 40 s): `cmp4_low.jpg` (top: everything else on, old strip; bottom: persistent ruts of all
four trucks receding over the dune, 6 cm version), `cmp4_top.jpg` (looking down: twin grooves), `sdt12_high_low.jpg`
and `final_high_low.jpg` (final 9 cm depth, all groups' defaults). Phone: `fxcheck` stills `/tmp/fxcheck/Dcnt/tt_low_cam0.jpg`
(player in the swash; mean pixel change 3.1 against `fxall=0`, mostly the hidden strip).

Limits
- At 0.15 m texels the rut is 2 to 3 texels wide: a soft groove with no tread pattern and no raised berm beside it.
- Repeated passes do not deepen a rut (max, not sum).
- Off the 1500 m terrain square nothing is stamped (no wheel goes there).
- CPU: stamping about 0.2 to 0.3 ms per step; upload about 2.9 ms per call every second step on PC high in the sim
  burst, with 26 of 1201 calls over 50 ms (max 308 ms) even with no rendering. I could not tell from here how much of
  that is waiting on the GPU process under SwiftShader; the lead's benchmark in the normal loop should check it.
  `?tt_every=3` or 4 halves the call count further if needed.

## 2. sand_deform (technique 23): PASS on PC high

What it does
- A fine grid around the player (PC high: 48 m square at 0.3 m spacing, 161 x 161 vertices), centred 6 m ahead of the
  player and snapped to 3 m steps, drawn with the terrain's own material and the terrain's own attributes (height,
  normal, shade, track weight, lane, curvature), interpolated with exactly the coarse triangles' split, so outside the
  ruts it is the same surface. Each vertex is pushed down by the rut depth (a 4-tap box over one vertex spacing of the
  tyre_tracks field, so a 0.26 m rut is not missed between vertices), and the normal is the coarse normal tilted by the
  rut slope. With tyre_tracks off it stamps its own CPU-only field the same way.
- No z-fighting, no seams: in the terrain vertex shader, coarse vertices more than 1.5 coarse cells inside the patch
  drop 25 m (no `discard`, so early depth testing still works). Every triangle that moves lies inside the patch, under
  it. In the outer band (5.2 m on PC high) both surfaces coincide and the patch is pulled 1 cm toward the eye, and rut
  depth fades in only where the coarse triangles have fully dropped. Patch vertices are flagged by `aTrack + 2` (the
  vertex shader subtracts it again). 90-degree square projections (live cube map, probe bakes) skip the drop, so
  reflections keep the plain terrain. Works with group E's `terrain_chunks` (stride-1 chunks near the camera; E adds a
  zero `aTC` attribute to my patch, as it does for every other user of the material).
- When the patch moves it shifts what is still inside by whole vertex steps and computes only the new rows and
  columns; stamps update only the vertex rows under them.

Default: PC high on. Phone off: without terrain_chunks the Phone terrain has 6.8 m cells, so the outer band would be
10 m and a useful full-depth area needs a 64 m patch (32,768 triangles at 0.5 m, which is what `?fx=sand_deform` gives
on Phone). With terrain_chunks the near Phone terrain is stride 1 and the patch uses that.

Switch `?fx=sand_deform` / `?nofx=sand_deform`. Options `?sd_size=48 ?sd_step=0.3 ?sd_debug=1` (tints the patch).

Stills checked: `cmp12_rut0_crop.jpg`, `cmp12_rut1_crop.jpg` (same page, same frame, left sand_deform off / right on,
grazing camera 3.5 m from the deepest rut near the player: with the patch the rut has a real edge and its far wall
catches light; off, it is shading only). Seams: `cmp_sdab_high_side.jpg` with `diff_sdab_high_side.png` (difference x6)
and the Phone pair `cmp_sdab_low_side.jpg` / `diff_sdab_low_side.png`: same page, patch on vs off; the differences sit
on the ruts only (mean 1.08 and 0.66 grey levels), with no line along the patch border; on Phone one far dune crest
moves by one pixel. `sd_debug_extent_beach.jpg` shows the patch extent (`?sd_debug=1`), `all3_high_side.jpg` the
first version after the pit-wall fix.

A bug found and fixed on the way: several simulation steps between two renders (as in `window.__game.sim`) turned the
full re-upload after a recentre into a partial one (later row updates set update ranges), so the GPU kept the old
patch while the terrain had already dropped under the new one: pit walls in the stills. Fixed with a flag cleared in
the attribute's `onUploadCallback`.

Limits
- 0.3 m vertices against a 0.26 to 0.36 m rut: the groove is a soft trench, its fine detail comes from tyre_tracks'
  normals. No berms.
- Only around the player. Rivals far from the player get tyre_tracks shading only.
- The cube-map exception keys on `projectionMatrix[1][1] == 1`; any other 90-degree square camera added later would
  also see the plain terrain (harmless).
- CPU: 1.4 ms per step (sim burst, shared CPU) after the shift and per-stamp updates (5.1 ms before).
- If group E later draws near chunks coarser than stride 1, the margin must follow (it is computed once from the
  stride that is drawn near the player).

## 3. wind_sand (technique 32): PARTIAL

What it does
- A fixed pool (PC high 400, Phone 140) of thin camera-facing ribbons stretched along their velocity, one instanced
  draw call, around a point 22 m ahead of the camera (45 m radius). The wind is the dunes' own: windward faces rise
  toward +(0.94, 0.34) and slip faces drop on that side, so sand blows that way; gusts vary the speed slowly.
- Deterministic spawns (mulberry32 seed 3232, rejection sampling): emission weight from the baked curvature (`hf.C`) and
  height for crests, the dry beach band (0.4 to 3.2 m), and a little on all dry ground; nothing on wet sand or in the
  swash. Sharp high crests send up plumes that lift less than a metre and keep their height where the slip face drops
  away (so the sand visibly leaves the crest); elsewhere streamers skim 3 to 15 cm above the sand.
- Lit with the dust particles' sun colour, scene fog (and A's height_fog chunk). Soft head, tail and sides, faint
  lengthwise filaments; none within 5 m of the eye, thinned out from 35 m, gone by 60 m.

Default: both tiers (one draw call; Phone 140 ribbons). Switch `?fx=wind_sand` / `?nofx=wind_sand`.
Options `?ws_n=400 ?ws_wind=7 ?ws_alpha=1`.

Tuning history (honest): the first version was invisible in stills (ribbons 11 % at their densest); at 8x opacity
they rendered as expected (`ws_first_version_x8_opacity.jpg`). The second version veiled the view at eye height (wide plume
ribbons near the camera: barrels and far dunes washed out, `cmp5_side.jpg`, mean pixel change 6.7). The final version
keeps the plumes narrow and low; barrels stay crisp (`cmp6_ws_side.jpg`; its pixel difference is mostly the pose
shift between page loads), and on the crest view (`cmp6_ws_crest.jpg`, crop, side-on to the wind, 30 m from a crest)
faint wisps cross the slope and the crest line; mean pixel change 2.5 on that crop. `final_high_crest.jpg` is the same
view with every group's defaults. No dust storm.

Why PARTIAL: it works, costs about 0.3 ms per step and one draw call, and reads as faint moving sand, but in stills it
is subtle and the crest plumes against the sky are weak. Motion makes it more visible than stills do; I could not
check motion here. The lead may want to raise `?ws_alpha` after seeing it move.

Limits: no lighting from the sun direction beyond the shared colour (no backlit glow); no interaction with trucks;
ribbons are flat and can show their edge when the camera looks straight along the wind.

## Files

Created or changed (all mine per the brief):
- `js/tech/tyre_tracks.js` (also exports `TrackField`, `TrackStamper`, `TT_DEPTH`, used by sand_deform)
- `js/tech/sand_deform.js`
- `js/tech/wind_sand.js`
- `tools/bake/tyre_tracks/stills.mjs` (look-dev stills: cameras in the player's frame, `CLEARFX=1`, `CREST=1`,
  `RUTCAM=1` with a same-page sand_deform A/B, `TIME=1` CPU timing, counts)
- `tools/bake/tyre_tracks/stills/*.jpg|png` (17 comparison stills, 1 MB)
- `docs/phase3/D_groundfx.md`, `docs/phase3/D_groundfx.progress`

No baked data (`assets/` untouched).

## Notes for the lead (outside my files, not made)
1. Optional: in `js/main.js`, skip the strip tracks when `W.hideStripTracks` is set (see section 1).
2. Shared globals on `ctx.W`: `__ttField`, `__ttStamper` (track field), `tyreTracks`, `sandDeform` (stats, and
   `sandDeform.set(false)` for same-page A/B), `windSand` (stats), `hideStripTracks`.
3. The sim is not exactly repeatable between page loads at the moment: the player's position at 40 s differed by up to
   1.5 m between runs (for example 268.61 vs 269.70 in x with only sand_deform toggled, 268.92 in three other runs).
   My modules only read the car state, so I suspect a timing-dependent module, but I did not establish the cause.
   Same-page A/B (sand_deform) avoids it.
4. fxcheck's 30 s screenshot timeout is too short for PC high under the current shared load.
