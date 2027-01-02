"""The boxer's fight gear, built fresh around his own MPFB body in Blender: open-face headgear, a
checked gamcha over the mouth with its knot and tails, ribbed vest, satin shorts, high-top boots, and
laced gloves with tape wrapped over the cuffs. Sweat and dust go on the skin.

Replaces dress.py, whose rigid parts came from a scratchpad folder that was never committed and whose
tight pieces read the body's basis shape, not the shape after MPFB's body sliders (MPFB keeps those
as shape keys), so every piece was built around the wrong body.

Every deforming piece carries the body's own bone weights (copied exactly where the piece is a copy
of the skin, blended from the nearest skin where it spans a gap, like cloth wrapped under the chin),
so it cannot drift off the body when he moves. Skin that is fully covered by a glove is hidden, per
the manual's rule to hide skin under clothes rather than pose it to match.

All shapes are deterministic: no random seeds anywhere except fixed procedural texture offsets.
Call dress(human, rig, fight=True) with the rig in its rest pose, before any take is applied.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, kdtree
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from dress import _drop_tiny_fragments, _smooth_boundary  # noqa: E402  (generic mesh helpers, still good)

Z = Vector((0, 0, 1))


# ---------------------------------------------------------------- the body as it really is at rest

class Rest:
    """The body's rest shape after MPFB's sliders (basis + its macro shape keys), its normals, the
    'body' vertices (helper geometry excluded), each vertex's bone weights, and lookup structures."""

    def __init__(self, human, rig):
        me = human.data
        n = len(me.vertices)
        base = np.empty(n * 3)
        me.vertices.foreach_get("co", base)
        co = base.reshape(-1, 3).copy()
        if me.shape_keys:
            kb = me.shape_keys.key_blocks
            ref = np.empty(n * 3)
            kb[0].data.foreach_get("co", ref)
            ref = ref.reshape(-1, 3)
            co = ref.copy()
            for k in kb[1:]:
                if k.mute or k.value == 0:
                    continue
                if k.relative_key != kb[0]:
                    raise RuntimeError("shape key %s is not relative to the basis" % k.name)
                a = np.empty(n * 3)
                k.data.foreach_get("co", a)
                co += k.value * (a.reshape(-1, 3) - ref)
        self.co = co
        faces = [tuple(p.vertices) for p in me.polygons]
        tmp = bpy.data.meshes.new("_rest_tmp")
        tmp.from_pydata([tuple(p) for p in co], [], faces)
        tmp.update()
        nrm = np.empty(n * 3)
        tmp.vertices.foreach_get("normal", nrm)
        self.nrm = nrm.reshape(-1, 3)
        bpy.data.meshes.remove(tmp)
        self.faces = faces
        self.poly_mat = [p.material_index for p in me.polygons]

        gi = human.vertex_groups["body"].index
        bones = set(b.name for b in rig.data.bones)
        self.group_name = {g.index: g.name for g in human.vertex_groups}
        self.is_body = np.zeros(n, bool)
        self.weights = [dict() for _ in range(n)]
        for v in me.vertices:
            for ge in v.groups:
                if ge.group == gi:
                    self.is_body[v.index] = True
                nm = self.group_name[ge.group]
                if nm in bones and ge.weight > 0:
                    self.weights[v.index][nm] = ge.weight
        self.body_idx = np.nonzero(self.is_body)[0]
        self.kd = kdtree.KDTree(len(self.body_idx))
        for j, i in enumerate(self.body_idx):
            self.kd.insert(Vector(co[i]), int(i))
        self.kd.balance()
        body_faces = [f for f in faces if all(self.is_body[i] for i in f)]
        self.bvh = BVHTree.FromPolygons([Vector(p) for p in co], body_faces)

        mats = [m.name.lower() if m else "" for m in me.materials]
        ear_slots = {i for i, nm in enumerate(mats) if nm.endswith("ears")}
        self.is_ear = np.zeros(n, bool)
        for f, mi in zip(faces, self.poly_mat):
            if mi in ear_slots:
                self.is_ear[list(f)] = True

    def joint(self, human, name):
        g = human.vertex_groups[name].index
        idx = [v.index for v in human.data.vertices if any(ge.group == g for ge in v.groups)]
        return Vector(self.co[idx].mean(0))

    def weight(self, i, names):
        w = self.weights[i]
        return sum(w.get(n, 0.0) for n in names)

    def blended_weights(self, p, k=6):
        """Bone weights for a point near (not on) the skin: inverse-distance blend of the k nearest
        body vertices, so a piece that spans a hollow (under the chin) follows both sides smoothly."""
        out = {}
        hits = self.kd.find_n(Vector(p), k)
        tot = 0.0
        for _, i, d in hits:
            s = 1.0 / max(d, 1e-4) ** 2
            tot += s
            for b, w in self.weights[i].items():
                out[b] = out.get(b, 0.0) + w * s
        return {b: w / tot for b, w in out.items() if w / tot > 1e-3}


# ---------------------------------------------------------------- object helpers

def _object(name, V, F, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in V], [], [tuple(f) for f in F])
    me.update()
    for p in me.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def _set_vec_attr(o, name, values):
    a = o.data.attributes.new(name, "FLOAT_VECTOR", "POINT")
    a.data.foreach_set("vector", np.asarray(values, dtype=np.float32).reshape(-1))


def _attr_array(o, name):
    a = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.attributes[name].data.foreach_get("vector", a)
    return a.reshape(-1, 3)


def _skin(o, rig, weights):
    """weights: one {bone: w} dict per vertex. Adds the Armature modifier first in the stack."""
    groups = {}
    for i, w in enumerate(weights):
        for b, x in w.items():
            if b not in groups:
                groups[b] = o.vertex_groups.new(name=b)
            groups[b].add([i], float(x), "REPLACE")
    m = o.modifiers.new("Armature", "ARMATURE")
    m.object = rig
    return m


def _on_bone(o, rig, bone):
    """Rigid piece: keep its rest-pose world placement and ride on one bone."""
    world = o.matrix_world.copy()
    o.parent, o.parent_type, o.parent_bone = rig, "BONE", bone
    bpy.context.view_layer.update()
    o.matrix_world = world
    bpy.context.view_layer.update()


