# Phase 3 report: 22 switchable techniques (dev branch)

Date: 2026-12-26. Branch `dev`. Nothing merged to `main` or published. Look kept to the Qatar beach-and-dune rally (no Mad Max elements, per Gt).
Machine: 4 vCPU Xeon 2.30 GHz, 15 GB RAM, no GPU. Renderer: ANGLE / SwiftShader (Vulkan 1.3.0, Subzero), headless Chromium 131, 1280 x 720.

## Switches
Every technique is one module in `js/tech/<id>.js`, registered through `js/tech/index.js`; `js/features.js` decides what is on.
- `?fx=a,b` force on, `?nofx=a,b` force off, `?fxall=0` everything off (= Phase 2 build), `?fxall=1` everything on.
- `localStorage safina.fx = {"id": true|false}` remembers a choice per device.
- Otherwise each module's own default for the tier applies (table below).
- Extra: `?drs_fixed=1` pins dynamic resolution to full size (used for every per-technique benchmark).

Hooks added to the game (no gameplay, physics or control code changed): `early / init / frame` lifecycle calls in `js/main.js`, GLSL splice points and a pre-pass list in `js/post.js`. `setupCSM` now keeps extended shader cache keys; the live cube map is skipped when baked probes are on.

## The 22 techniques

| # | id | What it does | Default Phone / PC high | Status |
|---|---|---|---|---|
| 9 | lightmap | 1024² baked AO + sun shadow (midday, golden) from exact game heights | on / on | PASS |
| 12 | triplanar | X/Z projections on steep slip faces only | off / on | PASS (modest) |
| 13 | splatmap | baked RGBA terrain layer weights | on / on | PARTIAL: visible change small |
| 28 | height_fog | ground-hugging coastal haze, falls off with height | on / on | PASS |
| LD10 | volumetric_fog | quarter-res ray-marched haze with sun in-scatter | off / on | PASS |
| LD7 | planar_reflection | mirrored low-res pass on sea and wet swash sand | off / on | PASS (subtle from chase cam) |
| LD8 | caustics | procedural light web under 0–1.4 m of water, band on wading trucks | on / on | PASS |
| 17 | reflection_probes | 14 cube probes baked at load, trucks blend the nearest two; replaces live cube map | on / on | PASS |
| LD9 | rim_light | sun/sky-tinted Fresnel rim on trucks | on / on | PASS |
| LD3 | roughness_split | chrome stays mirror-like, dusty/oxidised metal goes matte | on / on | PARTIAL: little bare metal on these trucks |
| 31 | truck_dirt | per-truck dust and mud from soft sand, speed, landings; sea washes it, wetness dries | on / on | PASS |
| LD6 | flag_sss | back-lit glow through the flags | on / on | PASS |
| LD11 | bloom | HDR threshold 1.0, quarter/eighth-res chain; lamps, sea glints, sun | off / on | PASS |
| 26 | exhaust_haze | shimmer only behind each truck's exhaust and engine | off / on | PASS (hard to see in stills by nature) |
| 22 | tyre_tracks | ruts pressed into a world-space track map for the whole race, washed by the swash | on / on | PASS |
| 23 | sand_deform | 48 m, 0.3 m-spaced patch under the player pushes ruts into real geometry | off / on | PASS on PC high |
| 32 | wind_sand | sand streamers off crests and across the beach, one draw call | on / on | PARTIAL: faint |
| 33 | impostors | far palms, shrubs, crowd as billboards captured at load | on / on | PASS |
| 35 | terrain_chunks | 11 x 11 terrain chunks, 4 detail levels, geomorphing, streaming | **off / off** | PASS functionally, FAIL on the CPU budget (see below) |
| 36 | lod | LOD1 GLBs for far rival trucks, LOD for barriers and props | on / on | PASS |
| 37 | distance_cull | per-object maximum draw distance | on / on | PASS |
| 38 | dynamic_res | frame-time controller, scale 0.5–1.0 with hysteresis | on / on | PASS (sits at its 0.5 floor in SwiftShader) |

Totals: 19 PASS, 3 PARTIAL, terrain_chunks fails the CPU budget and ships off.
Still BLOCKED from the plan: 1 photoscanned assets, 2 photographic PBR textures, 4 photographic HDRI, 40 photogrammetry meshes (Poly Haven / ambientCG unreachable from this session; files listed in `assets/ASSET-MANIFEST.md`).
Done in Phase 2: 3 Blender vehicles, 5 and 6 erosion, 8 baked AO on trucks, 15 texture atlas (truck swatches).

