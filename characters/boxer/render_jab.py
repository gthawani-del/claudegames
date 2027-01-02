"""The dressed boxer, one jab, 3 seconds: out/frames/ -> out/jab.mp4 and out/sheet.png (make_outputs.py).
Built by build.py (MPFB body, his face, costume.py's fight gear); movement from engine/movement.py +
engine/blender_apply.py, retargeted CMU mocap 14_01.

Run with: python render_jab.py -- out [--draft] [--samples 40] [--no-render]
(or blender -b --python render_jab.py -- ...). --no-render only saves out/jab_test.blend, for
check_clearance.sh.
"""
import argparse
import json
import math
import os
import sys

import bpy  # before bmesh, so this also runs with the bpy module from PyPI
import bmesh  # noqa: F401
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.abspath(os.path.join(HERE, "../engine"))
sys.path.insert(0, ENGINE)
sys.path.insert(0, HERE)
import movement as mv
import blender_apply as ba
import build

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("--samples", type=int, default=48)
ap.add_argument("--draft", action="store_true")
ap.add_argument("--no-render", action="store_true", help="save the .blend only (for check_clearance.py)")
a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
OUT = os.path.abspath(a.out)
FR = os.path.join(OUT, "frames")
os.makedirs(FR, exist_ok=True)
FPS = 30

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.fps = FPS

human, rig, gear, character = build.build(fight=True)   # dressed, in his fight gear, rest pose

mbody = ba.body_from(rig)
clip = mv.Clip(os.path.join(HERE, "../motion/14_01.bvh"))
jab = mv.retarget(clip, mbody, start=852, seconds=3, hits=[(996, 1.0)])
jab.despike()
jab.lift_off_floor()
jab.lock_feet()
print("jab report:", jab.report())
weakest = max(jab.report()["foot_slide_cm_per_frame"], 0)  # reported to Gt below

ba.apply(rig, jab, first_frame=1)
bpy.context.view_layer.update()
worst, _ = ba.position_check(rig, jab, None, bpy, frames=range(0, jab.n, 5), tol=0.01)
print("position check worst =", worst)
if worst >= 0.01:
    raise SystemExit("Position check failed: %.4f m. Stop and fix before rendering." % worst)

S.frame_start, S.frame_end = 1, jab.n


def mat(name, col, rough=.6):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["Base Color"].default_value = (*col, 1)
    p.inputs["Roughness"].default_value = rough
    return m


def link(name, mesh, m):
    o = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(o)
    mesh.materials.append(m)
    return o


def on_bone(o, bone, world):
    o.parent, o.parent_type, o.parent_bone = rig, "BONE", bone
    bpy.context.view_layer.update()
    o.matrix_world = world
    bpy.context.view_layer.update()


# floor, light, camera -- taken from jab-test's own setup, aimed from the retargeted take's own positions
heads = [jab.points(i)[0] for i in range(jab.n)]
mid = np.mean([h["Hips"] for h in heads], 0)
BASE = rig.matrix_world.translation
aim = BASE + Vector((float(mid[0]), float(mid[1]), float(mid[2]) + .12))
contact = 30  # hits=[(996, 1.0)] at 30 fps
punch = Vector((heads[contact]["LeftHand"] - heads[contact]["LeftArm"]).tolist())
punch.z = 0
punch.normalize()
side_v = punch.cross(Vector((0, 0, 1)))
Z = Vector((0, 0, 1))

me = bpy.data.meshes.new("floor")
me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
floor = link("Floor", me, mat("floor", (.12, .12, .13), .8))
floor.location.z = BASE.z + jab.floor - .02


def area(d, dist, size, watts, col):
    l = bpy.data.lights.new("a", "AREA")
    l.size, l.energy, l.color = size, watts, col
    o = bpy.data.objects.new("a", l)
    bpy.context.collection.objects.link(o)
    o.location = aim + d.normalized() * dist
    o.rotation_euler = (aim - o.location).to_track_quat("-Z", "Y").to_euler()


area(punch + side_v * .8 + Z * 1.1, 3.6, 1.4, 260, (1, .88, .74))
area(-punch - side_v * .9 + Z * .8, 3.4, .9, 220, (.62, .78, 1))
area(-punch + side_v + Z * .5, 3.6, 1.6, 90, (1, .7, .5))

S.world = S.world or bpy.data.worlds.new("w")
S.world.use_nodes = True
bg = next((n for n in S.world.node_tree.nodes if n.type == "BACKGROUND"), None)
if bg:
    bg.inputs[0].default_value = (.05, .055, .07, 1)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
bpy.context.collection.objects.link(cam)
S.camera = cam
cam.data.lens = 50
cam.location = aim + (side_v * 1.0 + punch * .45 + Z * .06).normalized() * 4.4
cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "jab_test.blend"))

if a.no_render:
    raise SystemExit(0)

r = S.render
r.engine = "CYCLES"
S.cycles.device = "CPU"
S.cycles.samples, S.cycles.seed = a.samples, 7
S.cycles.use_animated_seed = False
S.cycles.use_denoising = False  # Blender's denoisers are AI-based; raise samples instead
r.resolution_x, r.resolution_y, r.resolution_percentage = 640, 800, 100
r.use_motion_blur = not a.draft
r.image_settings.file_format = "PNG"

step = 6 if a.draft else 1
for i in range(0, jab.n, step):
    S.frame_set(1 + i)
    r.filepath = os.path.join(FR, "f%03d.png" % i)
    bpy.ops.render.render(write_still=True)
    print("rendered frame", i)

print("DONE", OUT)
