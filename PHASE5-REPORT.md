# Phase 5: CPU optimisation and three CPU profiles

Branch: `dev` (not main, not published). Commits 009b056 and ab8a628 on top of Phase 3 (904ef16).

## Verdict

> Update in Phase 6: CPU Balanced below was measured with cascaded shadow maps on, which its sand shader did not receive. It now uses blob shadows: 4.99 FPS chase, 3.38 cockpit (`tools/bench_phase6_balanced.jsonl`).

**The 25–30 FPS target at 720p is not met.** The best CPU profile, CPU Performance, runs at **14.9 FPS on the chase camera and 13.2 FPS in the cockpit**: 1280×720 output, rendered internally at 0.4 resolution (512×288), in SwiftShader on 4 vCPU (Xeon 2.3 GHz). That is about 13× the Phase 1 baseline (1.14 FPS). The rest of the gap is a fixed cost of about 25 ms per frame that remains even with every 3D object hidden, plus pixel shading that scales with resolution.

## How it was measured

- Headless Chromium 131, ANGLE on SwiftShader (Vulkan, Subzero), `--in-process-gpu`, 1280×720 viewport, AI driving the player truck.
- `tools/bench3.mjs`: 40 s real-time run per profile and camera (chase = 0, cockpit = 3). It reports average FPS, draw calls, triangles, RSS and CPU cores used.
- `tools/frames5.mjs FIN=1`: same scene, but every frame is forced to finish (a 1-pixel `readPixels`) before it is timed, so per-frame times are real.
- Every number below is from `tools/bench_phase5_final.jsonl`. Run-to-run spread on this machine is about ±15%.

**About the earlier p95 numbers.** Without the sync, SwiftShader lets 2 to 3 frames queue and then releases them together, so frame intervals read 17, 17, 150 ms. That pattern is a timing artefact, not stutter. With each frame synced, CPU Performance frame times are even (median 63 ms, p99 105 ms). The un-synced p95 and 1% low columns are kept for comparison with Phases 1–3, which were measured the same way.

## Results (1280×720 output)

| Profile | Internal res | Camera | Avg FPS | Draw calls | Triangles | RSS MB | CPU cores |
|---|---|---|---|---|---|---|---|
| CPU Performance | 0.4 | chase | **14.86** | 94 | 245k | 541 | 3.80 |
| CPU Performance | 0.4 | cockpit | **13.16** | 81 | 238k | 542 | 3.83 |
| CPU Balanced | 0.6 | chase | 4.26 | 177 | 413k | 586 | 3.83 |
| CPU Balanced | 0.6 | cockpit | 2.64 | 167 | 404k | 602 | 3.88 |
| CPU Cinematic | 1.0 | chase | 0.35 | 562 | 1.48M | 989 | 3.82 |
| CPU Cinematic | 1.0 | cockpit | 0.30 | 500 | 1.43M | 995 | 3.81 |

Synced per-frame times (chase):

| Profile | FPS (synced) | Median ms | p95 ms | p99 ms | 1% low FPS | Max ms |
|---|---|---|---|---|---|---|
| CPU Performance | 15.54 | 63 | 78 | 105 | 9.5 | 143 |
| CPU Balanced | 3.74 | 271 | 292 | 303 | 3.3 | 303 |
| CPU Cinematic | 0.32 | 3095 | 3262 | 3262 | 0.31 | 3262 (9 frames) |

For comparison (Phone tier, full res, chase): Phase 1 baseline 1.14 FPS, Phase 2 1.25, Phase 3 defaults 1.02, Phase 3 with dynamic resolution 3.15.

Choose a profile with `?profile=perf|balanced|cinematic`; it is remembered in `localStorage` (`safina.profile`). `?pscale=` overrides the internal resolution for tests.

## Where the frame time went

CPU Performance at 0.5 internal res, before the material changes, 119 ms per frame. Each part was hidden in turn (`?diag_hide=`, diagnostics only):

