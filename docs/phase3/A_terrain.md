# Phase 3, group A_terrain: lightmap, triplanar, splat map, height fog, volumetric haze

Builder group A_terrain, 26 Dec 2026, branch `dev` (no git commands run). No frame-rate numbers here: the brief
says the lead benchmarks. Draw calls and triangles come from `tools/fxcheck.mjs` (1280x720, SwiftShader).

## Summary

| # | id | Default Phone / PC high | Status |
|---|----|----|----|
| 9 | `lightmap` | on / on | PASS |
| 12 | `triplanar` | off / on | PASS (modest effect, see limits) |
| 13 | `splatmap` | on / on | PARTIAL: works, but the visible change is small |
| 28 | `height_fog` | on / on | PASS |
| LD10 | `volumetric_fog` | off / on | PASS |

Switches: `?fx=<id>` forces on, `?nofx=<id>` forces off (js/features.js), `?fxall=0` turns every Phase 3 technique off.

Zero page errors and zero console errors or warnings in every run: each technique alone, all five together,
`fxall=0`, the tier defaults, the defaults with all five off, and `fxall=1` (all 22 modules of every group, Q=low and Q=high).

## Draw calls and triangles (fxcheck, one frame of the chase camera)

| Run | Q=low calls / tris | Q=high calls / tris |
|---|---|---|
| fxall=0 (baseline) | 118 / 378,882 (same in a second run) | 386 / 2,209,042 and 257 / 1,803,554 in two other runs |
| fx=lightmap | 118 / 378,882 | 257 / 1,803,554 |
| fx=triplanar | 118 / 378,882 | 385 / 2,207,386 |
| fx=splatmap | 118 / 378,882 | 257 / 1,803,554 |
| fx=height_fog | 118 / 378,882 | 385 / 2,207,386 |
| fx=volumetric_fog | 119 / 378,884 | 386 / 2,207,388 |
| defaults (others' modules included) | 119 / 378,884 | 266 / 1,871,044 |
| fxall=1 | 119 / 378,884 | 367 / 2,207,160 |

On Q=low the counts are repeatable: lightmap, triplanar, splatmap and height_fog add nothing; volumetric_fog adds
1 draw call and 2 triangles (its full-screen quad). **On Q=high the baseline itself flips between about 257 and about
386 calls from run to run with no technique on**, so the high column cannot isolate a change. That is not caused by
group A (it happens with `fxall=0`); my guess is that the measured frame sometimes falls on a cube-camera or shadow update,
but I did not trace it. By construction the four material techniques add no geometry or passes, and
volumetric_fog adds one quad.

## 1. lightmap (technique 9)

What it does: an offline bake over the 1500 m terrain at 1024 x 1024 (1.46 m per texel, against 3.4 m vertex spacing on
PC high and 6.8 m on Phone), from the game's exact heights (hf.H dumped from the running build, with the same triangle
interpolation as `ground.height`). Channels:
- R sky visibility (ambient occlusion), time independent: 16 directions, horizon angle up to 160 m measured from the local
  tangent plane, visibility = mean cos² of the horizon angle. Mean 0.976, minimum 0.731 (the dunes are open, so the AO is gentle).
- G sun shadow for `SUN_PRESETS.midday`, B for `golden`, with the same soft-penumbra model as world.js `bakeShadow`
  (finer steps, 41 and 73 march steps). Midday (42° sun) has almost no dune self-shadow: 0.02 % of texels above 0.2,
  and the game's own per-vertex bake agrees (0.015 % of vertices above 0.5). Golden hour: 13.7 % of texels shadowed.

In the terrain material the per-vertex `vShade` is replaced by the texture's shadow for the active preset, and indirect
diffuse is multiplied by AO² (indirect specular by 70 % of it). One extra texture fetch per terrain pixel, both tiers.
Falls back to the per-vertex term while the PNG loads, outside the 1500 m square (the outer terrain), for a sun direction
that matches no preset, and with `?erosion=0` (the bake used the eroded heights; it logs an info line and stays off).

Effect seen: golden hour shadow edges on dune faces follow the real crest instead of the blotchy 6.8 m (Phone) or 3.4 m
triangle steps, and shadowed faces and hollows are a little darker from the AO. Mean absolute pixel change: 22 on the Phone
steep-face view at golden hour, 1.4 to 8.5 on PC high views. At midday the change is the AO only and is small.