def _face_out(o, rest):
    """Turn each connected part of a rest-pose piece to face away from the skin (decided by the
    majority of its faces, so a part is never left with mixed winding), so Solidify always grows
    it outward, never into the body."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    mw = o.matrix_world
    seen = set()
    for f0 in bm.faces:
        if f0.index in seen:
            continue
        island, stack = [], [f0]
        seen.add(f0.index)
        while stack:
            f = stack.pop()
            island.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        stack.append(g)
        vote = 0.0
        for f in island:
            c = mw @ f.calc_center_median()
            hit = rest.bvh.find_nearest(c)
            if hit[0] is None:
                continue
            away = (c - hit[0]) if (c - hit[0]).length > 1e-6 else hit[1]
            vote += (mw.to_3x3() @ f.normal).dot(away.normalized()) * f.calc_area()
        if vote < 0:
            for f in island:
                f.normal_flip()
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def _solidify(o, t, offset=1.0):
    s = o.modifiers.new("Solidify", "SOLIDIFY")
    s.thickness, s.offset = t, offset
    s.use_even_offset = False
    s.use_quality_normals = True
    return s


def _subsurf(o, levels=1):
    s = o.modifiers.new("Subsurf", "SUBSURF")
    s.levels = s.render_levels = levels
    return s


# ---------------------------------------------------------------- materials

def _nodes(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    return m, nt, p


def _attr(nt, name):
    a = nt.nodes.new("ShaderNodeAttribute")
    a.attribute_name = name
    return a


def _sep(nt, vec_socket):
    s = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(vec_socket, s.inputs[0])
    return s


def _math(nt, op, a, b=None, clamp=False):
    n = nt.nodes.new("ShaderNodeMath")
    n.operation = op
    n.use_clamp = clamp
    for k, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[k].default_value = v
        else:
            nt.links.new(v, n.inputs[k])
    return n.outputs[0]


def _noise(nt, vec, scale, detail=4, rough=.6, seed_offset=(0, 0, 0)):
    t = nt.nodes.new("ShaderNodeTexNoise")
    t.inputs["Scale"].default_value = scale
    t.inputs["Detail"].default_value = detail
    t.inputs["Roughness"].default_value = rough
    add = nt.nodes.new("ShaderNodeVectorMath")
    add.operation = "ADD"
    nt.links.new(vec, add.inputs[0])
    add.inputs[1].default_value = seed_offset
    nt.links.new(add.outputs[0], t.inputs["Vector"])
    return t.outputs["Fac"]


def _mix_col(nt, fac, a, b):
    m = nt.nodes.new("ShaderNodeMix")
    m.data_type = "RGBA"
    for sock, v in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
        if isinstance(v, (tuple, list)):
            sock.default_value = (*v, 1) if len(v) == 3 else v
        elif isinstance(v, (int, float)):
            sock.default_value = v
        else:
            nt.links.new(v, sock)
    return m.outputs[2]


def _bump(nt, p, height, strength, distance=.002):
    b = nt.nodes.new("ShaderNodeBump")
    b.inputs["Strength"].default_value = strength
    b.inputs["Distance"].default_value = distance
    nt.links.new(height, b.inputs["Height"])
    nt.links.new(b.outputs["Normal"], p.inputs["Normal"])


def _stripe(nt, coord, period, width):
    """1 inside a stripe of `width` repeating every `period` along coord, else 0 (soft edge)."""
    f = _math(nt, "DIVIDE", coord, period)
    f = _math(nt, "FRACT", f)
    d = _math(nt, "SUBTRACT", f, .5)
    d = _math(nt, "ABSOLUTE", d)
    return _math(nt, "LESS_THAN", d, width / period / 2)


def mat_leather(name, col, rough=.38, scuff=.35, seams=()):
    """seams: (x, z_level, z_above) tuples. x: a seam along rest x = value above z_above;
    z_level: a ring seam at that rest height."""
    m, nt, p = _nodes(name)
    rest = _attr(nt, "rest").outputs["Vector"]
    xyz = _sep(nt, rest)
    seam = None
    for x, zl, za in seams:
        if x is not None:
            on = _math(nt, "LESS_THAN", _math(nt, "ABSOLUTE", _math(nt, "SUBTRACT", xyz.outputs[0], x)), .0018)
            on = _math(nt, "MULTIPLY", on, _math(nt, "GREATER_THAN", xyz.outputs[2], za))
        else:
            on = _math(nt, "LESS_THAN", _math(nt, "ABSOLUTE", _math(nt, "SUBTRACT", xyz.outputs[2], zl)), .0016)
        seam = on if seam is None else _math(nt, "MAXIMUM", seam, on)
    n1 = _noise(nt, rest, 38, 6, .65)
    wear = _math(nt, "SUBTRACT", n1, .56, clamp=True)
    wear = _math(nt, "MULTIPLY", wear, scuff * 6, clamp=True)
    base = _mix_col(nt, wear, col, tuple(min(1, c * 1.9 + .06) for c in col))
    if seam is not None:
        base = _mix_col(nt, seam, base, tuple(c * .35 for c in col))
    nt.links.new(base, p.inputs["Base Color"])
    r = _math(nt, "ADD", _math(nt, "MULTIPLY", wear, .35), rough)
    nt.links.new(r, p.inputs["Roughness"])
    p.inputs["Coat Weight"].default_value = .15
    p.inputs["Coat Roughness"].default_value = .25
    h = _noise(nt, rest, 140, 3, .5)
    if seam is not None:
        h = _math(nt, "SUBTRACT", h, _math(nt, "MULTIPLY", seam, .8))
    _bump(nt, p, h, .12)
    return m


def mat_cloth(name, col, rough=.85, rib_period=0, dirt=.25, sheen=.15):
    """Cotton or satin. rib_period > 0 adds vertical knit ribs (attribute 'pat'.x runs around)."""
    m, nt, p = _nodes(name)
    rest = _attr(nt, "rest").outputs["Vector"]
    d = _noise(nt, rest, 7, 5, .6, (3.1, 1.7, 0))
    d = _math(nt, "MULTIPLY", _math(nt, "SUBTRACT", d, .45, clamp=True), dirt * 3, clamp=True)
    base = _mix_col(nt, d, col, (col[0] * .55 + .05, col[1] * .52 + .04, col[2] * .5 + .03))
    nt.links.new(base, p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough
    p.inputs["Sheen Weight"].default_value = sheen
    if rib_period:
        pat = _sep(nt, _attr(nt, "pat").outputs["Vector"])
        rib = _math(nt, "SINE", _math(nt, "MULTIPLY", pat.outputs[0], 2 * math.pi / rib_period))
        _bump(nt, p, rib, .35, .0015)
    else:
        _bump(nt, p, _noise(nt, rest, 260, 2, .5), .06)
    return m


def mat_satin(name, col, band_col, band_z):
    """Satin shorts: shiny, anisotropic, with a wide waistband above rest height band_z."""
    m, nt, p = _nodes(name)
    rest = _attr(nt, "rest").outputs["Vector"]
    zs = _sep(nt, rest).outputs[2]
    band = _math(nt, "GREATER_THAN", zs, band_z)
    stripes = _math(nt, "MAXIMUM",
                    _math(nt, "LESS_THAN", _math(nt, "ABSOLUTE", _math(nt, "SUBTRACT", zs, band_z + .014)), .0035),
                    _math(nt, "LESS_THAN", _math(nt, "ABSOLUTE", _math(nt, "SUBTRACT", zs, band_z + .04)), .0035))
    base = _mix_col(nt, band, col, tuple(c * 1.6 + .01 for c in col))
    base = _mix_col(nt, stripes, base, band_col)
    d = _noise(nt, rest, 6, 4, .6, (7, 2, 1))
    d = _math(nt, "MULTIPLY", _math(nt, "SUBTRACT", d, .5, clamp=True), .8, clamp=True)
    base = _mix_col(nt, d, base, (.11, .09, .07))
    nt.links.new(base, p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = .33
    p.inputs["Specular IOR Level"].default_value = .28
    p.inputs["Anisotropic"].default_value = .35
    p.inputs["Sheen Weight"].default_value = .08
    p.inputs["Sheen Tint"].default_value = (1, 1, 1, 1)
    _bump(nt, p, _noise(nt, rest, 18, 2, .4), .15, .004)
    return m


def mat_gamcha(name):
    """Mumbai cotton gamcha: red ground, off-white check lines, thin green lines, worn and dusty.
    Its 'pat' attribute is (around, along) in metres on the cloth."""
    m, nt, p = _nodes(name)
    pat = _sep(nt, _attr(nt, "pat").outputs["Vector"])
    u, v = pat.outputs[0], pat.outputs[1]
    white = _math(nt, "MAXIMUM", _stripe(nt, u, .016, .0022), _stripe(nt, v, .016, .0022))
    green = _math(nt, "MAXIMUM", _stripe(nt, _math(nt, "ADD", u, .008), .016, .0009),
                  _stripe(nt, _math(nt, "ADD", v, .008), .016, .0009))
    c = _mix_col(nt, green, (.2, .012, .012), (.03, .09, .04))
    c = _mix_col(nt, white, c, (.55, .5, .41))
    rest = _attr(nt, "rest").outputs["Vector"]
    d = _noise(nt, rest, 9, 5, .6, (1.3, 4.1, 2))
    d = _math(nt, "MULTIPLY", _math(nt, "SUBTRACT", d, .42, clamp=True), .9, clamp=True)
    c = _mix_col(nt, d, c, (.24, .17, .12))
    nt.links.new(c, p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = .92
    p.inputs["Sheen Weight"].default_value = .12
    nt.links.new(c, p.inputs["Sheen Tint"])
    weave = _math(nt, "ADD", _math(nt, "SINE", _math(nt, "MULTIPLY", u, 1400)),
                  _math(nt, "SINE", _math(nt, "MULTIPLY", v, 1400)))
    _bump(nt, p, weave, .12, .0006)
    return m


def mat_tape(name):
    m, nt, p = _nodes(name)
    rest = _attr(nt, "rest").outputs["Vector"]
    d = _noise(nt, rest, 30, 4, .6, (5, 5, 5))
    c = _mix_col(nt, _math(nt, "MULTIPLY", d, .7), (.82, .8, .74), (.42, .37, .3))
    nt.links.new(c, p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = .6
    _bump(nt, p, _noise(nt, rest, 90, 3, .7), .25)
    return m


def _blob(nt, restv, centre, radius, scale=(1, 1, 1)):
    """1 at centre falling smoothly to 0 at radius (rest space, axes scaled by `scale`)."""
    d = nt.nodes.new("ShaderNodeVectorMath")
    d.operation = "SUBTRACT"
    nt.links.new(restv, d.inputs[0])
    d.inputs[1].default_value = tuple(centre)
    sc = nt.nodes.new("ShaderNodeVectorMath")
    sc.operation = "MULTIPLY"
    nt.links.new(d.outputs[0], sc.inputs[0])
    sc.inputs[1].default_value = scale
    ln = nt.nodes.new("ShaderNodeVectorMath")
    ln.operation = "LENGTH"
    nt.links.new(sc.outputs[0], ln.inputs[0])
    f = _math(nt, "DIVIDE", ln.outputs["Value"], radius)
    f = _math(nt, "SUBTRACT", 1, _math(nt, "MULTIPLY", f, f), clamp=True)
    return _math(nt, "MULTIPLY", f, f)


def _face_wear(nt, restv, shader, face):
    """A tired fighter's face on the same approved face shape: darker under the eyes, stubble on jaw,
    chin and upper lip, an old pale scar through the left eyebrow, a reddened swollen right brow."""
    eye_l, eye_r, mouth = face
    dark = None
    for e in (eye_l, eye_r):
        b = _blob(nt, restv, (e.x, e.y - .011, e.z - .015), .016, (1, .6, 1.5))
        dark = b if dark is None else _math(nt, "MAXIMUM", dark, b)
    df = nt.nodes.new("ShaderNodeBsdfDiffuse")
    df.inputs["Color"].default_value = (.06, .035, .035, 1)
    m1 = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(_math(nt, "MULTIPLY", dark, .42), m1.inputs[0])
    nt.links.new(shader, m1.inputs[1])
    nt.links.new(df.outputs[0], m1.inputs[2])
    # stubble: fine dark dots over the beard zone
    zone = _blob(nt, restv, (0, mouth.y - .01, mouth.z - .02), .075, (1.05, .7, 1.25))
    zone = _math(nt, "MULTIPLY", zone, _math(nt, "LESS_THAN", _sep(nt, restv).outputs[2], mouth.z + .022))
    zone = _math(nt, "MULTIPLY", zone, _math(nt, "LESS_THAN", _sep(nt, restv).outputs[1], mouth.y + .07))
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 750
    nt.links.new(restv, vor.inputs["Vector"])
    dots = _math(nt, "LESS_THAN", vor.outputs["Distance"], .38)
    st = _math(nt, "MULTIPLY", _math(nt, "MULTIPLY", dots, _math(nt, "MULTIPLY", zone, 1.6, clamp=True)), .75)
    sd = nt.nodes.new("ShaderNodeBsdfDiffuse")
    sd.inputs["Color"].default_value = (.015, .012, .01, 1)
    m2 = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(st, m2.inputs[0])
    nt.links.new(m1.outputs[0], m2.inputs[1])
    nt.links.new(sd.outputs[0], m2.inputs[2])
    # scar: a short pale line through the left brow, slightly slanted
    c = (eye_l.x + .006, eye_l.y - .013, eye_l.z + .021)
    scar = _blob(nt, restv, c, .011, (.45, .5, 3.2))
    scar = _math(nt, "GREATER_THAN", scar, .35)
    sc = nt.nodes.new("ShaderNodeBsdfDiffuse")
    sc.inputs["Color"].default_value = (.32, .2, .17, 1)
    m3 = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(_math(nt, "MULTIPLY", scar, .55), m3.inputs[0])
    nt.links.new(m2.outputs[0], m3.inputs[1])
    nt.links.new(sc.outputs[0], m3.inputs[2])
    # swelling: a reddened patch over the right brow
    sw = _blob(nt, restv, (eye_r.x - .004, eye_r.y - .014, eye_r.z + .018), .018, (1, .6, 1.3))
    rd = nt.nodes.new("ShaderNodeBsdfDiffuse")
    rd.inputs["Color"].default_value = (.2, .045, .04, 1)
    m4 = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(_math(nt, "MULTIPLY", sw, .3), m4.inputs[0])
    nt.links.new(m3.outputs[0], m4.inputs[1])
    nt.links.new(rd.outputs[0], m4.inputs[2])
    return m4.outputs[0]


def wear_skin(human, rest):
    """Sweat (a thin wet clear coat), tiredness and fight wear on the face, and dust (on shins and forearms)
    over MPFB's own skin shader, and a deeper, warmer tone for a Mumbai boxer who trains outdoors."""
    _set_vec_attr(human, "rest", rest.co)
    face = (rest.joint(human, "joint-l-eye"), rest.joint(human, "joint-r-eye"), rest.joint(human, "joint-mouth"))
    for m in human.data.materials:
        if not m or not m.use_nodes:
            continue
        nt = m.node_tree
        g = next((n for n in nt.nodes if n.type == "GROUP"), None)
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if g is None or out is None:
            continue
        ins = {i.name: i for i in g.inputs}
        if "colorMixIn" in ins:
            ins["colorMixIn"].default_value = (.25, .12, .06, 1)
            ins["colorMixInStrength"].default_value = .66
        if "Brightness" in ins:
            ins["Brightness"].default_value = -.1
        if "Roughness" in ins:
            ins["Roughness"].default_value = .5
        if "Clearcoat" in ins:                                  # sweat: a thin wet coat
            ins["Clearcoat"].default_value = .14
            ins["Clearcoat Roughness"].default_value = .18
        restv = _attr(nt, "rest").outputs["Vector"]
        zs = _sep(nt, restv).outputs[2]
        dust = _noise(nt, restv, 11, 6, .7, (2, 8, 3))
        low = _math(nt, "SUBTRACT", 1, _math(nt, "MULTIPLY", zs, 2.2), clamp=True)
        dust = _math(nt, "MULTIPLY", _math(nt, "SUBTRACT", dust, .4, clamp=True), 2, clamp=True)
        dust = _math(nt, "MULTIPLY", dust, _math(nt, "ADD", low, .08))
        df = nt.nodes.new("ShaderNodeBsdfDiffuse")
        df.inputs["Color"].default_value = (.27, .23, .19, 1)
        df.inputs["Roughness"].default_value = 1
        mix2 = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(_math(nt, "MULTIPLY", dust, .14), mix2.inputs[0])
        nt.links.new(g.outputs[0], mix2.inputs[1])
        nt.links.new(df.outputs[0], mix2.inputs[2])
        # cavity: darken the creases between muscles (ambient occlusion on his own shape), so the
        # delts, pecs, abs and forearms read instead of one smooth surface
        ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = 8
        ao.inputs["Distance"].default_value = .035
        cav = nt.nodes.new("ShaderNodeBsdfDiffuse")
        cav.inputs["Color"].default_value = (.045, .022, .014, 1)
        m3 = nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(_math(nt, "MULTIPLY", _math(nt, "SUBTRACT", 1, ao.outputs["AO"]), .85, clamp=True), m3.inputs[0])
        nt.links.new(mix2.outputs[0], m3.inputs[1])
        nt.links.new(cav.outputs[0], m3.inputs[2])
        last = m3.outputs[0]
        if m.name.endswith(".body") and face is not None:
            last = _face_wear(nt, restv, last, face)
        nt.links.new(last, out.inputs["Surface"])


