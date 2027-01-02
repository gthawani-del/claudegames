# Characters

A repeatable, free way to build a 3D person who moves with weight: MPFB (MakeHuman for Blender) bodies on the
`cmu_mb` skeleton, dressed and lit by hand, moved by cleaned-up Carnegie Mellon motion capture. No AI-generated
images, video or motion anywhere in this pipeline. Full manual: `character-and-movement.md` (uploaded, not
committed here — see Part C for the step order).

```
characters/
  engine/      movement.py  test_movement.py  body.py  blender_apply.py
  motion/      14_01.bvh  90_18.bvh  111_06.bvh   (CMU mocap, see Licences)
  boxer/       character.json  build.py  costume.py  render_jab.py  render_comeback.py  render_look.py
               check_clearance.sh  make_outputs.py  make_comeback_outputs.py  make_look_sheet.py  out/
  guitarist/   (not started)
  references/  reference photos, gitignored — never committed
```

## Status (Jan 2, 2027): the boxer is dressed

Steps 1-4 as before (movement engine, position check, jab, comeback). Now also:

5. **Face and skin on.** `engine/body.py`'s `build_face()` adds his approved face from `character.json`
   (young_asian_male skin, high-poly eyes, eyebrow002, eyelashes01, short01 hair, particle moustache).
   `costume.wear_skin()` warms the skin tone, adds a light sweat coat, dust low on the legs, cavity shading
   in the creases, and fight wear on the face (darker under the eyes, stubble, a scar through the left
   brow, a swollen right brow). The face stays an original MPFB face.
6. **Fight gear, built fresh around his body** (`boxer/costume.py`, called by `boxer/build.py`): open-face
   headgear, checked gamcha over the nose and mouth with a knot and two tails, ribbed ganji, black satin
   shorts with a gold-striped waistband, high-top boots, laced gloves with tape over the cuffs. Every soft
   piece carries the body's own bone weights, so it follows him without a cloth simulation; skin fully
   under the vest, shorts, boots and gloves is hidden. `dress.py` is superseded (its parts lived in an
   uncommitted scratchpad, and it read the body's basis shape instead of the shape after MPFB's
   sliders); `costume.py` still uses two of its mesh helpers. `check_dress.py` and `render_gate.py` still
   point at the old parts and do not run.
7. **Body sliders:** muscle 0.85 -> 1.0, weight 0.45 -> 0.4 (leaner, more defined).
8. **Renders, dressed:** `render_jab.py` and `render_comeback.py` now build the dressed boxer;
   `out/jab.mp4`, `out/sheet.png`, `out/comeback.mp4`, `out/comeback_sheet.png`. `render_look.py` +
   `make_look_sheet.py` make `out/look_sheet.png` (guard front/side/three-quarter, face in gear and bare).
9. **Clipping check:** `check_clearance.sh` runs Baku's `spatial.clearance` on every frame of a take's
   .blend (gear vs skin, gloves vs headgear/gamcha/each other, gloves vs floor). Results are in
   `out/clearance.md`.

Known gaps: hair is still MakeHuman's stiff hair mesh (particle scalp hair broke in this Blender
build); no sculpted muscle or vein detail; the headgear shows soft bumps under hard light; the
comeback's floor and knee contacts are listed in `out/clearance.md`.

## Tools

- Blender 5.3.1: downloaded from `download.blender.org` (official release), not bundled in this container.
  The Jan 2 pass ran on `bpy` 5.3.1 from PyPI instead (download.blender.org was blocked); every script
  runs either way (`python script.py -- args` or `blender -b --python script.py -- args`).
- MakeHuman system assets (skins, eyes, eyebrows, eyelashes, hair; CC0): MPFB's asset-pack site was
  blocked, so the same files were copied from a GitHub mirror of MakeHuman's bundled `data/` folder into
  MPFB's user data folder (`<blender config>/extensions/.user/user_default/mpfb/data/`).
- Baku 0.7.5 (anomalyco/baku GitHub release, checksum checked) for `check_clearance.sh`.
- MPFB: built from `github.com/makehumancommunity/mpfb2` (master) with `blender -c extension build`, installed
  with `blender -c extension install-file`. Its body sliders (gender/age/muscle/weight/proportions/height/
  african/asian/caucasian) match the manual's `character.json` exactly.
- Render: Cycles, CPU, denoiser off, samples raised instead (64 for the final jab render). No GPU in this
  container, so no GPU render device is used.
- `make_outputs.py` needs `ffmpeg` and Pillow, both already on this machine.

## The boxer's face

The boxer's face is covered by headgear and a gamcha in the brief (`character.json`'s `hidden_by`), so Step A0
(reference face approval) is skipped for him, per the manual's own rule that A0 only applies "when the
character's face is shown on screen."

## Licences

MPFB's own assets (used here: just the base mesh and macro-detail targets) are CC0. The Carnegie Mellon motion
capture data is free for commercial use; do not resell the raw BVH files. Credit: "Data from mocap.cs.cmu.edu,
created with funding from NSF EIA-0196217."