Files: `js/tech/lightmap.js`, `tools/bake/lightmap/dump.mjs` (heightfield dump), `tools/bake/lightmap/hfield.py`,
`tools/bake/lightmap/bake_lightmap.py`, `assets/terrain/lightmap_1024.png` (0.41 MB), `assets/terrain/lightmap_meta.json`.
Rebuild: `node tools/bake/lightmap/dump.mjs /tmp/bake && /tmp/audit-venv/bin/python -I tools/bake/lightmap/bake_lightmap.py /tmp/bake`
(about 32 s on this machine).

Limits: shadows from terrain outside the 1500 m square are not included (the bake clamps heights to the edge; the
track centreline comes within 133 m of the edge, measured from the dump). A new sun preset needs a new channel and a re-bake. The per-vertex bake in
`applyTime` still runs when the lightmap is on (it is in main.js, which I may not edit); the lead could skip it when the
lightmap is active to save the CPU time of `bakeShadow` on preset changes.

## 2. triplanar (technique 12)

What it does: the sand detail texture (ripple slopes rg, grain height b) is projected from above only. On steep pixels
it blends in X and Z projections (weights = squared normal x and z), ramping from 1 - normal.y 0.07 (about 21°) to 0.2
(about 37°), and fading out past 140 to 220 m. Flat sand skips the branch. The side samples' ripple-slope normal is
flattened to 55 %, because slip faces are smoother than the rippled flats. Two extra fetches on steep pixels only; under 7 %
of the terrain is steeper than 25° (splat bake statistics: p99 slope 34°, maximum 48° after 2 m smoothing).

Effect seen: on a 45° face the stretched, smeared ripple marks become fine down-slope streaks, which read like grain flow
on an avalanche face (mean pixel change 2.1, p99 17). Default PC high on, Phone off: the stretch is modest on these dunes
(1/cos 30° = 1.15), so it is not worth even a small cost on phones.

Files: `js/tech/triplanar.js`.

Limits: the ripple normal from the side projections is still applied in the horizontal plane, like the top projection
(approximate). The large analytic wind-ripple bands (`rPh` in world.js) are still top-down and still stretch a little
on slip faces; I did not touch them.

## 3. splatmap (technique 13)

What it does: an offline RGBA bake at 1024 x 1024 from the same heightfield dump and the track centreline:
- R slope (from the height surface smoothed 2 m, so the 3.4 m triangles do not show as facets)
- G damp sand: the game's `smoothstep(0.95, 0.18, y)` with a noise-broken top edge (±0.17 m) plus a faint high-water line
- B track wear: the heightfield's own formula `1 - smoothstep(0.8 half, half + 3, distance)` at texel resolution, with
  the outer edge drifted by up to ±0.8 m of noise
- A crest/hollow: the game's 31 m box-blur curvature plus a 10 m term for crisper crest lines

When on, these replace the analytic `slope`, `damp`, `crest`/`hollow` and every later use of `vTrack` (ripples, lanes,
POM, normals) through `#define vTrack sp_trk`. The soaked band stays analytic because it follows the animated swash.
One extra texture fetch per terrain pixel. Falls back to the analytic masks while loading, outside the square, and with
`?erosion=0`.

Effect seen: small. Mean pixel change 0.4 to 1.8 on most views, 6.6 on one steep face where the 10 m crest/hollow term
darkens slope breaks. The baked masks deliberately follow the same formulas as the analytic ones, so on PC high, whose
vertex spacing is already 3.4 m, the result is close to the analytic one. The gain is resolution on Phone (6.8 m attributes),
the broken damp edge and the high-water line, and sharper track edges.

Default both tiers on (one fetch). Status PARTIAL: it works and is verified, but I would not call the visual gain large;
the lead may prefer it off on Phone if the benchmark shows a cost.

Files: `js/tech/splatmap.js`, `tools/bake/splatmap/bake_splatmap.py`, `assets/terrain/splat_1024.png` (1.0 MB),
`assets/terrain/splat_meta.json`. Rebuild: `/tmp/audit-venv/bin/python -I tools/bake/splatmap/bake_splatmap.py /tmp/bake` (about 6 s).

Limits: string patches depend on three exact lines in world.js `makeTerrainMaterial`; if any is missing the module logs an
info line and leaves the shader untouched. The high-water line and drift noise are art direction, not measured data.

## 4. height_fog (technique 28)

What it does: patches `THREE.ShaderChunk` fog_pars_vertex, fog_vertex, fog_pars_fragment and fog_fragment in `early()`, so
every material that uses fog (terrain, trucks, props, flora, sea, particles) gets a ground haze on top of the existing
FogExp2: σ(y) = 0.0005 · exp(-y / 14 m) per metre, integrated analytically along the ray from the camera to the pixel.
Transmittance = exp(-(fogDensity·d)²) · exp(-τ_height). The colour is still `scene.fog.color` from `applyTime`. No new uniforms.
One varying and two exp per pixel.

