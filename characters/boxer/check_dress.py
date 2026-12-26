"""First placement check for dress.py's rigid parts: one static render, guard pose, to see whether
headgear/mask/gloves/cuffs land anywhere near right before tuning offsets.
Run with: blender -b --python characters/boxer/check_dress.py -- out
"""
import json
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.abspath(os.path.join(HERE, "../engine"))
sys.path.insert(0, ENGINE)
sys.path.insert(0, HERE)
import body as bodymod
import movement as mv
import blender_apply as ba
import dress as dressmod

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "out")
os.makedirs(OUT, exist_ok=True)
PARTS = "/tmp/claude-0/s/383227641042/scratchpad/handoff/character-handoff/design/parts"

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

character = json.load(open(os.path.join(HERE, "character.json")))
human, rig = bodymod.build_grey(character)
bpy.context.view_layer.update()

mbody = ba.body_from(rig)
clip = mv.Clip(os.path.join(HERE, "../motion/14_01.bvh"))
guard = mv.retarget(clip, mbody, start=852, seconds=3, hits=[(996, 1.0)])  # same call as render_jab.py
ba.apply(rig, guard, first_frame=1)
S.frame_set(1)
bpy.context.view_layer.update()

human.data.materials.clear()
m = bpy.data.materials.new("body")
m.use_nodes = True
next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (.38, .38, .40, 1)
human.data.materials.append(m)
for p in human.data.polygons:
    p.use_smooth = True

dressmod.dress(rig, PARTS, human=human)
bpy.context.view_layer.update()

S.world = S.world or bpy.data.worlds.new("w")
S.world.use_nodes = True
bg = next((n for n in S.world.node_tree.nodes if n.type == "BACKGROUND"), None)
if bg:
    bg.inputs[0].default_value = (.05, .055, .07, 1)

key = bpy.data.lights.new("key", "AREA")
key.energy, key.size = 400, 1.5
ko = bpy.data.objects.new("key", key)
bpy.context.collection.objects.link(ko)
ko.location = Vector((-1.4, -1.8, 1.6))
head_h = rig.matrix_world @ rig.pose.bones["Head"].head
ko.rotation_euler = (head_h - ko.location).to_track_quat("-Z", "Y").to_euler()
fill = bpy.data.lights.new("fill", "AREA")
fill.energy, fill.size = 150, 2
fo = bpy.data.objects.new("fill", fill)
bpy.context.collection.objects.link(fo)
fo.location = Vector((1.6, -1.2, .8))
fo.rotation_euler = (head_h - fo.location).to_track_quat("-Z", "Y").to_euler()

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
bpy.context.collection.objects.link(cam)
S.camera = cam
cam.data.lens = 50
aim = head_h + Vector((0, 0, -.6))
cam.location = aim + Vector((0, -2.2, .1))
cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "dress_check.blend"))

S.render.engine = "CYCLES"
S.cycles.device = "CPU"
S.cycles.samples, S.cycles.seed = 48, 7
S.cycles.use_denoising = False
S.render.resolution_x, S.render.resolution_y = 640, 800
S.render.filepath = os.path.join(OUT, "dress_check.png")
bpy.ops.render.render(write_still=True)
print("DONE", S.render.filepath)
