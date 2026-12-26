# Phase 3 brief for technique builders

You are adding rendering techniques to **Safina Dune Rally**, a Three.js r170 browser racer (Qatar beach and sand-dune rally, four trucks). Folder: `/mnt/project-files/desert-racer/`, git branch `dev` (checked out). It is served at `http://localhost:8768/` (python http.server; restart with `cd /mnt/project-files/desert-racer && setsid nohup python3 -m http.server 8768 --bind 127.0.0.1 >/tmp/srv8768.log 2>&1 &` if it is down).

## Owner's rules (non-negotiable)
- Strict CPU-only. The validation floor is software rendering (Chromium + SwiftShader, no GPU). No CUDA/OptiX, no hardware ray tracing, no Gaussian splatting or NeRF, no AI image/video generators, no paid APIs, assets or services.
- Keep the current look: Qatar beach and dunes. **No Mad Max style**: no canyons, spikes, wasteland or exhaust flames.
- Preserve existing gameplay, physics and controls. Do not rewrite existing code. Do not edit any file outside your own (see "Your files").
- No fabricated numbers. Report only what you measured. Say plainly when something is approximate or not done.
- No network downloads of assets. You may install a well-known package from PyPI or npm by exact name only if it materially helps; say which. Never run git (the lead commits).
- Each technique must be independently switchable (it already is through the module system) and must not break anything when off.
- Don't benchmark frame rate (several builders share 4 CPU cores, so numbers would be wrong). The lead benchmarks everything afterwards. Do report triangle and draw-call counts from `tools/fxcheck.mjs`.

## How techniques plug in
Each technique is one file `js/tech/<id>.js` that already exists as a stub. Fill it in, keep `id`, and set `defaults: { low, high }` (low = Phone tier, high = PC high tier) to what you recommend. The registry (`js/tech/index.js`) calls:
- `early(ctx)` before the world is built (good for `THREE.ShaderChunk` patches or `await`-free setup; it is not awaited).
- `post: { uniforms, decl, uv, color, pre(post, opts) }`: GLSL spliced into the final full-screen shader in `js/post.js`. In `uv` code you may change `vec2 uv` (available: `d` raw depth, `z` linear depth in metres, `uTime`, `uRes`, `uNear`, `uFar`, `tDepth`, `tColor`). In `color` code you may change `vec3 col` (linear HDR, before vignette and ACES tone mapping). `pre(post, opts)` runs every frame after the scene is rendered into `post.rt` (colour `post.rt.texture`, depth `post.rt.depthTexture`) and before the final quad: use it for your own render targets. `post.uniforms` is the shared uniform object.
- `init(ctx)` after the terrain, sea, sky, trucks, particles and lights exist and **before** cascaded shadows are attached to every MeshStandardMaterial in the scene. If you create standard materials later, call `ctx.setupCSM(mat)` yourself.
- `frame(ctx, dt)` every simulation step, after cameras and shadows update.

`ctx` holds: `THREE, renderer, scene, camera, shared` (uTime, uDust uniforms), `W` (world state: sunDir, haze, track, ground, tech list), `store` (localStorage helper), `cars` (Vehicle objects: `.model.root/.body/.wheels/.paintMat/.glassMat`, `.pos, .yaw, .speed, .depth, .surfaceKey, .grounded, .isPlayer`, `.spec.id`), `tier` (`{ high, reduced }`), `player`, `G` (game state: `mode, t, raceT, cam`), `resize()`, `setupCSM(m)`, `post`, `tex`, `hf` (heightfield `{V, ...}`), `track`, `ground` (`ground.height(x, z)` exact height), `terrain` (main terrain mesh), `terrainMat` (its material, shared with `outer`), `outer`, `sea`, `sky`, `skyU` (sky uniforms incl. `uSunDir`), `csm`, `colliders`, `fx` (particles), `sun`.

Read the existing code you touch at runtime before patching it (`js/world.js` makeTerrainMaterial / makeSea, `js/trucks.js`, `js/truckglb.js`, `js/fx.js`, `js/flora.js`, `js/post.js`, `js/main.js`).

### Patching shared materials
Several builders patch the same materials (the terrain material, the sea, truck materials). To stay compatible:
- Chain `onBeforeCompile`: keep the previous callback and call it first, then do your edits. Never replace it.
- When you insert GLSL at an anchor (for example `#include <fog_fragment>`), keep the anchor text in the output (`anchor + '\n' + yourCode` or `yourCode + anchor`), so the next patch can still find it.
- Extend `customProgramCacheKey` rather than replacing it: `const k0 = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => k0() + '|<id>';`
- Prefix every uniform, varying and function you add with your id, e.g. `uHF_` or `hfog_`.

## Testing
`Q=low PARAMS="fx=<id>" TAG=<id> node tools/fxcheck.mjs` (and `Q=high`). It prints active techniques, errors, draw calls, triangles and saves chase and cockpit stills to `/tmp/fxcheck/`; add `DBG="x,y,z,lookx,looky,lookz,fov"` for a fixed camera. Look at your stills (Read the jpg) and compare with `PARAMS="fxall=0"`. Zero page errors and zero console errors are required with your technique on and off.

## Offline bakes
Bake scripts go in `tools/bake/<id>/` (Python with numpy, scipy, Pillow is available at `/tmp/audit-venv/bin/python`; Blender 5.3 `bpy` is in the same venv; Node 22 is available). Baked data goes in `assets/<area>/` (for example `assets/terrain/`). Keep files small (under ~4 MB each) and load them from your module with `fetch` in `early` or `init` (the result can arrive after init; handle that). To get exact game heights for a bake, evaluate `window.__game.ground.height(x, z)` in the page (see `tools/erosion/dump.mjs` for an example of dumping a grid).

## What to hand back
Write `docs/phase3/<group>.md` with, for each technique: what it does, which tier it is on by default and why, the switch (`?fx=<id>` / `?nofx=<id>`), files, triangle and draw-call change measured with fxcheck, still images you checked (paths), known limitations, and status PASS / PARTIAL / BLOCKED with a reason. Then reply with a short summary (under 200 words) and the list of files you created or changed.
