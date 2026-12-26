# Delivery Challenge: 100 m testbed

Open `testbed_100m.html` (works from disk). `delivery_kalesh.html` is the original prototype, byte for byte; nothing here uses it.

Keys: A/D or drag to steer, W/S speed, C camera, P palette, 1–9 techniques 1–9, Shift+1/2 techniques 10 and 11, H panel.
URL: `?p=golden|monsoon`, `q=cpu|phone|high`, `scale=0.5` (fixed resolution), `off=pom,csm`, `bench=1`, `ui=0`.

## Phase 2: palettes

| | Golden Hour | Monsoon Wet Night |
| --- | --- | --- |
| Key light | sun, azimuth −10°, elevation 21°, linear (6.6, 3.5, 1.4) | cloud glow (.13, .16, .24) + sodium lamps every 25 m |
| Sky / ground fill | (.50, .62, .90) / (.42, .29, .18) | (.075, .088, .13) / (.07, .05, .035) |
| Haze density | .0036 | .0075 |
| Wetness | .34: puddles in hollows | 1: wet film, deep puddles, rain |
| Tone map | ACES, exposure 1.0 | same |

Reference hardware is **not confirmed**. Until it is, the CPU tier (SwiftShader) is the only one with measured numbers.

## Phase 3: measured results

SwiftShader (software WebGL) in headless Chromium on a 4-core cloud machine, all 11 techniques on, resolution governor on.

| Window | Palette | Sustained | Worst second | p95 frame | Internal resolution |
| --- | --- | --- | --- | --- | --- |
| 390×844 | Golden Hour | 31.7 fps (22 s) | 28.0 | 50 ms | 183×396 |
| 390×844 | Monsoon | 29.8 fps (22 s) | 26.6 | 50 ms | 166×360 |
| 1280×720 | Golden Hour | 26.8 fps (14 s) | 13.5 | 67 ms | 337×189 |

The display runs at 60 Hz, so frames land on 16.7 ms steps; 50 ms is one missed step.
About 70k triangles and 170 draw calls a frame (CPU tier), 91 MB of textures, 5 MB of packed assets.

### Cost of each technique

CPU tier at 176×380. Same frames replayed on and off, interleaved, fastest of three runs per frame. Differences under about 0.6 ms are noise.
All on: 25.8 ms (golden), 25.4 ms (monsoon). All off: 12.8 and 13.9 ms.

| # | Technique | Golden | Monsoon | Method | Limits |
| --- | --- | --- | --- | --- | --- |
| 1 | Photoscanned assets | 7.5 | 6.5 | Scanned brick, concrete and plaster; 1024 px asphalt; 2048 px facade atlas; GLB kit | Asphalt is procedural. Textures are WebP, not KTX2. 14.3k-triangle hero, but the scene is far over 15k (see below) |
| 2 | Clearcoat flakes | 0.6 | 0.4 | One tilted mirror per cell under a lacquer lobe at roughness .08; cells never go below a pixel | Flakes are hard to see at CPU resolution |
| 3 | Dynamic reflections | 2.2 | 1.2 | 128 px cube captured in the street on a palette switch, box-projected; Phone/High add a half-resolution mirror pass | CPU tier has no mirror pass, so vehicles do not reflect. The cube refreshes live on High only |
| 4 | Parallax occlusion | 3.1 | 3.1 | 4–6 linear steps plus interpolation; height in albedo alpha; road, paving and brick | Fades out by 16 m on CPU, 25 m elsewhere. No self-shadowing |
| 5 | Leaf translucency | 0.2 | 0.2 | Alpha cards, back-light term × thickness map, vertex wind | Alpha-tested, so edges shimmer |
| 6 | Cascaded shadows | 4.7 | 2.0 | Two 1024 px cascades, texel-snapped, hardware PCF | On CPU the near cascade holds vehicles only; the street uses the far one, refreshed every 8th frame |
| 7 | Ripple simulation | 0 | 2.0 | Ring buffer of 8 wheel impulses + procedural rain rings, all in the shader | Rings do not bounce off puddle edges |
| 8 | Volumetric smoke | 0.1 | 0.1 | 60–90 lit billboards with wrap light | Soft edges are computed against road and facades, not from a depth texture, so puffs cut hard into vehicles |
| 9 | Heat haze | 0.3 | off | Copies the frame behind the exhaust and far road, reads it back with a .0024–.004 offset | Off at night, as specified |
| 10 | God rays | 0 | 0.6 | Additive cards along the sun axis; lamp cones at night | Fixed places; they ignore moving objects |
| 11 | Motion blur | 0.4 | 0 | Wheel discs replace spokes; traffic drawn again, stretched along its relative motion | Traffic wheels do not turn when it is off |

## Phase gate

| Criterion | Result |
| --- | --- |
| 25–30 fps on a CPU renderer, 390×844 | **Pass**, at 0.43–0.47× resolution. The picture is soft |
| 25–30 fps on a CPU renderer, 1280×720 | **Borderline**: 26.8 average with dips while the resolution settles |
| 25–30 fps on a real mid-range phone | **Not tested** |
| All 11 techniques present, each with its own switch | **Pass**: each switch was checked to change the picture; #7 by day only where a wheel is in water |
| ≤ 15k triangles per scene | **Fail**: about 70k on CPU, up to about 280k on High including shadow and mirror passes. The hero alone is 14.3k |
| Zero paid assets, all licensed | **Pass**, see `ASSETS.md` |

The 15k budget and "photorealistic street, detailed scooter and rider" cannot both hold. Frame time is the limit that matters: triangles cost about 9–12 ms of the CPU-tier frame.

## Rebuilding assets

Python 3.13 with `bpy`, `numpy`, `scipy`, `scikit-image`, `Pillow`, `OpenEXR`. Each script in `tools/` states its arguments at the top.
Order: `signs.js` → `atlas.py`, `textures.py`, `leaf.py` → `sheet.py` → `vehicles.py`, `street.py` → `pack.py`.
