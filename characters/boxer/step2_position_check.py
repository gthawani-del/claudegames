"""Part C step 2: grey MPFB body on the cmu_mb skeleton, position check from step B4.
Run with: blender -b --python characters/boxer/step2_position_check.py"""
import json
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.join(HERE, "../engine")
sys.path.insert(0, os.path.abspath(ENGINE))

import body as bodymod
import movement as mv
import blender_apply as ba

bpy.ops.wm.read_factory_settings(use_empty=True)

character = json.load(open(os.path.join(HERE, "character.json")))
human, rig = bodymod.build_grey(character)
bpy.context.view_layer.update()

mbody = ba.body_from(rig)
print("bones in rig:", len(mbody.order))
missing = [b for b in ("LeftUpLeg", "LeftLeg", "LeftFoot", "LeftArm", "LeftForeArm", "LeftHand", "Hips") if b not in mbody.head]
print("required bone names missing:", missing)

clip = mv.Clip(os.path.join(HERE, "../motion/14_01.bvh"))
jab = mv.retarget(clip, mbody, start=852, seconds=3, hits=[(996, 1.0)])
jab.despike()
jab.lift_off_floor()
jab.lock_feet()
print("jab report:", jab.report())

ba.apply(rig, jab, first_frame=1)
bpy.context.view_layer.update()

worst, lines = ba.position_check(rig, jab, None, bpy, frames=range(0, jab.n, 5), tol=0.01)
print("POSITION CHECK worst =", worst, "m")
for l in lines[:20]:
    print(" ", l)
print("PASS" if worst < 0.01 else "FAIL")

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "out/body_check.blend"))
