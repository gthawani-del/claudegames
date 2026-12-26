"""Stage 1 of the blender-real-human method: the face, alone, before anything else. Render four
angles in neutral light and reject our own work before showing Gt, per that method's checklist.
Not a likeness of the photo Gt sent -- an original face, styled by it (build/era/mustache), per the
manual's own rule against copying a real person's face. No mustache asset exists in MPFB's free
system-assets pack, so none is added yet; flagged to Gt as a known gap, to add via particle hair
once the face shape itself is approved.
Run with: blender -b --python characters/boxer/face_test.py -- out
"""
import importlib
import json
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "out")
os.makedirs(OUT, exist_ok=True)

SKIN = "young_asian_male.mhmat"
HAIR = "short01.mhclo"
EYEBROWS = "eyebrow002.mhclo"
EYELASHES = "eyelashes01.mhclo"
EYES = "high-poly.mhclo"

for name in ("bl_ext.blender_org.mpfb", "bl_ext.user_default.mpfb"):
    try:
        bpy.ops.preferences.addon_enable(module=name)
        break
    except Exception:
        pass


def mpfb(module, key):
    for n in list(sys.modules):
        if n.endswith(module):
            m = importlib.import_module(n)
            if hasattr(m, key):
                return getattr(m, key)
    raise RuntimeError("MPFB is not enabled: missing " + module)


Human = mpfb("mpfb.services.humanservice", "HumanService")
Target = mpfb("mpfb.services.targetservice", "TargetService")
Asset = mpfb("mpfb.services.assetservice", "AssetService")
Props = mpfb("mpfb.entities.objectproperties", "HumanObjectProperties")

bpy.ops.wm.read_factory_settings(use_empty=True)

character = json.load(open(os.path.join(HERE, "character.json")))

body = Human.create_human()
for k, v in character["body"].items():
    Props.set_value(k, v, entity_reference=body)
Target.reapply_macro_details(body)

rig = Human.add_builtin_rig(body, character.get("rig", "cmu_mb"))
rig = rig or body.parent


def asset(filename, folder, kind):
    path = Asset.find_asset_absolute_path(filename, asset_subdir=folder)
    if not path:
        print("MISSING ASSET:", folder, filename)
        return
    Human.add_mhclo_asset(path, body, asset_type=kind)


asset(EYES, "eyes", "Eyes")
asset(EYEBROWS, "eyebrows", "Eyebrows")
asset(EYELASHES, "eyelashes", "Eyelashes")
asset(HAIR, "hair", "Hair")

skin = Asset.find_asset_absolute_path(SKIN, asset_subdir="skins")
if not skin:
    raise RuntimeError("Skin not found: " + SKIN)
Human.set_character_skin(skin, body, skin_type="ENHANCED_SSS")

import mustache as mustachemod
mustachemod.add_mustache(body)

head = next((b for b in rig.pose.bones if b.name == "Head"), None)
if head is None:
    raise RuntimeError("No Head bone in rig " + character.get("rig", "cmu_mb"))
bpy.context.view_layer.update()
aim = rig.matrix_world @ ((head.head + head.tail) * 0.5)


def area(loc, size, watts):
    d = bpy.data.lights.new("key", "AREA")
    d.size = size
    d.energy = watts
    o = bpy.data.objects.new("key", d)
    bpy.context.collection.objects.link(o)
    o.location = aim + Vector(loc)
    o.rotation_euler = (aim - o.location).to_track_quat("-Z", "Y").to_euler()


area((-1.2, -1.6, 0.9), 0.8, 45)
area((1.6, -1.0, 0.2), 1.5, 12)
area((0.6, 1.6, 1.0), 0.6, 40)

s = bpy.context.scene
s.world = s.world or bpy.data.worlds.new("w")
s.render.engine = "CYCLES"
s.cycles.device = "CPU"
s.cycles.samples, s.cycles.seed = 128, 7
s.cycles.use_denoising = False
s.render.resolution_x = s.render.resolution_y = 1000

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
bpy.context.collection.objects.link(cam)
s.camera = cam
cam.data.lens = 85
for label, deg in (("front", 0), ("three_quarter", 40), ("side", 90), ("other_side", -40)):
    a = math.radians(deg)
    cam.location = aim + Vector((math.sin(a), -math.cos(a), 0.03)) * 1.15
    cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()
    s.render.filepath = os.path.join(OUT, "face_" + label + ".png")
    bpy.ops.render.render(write_still=True)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "face_test.blend"))
print("DONE", OUT)
