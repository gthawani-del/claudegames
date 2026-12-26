# Truck kit for Blender (bpy 5.3): helpers that take GAME coordinates (x = left, y = up, z = forward, metres,
# ground at y = 0) and build Blender objects (X = x, Y = -z, Z = y), so the glTF export lands in the game's frame.
import bpy, bmesh, math
from mathutils import Vector, Matrix

def G(x, y, z): return Vector((x, -z, y))

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for c in list(bpy.data.collections): bpy.data.collections.remove(c)

def mat(name, color, rough=0.5, metal=0.0, coat=0.0, alpha=1.0, emit=None, emit_strength=1.0, tex=None):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    if coat: p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = 0.05
    if alpha < 1:
        p.inputs['Alpha'].default_value = alpha
        try: m.surface_render_method = 'BLENDED'
        except Exception: pass
    if emit: p.inputs['Emission Color'].default_value = (*emit, 1); p.inputs['Emission Strength'].default_value = emit_strength
    if tex:
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = tex
        m.node_tree.links.new(t.outputs['Color'], p.inputs['Base Color'])
    return m

def obj_from_bm(name, bm, material=None, smooth=False):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if material: me.materials.append(material)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return ob

def profile_extrude(name, pts_zy, x0, x1, material=None, bevel=0.03, segs=3):
    """Closed side profile (list of (z, y)) extruded across x0..x1, bevelled."""
    bm = bmesh.new()
    vA = [bm.verts.new(G(x0, y, z)) for z, y in pts_zy]
    vB = [bm.verts.new(G(x1, y, z)) for z, y in pts_zy]
    n = len(pts_zy)
    fa = bm.faces.new(vA); fb = bm.faces.new(list(reversed(vB)))
    for i in range(n):
        j = (i + 1) % n; bm.faces.new([vA[i], vA[j], vB[j], vB[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = obj_from_bm(name, bm, material)
    if bevel:
        md = ob.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = segs; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(30)
        md.harden_normals = False
    ob.modifiers.new('wn', 'WEIGHTED_NORMAL').keep_sharp = True
    return ob

def box(name, w, h, d, x, y, z, material=None, bevel=0.01, segs=2, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.object; ob.name = name; ob.scale = (w, d, h); ob.location = G(x, y, z)
    ob.rotation_euler = (rot[0], -rot[2], rot[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material: ob.data.materials.append(material)
    if bevel:
        md = ob.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = segs
    return ob

def cyl(name, r, length, p, axis='x', material=None, verts=16, r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r if r2 is None else r2, depth=length)
    ob = bpy.context.object; ob.name = name
    if axis == 'x': ob.rotation_euler = (0, math.pi / 2, 0)
    elif axis == 'z': ob.rotation_euler = (math.pi / 2, 0, 0)
    ob.location = G(*p)
    if material: ob.data.materials.append(material)
    return ob

def tube(name, pts, r=0.022, material=None, res=6, smooth=True):
    """Tube through game-space points (a bent cage bar). Corners are rounded by the curve."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 1; cu.resolution_u = 4
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, q in enumerate(pts): v = G(*q); sp.points[i].co = (v.x, v.y, v.z, 1)
    cu.use_fill_caps = True
    ob = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(ob)
    if material: cu.materials.append(material)
    return ob

def to_mesh_all(objs):
    out = []
    for ob in objs:
        bpy.context.view_layer.objects.active = ob
        for o in bpy.context.selected_objects: o.select_set(False)
        ob.select_set(True)
        bpy.ops.object.convert(target='MESH')
        out.append(bpy.context.object)
    return out

def join(name, objs):
    objs = to_mesh_all(objs)
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join(); ob = bpy.context.object; ob.name = name; ob.data.name = name
    return ob

def tris(ob):
    dg = bpy.context.evaluated_depsgraph_get(); e = ob.evaluated_get(dg); m = e.to_mesh(); m.calc_loop_triangles(); n = len(m.loop_triangles); e.to_mesh_clear(); return n

def arch_flare(name, zc, side, archR, W, material, y0=0.50, wband=0.13, depth=0.1):
    bm = bmesh.new(); a0, a1, n = -0.15, math.pi + 0.15, 20
    xo = side * (W / 2 + 0.02); xi = side * (W / 2 - depth + 0.04)
    ring = []
    for xx in (xi, xo):
        outer = [bm.verts.new(G(xx, y0 + math.sin(a0 + (a1 - a0) * k / n) * (archR + wband), zc + math.cos(a0 + (a1 - a0) * k / n) * (archR + wband))) for k in range(n + 1)]
        inner = [bm.verts.new(G(xx, y0 + math.sin(a0 + (a1 - a0) * k / n) * archR, zc + math.cos(a0 + (a1 - a0) * k / n) * archR)) for k in range(n + 1)]
        ring.append((outer, inner))
    (oA, iA), (oB, iB) = ring
    for k in range(n):
        bm.faces.new([oB[k], oB[k + 1], iB[k + 1], iB[k]])     # outer face
        bm.faces.new([oA[k], oA[k + 1], oB[k + 1], oB[k]])     # top
        bm.faces.new([iA[k], iB[k], iB[k + 1], iA[k + 1]])     # inside of the arch
    bm.faces.new([oA[0], oB[0], iB[0], iA[0]]); bm.faces.new([oA[n], iA[n], iB[n], oB[n]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = obj_from_bm(name, bm, material)
    md = ob.modifiers.new('bevel', 'BEVEL'); md.width = 0.012; md.segments = 2
    return ob
