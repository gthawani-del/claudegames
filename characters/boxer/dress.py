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


def hide_hands(human):
    """cmu_mb has no finger bones beyond one index-finger stand-in, so a fist-shaped rigid glove can
    never match the body's own (splayed-fingers) hand pose. Hide the hand skin instead, per A5's rule
    to hide skin under clothes rather than try to pose it to match."""
    for side in ("Left", "Right"):
        m = human.modifiers.new("Hide%sHand" % side, "MASK")
        m.vertex_group = side + "Hand"
        m.invert_vertex_group = True
        m.threshold = 0.4


def build_tight_piece(human, rig, bone_names, offset, name, color, rough=.8, threshold=.15):
    """A5's 'tight clothes' recipe: copy that area of the body (by bone weight), push it out a few mm,
    add thickness, and share the body's own vertex weights so it deforms the same way during movement."""
    me = human.data
    gidx = {g.name: g.index for g in human.vertex_groups if g.name in bone_names}
    weight = [0.0] * len(me.vertices)
    for v in me.vertices:
        w = sum(ge.weight for ge in v.groups if ge.group in gidx.values())
        weight[v.index] = w
    keep = {i for i, w in enumerate(weight) if w > threshold}
    faces = [f.vertices[:] for f in me.polygons if all(i in keep for i in f.vertices)]
    used = sorted({i for f in faces for i in f})
    remap = {old: new for new, old in enumerate(used)}
    V = []
    for i in used:
        p = me.vertices[i].co
        n = me.vertices[i].normal
        V.append((p[0] + n[0] * offset, p[1] + n[1] * offset, p[2] + n[2] * offset))
    F = [[remap[i] for i in f] for f in faces]

    newmesh = bpy.data.meshes.new(name)
    newmesh.from_pydata(V, [], F)
    newmesh.update()
    for p in newmesh.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, newmesh)
    bpy.context.collection.objects.link(o)

    # carry over the same bone weights, remapped, so it deforms with the body
    for bname in bone_names:
        if bname not in human.vertex_groups:
            continue
        src_idx = human.vertex_groups[bname].index
        vg = o.vertex_groups.new(name=bname)
        for i in used:
            w = next((ge.weight for ge in me.vertices[i].groups if ge.group == src_idx), 0.0)
            if w > 0:
                vg.add([remap[i]], w, "REPLACE")

    arm = o.modifiers.new("Armature", "ARMATURE")
    arm.object = rig
    sol = o.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = .004
    sol.offset = 1.0

    mat = bpy.data.materials.new(name + "_mat")
    mat.use_nodes = True
    p = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    o.data.materials.append(mat)
    return o


def dress(rig, parts_dir, human=None, face_covering=True):
    """rig: the MPFB armature (already posed/updated). human: the body mesh, to hide the hands under
    the gloves. face_covering: build the headgear + gamcha mask too -- the fight-gear state; set
    False for a bare-face shot. Returns the list of costume objects added."""
    added = []
    if human is not None:
        hide_hands(human)

    head_pb = rig.pose.bones["Head"]
    head_world = rig.matrix_world @ ((head_pb.head + head_pb.tail) * 0.5)

    if face_covering:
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

    if human is not None:
        # colours and roughness lifted from design/boxer.cpp's mat(): VS (vest), SO (shorts), BT (boots)
        vest = build_tight_piece(human, rig, ["LowerBack", "Spine", "Spine1", "LeftShoulder", "RightShoulder"],
                                  .006, "Vest", (.50, .465, .40), rough=.85)
        added.append(vest)
        shorts = build_tight_piece(human, rig, ["Hips", "LeftUpLeg", "RightUpLeg"],
                                    .006, "Shorts", (.013, .016, .030), rough=.36)
        added.append(shorts)
        boots = build_tight_piece(human, rig, ["LeftFoot", "LeftToeBase", "RightFoot", "RightToeBase"],
                                   .005, "Boots", (.022, .022, .028), rough=.42)
        added.append(boots)

    return added
