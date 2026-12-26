# Phase 1 report: baseline preserved and measured

Date: 2026-12-26 00:10 UTC (Dec 26, 05:40 Mumbai). No game code changed in this phase. Every number below was measured in this session; nothing is estimated unless it says so.

## 1. Baseline and branches

A git repository now lives in `desert-racer/` (a copy is in `/mnt/project-files/desert-racer-repo.bundle`, which `git clone` can open).

| Ref | What it holds |
|---|---|
| `main`, tag `baseline-v1` | The published build, artifact version 1798231676-5abb. All 18 files match the published artifact's SHA-256 list. Nothing goes onto `main` without your approval |
| `dev` (checked out) | `main` plus the Phase 0 and Phase 1 documents. This is where Phase 2 work would start |
| `wip/truck-match` | The paused work matching the four trucks to your photos. Unpublished, not merged |

The game folder's working copy is `dev`, so its code is the published build again. The paused truck edits are only on their branch. Nothing has been pushed anywhere: no GitHub repository is connected to this project.

## 2. Gameplay footage (in `footage/baseline-v1/`)

Two kinds, labelled on every frame so they cannot be confused:

- **Frame-stepped:** the real game and renderer, with the clock advanced exactly 1/30 s per frame and each frame saved. It plays at true race speed, but it is **not** real-time: each frame took about 1 to 1.4 s to render.
  - `phone_chase_framestepped_20s.mp4` (20 s, from race time 4.4 s to 25 s)
  - `phone_cockpit_framestepped_20s.mp4` (20 s, same span)
- **Real-time:** the game on its normal clock in SwiftShader, recorded as the screen updated. This is what a player on software rendering would see.
  - `phone_chase_realtime_from_start.mp4` (56 s) and `phone_cockpit_realtime_from_start.mp4` (26 s): started at the countdown. After 60 s of real time the race had still not started.
  - `phone_chase_realtime_midrace.mp4` (56 s) and `phone_cockpit_realtime_midrace.mp4` (25 s): the race was advanced 12 s without drawing, then recorded. In 60 s of real time the race moved on 2.8 s; in 30 s it moved 1.5 s.
- `phone_vs_pchigh_stills.jpg`: the same race moment (race time about 15.7 s) on both settings and both cameras. The race is deterministic under a fixed time step, so both settings show the same positions and speeds.

The recordings used Chromium's DevTools screencast and the system FFmpeg; Playwright's own video recorder needs an FFmpeg download that isn't available here.

PC high footage is only in the stills: a 20 s frame-stepped PC high clip would take about 25 minutes to render here. I can add one if you want it.

## 3. Benchmarks (CPU software rendering)

Setup: headless Chromium 131 with SwiftShader (renderer string `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`), GPU work running inside the browser process (`--in-process-gpu`), 1280×720 at pixel ratio 1, 4 vCPU Xeon @ 2.30 GHz, AI driving the player's truck, sample taken after the countdown.

### 60 s runs (Phase 1)

| Setting | Camera | Avg FPS | 1% low FPS | 95th pct frame | Draw calls / frame | Triangles / frame | JS heap | Browser RSS | CPU busy (cores) | of which SwiftShader process | Time in the game's frame code |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Phone | chase | 1.14 | 1.02 | 933 ms | 327 | 480,229 | 24 MB | 469 MB | 3.86 | 3.82 | 4.6 ms |
| Phone | cockpit | 0.92 | 0.35 | 2,267 ms | 291 | 458,379 | 24 MB | 470 MB | 3.86 | 3.83 | 28.9 ms |
| PC high | chase | 0.38 | 0.18 | 5,550 ms | 645 | 2,102,423 | 34 MB | 714 MB | 3.69 | 3.83 | 70.7 ms |
| PC high | cockpit | 0.36 | 0.13 | 5,500 ms | 573 | 2,045,152 | 34 MB | 721 MB | 3.71 | 3.85 | 241.3 ms |

Frames in each 60 s sample: 68, 57, 23 and 22, so the 1% low and 95th percentile rest on very few frames.

### Run-to-run spread

The same Phone chase test gave 1.52 FPS in a 20 s run earlier the same evening (Phase 0) and 1.14 FPS here; PC high gave 0.52 and 0.38. The machine is a shared cloud VM, so expect about ±25 % between runs. Comparisons in later phases should be run back to back in one session.

### What the numbers say

- **Almost all the time is rasterization in SwiftShader.** The game's own frame code (physics, AI, particles, submitting draws) takes 4.6 ms of an 876 ms Phone frame; SwiftShader keeps all 4 cores busy the whole time. On PC high the frame code rises to 70–240 ms because some WebGL calls block on the rasterizer (cube-map reflections and mipmap updates); that time is still rendering, not game logic.
- **The game slows down instead of dropping frames.** Each frame's time step is capped at 1/25 s, so at about 1 FPS the race advances about 5 % of real time (measured: 2.8 s of race in 60 s). In software rendering the game is not playable as a race, only as a slow-motion demo.
- **Draw calls are not the bottleneck; pixels and triangles are.** From the Phase 0 bare-scene test: about 54 FPS for a light PBR scene, 19.7 FPS at 500,000 triangles, 11.9 FPS with one shadow map added.

## 4. Technique audit

Full table in `TECHNIQUE-AUDIT.md`. Of your 40 techniques, the baseline has 16 genuine, 6 approximated, 6 incomplete and 12 missing.

- **Genuine:** clearcoat flake paint, parallax sand (PC high), leaf translucency, cascaded shadows, procedural ripples, CPU particles, billboard dust, god rays, object motion blur, sky scattering, instancing, pooling, procedural heightmap, normal and micro-normal maps, detail blending.
- **Approximated:** HDRI lighting (analytic sky instead), baked AO (vertex curvature instead), splatting (analytic masks), reflection probes (live, not baked), heat haze (full screen, not local), dirt accumulation (one timer for every truck).
- **Incomplete:** lightmaps (vertex sun shadow only), tyre tracks (fade out), height fog (distance only), LOD, culling, dynamic resolution (one-off drop).
- **Missing:** photoscans, photographic PBR, Blender trucks, both erosions, triplanar, atlas, sand displacement, wind-blown sand, impostors, terrain streaming, photogrammetry meshes.

## 5. What this means for Phase 2

Your "Testing only" answer makes software rendering the validation floor. On that floor, the baseline renderer has to get about 20 to 26 times faster to reach 25–30 FPS at 720p. Adding photographic assets will not cost much CPU by itself (textures are sampled per pixel either way), but it will not make anything faster. Speed has to come from fewer triangles, baked lighting in place of live shadows, and a lighter post pass in the CPU Performance profile.

Phase 2 waits for your go-ahead. Poly Haven and ambientCG are still blocked from here, so the photographic files in the manifest have to reach the project folder from your side first.