# ---------------------------------------------------------------- tight pieces (copies of the skin)

def tight_piece(rest, rig, name, select, offset, threshold=.5):
    """A5's tight-clothes recipe on the real rest shape. select(i) -> bool per body vertex;
    offset(i) -> push-out in metres. Faces are kept on a majority vote of their corners."""
    keep = {int(i) for i in rest.body_idx if select(int(i))}
    faces = []
    for f in rest.faces:
        if not all(rest.is_body[i] for i in f):
            continue
        if sum(1 for i in f if i in keep) >= (len(f) + 1) // 2:
            faces.append(f)
    faces = _drop_tiny_fragments(faces)
    used = sorted({i for f in faces for i in f})
    remap = {old: new for new, old in enumerate(used)}
    V = [tuple(rest.co[i] + rest.nrm[i] * offset(i)) for i in used]
    N = [tuple(rest.nrm[i]) for i in used]
    F = [[remap[i] for i in f] for f in faces]
    V = _smooth_boundary(V, F, N)
    o = _object(name, V, F)
    _set_vec_attr(o, "rest", V)
    _skin(o, rig, [rest.weights[i] for i in used])
    return o, used


def _relax(o, iterations=8, factor=.5, keep_below=None):
    """Laplacian-smooth a piece's interior in its rest shape (toes and tendons vanish under a boot).
    Border vertices stay put, as do any below keep_below (the sole). Skin under it is hidden."""
    me = o.data
    n = len(me.vertices)
    co = np.array([v.co for v in me.vertices])
    nb = [set() for _ in range(n)]
    edge_count = {}
    for p in me.polygons:
        vs = list(p.vertices)
        for k in range(len(vs)):
            a, b = vs[k], vs[(k + 1) % len(vs)]
            nb[a].add(b)
            nb[b].add(a)
            key = (min(a, b), max(a, b))
            edge_count[key] = edge_count.get(key, 0) + 1
    fixed = np.zeros(n, bool)
    for (a, b), c in edge_count.items():
        if c == 1:
            fixed[a] = fixed[b] = True
    if keep_below is not None:
        fixed |= co[:, 2] < keep_below
    for _ in range(iterations):
        avg = np.array([co[list(x)].mean(0) if x else co[i] for i, x in enumerate(nb)])
        co = np.where(fixed[:, None], co, co + (avg - co) * factor)
    me.vertices.foreach_set("co", co.reshape(-1))
    me.update()
    o.data.attributes.remove(o.data.attributes["rest"])
    _set_vec_attr(o, "rest", co)


