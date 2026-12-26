"""Fast iteration: just the face + mustache, one close-up render, no hair/clothes/eyelashes needed."""
import importlib
import json
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "out")
os.makedirs(OUT, exist_ok=True)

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
    raise RuntimeError("missing " + module)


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

skin = Asset.find_asset_absolute_path("young_asian_male.mhmat", asset_subdir="skins")
Human.set_character_skin(skin, body, skin_type="ENHANCED_SSS")

import mustache as mustachemod
mustachemod.add_mustache(body)
bpy.context.view_layer.update()

aim = Vector((0, -.148, 1.49))

key = bpy.data.lights.new("key", "AREA")
key.energy, key.size = 60, .8
ko = bpy.data.objects.new("key", key)
bpy.context.collection.objects.link(ko)
ko.location = aim + Vector((-.6, -.8, .4))
ko.rotation_euler = (aim - ko.location).to_track_quat("-Z", "Y").to_euler()
fill = bpy.data.lights.new("fill", "AREA")
fill.energy, fill.size = 30, 1
fo = bpy.data.objects.new("fill", fill)
bpy.context.collection.objects.link(fo)
fo.location = aim + Vector((.6, -.5, .2))
fo.rotation_euler = (aim - fo.location).to_track_quat("-Z", "Y").to_euler()

s = bpy.context.scene
s.world = s.world or bpy.data.worlds.new("w")
s.render.engine = "CYCLES"
s.cycles.device = "CPU"
s.cycles.samples, s.cycles.seed = 64, 7
s.cycles.use_denoising = False
s.render.resolution_x, s.render.resolution_y = 1000, 1000

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
bpy.context.collection.objects.link(cam)
s.camera = cam
cam.data.lens = 50
cam.location = aim + Vector((0, -1.2, 0))
cam.rotation_euler = (aim - cam.location).to_track_quat("-Z", "Y").to_euler()
s.render.filepath = os.path.join(OUT, "mustache_closeup.png")
bpy.ops.render.render(write_still=True)

from PIL import Image
im = Image.open(s.render.filepath)
w, h = im.size
im.crop((int(w * .25), int(h * .42), int(w * .75), int(h * .72))).resize((900, 540)).save(
    os.path.join(OUT, "mustache_crop.png"))
print("DONE")
