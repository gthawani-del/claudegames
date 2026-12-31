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
    to hide skin under clothes rather than try to pose it to match.

    The body's hand is weighted across several groups, not just "LeftHand"/"RightHand" -- the thumb
    and fingers have their own groups (LThumb, LeftFingerBase, LeftHandFinger1, and the mirrored
    R-groups). Masking only the Hand group left those un-masked, poking out past the glove's edge.
    Combine them into one group per side first, so a single Mask modifier hides the whole hand."""
    for side, thumb in (("Left", "LThumb"), ("Right", "RThumb")):
        names = [side + "Hand", thumb, side + "FingerBase", side + "HandFinger1"]
        idxs = [human.vertex_groups[n].index for n in names if n in human.vertex_groups]
        combined = human.vertex_groups.new(name=side + "HandAll")
        for v in human.data.vertices:
            w = sum(ge.weight for ge in v.groups if ge.group in idxs)
            if w > 0:
                combined.add([v.index], min(w, 1.0), "REPLACE")

        m = human.modifiers.new("Hide%sHand" % side, "MASK")
        m.vertex_group = combined.name
        m.invert_vertex_group = True
        m.threshold = 0.25


def _drop_tiny_fragments(faces, min_fraction=.05, min_count=4):
    """Faces as vertex-index tuples. Keep every connected group (shared vertex = adjacent) big enough
    to be a real part of the garment -- a left and a right boot are two separate components of
    about the same size, both real, so this keeps every component near the largest size, not only
    the single largest. Drops only a stray fragment (a lone face or two left over from the weight
    cut), which is much smaller than any real piece."""
    from collections import defaultdict
    vert_faces = defaultdict(list)
    for fi, f in enumerate(faces):
        for v in f:
            vert_faces[v].append(fi)
    seen = [False] * len(faces)
    comps = []
    for start in range(len(faces)):
        if seen[start]:
            continue
        stack, comp = [start], []
        seen[start] = True
        while stack:
            fi = stack.pop()
            comp.append(fi)
            for v in faces[fi]:
                for nb in vert_faces[v]:
                    if not seen[nb]:
                        seen[nb] = True
                        stack.append(nb)
        comps.append(comp)
    biggest = max((len(c) for c in comps), default=0)
    keep_size = max(min_count, biggest * min_fraction)
    kept = [fi for c in comps if len(c) >= keep_size for fi in c]
    return [faces[i] for i in kept]


def _smooth_boundary(V, F, normals, iterations=4, factor=.5):
    """A majority-vote cut still leaves a stair-step boundary following the mesh's own triangulation.
    Smooth it: average each boundary vertex with its boundary-loop neighbours a few times, leaving
    interior vertices (the real clothing surface) untouched.

    Plain 3D averaging shrinks a curved boundary (it pulls each point toward the chord between its
    neighbours, not the arc) -- on a concave hem that pulled vertices in far enough to sink back
    below the body's own surface, letting skin show through what should have been cloth. Only smooth
    the tangential part of that averaging (perpendicular to the vertex's own push-out normal) and
    keep its distance along the normal fixed, so the hem's outline rounds off without losing
    clearance from the body."""
    from collections import defaultdict
    edge_faces = defaultdict(int)
    for f in F:
        n = len(f)
        for i in range(n):
            a, b = f[i], f[(i + 1) % n]
            key = (a, b) if a < b else (b, a)
            edge_faces[key] += 1
    boundary_nbrs = defaultdict(set)
    for (a, b), count in edge_faces.items():
        if count == 1:
            boundary_nbrs[a].add(b)
            boundary_nbrs[b].add(a)
    boundary = [v for v in boundary_nbrs if len(boundary_nbrs[v]) == 2]
    V = [list(p) for p in V]
    for _ in range(iterations):
        new = {}
        for v in boundary:
            nbrs = list(boundary_nbrs[v])
            avg = [(V[nbrs[0]][k] + V[nbrs[1]][k]) / 2 for k in range(3)]
            delta = [avg[k] - V[v][k] for k in range(3)]
            n = normals[v]
            along_normal = sum(delta[k] * n[k] for k in range(3))
            tangent = [delta[k] - along_normal * n[k] for k in range(3)]
            new[v] = [V[v][k] + tangent[k] * factor for k in range(3)]
        for v, p in new.items():
            V[v] = p
    return [tuple(p) for p in V]


def build_tight_piece(human, rig, bone_names, offset, name, color, rough=.8, threshold=.15):
    """A5's 'tight clothes' recipe: copy that area of the body (by bone weight), push it out a few mm,
    add thickness, and share the body's own vertex weights so it deforms the same way during movement.

    A face is kept if most (not all) of its corners pass the weight threshold: requiring every
    corner left pinhole gaps wherever one vertex dipped just under it, and a jagged, torn-looking
    hem at the boundary generally. Majority-vote fills the pinholes; a follow-up pass smooths the
    hem itself, and a connected-components filter drops any stray leftover fragment."""
    me = human.data
    gidx = {g.name: g.index for g in human.vertex_groups if g.name in bone_names}
    weight = [0.0] * len(me.vertices)
    for v in me.vertices:
        w = sum(ge.weight for ge in v.groups if ge.group in gidx.values())
        weight[v.index] = w
    keep = {i for i, w in enumerate(weight) if w > threshold}
    faces = []
    for f in me.polygons:
        idx = f.vertices[:]
        passing = sum(1 for i in idx if i in keep)
        if passing >= (len(idx) + 1) // 2:
            faces.append(idx)
    faces = _drop_tiny_fragments(faces)
    used = sorted({i for f in faces for i in f})
    remap = {old: new for new, old in enumerate(used)}
    V = []
    normals = []
    for i in used:
        p = me.vertices[i].co
        n = me.vertices[i].normal
        V.append((p[0] + n[0] * offset, p[1] + n[1] * offset, p[2] + n[2] * offset))
        normals.append(tuple(n))
    F = [[remap[i] for i in f] for f in faces]
    V = _smooth_boundary(V, F, normals)

    newmesh = bpy.data.meshes.new(name)
    newmesh.from_pydata(V, [], F)
    newmesh.update()
    for p in newmesh.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, newmesh)
    bpy.context.collection.objects.link(o)

    # Carry over bone weights so this piece deforms with the body -- but copy every bone the body
    # itself uses at each vertex, not just bone_names (that list only decides which faces this
    # piece covers). Where the body blends a vertex across a bone outside that list too (the
    # torso's own weight fades into Neck above the collar, or into Hips below the waist), copying
    # only the in-list share made this piece follow a different blended transform than the body's
    # real skin there -- close near the middle of a region, but drifting apart worse near its
    # edges, since that's exactly where the excluded bone's share is largest. In the bent guard
    # pose that drift opened a visible gap between the body and this piece, right at those edges
    # (the collar and the waist hem). Match the body's own weights exactly instead.
    bone_set = set(b.name for b in rig.data.bones)
    raw = {}
    for pos, i in enumerate(used):
        for ge in me.vertices[i].groups:
            bname = human.vertex_groups[ge.group].name
            if bname in bone_set and ge.weight > 0:
                raw.setdefault(bname, {})[pos] = ge.weight
    for bname, weights in raw.items():
        vg = o.vertex_groups.new(name=bname)
        for pos, w in weights.items():
            vg.add([pos], w, "REPLACE")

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
        # colours and roughness lifted from design/boxer.cpp's mat(): VS (vest), SO (shorts), BT (boots).
        # Offsets bumped up from a first pass that clipped: the push-out is computed once from the
        # rest-pose normal, but a bent/twisted pose changes the body's surface curvature underneath,
        # so a small rest-pose margin isn't always enough clearance once the body is posed -- the
        # skin showed through the back of the vest in a forward-leaning guard stance.
        # A vertex near a waist/knee boundary can pass both neighbouring pieces' weight threshold
        # at once (e.g. blended LowerBack+Hips), so their coverage overlaps there -- offsetting
        # both by the same distance put them on the same surface in that band, and Cycles picked
        # between the two almost at random per pixel, a flickery black/cream dither at the seam.
        # Stagger the offsets so each later, lower piece sits a touch further out than the one
        # above it and simply overlaps it, instead of occupying the same surface.
        vest = build_tight_piece(human, rig, ["LowerBack", "Spine", "Spine1", "LeftShoulder", "RightShoulder"],
                                  .014, "Vest", (.50, .465, .40), rough=.85)
        added.append(vest)
        shorts = build_tight_piece(human, rig, ["Hips", "LeftUpLeg", "RightUpLeg"],
                                    .018, "Shorts", (.013, .016, .030), rough=.36)
        added.append(shorts)
        boots = build_tight_piece(human, rig, ["LeftFoot", "LeftToeBase", "RightFoot", "RightToeBase"],
                                   .022, "Boots", (.022, .022, .028), rough=.42)
        added.append(boots)

    return added
