# Phase 3 — group B_water: planar reflection, caustics, reflection probes

All three are in `js/tech/`, switch on and off on their own, and need no change to existing files.
Tested with `tools/fxcheck.mjs` and three helper scripts in `tools/bake/reflection_probes/`:
`stills.mjs` (debug cameras in the player truck's own frame, HUD hidden, optional `TOD=golden`),
`counts.mjs` (draw calls and triangles over 6 consecutive frames, because planar_reflection does not render every frame)
and `loadtime.mjs` (seconds until the loading screen hides, plus the bake time the module measures itself).
No frame-rate numbers here (the brief forbids them; 4 shared cores, load average was 7 to 13 during my runs).
Nothing was downloaded or installed. Nothing was baked offline, so `assets/probes/` is empty: the probes are rendered at load (see below).

Counts below come from `counts.mjs`, 1280×720, race started, autopilot, 18.6 s in (player wading in the swash at about x=13, z=−264), chase camera.
Baseline (`fxall=0`): Phone 120 calls / 392,008 triangles every frame. PC high 262 calls / 1,829,810 triangles, and 371 / 2,233,414 on every 6th frame (the live cube map).

Zero page errors and zero console errors in every run listed here, with each technique on and off, at both tiers,
alone (`fxall=0&fx=<id>`) and together with the other groups' defaults (`fxcheck` with no params, and with `nofx=planar_reflection,caustics,reflection_probes`).

---

## 1. planar_reflection (look-dev sheet item 7) — PASS

**What it does.** A mirrored copy of the main camera (mirror plane y = 0.06 m, the mean swash level) renders into a target at 1/4 width × 1/4 height of the main buffer (320×180 at 720p).
It sees a reduced layer set only: the sky (with its clouds), a coarse copy of the terrain and the outer dunes drawn with a cheap lit-sand shader (the "lite world", shared with reflection_probes), and the four trucks with their real materials.
No flora, props, crowd or particles. An oblique near plane cuts everything below y = 0.16 m, so the seabed and the swash never appear in the reflection.
- **Sea:** the reflection replaces the analytic sky colour inside the existing Fresnel term, distorted by the wave normal. Because a reflection sits on the surface, part of what the alpha blend removes in very shallow see-through water is given back.
- **Wet sand:** only in the swash band (from 0.24 m above the moving swash line down to 0.18 m below it) the terrain's indirect specular is replaced by the reflection times a water-film Fresnel (F0 = 0.02). Dry sand gets nothing (the branch is skipped).
- Looked up through the mirror camera's own view-projection matrix (projective texturing), so with the every-2nd-frame refresh the reflection stays put in the world rather than swimming on screen. Cameras far from the eye that rendered it (live cube, probe bakes) fade back to the old sky term.

**Update rate:** every 2nd simulation frame on PC high, every 3rd if forced on for Phone. Options `?pr_scale=0.25`, `?pr_every=2`, `?pr_debug=1` (shows the raw reflection on the sea, magenta where it has no data).

**Default:** PC high **on**, Phone **off**. On Phone the extra pass is +28 draw calls and +76k triangles each time it renders, which is about 7% more triangles on average at every 3rd frame and a second full scene traversal; the water already looks right there without it.

**Switch:** `?fx=planar_reflection` / `?nofx=planar_reflection`.

**Measured cost (counts.mjs):**
| tier | frames with the pass | frames without | 6-frame average |
|---|---|---|---|
| PC high | 290 calls / 1,905,890 tris (+28 / +76,080) | 262 / 1,829,810 | 294 / 1,935,393 (baseline average 280 / 1,897,077) |
| Phone (forced on, every 3rd) | 148 / 468,088 (+28 / +76,080) | 120 / 392,008 | 129 / 417,368 |

**Stills checked:** `tools/bake/reflection_probes/stills/pr_debug_raw_reflection.jpg` (raw reflection: mirrored clouds, dunes along the shore, the truck's dark reflection under it), `cmp_pr2_1.jpg` (low camera in the shallows, top off / bottom on: truck and dune reflections in the water), `cmp_pr3_zoom.jpg` (start grid on the beach, top off / bottom on: the wet band near the water now has a glossy sky sheen), `cmp_gold.jpg` (golden hour, bottom: truck reflected in the water). Originals in `/tmp/bw/`.

**Known limitations.**
- The effect is deliberately subtle at the chase camera's height (the sea's existing Fresnel weight of 0.55 is kept); it is strongest at low and grazing views.
- The lite world has no props, flags, crowd, palms or tyre tracks, and the dune shapes are coarse (stride 4, about 14 m between vertices). Fine at 1/4 resolution, visible if you look for it in a still.
- Shadows inside the reflection use the main camera's cascades, so they are approximate.
- Reflection is 1 or 2 frames old on PC high (by design).
- The uniform-gating by eye distance means the cockpit camera's live cube (about 1 m from the eye) also sees the planar reflection; harmless.

---

## 2. caustics (look-dev sheet item 8) — PASS

**What it does.** Procedural, no textures: two warped sine-cell layers whose zero lines make a moving web of bright filaments (`cz_caustic` in `js/tech/caustics.js`).
- **Sand under the swash** (water depth over the sand from 0 to about 1.4 m, i.e. the part you can see through the sea): the sun's *direct diffuse* light on the terrain is modulated by the web, so truck and prop shadows kill it, as they should. The web is shifted along the refracted sun ray by depth, slightly enlarged with depth, broken into slow-moving brighter and weaker patches (wave groups), and fades with sun height (strong at midday, nearly gone at golden hour). It also fades where a filament would be thinner than a pixel (uses `fwidth`), which removed the moiré shimmer of my first try in the distance (`cmp_cz1_first_try_too_strong.jpg`).
- **Trucks:** below the water line the direct light on the hull is modulated the same way; up to 0.8 m above the water a faint band of light reflected off the ripples plays on the body. Only evaluated while at least one truck has `car.depth > 0` (one uniform), otherwise skipped.

**Default:** **on for both tiers.** It adds no passes, draw calls or triangles; the cost is a few sines per pixel, only in the swash band and on wet truck parts. Option `?cz_gain=1.0`.

**Switch:** `?fx=caustics` / `?nofx=caustics`.

**Measured cost:** Phone 120 / 392,008 and PC high 262 / 1,829,810 (6-frame average 280 / 1,897,077), identical to baseline: no extra draw calls or triangles.

**Stills checked:** `cmp_cz2.jpg` (final: truck side in the shallows, then a view down the swash), `cmp_cz0z.jpg` (first version, truck wheel, off / on), `cmp_cz1_first_try_too_strong.jpg` (first version: too strong, too regular, moiré in the distance; fixed), `cmp_def_low.jpg` and `cmp_def_high.jpg` (chase view with everyone's defaults).

**Known limitations.**
- The truck effect is faint by request; on the dark tyres and the dirt band of the GLB bodies it is hard to see. The 0.8 m band does not follow the hull shape; it uses world height only.
- The pattern is a stylised web, not a physically traced caustic; it does not react to the GPU ripple simulation or truck wakes.
- Pattern uses the swash formula copied into the shader (`cz_swash`), so if `swashLevel` in `world.js` changes, this copy must change too.

---

## 3. reflection_probes (technique 17) — PASS on both tiers; the live-cube saving needs one change in main.js by the lead

**What it does.** 14 probes are rendered once along the course (one every ~200 m of track, 1.1 m above the track surface), each cube map is prefiltered with PMREM, and every truck gets an environment that blends the two probes either side of it along the track (by track index, so the blend is continuous).
- Probe world: sky + sea + the lite terrain and outer dunes (cheap lit-sand shader, no shadows, no CSM) on layers 6 (land, sky) and 8 (sea). Trucks are not in the probes.
- Each truck owns a render target with the exact PMREM CubeUV layout; the two probes are mixed into it texel for texel (and scaled by `scene.environmentIntensity`, so the brightness matches the old sky environment) only when the weight moves by more than 1/24 or the probe pair changes. Measured on PC high: 210 frames with at least one blend in 18.6 s of racing (all four trucks, about 11 per second); each blend is 1 draw call of 2 triangles over a 384×512 target (336×256 on Phone). Raising the 1/24 step in `blendAll` would halve that if the lead's benchmark shows it matters.
- 38 truck materials get their own truck's blend; 2 shared materials (the GLB wheel used by all four trucks) get the player's.
- Re-bakes automatically when the time of day changes (checked: clicking golden hour in the menu gave `bakes: 2`).
- Cube size 128 on PC high, 64 on Phone (`?rp_size=`), spacing `?rp_step=200`. `?rp_debug=1` puts a mirror ball and a rough ball above truck 0; `?rp_debug=sky` shows the same balls with the old sky-only environment for comparison.

**Default:** **on for both tiers.** Phone trucks now reflect sand, dunes and sea instead of only sky, at no per-frame render cost; on PC high it is meant to replace the live cube.

**Switch:** `?fx=reflection_probes` / `?nofx=reflection_probes`.

**Bake cost at load (loadtime.mjs, 2 runs each, heavy CPU contention from the other builders, load average ~13 on 4 cores):**
| tier | bake time measured in the module | loading screen hides after | same without the technique |
|---|---|---|---|
| Phone (64 px) | 2.59 s, 2.72 s | 9.53 s, 9.35 s | 6.82 s, 5.34 s |
| PC high (128 px) | 3.68 s, 3.77 s | 14.31 s, 13.15 s | 11.35 s, 5.23 s |

The bake runs inside the loading screen (it starts right after applyTime sets the sun), so the game does not hitch on the menu. Almost all of it is first-time shader compilation in SwiftShader (PMREM, the lite-sand shader, sea and sky for the cube faces): the re-bake after switching to golden hour took **57 ms** on PC high. The load-time differences above are noisy because of the shared CPU; treat them as "a few seconds on SwiftShader".

**Measured per-frame cost (counts.mjs):** Phone 120–122 calls (a blend pass is 1 call, 2 triangles) / 392,008–392,012 tris. PC high: 262–264 calls normally and **still 371 / 2,233,414 on every 6th frame**, because main.js keeps rendering the live cube (see below). Once the lead applies the change, the 6th-frame spike (+109 calls, +403,604 triangles) goes away, which is an average of about −18 calls and −67k triangles per frame on PC high.

**What the lead has to change in `js/main.js` to skip the live cube** (I set `ctx.W.skipLiveCube = true` in init; I did not edit main.js):
1. In `update()`: `if (cubeCam && !tier.reduced && frameNo % 6 === 0) {` → `if (cubeCam && !tier.reduced && !W.skipLiveCube && frameNo % 6 === 0) {`
2. In `setupGrid()`: `if (cubeRT) for (const c of cars) ...` → `if (cubeRT && !W.skipLiveCube) for (const c of cars) ...` (without this the module simply puts its own environment back every frame, so it is optional, but it avoids two material switches per race start).
3. Optional, saves memory: in `build()`, W.tech is known at the start, so the cube target, the cube camera and the layer-4 coarse terrain (`W.reflTerrain`, only used by the cube) can be skipped with `if (tier.high && !W.tech.includes('reflection_probes'))`.

**Stills checked:** `cmp_ball4.jpg` (mirror and rough balls above the truck from both sides; left column probes, right column old sky-only: the probes show clouds, sand and the grey grazing sea where the old environment had only a gradient; taken before I raised the lite terrain from stride 6 to 4), `cmp_gold.jpg` (golden hour re-bake), `cmp_def_high.jpg` (PC high: chase, with everyone's defaults, and cockpit: hood colour consistent with the old live-cube look).

**Known limitations.**
- Trucks do not see each other in reflections any more on PC high (the live cube showed the other trucks). Probes are static.
- A probe can be up to ~100 m from the truck, so near objects in the reflection have the wrong parallax; on chrome (`rp_debug`) the coarse terrain facets are visible; on paint (roughness 0.36) they are not.
- Props, palms, flags and the start gantry are not in the probes.
- The probe height follows the track; a truck flying off a jump keeps the ground-level probe.

---

## Notes for the lead (things outside my files)

1. **`setupCSM()` in main.js replaces every lit material's `customProgramCacheKey`** with `own.toString() + '|csm'`, which throws away keys that builders extended as the brief asks. Two materials whose outermost `onBeforeCompile` has the same source text but different inner patches could then share a wrong program. My modules re-append their own suffix (`|planar_reflection`, `|caustics`) in their first `frame()` call, which runs before the first render; a fix in setupCSM (keep the old key: `const k0 = m.customProgramCacheKey.bind(m); m.customProgramCacheKey = () => k0() + '|csm';`) would make that unnecessary for everyone.
2. Planar reflection patches the sea at the line `float sr = max(dot(R, uSunDir), 0.0);` and at `gl_FragColor = vec4(col, alpha);` in `makeSea` (both anchors kept), and the terrain at `#include <aomap_fragment>` (kept). Caustics patches the terrain and every truck standard material at `#include <aomap_fragment>` (kept) and the truck vertex shader at `#include <project_vertex>` (kept). If world.js changes those lines, the patches silently stop applying (no errors).
3. Layers used: 6 (lite land + sky), 7 (trucks, for the planar camera), 8 (sea, for probe cameras). Nothing else uses them today.
4. `ctx.W.__bwLite` holds the shared lite world (two meshes added to the scene, on layer 6 only, so the main camera never draws them).

## Files
Created or changed (all mine per the brief):
- `js/tech/planar_reflection.js`
- `js/tech/caustics.js`
- `js/tech/reflection_probes.js` (also exports `liteWorld()` and the layer numbers used by planar_reflection)
- `tools/bake/reflection_probes/stills.mjs`, `counts.mjs`, `loadtime.mjs`
- `tools/bake/reflection_probes/stills/*.jpg` (10 comparison stills, 728 KB)
- `docs/phase3/B_water.md` (this file)
`assets/probes/`: nothing (runtime bake, no offline data needed).