def _interior(rest, idx, rings=2):
    """The vertices of idx that are at least `rings` edges in from its border."""
    idx = set(idx)
    nb = {}
    for f in rest.faces:
        for a in f:
            if a in idx:
                nb.setdefault(a, set()).update(f)
    inner = idx
    for _ in range(rings):
        inner = {i for i in inner if nb.get(i, set()) <= inner}
    return inner


def hide_under(human, rest, covered, name="UnderClothes"):
    grp = human.vertex_groups.new(name=name)
    grp.add(sorted(int(i) for i in covered), 1.0, "REPLACE")
    m = human.modifiers.new("Hide" + name, "MASK")
    m.vertex_group = grp.name
    m.invert_vertex_group = True
    return m


# ---------------------------------------------------------------- hull bands (cloth pulled taut)

def _hull2d(pts):
    pts = sorted(set(map(tuple, np.round(pts, 6))))
    if len(pts) < 3:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def _ray_polygon(c, d, poly):
    """Distance from c along unit d to the convex polygon's boundary."""
    best = None
    n = len(poly)
    for k in range(n):
        a, b = np.array(poly[k]), np.array(poly[(k + 1) % n])
        e = b - a
        m = np.array([[d[0], -e[0]], [d[1], -e[1]]])
        if abs(np.linalg.det(m)) < 1e-12:
            continue
        t, s = np.linalg.solve(m, a - c)
        if t > 0 and -1e-9 <= s <= 1 + 1e-9:
            best = t if best is None else max(best, t)
    return best


