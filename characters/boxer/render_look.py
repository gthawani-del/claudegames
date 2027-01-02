"""The boxer's look sheet: full body front and side in his guard (frame 0 of the jab take), a face
close-up in fight gear and one bare-faced, under a dark background with a hard key and two rims.
Run twice, then make_look_sheet.py joins the panels:
  python render_look.py -- out/look            (fight gear: front, side, three-quarter, face)
  python render_look.py -- out/look --bare     (headgear and gamcha off: face, three-quarter face)
Works with blender -b --python too.
"""
import argparse
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, "../engine")))
sys.path.insert(0, HERE)
import blender_apply as ba  # noqa: E402
import build  # noqa: E402
import movement as mv  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("--bare", action="store_true")
ap.add_argument("--samples", type=int, default=96)
a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
OUT = os.path.abspath(a.out)
os.makedirs(OUT, exist_ok=True)
tag = "bare" if a.bare else "gear"

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
human, rig, gear, character = build.build(fight=not a.bare)

clip = mv.Clip(os.path.join(HERE, "../motion/14_01.bvh"))
take = mv.retarget(clip, ba.body_from(rig), start=852, seconds=3, hits=[(996, 1.0)])
take.lift_off_floor()
ba.apply(rig, take, first_frame=1)
S.frame_set(1)
bpy.context.view_layer.update()

H, _ = take.points(0)
x = Vector(tuple(H["LeftArm"])) - Vector(tuple(H["RightArm"]))
Z = Vector((0, 0, 1))
fwd = x.cross(Z).normalized()                      # the way he faces in his guard
right = fwd.cross(Z).normalized()
BASE = rig.matrix_world.translation
hips = BASE + Vector(tuple(H["Hips"]))
head = rig.matrix_world @ rig.pose.bones["Head"].head
floor_z = BASE.z + take.floor

me = bpy.data.meshes.new("floor")
me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
floor = bpy.data.objects.new("Floor", me)
S.collection.objects.link(floor)
floor.location.z = floor_z - .002
fm = bpy.data.materials.new("floor")
fm.use_nodes = True
fp = next(n for n in fm.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
fp.inputs["Base Color"].default_value = (.018, .017, .016, 1)
fp.inputs["Roughness"].default_value = .8
me.materials.append(fm)

S.world = bpy.data.worlds.new("w")
S.world.use_nodes = True
S.world.node_tree.nodes["Background"].inputs[0].default_value = (.008, .008, .01, 1)

lights = []


def light(aim, d, dist, size, watts, col):
    l = bpy.data.lights.new("l", "AREA")
    l.size, l.energy, l.color = size, watts, col
    o = bpy.data.objects.new("l", l)
    S.collection.objects.link(o)
    o.location = aim + d.normalized() * dist
    o.rotation_euler = (aim - o.location).to_track_quat("-Z", "Y").to_euler()
    lights.append(o)


def rig_lights(aim, scale):
    for o in lights:
        bpy.data.objects.remove(o)
    lights.clear()
    light(aim, fwd - right * .7 + Z * .9, 2.6 * scale, .35 * scale, 260 * scale ** 2, (1, .9, .78))   # hard key
    light(aim, -fwd + right * 1.1 + Z * .4, 2.2 * scale, .5 * scale, 320 * scale ** 2, (.8, .88, 1))   # rim
    light(aim, -fwd - right * 1.1 + Z * .6, 2.2 * scale, .5 * scale, 200 * scale ** 2, (1, .8, .6))    # rim
    light(aim, fwd + right * 1.2, 3 * scale, 2.5 * scale, 14 * scale ** 2, (.7, .75, .85))              # faint fill


r = S.render
r.engine = "CYCLES"
S.cycles.device = "CPU"
S.cycles.samples, S.cycles.seed = a.samples, 7
S.cycles.use_denoising = False   # Blender's denoisers are AI-based; raise samples instead
r.image_settings.file_format = "PNG"
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
S.collection.objects.link(cam)
S.camera = cam


def shoot(name, aim, direction, dist, lens, res):
    cam.data.lens = lens
    cam.location = aim + direction.normalized() * dist
    cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()
    r.resolution_x, r.resolution_y = res
    r.filepath = os.path.join(OUT, "%s_%s.png" % (tag, name))
    bpy.ops.render.render(write_still=True)
    print("rendered", r.filepath)


face_aim = head + Vector((0, 0, .07))
hb = rig.pose.bones["Head"]
face_fwd = (rig.matrix_world.to_3x3() @ hb.matrix.to_3x3() @ Vector((0, 0, 1))).normalized()   # bone Z = where he looks
face_fwd.z = max(face_fwd.z, -.35)
if not a.bare:
    body_aim = Vector((hips.x, hips.y, (floor_z + head.z) / 2 + .05))
    rig_lights(body_aim, 1)
    shoot("front", body_aim, fwd + Z * .04, 4.6, 50, (720, 1080))
    shoot("side", body_aim, right + fwd * .15 + Z * .04, 4.6, 50, (720, 1080))
    shoot("three_quarter", body_aim, fwd + right * .8 + Z * .06, 4.6, 50, (720, 1080))
rig_lights(face_aim, .45)
# his lead (left) glove covers the front of his face in guard, so shoot past it from both sides
shoot("face_three_quarter", face_aim, face_fwd + right * .75, 1.25, 85, (900, 900))
shoot("face_other_side", face_aim, face_fwd - right * .85, 1.25, 85, (900, 900))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "look_%s.blend" % tag))
print("DONE", OUT)
