# Delivery Challenge

`index.html` is the game, `testbed_100m.html` the profiler page for the same street. Both open from disk. `delivery_kalesh.html` is the original prototype, byte for byte; nothing here uses it.

## The game

There is one parcel. The first of four riders to the pickup (1,120 m) takes it; whoever carries it through the door (3,020 m) wins. Rivals race for real and can win.

- **Steal:** a punch within 4.5 m takes the parcel from a rival. A throw knocks it onto the road; the next rider over it has it. A crash while carrying it throws it ahead.
- **Be robbed:** a rival alongside gives 0.8 s of warning (red edge, two beeps). Punch it or get out of reach. A missed punch costs 0.7 s.
- **Galis:** archways on the left lead into lanes 5.4 m wide that cut 200 to 300 m off the road, with cows, handcarts, drums and cricket. Rivals use them too.
- **At the door without the parcel** you wait, and can still ambush the thief.
- **Sea Link:** crosswinds, and a challan for boosting past a camera.
- **Gears:** three, on the speedometer: 42, 57 and 80 km/h (22, 30 and 42 m/s). Races start in the middle one; the game keeps your choice. Rivals ride at the pace of your gear, so a lower gear is easier, not slower to win. The rating counts time at top-gear pace, so no gear is penalised.
- **Comic falls:** half of all crashes throw the rider off: a superman dive, a somersault or a cartwheel. The scooter skids on its side, the rider gets up, runs back and is riding again 1.5 s after the hit. Nothing can hit the scooter meanwhile.
- **Vimal ki pichkari:** a rival 7 to 30 m ahead and within about 3 m across may turn and spit paan back, after a warning ("VIMAL AA RAHA HAI!", two beeps, a red blob at its mouth). Steer more than 1.15 m off where you were when it spat and it misses; otherwise red paan covers about three quarters of the screen for 3.4 s.
- **Chappal hits:** the world stops for a blink, the rival and scooter go up into a barrel roll, the chappal bounces off the helmet, sparks fly and a comic word (THWACK!, DHISHUM!) bursts where it landed; stars circle the rider's head while it is down.
- The customer writes to you and rates the delivery.

Maps (`DC.ROUTES` in `js/race.js`): Andheri West to Carter Road, Girgaon to Marine Drive, Bandra to Worli. Each is a list of 100 m blocks: `street`, `metro`, `sea`, `link`, and the galis `chawl` and `bazaar`. `street` is in `assets/pack.js`; the others are one script each and load when a map is picked.

Base numbers come from the prototype (`DC.RULES`): 42 m/s (now top gear), 20 more with chai, spin 0.75 s.
Keys: A/D or arrows steer, S brake, W or ↑ gear up, Q gear down, 1 to 3 pick a gear, P punch, Space hold and release to throw, C camera, Esc pause. Touch has a button for each except the camera.
URL: `?seed=5` (same race every time), `map=andheri|girgaon|sealink`, `q=cpu|phone|high`, `scale=0.5`.

Differences from the prototype, all deliberate: everything above except the punch, the throws and the chai; and

- The race is 3,020 m with the parcel at 1,120 m, not 1,150 and 420: the owner asked for a longer race.
- The kerb stops the scooter at 6.7 m, not 7.5 m, which was on the footpath here.
- Collision boxes use the real vehicle sizes with the prototype's factors (a bus is 9.6 m long, not 7.2).
- A crash throws the scooter clear of the vehicle; it used to pass through.
- Vehicles pick a lane that is free, and keep their distance.
- The rocket homes in on whoever has the parcel and the sutli bomb flies in an arc.

The road is straight for the rules and the light; `bend()` in `js/shaders.js` curves the picture. Anything new that is drawn must go through it.

Balance, 8 simulated races per map and gear (144 in all, with falls and spit on): a rider who punches in time and dodges wins 8 of 8 in every gear on every map; one who only steers wins none. The simulated rider reacts faster than a person.

Files: `js/race.js` (routes, rules, rivals, galis), `js/game.js` (lobby, HUD, input, cameras), `js/audio.js` (synthesised sound), `js/device.js` (quality tier, resolution governor), `game.css`.

Not in yet: pedestrians crossing, signals, Nimbu Mirchi, Papa Ki Pari.

Measured during whole races, SwiftShader on 4 cores, all 14 techniques on, governor on:

| Map | Window | Palette | Average | Worst second | p95 frame |
| --- | --- | --- | --- | --- | --- |
| Andheri | 390×844 | Night | 32.6 fps | 26.3 | 50 ms |
| Girgaon | 390×844 | Night | 34.7 fps | 31.5 | 33 ms |
| Sea Link | 390×844 | Day | 32.2 fps | 23.2 | 50 ms |
| Andheri | 1280×720 | Day | 32.3 fps | 23.6 | 34 ms |

About 130k triangles and 340 draw calls a frame at most. The Andheri phone row was measured again with gears, falls and spit in (it was 34.2 fps, 31.0, 33 ms); the others are from before them. The first 3 s of each race are left out while the governor settles. Not measured on a real phone.

# 100 m testbed

Keys: A/D or drag to steer, W/S speed, C camera, P palette, 1–9 techniques 1–9, Shift+1–5 techniques 10–14, H panel.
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

SwiftShader (software WebGL) in headless Chromium on a 4-core cloud machine, all 14 techniques on, resolution governor on.

