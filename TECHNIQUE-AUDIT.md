# Rendering technique audit: baseline-v1 (published build 1798231676-5abb)

Classified from the source on the `main` branch (tag `baseline-v1`), Dec 25 2026. Each line names the code that does it.

- **Genuine:** the technique is really implemented, whatever the source of its inputs.
- **Approximated:** something stands in for the technique and looks similar, but it is not the technique.
- **Incomplete:** part of the technique exists but a defining part is missing.
- **Missing:** not in the code.

"Phone" and "PC high" are the two current graphics settings. None of these has been benchmarked on its own yet; that is Phase 3.

| # | Technique | Status | Where and how (baseline code) | Tier |
|---|---|---|---|---|
| 1 | Photoscanned assets | Missing | No scanned asset of any kind. Poly Haven and ambientCG are blocked here | — |
| 2 | Photographic PBR textures | Missing | All textures are generated in code: 256 px sand and water maps in `textures.js`, livery canvases in `trucks.js` | — |
| 3 | Detailed Blender vehicle models | Missing | Trucks are built in code from boxes, extrusions and tubes (`trucks.js`) | — |
| 4 | Baked HDRI environment lighting | Approximated | Image-based light comes from PMREM of the code-generated analytic sky (`main.js` applyTime, `world.js` SKY_GLSL), not from a photographic HDRI | both |
| 5 | Hydraulic terrain erosion | Missing | Heightfield is layered noise plus a carved track (`world.js` naturalHeight, buildHeightfield) | — |
| 6 | Thermal terrain erosion | Missing | as above | — |
| 7 | Procedural terrain heightmaps | Genuine | Seeded noise heightfield, 440×440 grid over 1.5 km, exact triangle height lookup for physics (`world.js`) | both |
| 8 | Baked ambient occlusion | Approximated | Per-vertex curvature bake (`textures.js` bakeCurvature) darkens hollows and brightens crests. Not ray-traced AO, and nothing is baked for trucks or props | both |
| 9 | Baked lightmaps | Incomplete | Sun self-shadowing of the dunes is ray-marched on the CPU into a per-vertex attribute (`world.js` bakeShadow). Vertex resolution only, terrain only, no bounce light | both |
| 10 | Normal mapping | Genuine | Tangent-free detail normals from generated slope maps on the sand and sea (`world.js` makeTerrainMaterial, makeSea) | both |
| 11 | Micro-normal mapping | Genuine | Close-range sand grain normals; metallic flake normals in the truck paint (`trucks.js` paintMat) | both |
| 12 | Triplanar texture mapping | Missing | Terrain is projected from above on world XZ only, so steep slip faces stretch | — |
| 13 | Terrain texture splatting | Approximated | Layers (dry, damp, soaked, track, slope tint) are blended from analytic masks in the shader, not from a painted or computed splat map | both |
| 14 | Detail texture blending | Genuine | Macro tone, mid-range analytic ripples and near grain blended by distance (`makeTerrainMaterial`) | both |
| 15 | Texture atlas optimisation | Missing | Each livery, plate and flag has its own canvas texture | — |
| 16 | Clearcoat flake shaders | Genuine | MeshPhysicalMaterial clearcoat plus per-cell flake normals that fade with distance; dust reduces the clearcoat (`trucks.js`) | both |
| 17 | Baked reflection probes | Approximated | PC high renders a live cube map around the player every 6 frames (`main.js` cubeCam). Nothing is baked; Phone uses the static sky PMREM | PC high (live) |
| 18 | Selective parallax occlusion mapping | Genuine | 14-step textureLod parallax on the sand within 32 m (`USE_POM` in `makeTerrainMaterial`) | PC high |
| 19 | Simplified leaf translucency | Genuine | Back-lit transmission term on palm fronds and shrubs (`flora.js`) | both |
| 20 | Optimised cascaded shadow maps | Genuine | Three.js CSM addon: 2 cascades at 1024 (Phone, max 170 m), 4 at 2048 (PC high, max 520 m). Every standard material is wrapped (`main.js` setupCSM) | both |
| 21 | Procedural sand ripples | Genuine | Domain-warped analytic wind ripples with a steep lee side in the terrain shader, plus a ripple texture (`textures.js`) | both |
| 22 | Persistent tyre tracks | Incomplete | Ring buffer of track strips (380 segments on Phone, 700 on PC high) that fade and get reused (`fx.js` TyreTracks). Not persistent, no deformation | both |
| 23 | Localised sand displacement | Missing | Ground mesh never deforms | — |
| 24 | CPU particle dust simulation | Genuine | Pooled particles integrated on the CPU each frame: drag, gravity, size and alpha over life (`fx.js` Particles.update). 1,400 on Phone, 3,200 on PC high | both |
| 25 | Billboard-based smoke | Genuine | The same particles drawn as lit point sprites; on PC high soft-faded against scene depth with noise density (`fx.js`, `post.js` dust pass). Described earlier as "volumetric": it is billboards, not a volume | both |
| 26 | Localised heat haze | Approximated | Full-screen distortion weighted by depth, strongest over distant sand and the horizon (`post.js`). Not localised to exhausts or hot surfaces | both |
| 27 | Screen-space god rays | Genuine | Radial blur toward the sun's screen position in the post pass (`post.js`) | PC high |
| 28 | Height-based atmospheric fog | Incomplete | Uniform exponential distance fog (`THREE.FogExp2`, `main.js`). No height falloff | both |
| 29 | Atmospheric scattering approximation | Genuine | Analytic sky with Rayleigh and Mie-style terms, sun disc and horizon glow (`world.js` SKY_GLSL); sea reflects it | both |
| 30 | Selective object motion blur | Genuine | Trucks write their own screen velocity in a separate pass; the rest is reprojected from depth; clamped (`post.js` velMat) | PC high |
| 31 | Dynamic vehicle dirt accumulation | Approximated | One uniform rises with race time and adds dust to every truck at once (`main.js` shared.uDust). Not driven by surface, contact or splashes | both |
| 32 | Wind-driven sand animation | Missing | No blowing sand. "Wind" exists only as synthesised sound (`audio.js`) | — |
| 33 | Impostor rendering | Missing | Crowd, palms and props are full meshes | — |
| 34 | Geometry instancing | Genuine | InstancedMesh for palms, shrubs, flags, barrier stacks, crowd and camels (`flora.js`, `world.js`); truck parts merged per material | both |
| 35 | Terrain chunk streaming | Missing | One terrain mesh plus one coarse outer ring, all loaded at start | — |
| 36 | Mesh LOD management | Incomplete | Phone builds the terrain at half resolution, and the outer ring is coarse. No runtime LOD switching for anything | both |
| 37 | Frustum and distance culling | Incomplete | Three.js frustum culling is on for most meshes. Particles, tyre tracks and some large meshes opt out. No distance culling | both |
| 38 | Dynamic resolution scaling | Incomplete | A one-off check in the first 240 frames on PC high drops pixel ratio and some effects if frames are slow (`main.js` tier.reduced). It never scales back up and does not track frame time afterwards | PC high, Auto only |
| 39 | Object pooling | Genuine | Fixed particle pool and tyre track ring buffer; no allocation per frame in either | both |
| 40 | Baked photogrammetry meshes | Missing | none | — |

## Totals

Genuine 16 · Approximated 6 · Incomplete 6 · Missing 12 (40 in all).

## Notes that matter for later phases

- The frame time on CPU software rendering is almost all rasterization. The game's own JavaScript (physics, AI, particles, draw submission) takes about 6 ms of a roughly 660–900 ms frame on Phone (see `PHASE1-BENCHMARK.md`). Cutting rendering cost is what will move the frame rate; optimising game logic will not.
- The game clamps each frame's time step to 1/25 s (`main.js` loop). At 1.5 FPS this means the race runs at about 6 % of real speed in software rendering: the game slows down rather than skipping ahead. Any CPU-only target has to account for this; the real-time footage shows it.
