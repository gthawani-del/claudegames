# Phase 0 report: tools, asset access and baseline speed

Date: 2026-12-25 (UTC). Session: cloud container, Ubuntu 24.04.5, Intel Xeon @ 2.30 GHz, **4 vCPU** (AVX2 and AVX-512 present), 15 GB RAM, **no GPU** (no /dev/dri, no CUDA). Every result below comes from a command run in this session; logs and outputs are listed at the end. Nothing in the game was changed for this report.

## 1. Tool audit

| Tool | Status | Version | Route that worked (or failed) | Executed test and result | CPU-only? | Dependencies / notes |
|---|---|---|---|---|---|---|
| Three.js | **Available** | r170 (0.170.0) | Already vendored in `lib/three.module.min.js`; npm also works | The game itself runs on it | Yes (renders through SwiftShader here) | none extra |
| SwiftShader | **Available** | Chromium 131 (`@sparticuz/chromium` 131.0.1), ANGLE over Vulkan, SwiftShader Subzero | Bundled in Chromium | WebGL renderer string read from the game: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` | Yes, pure CPU | Uses all 4 cores (3.6–3.9 cores busy while the game runs) |
| Blender 5.3 at `/workspace/tools/blender53` | **Not present** | n/a | `/workspace` does not exist in this container; download.blender.org and blender.org are blocked by the network settings | n/a | n/a | — |
| Blender 5.3 as a Python module (`bpy`) | **Available** | 5.3.1, build 6dba84d904e6 | PyPI, `pip install bpy==5.3.1` into a test venv (`/tmp/audit-venv`) | Cycles CPU render 320×240 at 16 spp: 1.57 s. AO bake 256²: 0.53 s. glTF/GLB export: works. Eevee: renders only after installing Mesa (`libegl1`, `libgl1-mesa-dri`) and then takes 49.7 s for a trivial 320×240 frame on the llvmpipe software driver | Cycles yes. Eevee needs an OpenGL/Vulkan context, here only through llvmpipe | No GUI binary. The wheel lacks Blender's Draco and meshopt glTF compressors (`libbf_intern_draco_bridge.so`, `libbf_intern_meshopt_bridge.so` missing), so compression has to happen after export with gltfpack |
| Poly Haven | **Blocked** | n/a | polyhaven.com, api.polyhaven.com, dl.polyhaven.org all refused by the session's network settings (proxy 403) | I could read the public files API through a web-fetch service outside this session, which is how the manifest has real URLs, sizes and MD5s. No file was downloaded | n/a | Manifest in `assets/ASSET-MANIFEST.md` |
| ambientCG | **Blocked** | n/a | ambientcg.com refused (proxy 403) | none | n/a | Not needed for the first manifest; Poly Haven covers the list |
| MeshLab | **Available (library)** | PyMeshLab 2025.7.post1 | PyPI | Loaded a 62,976-face mesh and decimated it to 2,000 faces | Yes | Needed `libopengl0` from Ubuntu apt to load its I/O plugins. The MeshLab GUI (2020.09) is on apt but not installed |
| glTF Transform | **Available** | 4.5.1 (`@gltf-transform/cli`) | npm | `inspect` and `optimize --compress meshopt` on a Blender GLB: 1.10 MB → 0.19 MB in 0.55 s | Yes | Its `etc1s`/`uastc` texture commands need KTX-Software's `toktx`, which is not built (see Basis) |
| Meshoptimizer | **Available** | npm `meshoptimizer` 1.3.0, `gltfpack` 1.3 | npm | Simplifier WASM initialised; `gltfpack -cc -si 0.25` on the same GLB: 1.10 MB → 0.17 MB | Yes | — |
| Basis Universal | **Available** | basisu 2.50.0 | GitHub source (codeload.github.com), built with cmake + g++ 13 | Encoded a 1400 px photo to KTX2: UASTC in 1.6 s (935 KB), ETC1S in 0.86 s (124 KB). `gltfpack -tc` also wrote a KTX2-textured GLB | Yes | Three.js decodes KTX2 with its bundled transcoder; that decoding is cheap, but SwiftShader still samples the decoded texture in software |
| Rapier (WASM) | **Available** | `@dimforge/rapier3d-compat` 0.21.0 | npm | Dropped a ball on a box floor, 600 steps: ball came to rest at y = 0.600 as expected, 66 ms total | Yes | Not used by the game now; the game has its own vehicle physics |
| COLMAP (CPU) | **Available** | pycolmap 4.2.1 (`has_cuda = False`) | PyPI | SIFT feature extraction on 4 overlapping crops of one of your photos: 2.83 s; exhaustive matching: 0.31 s. A full reconstruction was not run, because no real multi-view photo set exists yet | Yes | Ubuntu apt also offers the COLMAP 3.9.1 command-line tool, not installed |
| OpenMVS (CPU) | **Available (built here)** | v2.3.0 | GitHub source archive + Ubuntu apt libraries, built with cmake, no CUDA | Build took 2 min 1 s on 4 cores; all 10 tools built (DensifyPointCloud, ReconstructMesh, RefineMesh, TextureMesh, InterfaceCOLMAP and others); its unit tests passed. No real reconstruction run yet, because there is no multi-view photo set | Yes when built without CUDA | Needs Eigen, Boost, OpenCV, CGAL, nanoflann, libjxl and VCGLib (VCGLib also from GitHub source) |
| OpenCV | **Available** | 5.1.0 (`opencv-python-headless`) | PyPI | ORB found 2,000 keypoints on a truck photo | Yes | — |
| NumPy | **Available** | 2.5.3 system, 2.5.5 in the venv | already installed / PyPI | used throughout the tests | Yes | — |
| SciPy | **Available** | 1.18.1 | PyPI | Gaussian filter on a 1024² float image: 0.03–0.05 s | Yes | — |
| Pillow | **Available** | 13.0.0 | already installed | used for crops and contact sheets | Yes | — |
| FFmpeg | **Available** | 6.1.1 (Ubuntu build) | already installed | Encoded 3 s of 1280×720 test video to H.264 MP4 | Yes | Encoders present: libx264, libvpx-vp9, libsvtav1, libaom |
| Playwright | **Available** | 1.63.0 | already installed | Drives the game headless for every benchmark below | Yes | Uses the Chromium 131 build above |
| Git | **Available** | 2.43.0 | already installed | — | — | No repository is attached to this project yet, so "a separate development branch" needs either a GitHub repository you connect or a local git repository in the project folder |

### 1a. OpenMVS

The current master branch does not build here: it calls `cv::IMWRITE_JPEGXL_QUALITY`, which needs OpenCV 4.10 or later, and Ubuntu 24.04 ships OpenCV 4.6. The tagged release v2.3.0 builds and passes its unit tests (section 6).

### 1b. Network routes tested

- Works: PyPI, npm registry, Ubuntu apt (archive.ubuntu.com over http), GitHub source archives (codeload.github.com) and raw files (raw.githubusercontent.com).
- Refused by the session's network settings: polyhaven.com, api.polyhaven.com, dl.polyhaven.org, ambientcg.com, blender.org, download.blender.org, cdn.jsdelivr.net, unpkg.com, sketchfab.com, meshlab.net, demuc.de (COLMAP site).
- GitHub's web site and API did not serve normal requests (400 and 403), so GitHub release binaries are not reachable; source archives are.

## 2. Baseline speed of the current game (CPU software rendering)

Measured on the published build (the code as it was before today's truck work), headless Chromium + SwiftShader, 1280×720 at pixel ratio 1, AI driving the player's truck in a live race, 20 s sample after the countdown. These are **CPU software rendering numbers on 4 vCPU**; no GPU was involved, and no integrated GPU was available to compare.

| Setting | View | Avg FPS | 1% low FPS | 95th pct frame | Draw calls / frame | Triangles / frame | JS heap | Browser RSS | CPU cores busy |
|---|---|---|---|---|---|---|---|---|---|
| Phone | chase | **1.52** | 1.28 | 733 ms | 327 | 480,243 | 24 MB | 492 MB | 3.84 |
| Phone | cockpit | **1.31** | 0.61 | 1,600 ms | 290 | 458,370 | 23 MB | 471 MB | 3.87 |
| PC high | chase | **0.52** | 0.22 | 4,517 ms | 636 | 2,100,865 | 34 MB | 712 MB | 3.63 |
| Phone at 640×360 | chase | 3.82 | 2.73 | 300 ms | 327 | 480,680 | 23 MB | 464 MB | 3.85 |

The samples are short (11 to 77 frames), because each frame takes so long; treat the 1% low and 95th percentile as rough.

### 2a. What SwiftShader can do here at 720p (bare test scenes, not the game)

| Scene | FPS |
|---|---|
| Empty clear | 60 (capped by the display rate) |
| Ground plane + 200 instanced boxes, unlit | 60 |
| Same, Lambert lighting | 60 |
| Same, PBR (MeshStandardMaterial) | 54.2 |
| 500,000-triangle ground + 200 boxes, PBR | 19.7 |
| Same with one 2048² shadow map | 11.9 |

## 3. Can 25–30 FPS at 720p on CPU software rendering be reached?

Yes, but not with the current renderer, and only with a strict budget. The game runs at about 1.5 FPS on the Phone setting, so it needs to get roughly 17–20 times faster. The bare scenes show where the time goes: SwiftShader manages about 54 FPS for a light PBR scene, falls to about 20 FPS at half a million triangles, and loses another 40 % with one shadow map. The game draws about 480,000 triangles, renders the shadow cascades again for each cascade, renders into an HDR buffer and runs a full-screen post pass with fog, haze and dust.

On this 4-core machine, a scene that holds 25–30 FPS at 720p looks like this, by my estimate from the numbers above:
- about 150,000 triangles on screen or fewer, with LODs and impostors doing the rest;
- lighting and ambient occlusion baked into textures in Blender, with no real-time shadow maps or one small map for the trucks only;
- no HDR buffer and no full-screen post effects, or a single cheap one at reduced resolution;
- compressed textures at 1K for the ground layers.

Several of the 40 techniques will fail that budget by construction: parallax occlusion mapping, cascaded shadows, screen-space god rays, motion blur and heat haze each cost a full extra pass or many texture reads per pixel. Your plan already lets them stay out of the production profile; I expect "CPU Performance" to need nearly all of them off, and "CPU Cinematic" to be well under 25 FPS.

Two points to decide on:
- **Software rendering versus a player's GPU.** In a browser, players' machines use their GPU, including integrated ones, unless Chrome blocks it. SwiftShader is what runs when there is no GPU. I could not measure an integrated GPU here because this machine has none, so I have no number for that case. If "CPU-only" is meant for development and validation, the game can still use a player's integrated GPU when present; if it must render in software on players' machines too, the budget above applies to them.
- **Core count matters.** SwiftShader spreads the work over all cores, so the same build will run slower on a 2-core machine and faster on 8 cores. The numbers here are for 4 vCPU.

## 4. Existing rendering techniques (first pass for Phase 1)

This is a list of what the current code does, so the Phase 1 audit has a starting point; it is not yet the formal genuine / approximated / incomplete / missing table.
- Real implementations: cascaded shadow maps (Three.js CSM addon), cube-map reflections on PC high, parallax occlusion on the sand (PC high), GPU ripple simulation on the water (PC high), camera and per-object motion blur, screen-space god rays, heat haze, clearcoat paint with flake normals, leaf translucency, instancing, tyre tracks (temporary, not persistent).
- Approximations: "volumetric" dust is lit soft particles, not a volume; sand ripples and dune crests are procedural shader patterns, not photographed surfaces; the trucks are procedural boxes and extrusions, not modelled or scanned vehicles; the sky and sun are analytic, not an HDRI.
- Missing: photographic textures, scanned assets, HDRI lighting, baked lightmaps and AO, terrain erosion, persistent tracks, sand displacement, LODs, terrain streaming, dynamic resolution.

## 5. Asset manifest

`assets/ASSET-MANIFEST.md` (readable table) and `assets/asset-manifest.json` (machine readable) list 64 CC0 files from 8 Poly Haven assets, with exact URLs, sizes, MD5s and install paths:
- Textures: aerial_beach_01 (rippled dune sand), coast_sand_01 (wet sand), gravel_ground_01 (gravel track), rock_ground (broken rock) — colour, OpenGL normal, AO/roughness/metal and displacement at 1K and 2K.
- HDRI: goegap (clear midday, arid South African landscape) at 2K and 4K .hdr.
- Models: namaqualand_boulder_02, namaqualand_boulder_05 (eroded sandstone), wild_rooibos_bush (dry shrub) as glTF at 1K and 2K textures.
- Download size: 1K set 20.7 MB, 2K set 69.3 MB, 4K HDRI 21.3 MB.
I have not seen these files myself, only the API listing, so their look still has to be checked once they arrive. The manifest has no racing truck: Poly Haven has none, and the truck plan is to model it in Blender from your four photos.

## 6. OpenMVS build result

v2.3.0 built in 2 min 1 s (`make -j4`, 5 min 13 s of CPU time). `Tests` reported "All unit tests passed". The binaries report `OpenMVS x64 v2.3.0, CPU: Intel(R) Xeon(R) Processor @ 2.30GHz (4 cores)`. Photogrammetry with COLMAP + OpenMVS needs a set of overlapping photos of one real object or place (usually 30 to 200 shots); your four truck photos are of four different trucks, so they can't be reconstructed.

## Evidence and logs (in this session's container, not kept after it ends)

- Benchmarks: `/tmp/bench_base.jsonl`, bench script `/tmp/tools/bench.mjs`, bare-scene probe `/tmp/baseline/probe.html`.
- Blender test: `/tmp/audit/bl.py`, outputs `bl_render.png`, `bl_ao.png`, `suzanne.glb`, `eevee.png`.
- Python tests: `/tmp/audit/py_tests.py`; npm tests in `/tmp/audit-npm`.
- Builds: basisu `/tmp/audit-src/basis_universal-master/bin/basisu`; OpenMVS logs `/tmp/omvs2_make.log`.
- Test installs were made in this container only (a Python venv, an npm folder, and Ubuntu packages libopengl0, libegl1, Mesa, and the OpenMVS build libraries). Nothing was added to the game or its project folder except this report and the manifest.
