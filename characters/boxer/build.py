"""One place that builds the finished boxer: MPFB body on cmu_mb, his approved face (skin, eyes, brows,
lashes, hair, mustache) and his fight gear from costume.py. Every render script calls build().
Needs MPFB and MakeHuman's free system assets (see ../README.md)."""
import json
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, "../engine")))
sys.path.insert(0, HERE)
import body as bodymod  # noqa: E402
import costume  # noqa: E402
import mustache as mustachemod  # noqa: E402


def build(fight=True):
    """Returns (human, rig, gear, character). Rig is left in its rest pose."""
    character = json.load(open(os.path.join(HERE, "character.json")))
    human, rig = bodymod.build_grey(character)
    bpy.context.view_layer.update()
    bodymod.build_face(human, character, mustache_module=mustachemod)
    for p in human.data.polygons:
        p.use_smooth = True
    gear = costume.dress(human, rig, fight=fight)
    bpy.context.view_layer.update()
    return human, rig, gear, character
