"""Pictures for the catalogue. Usage: thumbs.py <item> ...   Run several at once with different items."""
import math
import os
import sys
import bpy
import numpy as np
from mathutils import Vector
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import glb

ROOT = HERE + '/..'
TX = dict(cloth='rider', clothB='rider', atlas='atlas', plaster='plaster', brick='brick', concrete='concrete', paver='paver', leaf='leaf')
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = 'CYCLES'
S.cycles.samples, S.cycles.max_bounces, S.cycles.use_denoising = 24, 2, True
S.render.film_transparent = True
S.render.resolution_x, S.render.resolution_y = 640, 480
S.render.threads_mode, S.render.threads = 'FIXED', 1
S.view_settings.view_transform = 'Standard'
W = S.world = bpy.data.worlds.new('w')
W.use_nodes = True
W.node_tree.nodes['Background'].inputs[0].default_value = (.62, .70, .82, 1)
W.node_tree.nodes['Background'].inputs[1].default_value = .75
L = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
L.data.energy, L.data.angle, L.data.color, L.rotation_euler = 3.4, .06, (1, .93, .82), (.85, .12, .55)
C = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
C.data.lens = 70
S.camera = C
for o in (L, C):
    S.collection.objects.link(o)


def material(mat):
    m = bpy.data.materials.new(mat)
    m.use_nodes = True
    t = m.node_tree
    p = t.nodes['Principled BSDF']
    col, uv = t.nodes.new('ShaderNodeVertexColor'), t.nodes.new('ShaderNodeSeparateXYZ')
    col.layer_name = 'Col'
    out = col.outputs[0]
    if mat in TX:
        i = t.nodes.new('ShaderNodeTexImage')
        i.image = bpy.data.images.load(f'{ROOT}/textures/{TX[mat]}_a.webp')
        i.image.colorspace_settings.name = 'Non-Color'
        sq, mul = t.nodes.new('ShaderNodeVectorMath'), t.nodes.new('ShaderNodeVectorMath')
        sq.operation = mul.operation = 'MULTIPLY'                       # textures are stored in gamma 2
        t.links.new(i.outputs[0], sq.inputs[0])
        t.links.new(i.outputs[0], sq.inputs[1])
        t.links.new(sq.outputs[0], mul.inputs[0])
        t.links.new(out, mul.inputs[1])
        out = mul.outputs[0]
        p.inputs['Roughness'].default_value = .75
        if mat == 'leaf':
            a = t.nodes.new('ShaderNodeTexImage')
            a.image = bpy.data.images.load(f'{ROOT}/textures/leaf_h.webp')
            a.image.colorspace_settings.name = 'Non-Color'
            t.links.new(a.outputs[0], p.inputs['Alpha'])
    else:
        n = t.nodes.new('ShaderNodeUVMap')
        t.links.new(n.outputs[0], uv.inputs[0])
        t.links.new(uv.outputs[0], p.inputs['Roughness'])
        t.links.new(uv.outputs[1], p.inputs['Metallic'])
    t.links.new(out, p.inputs['Base Color'])
    if mat in ('emit', 'lamp'):
        t.links.new(out, p.inputs['Emission Color'])
        p.inputs['Emission Strength'].default_value = 1.2
    return m


for id_ in sys.argv[1:]:
    objs, pts = [], []
    for p in glb.read(f'{ROOT}/models/{id_}.glb'):
        V = np.stack([p['P'][:, 0], -p['P'][:, 2], p['P'][:, 1]], 1)
        N = np.stack([p['N'][:, 0], -p['N'][:, 2], p['N'][:, 1]], 1)
        me = bpy.data.meshes.new(id_)
        me.from_pydata(V.tolist(), [], p['I'].tolist())
        ix = p['I'].ravel()
        U = np.stack([p['U'][:, 0], 1 - p['U'][:, 1]], 1) if p['mat'] in TX else p['U']
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', U[ix].astype(np.float32).ravel())
        c = p['C'].copy()
        if p['mat'] in ('paintB', 'clothB', 'fabricB'):                   # the player's colour
            c[:, :3] *= (.75, .05, .02)
        me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', c.astype(np.float32).ravel())
        me.normals_split_custom_set_from_vertices(N.tolist())
        me.materials.append(material(p['mat']))
        o = bpy.data.objects.new(id_, me)
        S.collection.objects.link(o)
        objs.append(o)
        pts.append(V)
    V = np.concatenate(pts)
    lo, hi = V.min(0), V.max(0)
    r = np.linalg.norm(hi - lo) / 2
    bpy.ops.mesh.primitive_plane_add(size=r * 60, location=(0, 0, min(0, lo[2]) - .001 * r))
    g = bpy.context.object
    g.is_shadow_catcher = True
    objs.append(g)
    front = id_ in ('shops-plaster', 'shops-brick', 'office-block', 'chawl-house')
    d = Vector((-.95, .42, .16) if front else (-.75, -.62, .22) if id_ in ('arch', 'fruit-cart', 'chai-stall') else (-.62, -.74, .30) if id_ == 'race-car' else (-.62, .74, .30))
    d.normalize()
    if front:                                                             # what faces the road, without the flanks behind it
        k = V[:, 0] < 1.5
        lo, hi, V = V[k].min(0), V[k].max(0), V[k]
    C.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    M = np.array(C.rotation_euler.to_matrix())
    q = V @ M                                                            # camera axes; fit every point into the frame
    tx, ty = 18 / 70 * .90, 18 / 70 * .75 * .86
    cx = cy = 0
    for _ in range(12):
        hx = [((q[:, 0] - cx) * s / tx + q[:, 2]).max() for s in (1, -1)]
        hy = [((q[:, 1] - cy) * s / ty + q[:, 2]).max() for s in (1, -1)]
        cx += (hx[0] - hx[1]) * tx / 2
        cy += (hy[0] - hy[1]) * ty / 2
    z = max(*hx, *hy)
    C.location = Vector(M @ np.array([cx, cy, z]))
    C.data.clip_end = z + r * 80
    C.data.clip_start = r * .01
    S.render.filepath = f'/tmp/thumb-{id_}.png'
    bpy.ops.render.render(write_still=True)
    os.makedirs(ROOT + '/pictures', exist_ok=True)
    Image.open(S.render.filepath).resize((480, 360), Image.LANCZOS).save(f'{ROOT}/pictures/{id_}.webp', quality=82, method=6)
    os.remove(S.render.filepath)
    for o in objs:
        bpy.data.objects.remove(o)
