"""Step A7's character gate: 8 angles around the character plus one close-up, bare face (the new,
risky part), full costume minus headgear/mask since those are the fight-gear-only covering.
Run with: blender -b --python characters/boxer/render_gate.py -- out
"""
import json
import math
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
import mustache as mustachemod

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "out")
os.makedirs(OUT, exist_ok=True)
PARTS = "/tmp/claude-0/s/383227641042/scratchpad/handoff/character-handoff/design/parts"

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

character = json.load(open(os.path.join(HERE, "character.json")))
human, rig = bodymod.build_grey(character)
bpy.context.view_layer.update()
bodymod.build_face(human, character, mustache_module=mustachemod)

mbody = ba.body_from(rig)
clip = mv.Clip(os.path.join(HERE, "../motion/14_01.bvh"))
guard = mv.retarget(clip, mbody, start=852, seconds=3, hits=[(996, 1.0)])
ba.apply(rig, guard, first_frame=1)
S.frame_set(1)
bpy.context.view_layer.update()

for p in human.data.polygons:
    p.use_smooth = True

dressmod.dress(rig, PARTS, human=human, face_covering=False)
bpy.context.view_layer.update()

S.world = S.world or bpy.data.worlds.new("w")
S.world.use_nodes = True
bg = next((n for n in S.world.node_tree.nodes if n.type == "BACKGROUND"), None)
if bg:
    bg.inputs[0].default_value = (.045, .05, .06, 1)

head_h = rig.matrix_world @ rig.pose.bones["Head"].head
aim = head_h + Vector((0, 0, -.65))


def light(name, loc, size, watts):
    d = bpy.data.lights.new(name, "AREA")
    d.size, d.energy = size, watts
    o = bpy.data.objects.new(name, d)
    bpy.context.collection.objects.link(o)
    o.location = aim + Vector(loc)
    o.rotation_euler = (aim - o.location).to_track_quat("-Z", "Y").to_euler()
    return o


S.render.engine = "CYCLES"
S.cycles.device = "CPU"
S.cycles.samples, S.cycles.seed = 64, 7
S.cycles.use_denoising = False
S.render.resolution_x, S.render.resolution_y = 640, 900

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
bpy.context.collection.objects.link(cam)
S.camera = cam
cam.data.lens = 50
dist = 2.6

for i in range(8):
    deg = i * 45
    a = math.radians(deg)
    key = light("key", (-1.4 * math.cos(a) + 1.4, -1.8, 1.6), 1.5, 400)
    rim = light("rim", (1.6, 1.4, 1.0), 2, 300)
    orim = light("orim", (-1.8, 1.2, .8), 1.5, 260)
    cam.location = aim + Vector((math.sin(a), -math.cos(a), .15)) * dist
    cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()
    S.render.filepath = os.path.join(OUT, "gate_%03d.png" % deg)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(key, do_unlink=True)
    bpy.data.objects.remove(rim, do_unlink=True)
    bpy.data.objects.remove(orim, do_unlink=True)

# close-up on the face
key = light("key", (-1.4, -1.8, 1.6), 1.2, 400)
rim = light("rim", (1.6, 1.4, 1.0), 1.5, 260)
cam.data.lens = 85
cam.location = head_h + Vector((0, -.9, .02))
cam.rotation_euler = (head_h - cam.location).to_track_quat("-Z", "Y").to_euler()
S.render.resolution_x, S.render.resolution_y = 800, 800
S.render.filepath = os.path.join(OUT, "gate_closeup.png")
bpy.ops.render.render(write_still=True)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "gate.blend"))
print("DONE", OUT)
