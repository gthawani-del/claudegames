# Phase 3, group E_perf: impostors, terrain chunks, LOD, distance culling, dynamic resolution

Builder group E_perf, 26 Dec 2026, branch `dev`. No git commands run, nothing downloaded, nothing installed.
No frame-rate numbers here (the brief forbids them; the machine was shared, load average 14 to 24 during my runs).
Draw calls and triangles are `renderer.info` for one whole frame (main pass, every shadow cascade, the PC-high velocity and
dust passes, reflections), 1280x720, SwiftShader.

## Summary

| # | id | Default Phone / PC high | Status |
|---|----|----|----|
| 33 | `impostors` | on / on | PASS (limits: palm crown shadow, no frond detail at angle) |
| 35 | `terrain_chunks` | on / on | PASS |
| 36 | `lod` | on / on | PASS (trucks need the GLB trucks; code-built trucks get no truck LOD) |
| 37 | `distance_cull` | on / on | PASS |
| 38 | `dynamic_res` | on / on | PASS (sits at its 0.5 floor in SwiftShader, as expected) |

Switches: `?fx=<id>` / `?nofx=<id>` (js/features.js); `?fxall=0` turns every Phase 3 technique off.

Zero page errors and zero console errors or warnings from these five modules in every run: each alone at both tiers,
all five together at both tiers, the tier defaults, the defaults with all five off, and `fxall=1`. The single-module runs
were made before the last three changes (terrain_chunks normal texture and PC-high distances, the dynamic_res pause
guard); the final code was re-run alone for terrain_chunks (Phone), all five together (PC high), and with every group's
defaults (both tiers), all clean.
One exception that is **not** from E_perf: between about 04:24 and 05:00, Q=high runs with group C's `truck_dirt` on
(defaults, fxall=1, and also the defaults with all five E_perf modules off) logged a shader compile error
`'uTD_Mode' : undeclared identifier` (truck_dirt's fragment code used `uTD_Mode`, declared only in its vertex code).
truck_dirt.js was being edited at the time; it now declares it in both stages and the later Q=high defaults run (all
22 modules) was clean. I did not touch it.

## Draw calls and triangles

`tools/bake/distance_cull/counts.mjs`: same start as fxcheck (race on autopilot, 18.6 s, player on the beach at about
x=14..25, z=-262, chase camera), deterministic `Math.random`, counted over 6 consecutive frames (min / mean / max, because
some passes run only every 2nd or 6th frame). Means below; `dynamic_res` does not change these counts (it changes pixels).

| Run | Q=low calls / tris (mean) | Q=high calls / tris (mean; min-max) |
|---|---|---|
| fxall=0 (baseline) | 120 / 392,008 | 279 / 1,896,910 (1,829,806-2,232,426) |
| fx=impostors | 120 / 388,060 (-3,948) | 278 / 1,745,144 (-151,766) |
| fx=terrain_chunks | 167 / 338,848 (-53,160) | 327 / 1,575,956 (-320,954); first distances 327 / 1,557,842 |
| fx=lod | 120 / 318,103 (-73,905) | 272 / 1,019,180 (-877,730) |
| fx=distance_cull | 120 / 388,678 (-3,330) | 280 / 1,806,068 (-90,842) |
| fx=dynamic_res | 120 / 392,008 (0) | 280 / 1,897,076 (0; run before the pause-guard fix, scale stayed 1) |
| all five (drs pinned to 1) | 167 / 259,977 (**-34 %**) | 317 / 534,523 (**-72 %**) (467,248-870,882); first distances 316 / 517,172 |
| defaults, all groups | 167 / 254,178 | 319 / 528,919 (first terrain distances) |
| defaults, E_perf off | 121 / 386,209 | 282 / 1,908,660 |
| fxall=1 | 183 / 312,308 (286,947-363,031) | 319 / 528,157 (first terrain distances) |

The gains depend on where the camera is. At this spot every tyre stack is far away (all at LOD2) and the crowd and palms
are beyond the impostor distance; near the start camp more of them are real meshes.

Fixed views with every group's defaults (`drs_fixed=1`, so pixels are equal), E_perf off -> on, one frame
(`tools/bake/terrain_chunks/views.mjs`; the HUD is hidden):

| view | Phone calls / tris | PC high calls / tris |
|---|---|---|
| aerial (260 m up, offshore) | 163 / 330,602 -> 224 / 123,725 | 489 / 1,977,630 -> 559 / 430,348 |
| chase | 120 / 386,208 -> 165 / 253,691 | 263 / 1,827,076 -> 299 / 507,470 |
| start camp (crowd, palms, tents, tyres) | 190 / 393,562 -> 263 / 166,425 | 525 / 2,187,910 -> 617 / 851,584 |

Mean absolute pixel difference of those stills, E_perf off vs on: Phone aerial 1.09, chase 3.80 (spray and dust are
random), camp 0.88; PC high aerial 1.39, chase 3.07, camp 0.44.

## 1. impostors (technique 33)

**What it does.** At load, the real geometry and textures of the date palms (trunk + fronds together), the crowd and the
camels are rendered with a render-to-texture from 8 directions around their vertical axis (orthographic, horizontal
view) into two atlases per prop: albedo (sRGB, mipmapped) and normals in the capture camera's frame, with a leaf
translucency mask in the normal atlas' alpha. Far instances are drawn as one InstancedMesh of 2-triangle quads per prop
that turn about the vertical axis to face the camera; each pixel blends the two captured directions nearest to the
camera's direction relative to that instance's own yaw, and is lit as a MeshStandardMaterial with the captured normal
(so time of day, cascaded shadows, fog and the frond translucency from flora.js still apply). Instance colours (crowd
clothing) carry over. The billboards cast shadows through a matching depth material.
The real instanced meshes keep only the instances near the camera. **Crossover:** in a 20-30 m band both are drawn with
complementary screen-door dithering driven by a per-instance fade value (the real mesh discards exactly the pixels the
impostor keeps), so nothing pops.

| prop | atlas (8 views) | real below / impostor beyond: Phone | PC high |
|---|---|---|---|
| palms (12 / 26) | 1920 x 256 | 60 / 80 m | 100 / 130 m |
| crowd (130 / 320) | 352 x 128 | 45 / 65 m | 70 / 95 m |
| camels (14) | 1280 x 128 | 60 / 80 m | 90 / 120 m |

**Default:** on for both tiers: a palm is 1,148 triangles (Phone and PC high), a person 136, a camel 96, an impostor 2.
At the counting spot it saves 3,948 triangles on Phone and 151,766 on PC high (the PC crowd and palms also cast shadows
into 4 cascades). In the start-camp views on PC high, 8-15 of 26 palms and 58-145 of 320 people were still real.
**Switch:** `?fx=impostors` / `?nofx=impostors`. Options: `?imp_dist=1.5` (scales the distances), `?imp_debug=1`
(tints impostors magenta). **Files:** `js/tech/impostors.js`.

**Limits.** A vertical billboard's shadow is the prop's side silhouette, so a far palm's crown casts a thin line instead
of a star (trunk shadows are right); real palms near the camera keep their real shadows. The fronds' 3D spread is lost
when you look at an impostor from far above (the captures are horizontal). Inside the crossover band the dithering is
visible as a stipple if you look for it at close range (checked with the band forced to 27-36 m); at the real band
distances it is a few pixels. The capture costs a few render calls at load (not timed, see brief).

## 2. terrain_chunks (technique 35)

**What it does.** The 1500 m terrain is drawn as 11 x 11 chunks of 40 x 40 heightfield cells (136 m) instead of one
mesh, so the renderer frustum-culls each chunk and sorts them front to back. Each chunk is built on demand at stride
1, 2, 4 or 8 cells (40 is divisible by all four), chosen from the camera's distance to the chunk with hysteresis; a few
chunks are built per frame (3 Phone, 4 PC high; everything needed on the first frame), finer levels are released 6 s
after they were last drawn, and the stride-8 level of every chunk is always kept.
- **Heights:** every vertex is a heightfield sample and stride-1 cells use the same diagonal as `ground.height()`, so
  near the camera the drawn surface is exactly the physics surface (on Phone this is new: the old Phone mesh was stride 2
  everywhere).
- **No popping:** each vertex carries the height of the next coarser level at its position (same triangle
  interpolation) and blends toward it by its own distance to the camera (geomorphing), finishing before its chunk
  switches. The level distances are spaced so neighbouring chunks agree along their shared edge (rule checked at load:
  `R[i] + H + 193 m < R[i+1] - H - M`). Skirts (a strip hanging down from every chunk edge, both windings, as deep as the
  worst edge error plus 0.5 m) cover the small cracks that remain while a chunk waits for its new level.
- **Same look:** a half-float normal texture holds the vertex normals of the mesh the tier drew before (stride 1 on PC
  high, stride 2 on Phone, the same area-weighted sum as `computeVertexNormals`), and the chunks read it per pixel
  (bilinear, no mipmaps, like per-pixel interpolation of vertex normals), so the shading keeps its detail between the
  vertices of a coarse level and does not change when a chunk changes level (`vNormal` is redirected in the terrain
  fragment shader, so the sand slope colouring and other groups' patches see it too). One texture fetch per terrain
  pixel; `?tc_nmap=0` falls back to vertex normals; `aTrack`, `aLat`, `aCurv` come from the heightfield as in
  `buildTerrainMesh`; `aShade` is copied from the hidden main terrain mesh each time `applyTime` re-bakes it.
  It draws with `ctx.terrainMat` itself, so every patch from groups A, B and D applies; the material gets one vertex
  attribute `aTC` (coarse-height delta, morph start, morph end) and every other mesh drawn with it (main terrain, outer
  ring, the PC-high reflection terrain, sand_deform's patch) gets a zero `aTC`. `vWp` follows the morphed height.

Level distances (camera to the chunk's box, metres): Phone stride 1 to 130, 2 to 440, 4 to 900, 8 beyond; PC high
stride 1 to 250, 2 to 650, 4 to 1300, 8 beyond (raised from 200/520/1050 after the PC-high aerial still showed softer far
dunes). Morph band 80 m, hysteresis 12 m (Phone) / 15 m (PC high).

**Default:** on for both tiers. Terrain triangles in all chunks before culling, at the counting spot: Phone 99,940 (old
mesh 96,800, but now stride 1 near the car), PC high 162,240 with the final distances (113,940-125,050 with the first;
old mesh 387,200). Whole-frame triangles at the counting spot: Phone -53,160 (+47 draw calls); PC high -320,954 with the
final distances (-339,068 with the first), +48 draw calls. **Switch:** `?fx=terrain_chunks` /
`?nofx=terrain_chunks`. Options: `?tc_debug=1` tints chunks by level (red 1, green 2, blue 4, yellow 8, morph off),
`?tc_lod=0` forces stride 1 everywhere. **Files:** `js/tech/terrain_chunks.js`.

**Limits.** More draw calls (+30 to +100 depending on the view; 11 x 11 was chosen to keep that moderate). From high
above (aerial still, camera 260 m up), far dune silhouettes and crest lines sit slightly differently because the
heights between coarse vertices are interpolated (the normal texture keeps the shading pattern itself), and with
`lightmap` off the per-vertex dune shadow and with `splatmap` off the crest/hollow tint are coarser there; with the
default `lightmap` and `splatmap` those come from their textures instead. Mean absolute pixel difference against
`fxall=0` (Phone): dune view 1.22, low dune view 1.10, aerial 2.46 (misregistered fine detail); PC high (first version,
before the normal texture): dune 0.36, low 0.37. The
morph uses the main camera's position; other cameras that see layer 0 (the probe bakes at load) see the levels chosen for
the main camera. If another module edits `ctx.terrain.geometry` directly, the chunks will not show it (sand_deform
does not: it draws its own patch with the shared material).

## 3. lod (technique 36)

**Trucks.** `tools/bake/lod/make_lod1.py` runs gltfpack on the Blender exports (`/tmp/bl/out/*_body.glb`,
`*_wheel.glb` from tools/blender/stage2.py) with `-si 0.25 -sp -se 0.02` (bodies) and `-si 0.2 -sp -se 0.05` (wheel),
float texture coordinates and meshopt compression, then strips every image from the file (LOD1 draws with the LOD0
materials, so the textures would only be decoded twice).

| file | triangles LOD0 -> LOD1 | size |
|---|---|---|
| saqr_lod1.pack.glb | 8,260 -> 2,072 | 42.8 KB |
| oryx_lod1.pack.glb | 6,576 -> 1,643 | 35.8 KB |
| ghazal_lod1.pack.glb | 7,064 -> 1,777 | 36.6 KB |
| wadi_lod1.pack.glb | 7,228 -> 1,818 | 37.7 KB |
| wheel_lod1.pack.glb | 2,640 -> 1,055 | 9.8 KB |

(LOD0 counts include the glass mesh, as gltfpack reports them.) Plain `-si 0.25` barely simplified (8,260 -> 8,042)
because of the atlas UV seams, hence `-sp` (permissive). At runtime the LOD1 body is added as a sibling of the LOD0 body
under the truck's body node and each LOD1 wheel as a sibling under its wheel-spin node, so they move, steer and spin
exactly like LOD0; physics is untouched. LOD1 meshes take the LOD0 meshes' materials (matched by material name), so the
patches from groups B and C apply; their texture coordinates are mapped into the LOD0 texture transform at load. Rival
trucks switch to LOD1 beyond 45 m (Phone) / 70 m (PC high), 5 m hysteresis; the player's truck always stays LOD0. On
PC high the LOD1 meshes join the truck velocity pass for motion blur.

**Tyre barriers** (the biggest single cost on Phone: 380 stacks x 216 triangles; PC high 411 x 432 with shadows in 4
cascades): three levels per stack, chosen per instance with 5 m hysteresis: the original stack near, a stack with
fewer torus segments (Phone 108, PC 192 triangles) in the middle, and one 7/8-sided capped cylinder (21 / 24
triangles, no shadow) far. Phone 35 / 110 m, PC high 55 / 170 m.

**Default:** on for both tiers. Counting spot: Phone -73,905 triangles, PC high -877,730 triangles and -7 draw calls
(every tyre stack was at the far level there). Rival views (narrow lens behind a rival at 50 and 90 m): Phone
420,620 -> 280,284 and 375,892 -> 232,687 triangles. **Switch:** `?fx=lod` / `?nofx=lod`; `?lod_dist=1.5` scales the
distances. **Files:** `js/tech/lod.js`, `tools/bake/lod/make_lod1.py`, `tools/bake/lod/lod1_stats.json`, new
`assets/trucks/{saqr,oryx,ghazal,wadi,wheel}_lod1.pack.glb` (existing GLBs unchanged).

**Limits.** Truck LOD needs the GLB trucks (`?glbtrucks=0` leaves only the tyre LOD). The LOD1 bodies lose small parts'
roundness and some panel lines (checked at 50 and 90 m through a 6 and 3.3 degree lens: livery, plates, text and lights
read the same; Phone LOD1 at both distances, PC high LOD1 at 90 m, at 50 m it is still LOD0). The tyre switch is not dithered (it happens where a stack is 5 to 15 pixels tall). Far tyre stacks no
longer cast shadows on PC high (beyond 170 m). The make script needs the uncompressed Blender exports in /tmp/bl/out.

## 4. distance_cull (technique 37)

**What it does.** Per-object maximum draw distance, plus frustum culling where objects had opted out:
- Instanced props: shrubs, course flags and poles, and the crowd and camels when `impostors` is off. Every instance
  beyond its maximum distance is removed from the instance buffer (so it is skipped in the main pass and in every shadow
  cascade); instances in the last 40 m (Phone) / 50 m (PC high) shrink into the ground, so nothing pops. Kept instances
  are packed to the front and the mesh's bounding sphere is recomputed, so the renderer can frustum-cull a whole set when
  it is all behind the camera (before, one sphere covered the whole course). Re-packed when the camera moves 2 m.
  Distances, Phone / PC high: shrubs 220 / 380 m, flags 260 / 450 m, crowd 170 / 280 m, camels 420 / 650 m.
- Tents: hidden beyond 420 / 700 m.
- Dust and spray particles: particles beyond 260 / 420 m get size 0 (fading over the last 30 %), and the point cloud gets
  a bounding sphere of its live particles every frame, so it is frustum-culled (it was `frustumCulled = false`); this
  matters in the hood and cockpit views, where the player's own dust is behind the camera.
- Left as they are: the sky dome and the full-screen quads (must stay unculled), and the tyre-track ribbon (its live
  segments span the whole course, so a bounding sphere would never cull it).

**Default:** on for both tiers. Counting spot: Phone -3,330, PC high -90,842 triangles (shrubs kept 9-11 of 180 on
Phone, 133-134 of 520 on PC high). **Switch:** `?fx=distance_cull` / `?nofx=distance_cull`; `?dc_scale=1.5` scales every
distance. **Files:** `js/tech/distance_cull.js` (also holds the instance router and prop finder the other E_perf
modules import), `tools/bake/distance_cull/census.mjs` (per-mesh triangle census), `tools/bake/distance_cull/counts.mjs`.

**Limits.** The props are recognised by their materials (colour, roughness, alphaTest), so a change in world.js /
flora.js materials needs the finder updated; when a prop is not found, nothing happens to it. Course flags have no
instances in the current build (see notes).

## 5. dynamic_res (technique 38)

**What it does.** Every frame it measures the real time since the previous frame (`performance.now`) and scales the
render resolution through the renderer's pixel ratio, between a floor and 1.0 of the tier's own pixel ratio, then calls
`ctx.resize()`, so the post buffers, cascade frustums and every module that sizes its targets from `post.rt` follow.
Smoothing: exponential average with a 250 ms time constant. Down: when the average is over 108 % of the target, the scale
jumps toward `scale * sqrt(target / average)` (pixels go with the square), at most 25 % per step and at most every 250 ms.
Up: only after 1.5 s under 80 % of the target, one 0.05 step at a time; a drop that follows a raise doubles that wait (up
to 12 s), and the wait resets after 10 s without a drop. Between 80 % and 108 % nothing changes. Steps are quantised to
0.05 so the targets are reallocated only when the scale really moves. If something else changes the pixel ratio
(`applyTier`, the auto-quality check), that becomes the new base. Target 30 FPS (33.3 ms) on both tiers.
`window.__game.W.drs = { scale, base, ratio, emaMs, targetMs, floor, changes, fixed }`.

**Floor: 0.5** (a quarter of the pixels; 640 x 360 at a 1280 x 720 window). Below that the flag and gantry lettering and the
thin poles and palm trunks break up, and the costs that do not scale with pixels (vertex work, shadow maps, game logic)
dominate anyway. In SwiftShader it sits at the floor: seen in the count runs as `scale 0.5` (Phone, defaults) and
`scale 0.5` (PC high, defaults) after the menu ran in real time.
Fix made during testing: frames longer than 2.5 s were first ignored as pauses, so on PC high in SwiftShader (several
seconds per frame under load) it never scaled; the guard is now 20 s.

**Default:** on for both tiers. No triangle or draw-call change (it changes the pixel count). **Switch:**
`?fx=dynamic_res` / `?nofx=dynamic_res`. Options: `?drs_floor=0.5`, `?drs_fps=30`, `?drs_fixed=0.6` (pins the scale, for
benchmarks and stills). **Files:** `js/tech/dynamic_res.js`.

**Limits.** No temporal upscaling: the lower-resolution frame is stretched by the browser, so at the floor the image is
visibly softer. A step costs a reallocation of the post targets (a small hitch), which is why steps are rate-limited.

## Stills checked

fxcheck was used for the first Q=low checks (`/tmp/fxcheck/`); on Q=high its 30 s screenshot timeout expired on the
loaded machine, so the rest were made with my two helpers, which use the same start and virtual clock with long
timeouts and a seeded `Math.random`: `tools/bake/terrain_chunks/views.mjs` (fixed cameras: dune, low, aerial, side,
start camp, camp from 110-160 m, behind a rival at a given distance) and `tools/bake/distance_cull/counts.mjs`.
Comparison sheets (top = without, bottom = with, unless named otherwise), copied from `/tmp/eperf/`:

- terrain_chunks: `tools/bake/terrain_chunks/stills/phone_dune_base_chunks_tint.jpg`, `phone_aerial_base_chunks_tint.jpg`
  (third row: chunks tinted by level), `phone_aerial_base_nmap_vertexnormals.jpg`, `phone_dune_base_nmap_vertexnormals.jpg`
  (base / with normal texture / without), `pchigh_dune_base_chunks.jpg`, `pchigh_lowcam_base_chunks.jpg`,
  `pchigh_aerial_base_chunks_firstdistances.jpg`.
- impostors: `tools/bake/impostors/stills/phone_campfar_base_imp_tint.jpg` (third row magenta = impostors),
  `phone_palms_zoom_base_imp.jpg`, `phone_palms_all_impostor_shadows.jpg` (every palm forced to impostor at 20-30 m:
  trunk shadows right, crown shadow a line), `phone_crossover_band_forced_27_36m.jpg`, `pchigh_camp_mixed.jpg`.
- lod: `tools/bake/lod/stills/phone_rival50_base_lod1.jpg`, `phone_rival90_base_lod1.jpg`, `pchigh_rival90_base_lod1.jpg`,
  `pchigh_rival50_both_lod0.jpg` (left without, right with; the rival positions differ a little between runs).
- distance_cull: `tools/bake/distance_cull/stills/phone_side_base_cull.jpg`, `pchigh_side_base_cull.jpg` (mean pixel
  difference 0.04 and 0.18: the culled shrubs are under a pixel or two), and the all-groups sheets
  `phone_defaults_*_withoutE_withE.jpg`, `pchigh_defaults_*_withoutE_withE.jpg`.
- dynamic_res: `tools/bake/dynamic_res/stills/phone_dune_scale1_vs_0.5.jpg` (left 1.0, right pinned at the 0.5 floor).

## Notes for the lead

- **Course flags are never placed** (not an E_perf change): in world.js `buildProps`, the feather-flag loop starts at
  `s = 30` and steps by 42, and keeps a flag only when `(s / 42 + side) % 2 === 0`; `s / 42` is never an integer, so all
  four flag InstancedMeshes and the pole mesh have 0 instances. distance_cull handles them, but there is nothing to cull.
  Probably meant `((s - 30) / 42 + ...) % 2`.
- `dynamic_res` on by default means fxcheck stills of the defaults are rendered at the 0.5 floor (the menu runs in real
  time before fxcheck switches to its virtual clock, and SwiftShader is slow enough to drop the scale). For look-dev
  comparisons use `&drs_fixed=1`; for benchmarks read `window.__game.W.drs`.
- With `terrain_chunks` on, the main terrain mesh is hidden but kept: main.js `applyTime` still bakes its `aShade` on
  every time-of-day change and the chunks copy it from there (no main.js change needed).
- group D's `sand_deform` already reads `W.tech` to know that terrain_chunks draws stride-1 cells near the player, and
  its patch mesh gets the zero `aTC` attribute from terrain_chunks; I checked both together in the defaults runs.
