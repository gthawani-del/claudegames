# Characters

A repeatable, free way to build a 3D person who moves with weight: MPFB (MakeHuman for Blender) bodies on the
`cmu_mb` skeleton, dressed and lit by hand, moved by cleaned-up Carnegie Mellon motion capture. No AI-generated
images, video or motion anywhere in this pipeline. Full manual: `character-and-movement.md` (uploaded, not
committed here — see Part C for the step order).

```
characters/
  engine/      movement.py  test_movement.py  body.py  blender_apply.py
  motion/      14_01.bvh  90_18.bvh  111_06.bvh   (CMU mocap, see Licences)
  boxer/       character.json  step2_position_check.py  render_jab.py  make_outputs.py  out/
  guitarist/   (not started)
  references/  reference photos, gitignored — never committed
```

## Status (Part C, steps 1-3 only)

1. `engine/movement.py` and `engine/test_movement.py` are Appendix A/B of the manual, copied verbatim.
   `python3 test_movement.py <mpfb>/data/rigs/standard/rig.cmu_mb.json ../motion/14_01.bvh ../motion/90_18.bvh
   ../motion/111_06.bvh` ends with `ALL PASSED`.
2. `boxer/step2_position_check.py` builds the grey MPFB body on the `cmu_mb` skeleton and runs the step B4
   position check (every bone's Blender position vs. `take.points(i)`). Passed: worst error ~3e-7 m.
3. `boxer/render_jab.py` builds the grey boxer (body only, no skin/eyes asset pack, no costume) and renders one
   retargeted jab (`14_01.bvh`, frame 852, 3s, hit at 1.0s) to `boxer/out/frames/`, then `make_outputs.py` makes
   `boxer/out/jab.mp4` and `boxer/out/sheet.png`.

Per Part C's order, this stops here. Not started: the comeback (fall/get-up/guard), dressing the boxer, the
guitarist, or packaging as a skill.

## Tools

- Blender 5.3.1: downloaded from `download.blender.org` (official release), not bundled in this container.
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
