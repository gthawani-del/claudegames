# claudegames

## Feature freeze

No new features until the retention test.

Approved exceptions:

- **Surfing mode** (`games/surf`), approved by the project owner on 2026-12-26 as a new feature. The exception covers this mode only.
- **Landing page redesign** (`index.html`, `games.js`, `covers/`) as Ekdum Games, approved by the project owner on 2026-12-26. It covers the banner, the Continue row and the posters. Not covered: garage, changeable controls, accounts, search.
- **Ekdum link** (`.ekdum`) on the start screen of every game, back to the landing page, approved by the project owner on 2026-12-26.
- **Delivery Challenge: gears and speedometer, comic falls, Vimal ki pichkari, chappal hits** (`games/delivery-challenge`), approved by the project owner on 2026-12-26.
- **Mumbai Monsoon Race** (`games/mumbai-monsoon`), approved by the project owner on 2026-12-28 as a new game.

## Surf (`games/surf`)

- No libraries, build step, asset files or network requests. `index.html` plus `js/`, and it must open from disk. Its card image is in `covers/` for that reason.
- The wave formula exists twice: `js/wave.js` (physics) and the `SEA` shader in `js/render.js` (picture). Change both together, or the board leaves the water.
- `js/wave.js` and `js/sim.js` never call `Math.random()`. The same seed and inputs must give the same score.
- The simulation runs in fixed 1/60 s steps, whatever the display rate.

## Mumbai Monsoon Race (`games/mumbai-monsoon`)

- No network requests and it must open from disk, same as Surf, but this game is built on three.js (vendored in `vendor/`, not fetched from a CDN), which Surf is not.
- Pinned to three.js **r165**, not the latest release. r188 (the current npm `three` as of this writing) has a broken `WebGLRenderer` shadow map: `DirectionalLight` shadows never darken anything — confirmed by reading back the shadow depth texture (correct) and the compiled shader (correctly has `USE_SHADOWMAP`/`getShadow()`), so the depth pass and shader both check out, but the comparison still never shadows a single pixel, on any light angle or bias tried. r165 renders the same scene's shadows correctly. Don't bump the vendored three.js without first confirming shadows (toggle 6) still visibly darken the ground under a caster.
- `index.html` loads only `js/bundle.js`, a plain (non-module) script. `type="module"` is blocked by CORS when the file is opened as `file://`, so `js/main.js` and the other source modules are bundled into it with esbuild.
- After editing any file under `js/` (other than `bundle.js` itself), run `./build.sh` to regenerate `js/bundle.js` before testing or committing.
- World generation (`js/world.js`, `js/prng.js`) never calls `Math.random()`; it uses the seeded `mulberry32` PRNG so the same seed always builds the same street.
- The sim advances in fixed 1/60 s steps, decoupled from the display rate.
- `js/features.js` holds one entry per numbered prompt in the 12-prompt plan. A feature stays off, and its checkbox in the on-screen panel stays disabled, until the prompt that builds it fills in `apply` and wires it into the toggle.
- Road, wall, canvas-hood and tyre meshes carry `userData.matKind` (and walls a `colorIndex`); `world.js`'s `refreshMaterials()` re-skins every tagged mesh in the scene graph when a toggle fires, instead of rebuilding the street. New segments spawned later read the live toggle state too, via the `getFlags` callback passed into `Street`.
- Each of noise/normal/roughness toggles its own material channel independently (color map / normal map / roughness map), not a single "on" look — see the comment at the top of `js/materials.js`.
- Ambient occlusion (`js/ao.js`) is a cheap soft-gradient "blob" decal on the ground under the rickshaw, each building and each stall, not a real SSAO pass; radius 1-2.5 m, scaled per footprint. Toggling it flips `userData.isAO` mesh visibility rather than rebuilding anything.
- The HDRI sky (`js/sky.js`) is a procedural equirectangular canvas (low sun at front-left, broken clouds lit from below), turned into `scene.environment` via `PMREMGenerator` so it's the scene's actual light source (IBL), not just a backdrop. `materials.js`'s `isLit(flags)` is true whenever `hdriSky`, `normalMap` or `roughnessMap` is on — any of those is enough to switch road/wall/hood/wheel/body materials from flat `MeshBasicMaterial` to a lit `MeshStandardMaterial`; the colour/normal/roughness *maps* stay gated by their own specific toggle. `main.js`'s `updateLighting()` picks one lighting rig at a time (`sky` beats the flat placeholder sun from prompts 2-3), never both.
- Soft shadows (`softShadows` toggle) add `isLit` as another trigger, alongside `normalMap`/`roughnessMap`/`hdriSky`: a bare `softShadows` toggle still needs *some* light to cast from, so it pulls in the flat placeholder rig if `hdriSky` is off. `renderer.shadowMap` is always enabled (cheap when nothing has `castShadow`); only `placeholderSun`/`skySun`'s own `.castShadow` flips with the toggle. A shared `sunTarget` Object3D, repositioned every tick to the rickshaw's position, is both suns' shadow target, so the shadow frustum (an orthographic camera, ±22 m, near 1/far 70) tracks the moving vehicle instead of a fixed world point — and critically, any change to that camera's `left/right/top/bottom/near/far` needs an explicit `updateProjectionMatrix()` call afterward, or the frustum silently keeps its previous (effectively default, far-too-small) bounds. It's one uniform PCF-soft blur (`shadow.radius`), not true contact-hardening (sharp near the object, blurrier far away — three.js has no built-in support for that). Trees (trunk + foliage, flat `MeshBasicMaterial`, never tied to the noise/material-channel system) are new in this prompt, planted along the pavement edge in `buildSegment`, specifically so their shadows have something to sweep across the road at the sky's low sun elevation.
