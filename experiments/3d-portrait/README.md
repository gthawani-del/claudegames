# 3D portrait (experiment)

Can a photo be turned into a 3D figure using this repo's own asset pipeline? Work in progress,
not part of any game.

## What this is

A head-and-shoulders bust built with `workshop/blender/rider.py`'s `Human` class — the same
MakeHuman CC0 anatomical body and shape targets used for the in-game riders — plus simple added
eyes, eyebrows and a flat-vertex-color hair cap, in the same low-fidelity style the rest of the
game already uses for its characters.

Blender's GUI, the MPFB extension and Mixamo (the ideal pipeline for a believable human) are not
available in this container: no `blender` binary, no MPFB, no asset pack. This reuses the
pipeline that is here instead.

## What this is not

Not an identity reconstruction. The brief (stocky build, 40s, South Asian, close-cropped dark
hair, light stubble) is loosely taken from a reference photo; the macro-detail sliders are
MakeHuman's own, not a fit to the photo's actual face. No photo texture is projected onto the
mesh, and no landmark-fitting is used.

## Status

Face-only check built and sent for approval (`tools/build.py` → `renders/face_check.png`).
Viewer and final commit of the reference photo are pending that approval.

`tools/build_rig.py` is a set-aside alternative: it adapts a separately supplied Blender asset
pack's rigged head (real eye/teeth/tongue meshes) instead of the hand-added primitives above.
Not used because that asset comes with its own fixed long hairstyle baked into the mesh, which
there's no clean way to remove without the pack's own region data. Kept for reference only.

## Third-party code

- `lib/three.min.js`, `lib/GLTFLoader.js` — three.js r128 (`three@0.128.0` from npm), MIT license,
  mrdoob/three.js project. Version-matched to the copy already vendored in
  `games/delivery-challenge/lib/three.min.js`.
