"""Part C step 4: grey comeback -- fall, get up, back on guard (joined to the jab take).
out/comeback.mp4 and out/comeback_sheet.png. Same grey body, same camera/light style as render_jab.py,
but auto-framed from the whole motion's bounding box since this covers floor to standing height.

Run with: blender -b --python characters/boxer/render_comeback.py -- out [--draft] [--samples 32]
"""
import argparse
import json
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
ap.add_argument("--samples", type=int, default=32)
ap.add_argument("--draft", action="store_true")
a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
OUT = os.path.abspath(a.out)
FR = os.path.join(OUT, "frames_comeback")
os.makedirs(FR, exist_ok=True)
FPS = 30

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.fps = FPS

character = json.load(open(os.path.join(HERE, "character.json")))
human, rig = bodymod.build_grey(character)
bpy.context.view_layer.update()
mbody = ba.body_from(rig)

MOTION = os.path.abspath(os.path.join(HERE, "../motion"))
clip = mv.Clip(os.path.join(MOTION, "14_01.bvh"))
guard = mv.retarget(clip, mbody, start=852, seconds=3, hits=[(996, 1.0)])

fall_clip = mv.Clip(os.path.join(MOTION, "90_18.bvh"))
up_clip = mv.Clip(os.path.join(MOTION, "111_06.bvh"))
j = mv.retarget(fall_clip, mbody, 60, fall_clip.n / fall_clip.fps - .6).then(mv.retarget(up_clip, mbody, 12, 12), 12).then(guard, 12)

raw = {k: v for k, v in j.report().items() if k != "planted"}
print("comeback raw  ", raw)
fixed_glitches = j.despike()
print("glitches fixed", fixed_glitches)
j.lift_off_floor()
j.lock_feet()
after = {k: v for k, v in j.report().items() if k != "planted"}
print("comeback fixed", after)
if not (after["sinks_into_floor_cm"] < 1 and after["foot_slide_cm_per_frame"] < .15):
    print("WARNING: comeback does not pass the B7 numeric gate; rendering anyway so we can look at it.")

ba.apply(rig, j, first_frame=1)
bpy.context.view_layer.update()
worst, bad = ba.position_check(rig, j, None, bpy, frames=range(0, j.n, 10), tol=0.01)
print("position check worst =", worst)
if worst >= 0.01:
    raise SystemExit("Position check failed: %.4f m. Stop and fix before rendering." % worst)

S.frame_start, S.frame_end = 1, j.n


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

# ---------- auto-frame the camera from the whole motion's bounding box (fall + get-up covers far more
# space than the jab's standing range)
BASE = rig.matrix_world.translation
sample_frames = range(0, j.n, 3)
pts = []
for f in sample_frames:
    H, T = j.points(f)
    pts += list(H.values()) + list(T.values())
pts = np.array(pts)
lo, hi = pts.min(0), pts.max(0)
mid = (lo + hi) / 2

# facing direction at the guard frame (frame 0), same method as render_jab.py
H0, _ = j.points(0)
x = Vector(tuple(H0["LeftArm"])) - Vector(tuple(H0["RightArm"]))
Z = Vector((0, 0, 1))
fwd = x.cross(Z).normalized()
side_v = fwd.cross(Z).normalized()

aim = BASE + Vector((float(mid[0]), float(mid[1]), float(mid[2])))

# fit the camera to the whole motion's extent along the image's actual right/up axes (not the 3D
# bounding box diagonal, which overshoots when the motion travels mostly toward/away from camera)
rel = pts - mid
width = float(np.abs(rel @ np.array(fwd)).max()) * 2
height = float(np.abs(rel @ np.array(Z)).max()) * 2
RESX, RESY, LENS, SENSOR = 640, 800, 42, 36.0
hfov = 2 * np.arctan((SENSOR / 2) / LENS)
vfov = 2 * np.arctan((SENSOR / 2) / LENS * RESY / RESX)
margin = 1.3
dist = max((width / 2 * margin) / np.tan(hfov / 2), (height / 2 * margin) / np.tan(vfov / 2), 1.5)

me = bpy.data.meshes.new("floor")
me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
floor = link("Floor", me, mat("floor", (.12, .12, .13), .8))
floor.location.z = BASE.z + j.floor - .02


def area(d, dist, size, watts, col):
    l = bpy.data.lights.new("a", "AREA")
    l.size, l.energy, l.color = size, watts, col
    o = bpy.data.objects.new("a", l)
    bpy.context.collection.objects.link(o)
    o.location = aim + d.normalized() * dist
    o.rotation_euler = (aim - o.location).to_track_quat("-Z", "Y").to_euler()


area(side_v * .8 + Z * 1.1, dist * .9, 1.4, 320, (1, .88, .74))
area(-side_v * .9 + Z * .8, dist * .85, .9, 260, (.62, .78, 1))
area(side_v * .2 + Z * 2, dist * .9, 1.6, 110, (1, .7, .5))

S.world = S.world or bpy.data.worlds.new("w")
S.world.use_nodes = True
bg = next((n for n in S.world.node_tree.nodes if n.type == "BACKGROUND"), None)
if bg:
    bg.inputs[0].default_value = (.05, .055, .07, 1)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
bpy.context.collection.objects.link(cam)
S.camera = cam
cam.data.lens = LENS
cam.data.sensor_width = SENSOR
cam.data.sensor_fit = "HORIZONTAL"
cam.location = aim + (side_v * 1.0 + Z * .15).normalized() * dist
cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "comeback.blend"))

r = S.render
r.engine = "CYCLES"
S.cycles.device = "CPU"
S.cycles.samples, S.cycles.seed = a.samples, 7
S.cycles.use_animated_seed = False
S.cycles.use_denoising = False
r.resolution_x, r.resolution_y, r.resolution_percentage = RESX, RESY, 100
r.use_motion_blur = False  # costs far more than it's worth on CPU-only Cycles for a grey test
r.image_settings.file_format = "PNG"

step = 6 if a.draft else 1
for i in range(0, j.n, step):
    path = os.path.join(FR, "f%04d.png" % i)
    if os.path.exists(path):
        continue  # resume: skip frames already rendered by an earlier, interrupted run
    S.frame_set(1 + i)
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    if i % 30 == 0:
        print("rendered frame", i, "/", j.n)

print("DONE", OUT, "total frames", j.n)
