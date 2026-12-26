# Asset provenance register

Everything the game and the testbed ship is CC0, MIT or OFL, or was made for this project. Nothing was paid for. Nothing is loaded from a network.

| Shipped as | Source | Author | Licence | What was changed |
| --- | --- | --- | --- | --- |
| `lib/three.min.js`, `lib/GLTFLoader.js` | npm `three` 0.128.0 (r128) | three.js authors | MIT (`lib/THREE-LICENSE.txt`) | none |
| `asphalt_*` | Poly Haven `asphalt_02`, 1K PNG, https://polyhaven.com/a/asphalt_02 (MD5 checked) | Rob Tuytel | CC0 | darkened, height re-centred |
| `brick_*` | Poly Haven `large_red_bricks`, via npm `fitout-assets` 1.2.0 | Rob Tuytel | CC0 | height derived from the normal map, regraded |
| `concrete_*` | Poly Haven `concrete_slab_wall`, same package | Dimitrios Savva | CC0 | as above |
| `plaster_*`; also grain in `paver_*` | Poly Haven `white_plaster_02`, same package | Rob Tuytel | CC0 | as above |
| `hero.glb`, `punchL.glb`, `punchR.glb` riders, the fall poses in `falls.glb`, pedestrians in `street.glb`, `metro.glb`, `sea.glb`, `chawl.glb`, `bazaar.glb`, children in `gali.glb` | MakeHuman base mesh, targets, `outfit_male_casualsuit06`, `shoes_shoes02`, via npm `ara3d-data` 1.4.0 | MakeHuman community | CC0 | posed, refitted, decimated |
| skin, clothing and shoe areas of `rider_*` | MakeHuman textures, same package | MakeHuman community | CC0 | regraded, repacked in one sheet |
| `fonts/*.woff2`; lettering in `atlas_*`, `labels_*` | Anek Devanagari, npm `@fontsource/anek-devanagari` 6.0.0 | Ek Type | OFL 1.1 | none; licence in `fonts/OFL.txt`. Lettering is rendered to pixels |
| scooter, helmet, bag, auto-rickshaw, taxi, bus, street, props | `workshop/blender/vehicles.py`, `workshop/blender/blocks.py`, `tools/street.py` | this project | – | – |
| `metro.glb`, `sea.glb`, `link.glb`, `chawl.glb`, `bazaar.glb`, `gali.glb` | `tools/areas.py` | this project | – | – |
| `race.glb`: chappal, sutli bomb, rocket, chai, parcel, gates | `tools/race.py` | this project | – | – |
| all sound | synthesised in `js/audio.js` | this project | – | – |
| `paver_*`, `roadmap_*`, `leaf_*`, `atlas_*`, `sky_*` | `textures.py`, `leaf.py`, `atlas.py` in `workshop/blender/` | this project | – | – |

Shop names, number plates (`MH02 DC 0000`) and the six delivery brands are invented. The brands are parodies of real companies.
