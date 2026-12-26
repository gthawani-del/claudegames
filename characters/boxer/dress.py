"""Part C step 5, first pass: the hard parts from character-handoff/design/parts/*.ply --
headgear, gamcha mask, gloves, cuffs -- rigid-parented onto the grey MPFB body. Vest/shorts/boots
(built fresh around this body, not from the old handoff meshes, per the manual) are the next
increment: this is "render small, look, list the faults, fix, repeat" at the first small step.
"""
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.abspath(os.path.join(HERE, "../engine"))
sys.path.insert(0, ENGINE)
import ply_io


def mesh_from_ply(name, path, mirror_x=False):
    V, C, F = ply_io.read_ply(path)
    if mirror_x:
        V = [(-x, y, z) for x, y, z in V]
        F = [tuple(reversed(f)) for f in F]  # keep outward-facing normals after the mirror
    me = bpy.data.meshes.new(name)
    me.from_pydata(V, [], F)
    me.update()
    attr = me.color_attributes.new(name="Col", type="BYTE_COLOR", domain="POINT")
    for i, c in enumerate(C):
        attr.data[i].color = (c[0], c[1], c[2], 1.0)
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def vcol_material(name, rough=.7):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    col = nt.nodes.new("ShaderNodeVertexColor")
    col.layer_name = "Col"
    nt.links.new(col.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough
    return m


def on_bone(o, rig, bone, world):
    o.parent, o.parent_type, o.parent_bone = rig, "BONE", bone
    bpy.context.view_layer.update()
    o.matrix_world = world
    bpy.context.view_layer.update()


def dress(rig, parts_dir):
    """rig: the MPFB armature (already posed/updated). Returns the list of costume objects added."""
    added = []

    head_pb = rig.pose.bones["Head"]
    head_world = rig.matrix_world @ ((head_pb.head + head_pb.tail) * 0.5)

    headgear = mesh_from_ply("Headgear", os.path.join(parts_dir, "headgear.ply"))
    headgear.data.materials.append(vcol_material("headgear_mat", rough=.55))
    on_bone(headgear, rig, "Head", Matrix.Translation(head_world))
    added.append(headgear)

    mask = mesh_from_ply("GamchaMask", os.path.join(parts_dir, "gamcha_mask.ply"))
    mask.data.materials.append(vcol_material("mask_mat", rough=.85))
    on_bone(mask, rig, "Head", Matrix.Translation(head_world))
    added.append(mask)

    for side, mirror in (("Left", False), ("Right", True)):
        pb = rig.pose.bones[side + "Hand"]
        hand_world = rig.matrix_world @ pb.head
        d = (pb.tail - pb.head).normalized()

        glove = mesh_from_ply(side + "Glove", os.path.join(parts_dir, "glove_left.ply"), mirror_x=mirror)
        glove.data.materials.append(vcol_material(side + "_glove_mat", rough=.4))
        on_bone(glove, rig, side + "Hand", Matrix.Translation(hand_world))
        added.append(glove)

        cuff = mesh_from_ply(side + "Cuff", os.path.join(parts_dir, "cuff_left.ply"), mirror_x=mirror)
        cuff.data.materials.append(vcol_material(side + "_cuff_mat", rough=.8))
        on_bone(cuff, rig, side + "ForeArm", Matrix.Translation(rig.matrix_world @ rig.pose.bones[side + "ForeArm"].tail))
        added.append(cuff)

    return added