| Window | Palette | Sustained | Worst second | p95 frame | Internal resolution |
| --- | --- | --- | --- | --- | --- |
| 390×844 | Golden Hour | 31.5 fps (20 s) | 26.6 | 50 ms | 187×405 |
| 390×844 | Monsoon | 30.6 fps (20 s) | 25.6 | 50 ms | 181×392 |
| 1280×720 | Golden Hour | 28.3 fps (20 s) | 19.7 | 50 ms | 346×195 |

The display runs at 60 Hz, so frames land on 16.7 ms steps; 50 ms is one missed step.
About 70k triangles and 170 draw calls a frame (CPU tier), 91 MB of textures, 5.5 MB of assets.

### Cost of each technique

CPU tier at 176×380. Same frames replayed on and off, interleaved, fastest of three runs per frame. Differences under about 2.5 ms are noise on this machine (one technique read −2.2 ms) and are shown as <2.5.
All on: 26.6 ms (golden), 25.6 ms (monsoon). All off: 13.1 and 14.4 ms.

| # | Technique | Golden | Monsoon | Method | Limits |
| --- | --- | --- | --- | --- | --- |
| 1 | Photoscanned assets | 7.1 | 5.3 | Scanned asphalt (1024 px), brick, concrete and plaster; 2048 px facade atlas; GLB kit | Paving, leaves and facades are modelled, not scanned. Textures are WebP, not KTX2. 14.3k-triangle hero, but the scene is far over 15k (see below) |
| 2 | Clearcoat flakes | <2.5 | <2.5 | One tilted mirror per cell under a lacquer lobe at roughness .08; cells never go below a pixel | Flakes are hard to see at CPU resolution |
| 3 | Dynamic reflections | <2.5 | <2.5 | 128 px cube captured in the street on a palette switch, box-projected; Phone/High add a half-resolution mirror pass | CPU tier has no mirror pass, so vehicles do not reflect. The cube refreshes live on High only |
| 4 | Parallax occlusion | 3.0 | 3.0 | 4–6 linear steps plus interpolation; height in albedo alpha; road, paving and brick | Fades out by 16 m on CPU, 25 m elsewhere. No self-shadowing |
| 5 | Leaf translucency | <2.5 | <2.5 | Alpha cards, back-light term × thickness map, vertex wind | Alpha-tested, so edges shimmer |
| 6 | Cascaded shadows | 5.5 | <2.5 | Two 1024 px cascades, texel-snapped, hardware PCF | On CPU the near cascade holds vehicles only; the street uses the far one, refreshed every 8th frame |
| 7 | Ripple simulation | <2.5 | <2.5 | Ring buffer of 8 wheel impulses + procedural rain rings, all in the shader | Rings do not bounce off puddle edges |
| 8 | Volumetric smoke | <2.5 | <2.5 | 60–90 lit billboards with wrap light | Soft edges are computed against road and facades, not from a depth texture, so puffs cut hard into vehicles |
| 9 | Heat haze | <2.5 | off | Copies the frame behind the exhaust and far road, reads it back with a .0024–.004 offset | Off at night, as specified |
| 10 | God rays | <2.5 | <2.5 | Additive cards along the sun axis; lamp cones at night | Fixed places; they ignore moving objects |
| 11 | Motion blur | <2.5 | <2.5 | Wheel discs replace spokes; traffic drawn again, stretched along its relative motion | Traffic wheels do not turn when it is off |
| 12 | Light glow | <2.5 | <2.5 | One instanced draw: a halo per lamp and a capsule along each sign board, in the sign's own colour, with a minimum screen size | Not a full-screen bloom: sun glints and wet highlights do not bloom. Halos do not appear in puddle reflections. Signs are off by day |
| 13 | Cloth translucency | <2.5 | <2.5 | Light from the far side × dye colour, with a shadow test beyond the sheet | Tarpaulins and umbrellas only |
| 14 | Headlight beams | off | <2.5 | The view ray's path inside each cone is solved exactly and sampled 3 times | Night only. Faint from the side against lit shops. Does not cast shadows |

12–14 come from the 12-pass look-dev sheet. Its other passes were already here, except water caustics, left out because street puddles are shallow and muddy.

## Phase gate

| Criterion | Result |
| --- | --- |
| 25–30 fps on a CPU renderer, 390×844 | **Pass**, at 0.46–0.48× resolution. The picture is soft |
| 25–30 fps on a CPU renderer, 1280×720 | **Borderline**: 28.3 average with dips while the resolution settles |
| 25–30 fps on a real mid-range phone | **Not tested** |
| All 14 techniques present, each with its own switch | **Pass**: each switch was checked to change the picture; #7 by day only where a wheel is in water |
| ≤ 15k triangles per scene | **Fail**: about 70k on CPU, up to about 280k on High including shadow and mirror passes. The hero alone is 14.3k |
| Zero paid assets, all licensed | **Pass**, see `ASSETS.md` |

The 15k budget and "photorealistic street, detailed scooter and rider" cannot both hold. Frame time is the limit that matters: triangles cost about 9–12 ms of the CPU-tier frame.

## Rebuilding assets

Python 3.13 with `bpy`, `numpy`, `scipy`, `scikit-image`, `Pillow`, `OpenEXR`. The shared scripts are in [`workshop/blender`](../../workshop), the ones for this game's streets, race and packing in `tools/`. Each states its arguments at the top. `workshop/fetch.sh` downloads the sources.
Order: `signs.js` (once for `signs.html`, once for `tools/labels.html`) → `atlas.py`, `textures.py`, `leaf.py` → `sheet.py` → `vehicles.py`, `tools/street.py`, `tools/areas.py` (once per area), `tools/race.py`, `tools/falls.py` (the rider's fall poses) → `tools/pack.py`.
