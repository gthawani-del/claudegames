# Asset workshop

Everything reusable from our games, in one place. [`index.html`](index.html) is the catalogue, with a picture of each item.

**Games never load files from here.** A game takes its own copy with `export.py`, so a change in the workshop cannot break a game that is already live.

## Use an item in a game

```bash
python3 export.py cow auto --to three --out ../games/new-game/assets
```

| `--to`  | For                                      | Gives                                                                                                     |
| ------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `three` | three.js pages                           | One standard `.glb` per item, textures inside. `scooter` keeps its handlebar and wheels as separate parts |
| `raw`   | Pages without libraries, such as Raftaar | `models.js` with packed vertices and a colour list. The layout is explained at the top of `export.py`     |
| `kit`   | The renderer of Delivery Challenge       | The library file as it is                                                                                 |

`--ratio .4` keeps about 40 % of the triangles. `--paint r,g,b` sets the player colour. Needs `numpy` and `Pillow`; `--ratio` also needs `bpy`.

## What is here

|                                                     |                                                                                                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `models/`, `textures/`, `pictures/`, `catalogue.js` | The library. Generated: do not edit by hand                                                                                                                         |
| `blender/`                                          | The builders. `blocks.py` makes buildings of any width, height and colour, trees, stalls and people; `vehicles.py` the traffic; `kit.py` is the mesh kit under both |
| `blender/items.py`                                  | The list of items that are built on their own. Add new ones here and in `library.py`                                                                                |
| `import.mjs`                                        | Reads the models of Raftaar, Santa Mech and Surf out of their code                                                                                                  |
| `library.py`                                        | Collects all of it, turns inside-out pieces, writes the catalogue                                                                                                   |

## Rebuild

```bash
python3 -m pip install bpy numpy scipy scikit-image Pillow OpenEXR
./fetch.sh /tmp/work     # free sources, about 300 MB
./build.sh /tmp/work
```

The streets of Delivery Challenge are built by the scripts in `games/delivery-challenge/tools`, which use `blender/` from here. After a change in `blender/`, its models stay as they are until someone runs those scripts again.

## Limits

- Characters have no skeleton outside their own game. They are fixed poses.
- Raftaar's and Surf's shaders colour their models. The copies here carry those colours, without the car's stripes and lights.
- Santa Mech is measured in its own units: Santa is 10 high.
- `raw` averages textures into one colour per triangle.

## Licences

Nothing was paid for. Sources and authors are in [`games/delivery-challenge/ASSETS.md`](../games/delivery-challenge/ASSETS.md). Items without a licence in the catalogue were made for this project.
Shop signs and labels use Anek Devanagari (OFL 1.1), rendered to pixels.
