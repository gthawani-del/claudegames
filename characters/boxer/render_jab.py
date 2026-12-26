"""Part C step 3: grey boxer, one jab, 3 seconds. out/jab.mp4 and out/sheet.png.
Reuses the camera/light/glove setup from character-handoff/jab-test/jab_test.py, but the movement comes from
engine/movement.py + engine/blender_apply.py (which replaces that folder's own motion.py), per the manual.
No gamcha/cloth here: that is costume, for step 5/6, not this grey test.

Run with: blender -b --python characters/boxer/render_jab.py -- out [--draft] [--samples 48]
"""
import argparse
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.abspath(os.path.join(HERE, "../engine"))
sys.path.insert(0, ENGINE)
import body as bodymod
import movement as mv
import blender_apply as ba

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("--samples", type=int, default=48)
ap.add_argument("--draft", action="store_true")
a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
OUT = os.path.abspath(a.out)
FR = os.path.join(OUT, "frames")
os.makedirs(FR, exist_ok=True)
FPS = 30

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.fps = FPS

character = json.load(open(os.path.join(HERE, "character.json")))
human, rig = bodymod.build_grey(character)
bpy.context.view_layer.update()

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


human.data.materials.clear()
human.data.materials.append(mat("body", (.38, .38, .40)))
for poly in human.data.polygons:
    poly.material_index = 0
    poly.use_smooth = True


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


def ball(name, r, m):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=r)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    return link(name, me, m)


red = mat("glove", (.45, .03, .025), .35)
for s in ("Left", "Right"):
    pb = rig.pose.bones[s + "Hand"]
    d = (pb.tail - pb.head).normalized()
    on_bone(ball(s + "Glove", .075, red), s + "Hand", Matrix.Translation(rig.matrix_world.translation + pb.head + d * .075))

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