def hull_band(points, origin, up, front, levels, n_ang, slab, smooth=3):
    """Cloth wrapped round a part of the body: each level is the convex outline of the body points in
    a slab perpendicular to `up`, sampled at n_ang angles (0 = front, increasing to the right),
    radii smoothed across levels so the wrap has no steps. Returns (grid[L][A] of 3D points,
    per-level centres, per-level radii) in world space, without any padding yet."""
    up = up.normalized()
    right = front.cross(up).normalized()
    front = up.cross(right).normalized()
    P = np.asarray(points)
    rel = P - np.array(origin)
    h = rel @ np.array(up)
    a2 = np.stack([rel @ np.array(right), rel @ np.array(front)], 1)
    cents, radii = [], []
    angs = [2 * math.pi * k / n_ang for k in range(n_ang)]
    for lv in levels:
        w = slab
        sel = np.abs(h - lv) < w
        while sel.sum() < 6 and w < slab * 8:                  # sparse slice: widen it rather than fail
            w *= 1.5
            sel = np.abs(h - lv) < w
        if sel.sum() < 3:
            raise RuntimeError("hull_band: too few points at level %.3f" % lv)
        poly = _hull2d(a2[sel])
        c = np.mean(np.array(poly), 0)
        r = []
        for t in angs:
            d = np.array([math.sin(t), math.cos(t)])
            r.append(_ray_polygon(c, d, poly) or 0.0)
        cents.append(c)
        radii.append(np.array(r))
    cents, radii = np.array(cents), np.array(radii)
    raw_c, raw_r = cents.copy(), radii.copy()
    # dilate the outline (max over nearby levels and angles) before smoothing, so the smooth wrap
    # already clears the body and the final clamp below rarely has to bite (it leaves ridges)
    dil = radii.copy()
    for dl in (-2, -1, 1, 2):
        sh = np.roll(radii, dl, 0)
        if dl > 0:
            sh[:dl] = radii[:dl]
        else:
            sh[dl:] = radii[dl:]
        dil = np.maximum(dil, sh)
    dil = np.maximum(dil, np.maximum(np.roll(dil, 1, 1), np.roll(dil, -1, 1)))
    radii = dil
    for _ in range(smooth):                       # smooth across levels, keep the ends
        radii[1:-1] = (radii[:-2] + 2 * radii[1:-1] + radii[2:]) / 4
        cents[1:-1] = (cents[:-2] + 2 * cents[1:-1] + cents[2:]) / 4
        radii = (np.roll(radii, 1, 1) + 2 * radii + np.roll(radii, -1, 1)) / 4
    # smoothing may not pull the wrap inside the body. Lift it by a smooth amount that covers the
    # raw outline, then clamp whatever is left (little), so no rings or ridges appear.
    def _raw_need():
        need = np.zeros_like(radii)
        for li in range(len(levels)):
            for k, t in enumerate(angs):
                d = np.array([math.sin(t), math.cos(t)])
                need[li, k] = float((raw_c[li] + raw_r[li, k] * d - cents[li]) @ d)
        return need
    deficit = np.maximum(0, _raw_need() - radii)
    lift = np.repeat(deficit.max(0, keepdims=True), len(levels), 0)   # one lift per column: no rings
    for _ in range(6):
        lift = (np.roll(lift, 1, 1) + 2 * lift + np.roll(lift, -1, 1)) / 4
    radii = radii + lift
    for li in range(len(levels)):
        for k, t in enumerate(angs):
            d = np.array([math.sin(t), math.cos(t)])
            need = raw_c[li] + raw_r[li, k] * d - cents[li]
            radii[li, k] = max(radii[li, k], float(need @ d))
    frame = (np.array(origin), np.array(up), np.array(right), np.array(front))
    return angs, cents, radii, frame


def band_points(angs, cents, radii, frame, levels, pad):
    o, up, right, front = frame
    grid = []
    for li, lv in enumerate(levels):
        row = []
        for k, t in enumerate(angs):
            p = pad(li, k) if callable(pad) else pad
            r = radii[li, k] + p
            a = cents[li, 0] + r * math.sin(t)
            b = cents[li, 1] + r * math.cos(t)
            row.append(o + up * lv + right * a + front * b)
        grid.append(row)
    return grid


def grid_faces(L, A, wrap=True, keep=None):
    F = []
    for i in range(L - 1):
        for k in range(A if wrap else A - 1):
            k2 = (k + 1) % A
            q = (i * A + k, i * A + k2, (i + 1) * A + k2, (i + 1) * A + k)
            if keep is None or keep(i, k):
                F.append(q)
    return F


# ---------------------------------------------------------------- the pieces

def headgear(rest, human, rig, col=(.02, .045, .15), over=()):
    """Open-face amateur headgear: crown, forehead band, cheek and ear pads, open from the brows down
    so the eyes show. Each ring runs only round the closed part, so the opening's edge is one smooth
    curve, and a dome closes the crown above the highest skin. Rigid on the Head bone."""
    eye = (rest.joint(human, "joint-l-eye") + rest.joint(human, "joint-r-eye")) / 2
    pts = [rest.co[i] for i in rest.body_idx if rest.weight(i, ["Head"]) > .4 and rest.co[i][2] > eye.z - .09]
    zmax = max(p[2] for p in pts)
    pts += [tuple(p) for p in over if p[2] > eye.z - .075]      # sit outside the gamcha where they overlap
    z0 = eye.z - .062
    hull_levels = list(np.arange(z0, zmax - .006, .004))
    origin = Vector((0, float(np.mean([p[1] for p in pts])), 0))
    n_ang = 96
    angs, cents, radii, frame = hull_band(pts, origin, Z, Vector((0, -1, 0)), hull_levels, n_ang, .005, smooth=14)
    pad, thick = .011, .014
    # dome: continue the last ring up, shrinking as a quarter ellipse, to just over the crown
    top_r, top_c = radii[-1], cents[-1]
    rise = (zmax + pad) - hull_levels[-1]
    dome = [(hull_levels[-1] + rise * math.sin(math.pi / 2 * j / 6), math.cos(math.pi / 2 * j / 6) ** .55)
            for j in range(1, 6)]
    levels = hull_levels + [z for z, _ in dome]
    R = [r for r in radii] + [top_r * f for _, f in dome]
    C = [c for c in cents] + [top_c for _ in dome]
    brow = eye.z + .03
    wmax = math.radians(46)

    def half_open(z):
        if z > brow:
            return 0.0
        if z < eye.z:
            return wmax
        return wmax * math.sqrt(max(0.0, 1 - ((z - eye.z) / (brow - eye.z)) ** 2))

    def padding_profile(z, t):
        """Extra foam: a brow bar over the opening and cheek pads each side of it, the rest thin."""
        at = abs(t)
        bar = math.exp(-((z - (brow + .02)) / .014) ** 2) * math.exp(-(at / math.radians(75)) ** 4)
        cheek = (math.exp(-((z - (eye.z - .025)) / .03) ** 2)
                 * math.exp(-((at - math.radians(72)) / math.radians(28)) ** 2))
        return .011 * bar + .009 * cheek

    o_, up, right, front = frame
    A = 121
    V, rows = [], []
    for li, z in enumerate(levels):
        w = half_open(z)
        row = []
        for k in range(A):
            t = w + (2 * math.pi - 2 * w) * k / (A - 1)
            x = t / (2 * math.pi) * n_ang
            i0 = int(math.floor(x)) % n_ang
            f = x - math.floor(x)
            r = R[li][i0] * (1 - f) + R[li][(i0 + 1) % n_ang] * f
            tt = t if t <= math.pi else t - 2 * math.pi
            base = pad if li < len(hull_levels) else pad * dome[li - len(hull_levels)][1]
            base += .007 * max(0, 3 - li) / 3                       # the bottom rim flares off the neck
            r += base + padding_profile(z, tt)
            p = o_ + up * z + right * (C[li][0] + r * math.sin(t)) + front * (C[li][1] + r * math.cos(t))
            row.append(len(V))
            V.append(p)
        rows.append(row)
    F = []
    for li in range(len(levels) - 1):
        for k in range(A - 1):
            F.append((rows[li][k], rows[li][k + 1], rows[li + 1][k + 1], rows[li + 1][k]))
    ci = len(V)
    V.append(o_ + up * (zmax + pad + .001) + right * top_c[0] + front * top_c[1])
    for k in range(A - 1):
        F.append((rows[-1][k], rows[-1][k + 1], ci))
    o = _object("Headgear", V, F)
    _face_out(o, rest)
    _set_vec_attr(o, "rest", V)
    weld = o.modifiers.new("Weld", "WELD")
    weld.merge_threshold = .0008
    _solidify(o, thick)
    _subsurf(o, 1)
    o.data.materials.append(mat_leather("headgear_mat", col, rough=.42,
                                        seams=((0, None, brow + .045), (None, brow + .048, None))))
    # skinned, not rigid: all Head at the crown, picking up the neck's bend at the bottom rim so the
    # rim rides on the neck instead of cutting into it when he tucks his chin
    def w(p):
        if p[2] > z0 + .025:
            return {"Head": 1.0}
        nb = rest.blended_weights(p)
        f = (p[2] - z0) / .025                                   # fade from skin weights up to pure Head
        out = {b: x * (1 - f) for b, x in nb.items()}
        out["Head"] = out.get("Head", 0) + f
        return out
    _skin(o, rig, [w(p) for p in V])
    o.modifiers.move(len(o.modifiers) - 1, 1)                  # Weld, Armature, Solidify, Subsurf
    return o