| Hidden | Frame ms | Saved |
|---|---|---|
| nothing | 119 | – |
| terrain + outer ring | 79 | 40 |
| trucks | 92 | 27 |
| props, palms, crowd, barriers | 110 | 9 |
| sky | 111 | 8 |
| sea | 113 | 6 |
| particles | 116 | 3 |
| all of the above | 25 | 94 |

The 25 ms left with nothing in the scene is canvas upload, the browser's software compositing of the 1280×720 page and the HUD, and the game logic (about 5 ms, from Phase 1). It caps the game near 40 FPS on this machine before a single triangle is drawn.

## What changed (each is a switchable technique)

| Id | What it does | Where used | Effect |
|---|---|---|---|
| `lite_terrain` | Sand shader with 2–3 texture reads instead of the full stack. In Performance it is **vertex-lit**: colour, sun and sky light per vertex, only the wind ripples per pixel. | Perf (vertex-lit), Balanced (per pixel) | Biggest single gain: terrain went from ~225 ms to ~40 ms of a 720 ms frame |
| `lite_trucks` | Lambert materials on trucks, palms, props and crowd. Keeps the livery, glass and reflection probe. The waving flag keeps its own shader. | Perf | 8.4 → 12.7 FPS at 0.5 res |
| `lite_sky` | 2 cloud noise octaves instead of 5. Same cloud shapes, fewer fine wisps. | Perf, Balanced | +0.4 FPS |
| `blob_shadows` | Soft shadow quad under each truck in place of shadow maps | Perf | Shadow maps cost ~90 ms of a 720 ms frame |
| `truck_batch` | Wheels drawn as 2 instanced calls; rival interiors hidden beyond 30 m | Perf, Balanced | Draw calls 154 → 123, **no FPS change** |
| `sky_last`, `sea_mask` | Sky drawn last behind everything; sea quad cut to cells that can hold water (4114 of 6400) | All profiles | Small, always on |
| HUD blur off | The HUD's frosted-glass `backdrop-filter` forced an extra pass every frame | Perf, Balanced | +1 FPS |
| Post off | No composer pass in Performance | Perf | – |
| `diag` | `?diag_hide=` hides parts of the frame for measuring. Off unless asked. | none | – |

Physics, controls, AI and track are untouched.

## What did not help

- Fewer triangles (terrain stride 4, LOD, impostors): −28% triangles, no FPS change.
- Fewer draw calls (wheel batching): −20% calls, no FPS change.
- Hiding the HUD: no change once its blur was gone.

SwiftShader's cost is pixel shading plus the fixed per-frame cost, as Phase 3 found.

## Visual trade-offs in CPU Performance

See `footage/phase5/profiles.jpg` (all three profiles, chase and cockpit).

- Softer image at 0.4 resolution, upscaled to 720p.
- Flatter sand under the wheels: vertex lighting loses some per-pixel slope shading. Ripples are unchanged.
- Underwater sand is muddier, because caustics are off.
- No real cast shadows, only blobs under the trucks.
- Matte trucks: no clearcoat highlight. In the cockpit the dashboard reads as flat red.

## What would close more of the gap (not done)

1. Internal resolution 0.25–0.33. Measured before the material changes: 0.33 gave 11.9 FPS and 0.25 gave 14.2 FPS, against 8.5 at 0.5. With the current Performance settings 0.33 gives 16.0 FPS. 0.25 has not been re-measured.
2. A smaller output canvas (for example 960×540), which cuts the fixed compositing cost. Output would then be below 720p.
3. Rendering the HUD into the 3D canvas instead of as page elements, to cut compositing.
4. Fewer rival trucks on screen at once. This changes gameplay, so it needs your decision.

## Files

- `js/profiles.js`: the three profiles
- `js/tech/lite_terrain.js`, `lite_trucks.js`, `lite_sky.js`, `blob_shadows.js`, `truck_batch.js`, `sky_last.js`, `sea_mask.js`, `diag.js`
- `tools/bench3.mjs`, `tools/frames5.mjs` (`FIN=1` for synced frames), `tools/prof5.mjs`, `tools/prof5b.mjs`
- `tools/bench_phase5_final.jsonl`: the results above
- `footage/phase5/profiles.jpg`
