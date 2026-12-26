# Phase 6: validation

Branch `dev`. Nothing merged to `main`, nothing published. Date 2026-12-26.

## Verdict

- **Frame-rate target (25–30 FPS at 720p, CPU software rendering): not met.** Best result is CPU Performance at 14.9 FPS (chase) and 13.2 FPS (cockpit). Gt accepted ~15 FPS on Dec 26 and asked for Phase 6.
- **Photorealism: not achieved.** The game is a clean stylised racer. The photographic inputs the plan relies on (photoscans, photo textures, HDRI, photogrammetry) never reached this machine.
- **40 techniques:** 32 PASS, 4 PARTIAL, 1 FAIL, 3 BLOCKED (`TECHNIQUE-STATUS.md`).
- **Physics, gameplay and controls:** unchanged since baseline-v1.
- **One bug found and fixed during validation:** CPU Balanced was rendering cascaded shadow maps that its sand shader never received (no visible shadows, ~90 ms a frame spent). Balanced now uses blob shadows like Performance: 4.26 → 4.99 FPS chase.

## Test machine and renderer

- 4 vCPU Intel Xeon 2.30 GHz, 15 GB RAM, **no GPU**.
- Headless Chromium 131 with `--use-gl=angle --use-angle=swiftshader --in-process-gpu`.
- WebGL renderer string, read from the page in every run: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`.
- Viewport 1280×720, device pixel ratio 1. The AI drives the player truck in every run.

## Recordings (`footage/phase6/`)

All at 1280×720. "Real-time" files are what the screen showed, at the moments it showed it. "Frame-stepped" files advance the game clock exactly 1/30 s per frame and are captured one frame at a time; they show what the game draws, **not how fast it draws it**.

| File | Kind | Length | Notes |
|---|---|---|---|
| `perf_chase_realtime_60s.mp4` | real-time | 59 s | CPU Performance, from the countdown. 534 frames shown = 8.9 FPS while recording. Covers 15.2 s of race time |
| `perf_cockpit_realtime_60s.mp4` | real-time | 58 s | 486 frames = 8.1 FPS. 13.8 s of race |
| `balanced_chase_realtime_60s.mp4` | real-time | 59 s | Fixed Balanced. 258 frames = 4.3 FPS. 6.6 s of race |
| `baseline_phone_chase_realtime_60s.mp4` | real-time | 55 s | Original build (baseline-v1, Phone). 75 frames = 1.25 FPS. Still in the countdown after a minute |
| `perf_chase_framestepped_60s.mp4` | frame-stepped | 60 s | CPU Performance, smooth playback of 60 s of race |
| `perf_cockpit_framestepped_60s.mp4` | frame-stepped | 60 s | same, cockpit |
| `cinematic_chase_framestepped_15s.mp4` | frame-stepped | 15 s | CPU Cinematic. 450 frames took 33 minutes to draw (~3.5 s each) |

Two effects to keep in mind when watching the real-time clips:
1. **The recorder costs frame rate.** The DevTools screencast encodes a JPEG of every frame on the same 4 cores, so CPU Performance shows 8.9 FPS while recording against 14.9 FPS in the benchmark below.
2. **The game slows down when frames are slow.** The physics step is capped at 1/25 s (unchanged since baseline), so below 25 FPS race time runs slower than wall time: at 8.9 FPS, one minute covers about 15 s of race.

## Before and after

`footage/phase6/before_after.jpg`: the original build (baseline-v1, Phone tier) next to CPU Performance, Balanced and Cinematic, at race time 12 s (chase) and 40 s (chase and cockpit). The race is simulated the same way in each build, but rival positions can differ slightly (Cinematic at 40 s).

What it shows:
- The Blender trucks (Phase 2) replace the code-built ones in all three profiles.
- Cinematic has the most depth: cascaded shadows, splatting, triplanar, caustics, bloom, motion blur.
- Performance and Balanced look **flatter on the dunes than the original build**, because their CPU sand shaders drop real-time shadow maps and normal maps. This is the price of their frame rate.
- In the Performance cockpit the dashboard reads as flat red (matte Lambert materials).

Earlier comparisons: `footage/phase2/` (trucks, including **offline Blender Cycles renders**, clearly not gameplay), `footage/phase3/phase2_vs_phase3.jpg`, `footage/phase5/profiles.jpg`.

## Benchmarks (real time, 1280×720)

Sources: `tools/bench_phase1.jsonl` (baseline), `tools/bench_phase5_final.jsonl`, `tools/bench_phase6_balanced.jsonl` (fixed Balanced). 40 s runs for the profiles, 60 s for the baseline.

| Build | Camera | Avg FPS | 1% low FPS | p95 frame | Draw calls | Triangles | RSS | CPU cores busy |
|---|---|---|---|---|---|---|---|---|
| Original build, Phone | chase | 1.14 | 1.02 | 933 ms | 327 | 480k | 469 MB | 3.86 of 4 |
| Original build, Phone | cockpit | 0.92 | 0.35 | 2267 ms | 291 | 458k | 470 MB | 3.86 |
| Original build, PC high | chase | 0.38 | 0.18 | 5550 ms | 645 | 2.10M | 714 MB | 3.69 |
| **CPU Performance** (0.4 res) | chase | **14.86** | 3.79 | 200 ms | 94 | 245k | 541 MB | 3.80 |
| CPU Performance | cockpit | 13.16 | 3.56 | 217 ms | 81 | 238k | 542 MB | 3.83 |
| **CPU Balanced** (0.6 res, fixed) | chase | **4.99** | 1.40 | 550 ms | 123 | 252k | 551 MB | 3.85 |
| CPU Balanced (fixed) | cockpit | 3.38 | 1.08 | 650 ms | 110 | 245k | 550 MB | 3.91 |
| **CPU Cinematic** (full res) | chase | **0.35** | 0.18 | 5633 ms | 562 | 1.48M | 989 MB | 3.82 |
| CPU Cinematic | cockpit | 0.30 | 0.15 | 6600 ms | 500 | 1.43M | 995 MB | 3.81 |

The 1% low and p95 columns above come from rAF intervals. In SwiftShader those are distorted: two or three frames queue and are released together, giving 17, 17, 150 ms patterns. Measured with each frame forced to finish before it is timed (`tools/frames5.mjs FIN=1`):

| Profile (chase) | FPS | Median | p95 | p99 | 1% low | Max |
|---|---|---|---|---|---|---|
| CPU Performance | 15.54 | 63 ms | 78 ms | 105 ms | 9.5 | 143 ms |
| CPU Balanced (fixed) | 3.58 | 283 ms | 331 ms | 354 ms | 2.8 | 354 ms |
| CPU Cinematic | 0.32 | 3095 ms | 3262 ms | 3262 ms | 0.31 | 3262 ms (9 frames) |

CPU: the browser's GPU process (SwiftShader) keeps all 4 cores busy in every configuration (3.7–3.9 cores); the page's own JavaScript (game logic, physics, AI) is about 2–5 ms a frame. Memory is the browser's resident set; SwiftShader keeps textures in system RAM.

## Cost of each major technique

Each switched alone on top of CPU Performance (0.4 res, chase, 25 s per run, `tools/bench_phase6_costs.jsonl`). Reference: 14.1 FPS (the closing reference run; the Phase 5 40 s run gave 14.9). The opening reference run gave 11.0 FPS, right after the 33-minute recording, and is treated as an outlier. Differences under ±15% are inside the run-to-run spread and are **not** claimed as costs.

| Change on top of CPU Performance | FPS | vs 14.1 | Read |
|---|---|---|---|
| + cascaded shadow maps (blob shadows off) | 7.94 | −44% | **Real cost.** Off in P and B |
| − lite sand shader (full sand shader back) | 7.56 | −46% | **Real cost.** The biggest single item |
| − matte trucks (PBR clearcoat back) | 10.70 | −24% | **Real cost** |
| + post-processing chain | 12.39 | −12% | within noise |
| + caustics | 12.51 | −11% | within noise |
| + truck dirt | 12.56 | −11% | within noise |
| − impostors, LOD and distance culling (triangles +32%) | 13.00 | −8% | within noise |
| + height fog | 13.39 | −5% | within noise |
| + rim light | 13.48 | −4% | within noise |
| + wind-blown sand | 13.83 | −2% | within noise |
| + tyre-track map | 13.86 | −2% | within noise |
| − 2-octave clouds (5 octaves back) | 14.05 | 0% | within noise |
| − blob shadows | 14.14 | 0% | within noise |
| + terrain lightmap | 14.22 | +1% | within noise |
| − baked reflection probes | 14.39 | +2% | within noise |

Full-resolution group costs from Phase 3 (Phone tier, `tools/bench_phase3_groups.jsonl`): terrain chunk streaming alone −20 to −25% (draw calls), every look group alone within noise. Frame breakdown from Phase 5 (each part hidden): terrain 40 ms, trucks 27 ms, props 9 ms, sky 8 ms, sea 6 ms, particles 3 ms, and **25 ms left with nothing in the scene** (compositing, HUD, logic).

## Technique status

`TECHNIQUE-STATUS.md`: all 40, with PASS / PARTIAL / FAIL / BLOCKED, which profile uses each, how it is done and its switch.

## Asset provenance and licences

`ASSET-REGISTER.md`: everything shipped (Three.js r170 and addons, MIT; meshopt decoder, MIT; Google Fonts under OFL 1.1; everything else generated by our own code or Blender scripts), reference material that is not shipped (Gt's truck photos, his recording, his look-dev PDF), and the tools used. No paid assets, APIs or services, and no photographic files.

## What could not be validated

- Any real phone, integrated GPU or discrete GPU. Every number here is SwiftShader on 4 CPU cores.
- Sound: not heard; it is synthesised and was not recorded.
- Handling feel: the AI drove every run; no human played it for this report.
- Visual quality against the reference recording beyond side-by-side stills.

## Files added in Phase 6

- `PHASE6-REPORT.md`, `TECHNIQUE-STATUS.md`, `ASSET-REGISTER.md`
- `footage/phase6/*.mp4`, `footage/phase6/before_after.jpg`
- `tools/bench_phase6_costs.jsonl`, `tools/bench_phase6_balanced.jsonl`
- `js/profiles.js`: Balanced shadow fix; `?pshadows=` and `?ppost=` benchmark overrides
- `tools/fxcheck.mjs`: `PORT=` to point at the baseline build