def gamcha(rest, human, rig):
    """Cotton gamcha tied over the nose and mouth, pulled taut so it bridges chin and neck, knotted
    at the back of the neck with two tails lying on the upper back."""
    eye = (rest.joint(human, "joint-l-eye") + rest.joint(human, "joint-r-eye")) / 2
    tilt = math.radians(20)
    up = Vector((0, math.sin(tilt), math.cos(tilt)))            # back end of the band sits lower
    front = Vector((0, -1, 0))
    pts = [rest.co[i] for i in rest.body_idx
           if (rest.weight(i, ["Head", "Neck1", "Neck"]) > .3 and (not rest.is_ear[i] or rest.co[i][2] < eye.z - .035)
               and rest.co[i][2] > eye.z - .2 and abs(rest.co[i][0]) < .078)]
    origin = Vector((0, eye.y, eye.z - .018))                   # band top at mid-nose, front
    top_h = 0.0
    n_drape = 9                                                  # rows of the front drape below the band
    levels = list(np.arange(top_h - .08 - .004 * n_drape, top_h + .0001, .004))
    angs, cents, radii, frame = hull_band(pts, origin, up, front, levels, 96, .006, smooth=4)
    L, A = len(levels), len(angs)
    for li in range(n_drape):                                    # cloth falls from the chin, not round the throat
        for k in range(A):
            t = angs[k] if angs[k] <= math.pi else angs[k] - 2 * math.pi
            if abs(t) < math.radians(80):
                radii[li, k] = max(radii[li, k], radii[n_drape, k] + .002 * (n_drape - li))
                cents[li] = cents[n_drape]

    def in_drape(i, k):
        if i >= n_drape:
            return True
        t = angs[k] if angs[k] <= math.pi else angs[k] - 2 * math.pi
        return abs(t) < math.radians(70) * (i + 1) / (n_drape + 1)

    def pad(li, k):                                             # a rolled, thicker hem at both edges
        edge = min(li, L - 1 - li)
        flare = .005 * max(0, n_drape + 3 - li) / 3 if li >= n_drape - 1 else 0
        return .0065 + (.0025 if edge == 0 else .001 if edge == 1 else 0) + min(flare, .005)
    grid = band_points(angs, cents, radii, frame, levels, pad)
    V = [p for row in grid for p in row]
    F = grid_faces(L, A, keep=in_drape)
    circ = []
    for li in range(L):
        row = grid[li]
        s, acc = [0.0], 0.0
        for k in range(1, A):
            acc += float(np.linalg.norm(row[k] - row[k - 1]))
            s.append(acc)
        circ.append(s)
    pat = [(circ[li][k], li * .004, 0) for li in range(L) for k in range(A)]

    # knot at the back, on the band's back centre, and two tails down the upper back
    back_k = A // 2
    kc = Vector(grid[(L + n_drape) // 2][back_k]) + Vector((0, .02, 0))
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1)
    for v in bm.verts:
        x, y, zz = v.co
        r = 1 + .18 * math.sin(3 * math.atan2(zz, x)) * math.cos(2 * y)
        v.co = Vector((x * .03 * r, y * .014 * r, zz * .02 * r)) + kc
    off = len(V)
    V += [tuple(v.co) for v in bm.verts]
    F += [tuple(off + v.index for v in f.verts) for f in bm.faces]
    pat += [(v.co.x * 2, v.co.z * 2, 0) for v in bm.verts]
    bm.free()
    for side in (-1, 1):
        steps, width = 22, .055
        base = len(V)
        for j in range(steps + 1):
            t = j / steps
            x = side * (.012 + .045 * t)
            zq = kc.z - .01 - .21 * t
            hit = rest.bvh.ray_cast(Vector((x, .4, zq)), Vector((0, -1, 0)))
            p = hit[0] if hit[0] is not None else Vector((x, kc.y, zq))
            n = hit[1] if hit[1] is not None else Vector((0, 1, 0))
            lift = .022 + .006 * (1 - t)
            w = width * (1 - .35 * t)
            tang = Vector((1, 0, 0)) - n * n.x
            tang.normalize()
            ang = side * .35
            tang = Matrix.Rotation(ang, 3, n) @ tang
            for s_ in (-.5, .5):
                q = p + n * (lift + .003 * math.sin(7 * t + s_)) + tang * (w * s_)
                V.append(tuple(q))
                pat.append((w * (s_ + .5) + side * .3, .21 * t, 0))
        for j in range(steps):
            a = base + 2 * j
            F.append((a, a + 1, a + 3, a + 2))
    used = sorted({i for f in F for i in f})                     # drop the ring points the drape left unused
    remap = {old: new for new, old in enumerate(used)}
    V = [V[i] for i in used]
    pat = [pat[i] for i in used]
    F = [tuple(remap[i] for i in f) for f in F]
    o = _object("Gamcha", V, F)
    _face_out(o, rest)
    _set_vec_attr(o, "rest", V)
    _set_vec_attr(o, "pat", pat)
    wrink = o.modifiers.new("Folds", "DISPLACE")
    tex = bpy.data.textures.new("gamcha_folds", "WOOD")
    tex.wood_type = "BANDNOISE"
    tex.noise_scale, tex.turbulence = .05, 3
    wrink.texture, wrink.texture_coords, wrink.strength, wrink.mid_level = tex, "GLOBAL", .0022, .5
    _skin(o, rig, [rest.blended_weights(p) for p in V])
    _solidify(o, .0025)
    o.data.materials.append(mat_gamcha("gamcha_mat"))
    return o


def vest(rest, rig, human):
    """Ribbed cotton ganji (tank top): deep armholes, scoop neck, off-white going grey with sweat."""
    tor = ["LowerBack", "Spine", "Spine1", "LeftShoulder", "RightShoulder", "Neck"]
    neck = rest.joint(human, "joint-neck")
    shoulder_z = rest.joint(human, "joint-l-shoulder").z

    def sel(i):
        p = rest.co[i]
        if rest.weight(i, tor) < .3:
            return False
        if rest.weight(i, ["LeftArm", "RightArm"]) > .35:
            return False
        if p[2] > neck.z - .02:
            return False
        if p[1] < 0 and p[2] > neck.z - .11 and abs(p[0]) < .085:   # scoop neck, front
            return False
        if abs(p[0]) > .14 and p[2] > shoulder_z - .15:               # deep armholes
            return False
        return True
    o, used = tight_piece(rest, rig, "Vest", sel, lambda i: .009)
    o["covers"] = used
    pat = [(math.atan2(v.co.x, v.co.y - .0) * .17, v.co.z, 0) for v in o.data.vertices]
    _set_vec_attr(o, "pat", pat)
    _solidify(o, .0025)
    o.data.materials.append(mat_cloth("vest_mat", (.42, .385, .31), rough=.9, rib_period=.0035, dirt=.07))
    return o


def shorts(rest, rig, human, col=(.006, .006, .009), band=(.5, .3, .04)):
    """Loose satin boxing shorts to just above the knee, with a wide gold waistband."""
    hips = rest.joint(human, "joint-pelvis")
    knee = rest.joint(human, "joint-l-knee")
    waist_top = hips.z + .11
    hem = knee.z + .15
    crotch = rest.joint(human, "joint-l-upper-leg").z - .09

    def sel(i):
        p = rest.co[i]
        return hem < p[2] < waist_top and rest.weight(i, ["Hips", "LeftUpLeg", "RightUpLeg", "LowerBack"]) > .5

    def off(i):
        z = rest.co[i][2]
        nx = rest.nrm[i][0] * (1 if rest.co[i][0] >= 0 else -1)         # 1 = faces outward, -1 = inner thigh
        flare = .11 * max(0.0, crotch - z) * min(1.0, max(0.0, nx * 1.4 + .25))
        return .012 + flare + (.004 if z > waist_top - .055 else 0)
    o, used = tight_piece(rest, rig, "Shorts", sel, off)
    o["covers"] = used
    _solidify(o, .003)
    o.data.materials.append(mat_satin("shorts_mat", col, band, waist_top - .055))
    return o


def _capped_band(angs, cents, radii, frame, levels, pad, cap_start=True, cap_end=True):
    grid = band_points(angs, cents, radii, frame, levels, pad)
    L, A = len(levels), len(angs)
    V = [p for row in grid for p in row]
    F = grid_faces(L, A)
    o_, up, right, front = frame
    for li, cap, d in ((0, cap_start, -.004), (L - 1, cap_end, .004)):
        if not cap:
            continue
        c = o_ + up * (levels[li] + d) + right * cents[li][0] + front * cents[li][1]
        ci = len(V)
        V.append(c)
        for k in range(A):
            a_, b_ = li * A + k, li * A + (k + 1) % A
            F.append((b_, a_, ci) if li == 0 else (a_, b_, ci))
    return V, F


def boots(rest, rig, human):
    """High-top boxing boots: a shoe pulled taut over each foot (no toes showing through) and a shaft
    to mid-shin, black leather with a grey sole. Built from the foot's own outline, skinned to the
    nearest skin, and the skin inside is hidden."""
    V, F, covers = [], [], set()
    for side, s in (("Left", "l"), ("Right", "r")):
        ankle = rest.joint(human, "joint-%s-ankle" % s)
        toe = rest.joint(human, "joint-%s-toe-3-3" % s)
        fw = toe - ankle
        fw.z = 0
        fw.normalize()
        foot = [int(i) for i in rest.body_idx if rest.weight(i, [side + "Foot", side + "ToeBase"]) > .3]
        P = rest.co[foot]
        along = (P - np.array(ankle)) @ np.array(fw)
        lo, hi = float(along.min()), float(along.max())
        levels = list(np.arange(lo + .006, hi - .004, .005))
        angs, cents, radii, frame = hull_band(P, ankle, fw, Vector((0, 0, 1)), levels, 48, .0045, smooth=4)

        def pad(li, k):
            return .0025 if math.cos(angs[k]) < -.6 else .0065      # thin under the sole, padded elsewhere
        v, f = _capped_band(angs, cents, radii, frame, levels, pad)
        f = [tuple(x + len(V) for x in q) for q in f]
        V += v
        F += f
        shaft = [int(i) for i in rest.body_idx
                 if rest.weight(i, [side + "Leg", side + "Foot", side + "UpLeg"]) > .15
                 and ankle.z - .03 < rest.co[i][2] < ankle.z + .17 and (rest.co[i][0] > 0) == (side == "Left")]
        Q = rest.co[shaft]
        levels2 = list(np.arange(ankle.z - .02, ankle.z + .16, .005))
        angs2, cents2, radii2, frame2 = hull_band(Q, Vector((0, 0, 0)), Vector((0, 0, 1)), fw, levels2, 48, .005, smooth=4)
        top = len(levels2)
        v, f = _capped_band(angs2, cents2, radii2, frame2, levels2,
                            lambda li, k: .0075 + .005 * max(0, li - (top - 5)) / 4, cap_start=False, cap_end=False)
        f = [tuple(x + len(V) for x in q) for q in f]
        V += v
        F += f
        covers |= set(foot) | {i for i in shaft if rest.co[i][2] < ankle.z + .135}   # keep skin under the top edge
    o = _object("Boots", V, F)
    _face_out(o, rest)
    _set_vec_attr(o, "rest", V)
    _skin(o, rig, [rest.blended_weights(p) for p in V])
    _solidify(o, .004)
    o["covers"] = sorted(covers)
    m, nt, p = _nodes("boots_mat")
    restv = _attr(nt, "rest").outputs["Vector"]
    zs = _sep(nt, restv).outputs[2]
    sole = _math(nt, "LESS_THAN", zs, .022)
    d = _noise(nt, restv, 14, 4, .6, (4, 4, 0))
    c = _mix_col(nt, sole, (.018, .018, .02), (.33, .32, .3))
    c = _mix_col(nt, _math(nt, "MULTIPLY", _math(nt, "SUBTRACT", d, .55, clamp=True), .8, clamp=True), c, (.09, .08, .07))
    nt.links.new(c, p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = .4
    p.inputs["Specular IOR Level"].default_value = .4
    _bump(nt, p, _noise(nt, restv, 120, 3, .5), .05)
    o.data.materials.append(m)
    return o


def _hand_frame(rest, human, side):
    s = "l" if side == "Left" else "r"
    wrist = rest.joint(human, "joint-%s-hand" % s)
    tip = rest.joint(human, "joint-%s-finger-3-4" % s)
    thumb = rest.joint(human, "joint-%s-finger-1-3" % s)
    idx = [int(i) for i in rest.body_idx if rest.weight(i, [side + "Hand", side[0] + "Thumb", side + "FingerBase",
                                                        side + "HandFinger1"]) > .5]
    P = rest.co[idx]
    a = (tip - wrist).normalized()
    c = P.mean(0)
    w, v = np.linalg.eigh(np.cov((P - c).T))
    n = Vector(v[:, 0])                                         # flattest direction = palm normal
    n = (n - a * n.dot(a)).normalized()
    lat = n.cross(a).normalized()
    if lat.dot(thumb - wrist) < 0:
        lat = -lat
    if n.dot(thumb - (wrist + a * a.dot(thumb - wrist)) - lat * lat.dot(thumb - wrist)) > 0:
        n = -n                                                  # n points to the back of the hand
    return wrist, a, lat, n, idx


def gloves(rest, human, rig, col=(.34, .018, .016)):
    """Laced leather gloves (metaball shell, fist closed) with tape wrapped over the cuff. Rigid on
    the hand bone; the hand and the forearm skin inside the cuff are hidden."""
    made = []
    hide = {}
    for side in ("Left", "Right"):
        wrist, a, lat, n, hand_idx = _hand_frame(rest, human, side)
        basis = Matrix((a, lat, n)).transposed()                 # local x along hand, y to thumb, z back
        mb = bpy.data.metaballs.new(side + "GloveMB")
        mb.resolution = mb.render_resolution = .0045
        mb.threshold = .6

        R = .04

        def el(loc, half):
            """half: wanted half-axes in metres. A Blender ellipsoid element of radius R and size s
            gives a half-axis of about 0.57*R*s at threshold 0.6 (measured)."""
            e = mb.elements.new()
            e.type = "ELLIPSOID"
            e.co = loc
            e.radius = R
            e.size_x, e.size_y, e.size_z = (h / (.57 * R) for h in half)
        el((.088, 0, .002), (.074, .05, .045))                 # fist
        el((.132, -.003, .008), (.045, .052, .042))            # knuckle roll
        el((.072, .049, -.02), (.044, .021, .023))             # thumb
        el((-.052, 0, .002), (.072, .042, .039))               # cuff
        ob = bpy.data.objects.new(side + "GloveMB", mb)
        bpy.context.collection.objects.link(ob)
        ob.matrix_world = Matrix.Translation(wrist) @ basis.to_4x4()
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        me.transform(ob.matrix_world)
        bpy.data.objects.remove(ob)
        bpy.data.metaballs.remove(mb)
        for p in me.polygons:
            p.use_smooth = True
        glove = bpy.data.objects.new(side + "Glove", me)
        bpy.context.collection.objects.link(glove)
        _set_vec_attr(glove, "rest", [tuple(v.co) for v in me.vertices])
        glove.data.materials.append(mat_leather(side + "_glove_mat", col))
        _on_bone(glove, rig, side + "Hand")
        made.append(glove)

        # tape over the laces at the cuff: a wrap raycast onto the glove's own surface
        bvh = BVHTree.FromObject(glove, bpy.context.evaluated_depsgraph_get())
        inv = basis.inverted()
        ringsV, A, rows = [], 48, 0
        for x in np.arange(-.1, -.045, .0045):
            row = []
            for k in range(A):
                t = 2 * math.pi * k / A
                d = lat * math.cos(t) + n * math.sin(t)
                start = wrist + a * float(x) + d * .2
                hit = bvh.ray_cast(start, -d)
                p = hit[0] if hit[0] is not None else wrist + a * float(x) + d * .05
                row.append(tuple(p + d * (.0022 + .0008 * math.sin(3 * t + x * 90))))
            ringsV += row
            rows += 1
        tape = _object(side + "Tape", ringsV, grid_faces(rows, A))
        _set_vec_attr(tape, "rest", ringsV)
        _solidify(tape, .0012)
        tape.data.materials.append(mat_tape(side + "_tape_mat"))
        _on_bone(tape, rig, side + "Hand")
        made.append(tape)

        # skin to hide: the hand, and forearm skin inside the cuff
        fore = [i for i in rest.body_idx if rest.weight(i, [side + "ForeArm", side + "Hand"]) > .2]
        inside = set(hand_idx)
        for i in fore:
            q = inv @ (Vector(rest.co[i]) - wrist)
            if -.12 < q.x < .02:
                inside.add(int(i))
        hide[side] = inside
    grp = human.vertex_groups.new(name="UnderGloves")
    for side, idx in hide.items():
        grp.add(sorted(int(i) for i in idx), 1.0, "REPLACE")
    m = human.modifiers.new("HideUnderGloves", "MASK")
    m.vertex_group = grp.name
    m.invert_vertex_group = True
    return made


def groom_mustache(human):
    """mustache.py's particle hair, thinned: it was 3 mm thick per hair, which read as a solid block."""
    for m in human.modifiers:
        if m.type == "PARTICLE_SYSTEM" and m.name == "Mustache":
            st = m.particle_system.settings
            st.count = 650
            st.hair_length = .004
            st.root_radius, st.tip_radius, st.radius_scale = .45, .08, .0008
            st.rendered_child_count = 8
            st.clump_factor = .3
            return m


def dress(human, rig, fight=True):
    """Build everything on a rest-posed rig. fight=True: headgear and gamcha on, scalp hair and
    mustache hidden under them. fight=False: bare head and face (hair and mustache showing).
    Returns {name: object}."""
    bpy.context.view_layer.update()
    rest = Rest(human, rig)
    wear_skin(human, rest)
    groom_mustache(human)
    out = {}
    out["Vest"] = vest(rest, rig, human)
    out["Shorts"] = shorts(rest, rig, human)
    out["Boots"] = boots(rest, rig, human)
    for o in gloves(rest, human, rig):
        out[o.name] = o
    covered = set()
    for k in ("Vest", "Shorts", "Boots"):
        covered |= (set(int(i) for i in out[k]["covers"]) if k == "Boots"
                    else _interior(rest, list(out[k]["covers"]), rings=2))
        del out[k]["covers"]
    hide_under(human, rest, covered)
    if fight:
        out["Gamcha"] = gamcha(rest, human, rig)
        out["Headgear"] = headgear(rest, human, rig, over=_attr_array(out["Gamcha"], "rest"))
        for o in bpy.data.objects:
            if o.name.endswith(".short01"):
                o.hide_render = o.hide_viewport = True
        for m in human.modifiers:
            if m.type == "PARTICLE_SYSTEM":
                m.show_render = m.show_viewport = False
    return out