Why additive: my first version only scaled the FogExp2 density by height, and it changed nothing visible, because that fog
(0.00042) is about 1.6 % at 300 m. Measured: mean pixel change 0.14 on the beach view. The additive term gives about
13 % haze over 300 m of beach at camera height, heavier over the far sea, and about 6 % for a view from a 25 m dune
toward the dunes. Mean pixel change: 1.1 (beach), 2.2 (high aerial over the coast), 1.9 (dunes) at midday.

Effect seen: the far sea and the low beach soften into a pale coastal haze; dune crests and the high aerial view stay clear.
Reads as haze, not smoke. Defaults: both tiers (almost free).

Files: `js/tech/height_fog.js`.

Limits: uses the view depth (`vFogDepth`) as ray length, as three.js does. The constants are compiled in, so they cannot
be changed per sun preset without a recompile.

## 5. volumetric_fog (look-dev item 10)

What it does: a pre-pass at a quarter of the width and height (320 x 180 for a 1280 x 720 render target) ray-marches 12
quadratically spaced steps from the camera to the depth buffer (at most 900 m; sky pixels march 900 m) through:
- sea haze, falling off with height (14 m) and with distance inland
- dune dust, a layer that hugs the ground (game height texture, 9 m falloff) in slowly drifting 3D-noise patches

In-scatter per step = fog colour × 0.9 plus sun colour × Henyey-Greenstein phase (g 0.55), so the haze glows toward the
sun. It writes in-scatter and transmittance; the post colour hook applies `col = col·T + inscatter`, faded in over the
first 40 m so the trucks stay crisp and bilinear upsampling does not halo their edges. Density × 0.8 at golden hour.

Effect seen: a light warm haze over the far dunes and the sea, strongest toward the sun at golden hour (mean pixel change
3.2 on the golden aerial view, 3.4 on the chase camera); the player's truck is unchanged and no halo shows on its edges.
Default PC high on, Phone off (a second render target and 12 steps per low-res pixel; not clearly cheap enough for phones
until the lead's benchmark says otherwise).

Files: `js/tech/volumetric_fog.js`.

Limits: no shadowing inside the haze (no sun shafts through dune gaps; the existing god-ray pass does that). The 40 m
fade means haze closer than 40 m is underdrawn (negligible at these densities). The haze adds to height_fog when both
are on; tuned together on PC high, they read as light haze in the stills checked.

## Stills checked

Look-dev script (mine): `tools/bake/lightmap/stills.mjs` (like fxcheck, but several fixed cameras per page load and a
chosen sun preset: `Q=high TOD=golden PARAMS="fxall=0&fx=lightmap" TAG=lm node tools/bake/lightmap/stills.mjs`).
Cameras: dunes1, dunes2, aerial, steep45, steep40, beach, trackdown, shore. All stills in `/tmp/fxcheck/A/`
(`<tag>_<Q>_<tod>_<cam>.jpg`) and fxcheck chase/cockpit stills `/tmp/fxcheck/cnt_*`. Side-by-side copies (left off,
right on, bottom row a 2x centre crop) kept in `tools/bake/lightmap/stills/`:
- lightmap_high_golden_aerial_off-vs-on.jpg, lightmap_low_golden_steep45_off-vs-on.jpg
- triplanar_high_midday_steep45_off-vs-on.jpg
- splatmap_high_midday_steep40_off-vs-on.jpg, splatmap_low_midday_beach_off-vs-on.jpg
- height_fog_high_midday_beach_off-vs-on.jpg, height_fog_high_midday_aerial_off-vs-on.jpg
- volumetric_fog_high_golden_aerial_off-vs-on.jpg, volumetric_fog_high_chase_off-vs-on.jpg
- all5_high_golden_beach_off-vs-on.jpg, all5_high_midday_dunes1_off-vs-on.jpg

The splat bake was re-run with a stronger high-water line after the single-technique splat stills; only the all5 stills
show the final splat map.

## Notes for the lead (changes outside my files, not made)

1. `main.js setupCSM` replaces `customProgramCacheKey` with `own.toString() + '|csm'`, so the `|lightmap`, `|triplanar`,
   `|splatmap` key extensions are dropped. Harmless today (one terrain material per page load, combination fixed per
   load), but if techniques are ever toggled at runtime the cache key would need the previous key appended.
2. `applyTime` still runs the per-vertex `bakeShadow` for the main and reflection terrain when the lightmap is active;
   it could be skipped then.
3. The Q=high draw-call count varies between about 257 and 386 with every technique off (see table); worth knowing
   before reading benchmark deltas.
4. Packages: none installed. No network downloads.