Zero page errors and zero console errors in combined runs: Phone defaults, PC high defaults, `fxall=0`, `fxall=1`, and the code-built trucks (`glbtrucks=0`).

## Benchmarks (real time, chase camera unless noted)

### Final: Phase 2 build vs Phase 3 defaults (`tools/bench_phase3_final.jsonl`)
| Tier | Build | Avg FPS | p95 frame | 1% low | Draw calls | Triangles | RSS | Render scale |
|---|---|---|---|---|---|---|---|---|
| Phone | Phase 2 (`fxall=0`) | 1.25 | 917 ms | 1.02 | 264 | 540k | 543 MB | 1.0 |
| Phone | Phase 3 defaults, full res | 1.02 | 2083 ms | 0.48 | 271 | 402k | 611 MB | 1.0 |
| Phone | Phase 3 defaults, dynamic res | **3.15** | 633 ms | 1.50 | 272 | 402k | 591 MB | 0.5 |
| Phone | same, cockpit camera | 2.36 | 867 ms | 1.11 | 248 | 379k | 591 MB | 0.5 |
| PC high | Phase 2 | 0.43 | 4833 ms | 0.21 | 504 | 2.21M | 890 MB | 1.0 |
| PC high | Phase 3 defaults, full res | 0.33 | 6116 ms | 0.16 | 562 | 1.47M | 990 MB | 1.0 |
| PC high | Phase 3 defaults, dynamic res | **0.69** | 1650 ms | 0.32 | 563 | 1.47M | 949 MB | 0.5 |

At full resolution the Phase 3 defaults are about 18% (Phone) and 23% (PC high) slower than Phase 2. Dynamic resolution at its 0.5 floor more than recovers it (2.5x and 1.6x the Phase 2 build), but that is a lower-resolution image. Neither tier is near the 25–30 FPS target; that is Phase 5.

### Where the cost is (Phone, `tools/bench_phase3_groups.jsonl`, each group alone vs interleaved Phase 2 runs at 1.28–1.37 FPS)
| Group alone | FPS |
|---|---|
| Terrain and fog (lightmap, splatmap, height_fog) | 1.34 |
| Water (reflection_probes, caustics) | 1.22 |
| Trucks (rim_light, roughness_split, truck_dirt, flag_sss) | 1.23 |
| Ground (tyre_tracks, wind_sand) | 1.27 (p95 1.75 s: track-map uploads cause occasional stalls) |
| Performance group | 1.06 |
| terrain_chunks alone | 1.01 (also 1.03 / 1.09 without its normal texture) |
| lod alone / impostors alone / distance_cull alone | 1.35 / 1.35 / 1.31 |

Findings:
- terrain_chunks costs ~20–25% on Phone: its ~60 extra draw calls are expensive in SwiftShader, and removing its per-pixel normal texture did not help. It is off by default.
- lod, impostors and distance_cull cut triangles (up to 14% alone, 26% together with the rest) but do not move frame rate: in software rendering, pixel shading and per-draw overhead dominate, not triangle count.
- Each look group alone is within noise; together they cost the remaining ~18% at full resolution. Leave-one-out runs (`tools/bench_phase3.jsonl`, 49 runs) could not pin it to one technique: each removal landed inside the run-to-run spread.
- Run-to-run spread: the same Phase 2 build measured 1.03 to 1.39 FPS on Phone across the session (about ±15%). Single-technique differences smaller than that are not claimed.

## Files
- `js/features.js`, `js/tech/index.js`, `js/tech/all.js`, `js/tech/<22 ids>.js`
- Bakes: `assets/terrain/lightmap_1024.png`, `splat_1024.png` (+ meta json); `assets/trucks/*_lod1.pack.glb`; probes are baked at load.
- Builder reports: `docs/phase3/A_terrain.md`, `B_water.md`, `C_trucks.md`, `D_groundfx.md`, `E_perf.md`; on/off stills under `tools/bake/<id>/`.
- Tools: `tools/fxcheck.mjs` (functional check), `tools/bench3.mjs` and `tools/bench3.sh` (benchmark sweep), results `tools/bench_phase3*.jsonl`.

## Provenance
All techniques, bakes and LODs are generated by our own code from the game's own data. No third-party assets, no downloads, no paid services. LOD1 meshes made with gltfpack 1.3 (MIT).

## Open decisions for Gt
1. Keep dynamic resolution on by default? It is the only thing that raised frame rate, at the cost of a half-resolution image in software rendering. It only lowers resolution while frames miss its 30 FPS target; behaviour on a GPU is untested here.
2. Phase 4 (the 250 m test environment) next, or go straight to Phase 5 CPU optimisation given the frame-rate gap?
