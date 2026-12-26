"""Bakes one leafy twig to a 512 px card: leaf_a (gamma 2, RGBA) and leaf_n (normal.xy, thickness). Usage: leaf.py <out dir>"""
import sys
import math
import random
import numpy as np
import bpy
from PIL import Image
OUT = sys.argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
R = random.Random(9)
V, F, C, U = [], [], [], []


def leaf(x, y, z, a, s, tilt, roll, col):
    ca, sa = math.cos(a), math.sin(a)
    b = len(V)
    prof = [(0, .02), (.16, .20), (.42, .30), (.70, .23), (.90, .09), (1.0, .0)]
    for t, w in prof:
        for q in (-1, 0, 1):
            lx, ly, lz = t * s, q * w * s, abs(q) * w * s * .45 - t * t * s * .25
            ly, lz = ly * math.cos(roll) - lz * math.sin(roll), ly * math.sin(roll) + lz * math.cos(roll)
            lx, lz = lx * math.cos(tilt) - lz * math.sin(tilt), lx * math.sin(tilt) + lz * math.cos(tilt)
            V.append((x + lx * ca - ly * sa, y + lx * sa + ly * ca, z + lz))
            C.append(tuple(c * (1.35 if q == 0 else 1) * (.85 + .3 * t) for c in col))
            U.append(.25 if q == 0 else 1)
    for i in range(len(prof) - 1):
        for q in (0, 1):
            F.append([b + i * 3 + q, b + i * 3 + 3 + q, b + i * 3 + 4 + q, b + i * 3 + 1 + q])


def stem(p, q, w):
    d = np.array(q) - np.array(p)
    n = np.array([-d[1], d[0]]) / math.hypot(*d) * w
    b = len(V)
    for a, k in ((p, 1), (p, -1), (q, -.6), (q, .6)):
        V.append((a[0] + n[0] * k, a[1] + n[1] * k, 0))
        C.append((.10, .07, .035))
        U.append(0)
    F.append([b, b + 1, b + 2, b + 3])


for k in range(9):
    a = k * 2 * math.pi / 9 + R.uniform(-.2, .2)
    p, L = (.5 + .05 * math.cos(a), .5 + .05 * math.sin(a)), R.uniform(.28, .40)
    for i in range(7):
        a += R.uniform(-.22, .22)
        q = (p[0] + math.cos(a) * L / 7, p[1] + math.sin(a) * L / 7)
        stem(p, q, .004)
        for s in (-1, 1):
            g = R.uniform(.7, 1.25)
            y = R.random()
            col = (.055 * g + .05 * y * g, .125 * g + .03 * y, .022 * g)
            leaf(q[0], q[1], R.uniform(-.08, .12), a + s * R.uniform(.6, 1.15), R.uniform(.075, .115), R.uniform(-.3, .5), R.uniform(-.7, .7), col)
        p = q
    leaf(p[0], p[1], .05, a, .10, 0, 0, (.10, .16, .03))
me = bpy.data.meshes.new('l')
me.from_pydata(V, [], F)
me.shade_smooth()
for n, d in (('c', [(*c, 1) for c in C]), ('u', [(u, u, u, 1) for u in U])):
    a = me.color_attributes.new(n, 'FLOAT_COLOR', 'POINT')
    a.data.foreach_set('color', np.array(d, np.float32).ravel())
ob = bpy.data.objects.new('l', me)
bpy.context.collection.objects.link(ob)
m = bpy.data.materials.new('m')
m.use_nodes = True
me.materials.append(m)
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = 16
s.cycles.use_denoising = False
s.cycles.transparent_max_bounces = 4
s.render.film_transparent = True
s.render.resolution_x = s.render.resolution_y = 512
s.render.image_settings.file_format = 'OPEN_EXR'
s.render.image_settings.color_depth = '32'
s.view_settings.view_transform = 'Raw'
c = bpy.data.cameras.new('c')
c.type = 'ORTHO'
c.ortho_scale = 1
co = bpy.data.objects.new('c', c)
co.location = (.5, .5, 3)
bpy.context.collection.objects.link(co)
s.camera = co


def bake(kind):
    import OpenEXR
    t = m.node_tree
    t.nodes.clear()
    e, o = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(e.outputs[0], o.inputs[0])
    if kind == 'n':
        g, a = t.nodes.new('ShaderNodeNewGeometry'), t.nodes.new('ShaderNodeVectorMath')
        a.operation = 'MULTIPLY_ADD'
        a.inputs[1].default_value = a.inputs[2].default_value = (.5, .5, .5)
        t.links.new(g.outputs['Normal'], a.inputs[0])
        t.links.new(a.outputs[0], e.inputs[0])
    else:
        v = t.nodes.new('ShaderNodeVertexColor')
        v.layer_name = kind
        t.links.new(v.outputs[0], e.inputs[0])
    s.render.filepath = f'{OUT}/leaf_{kind}.exr'
    bpy.ops.render.render(write_still=True)
    return OpenEXR.File(s.render.filepath).parts[0].channels['RGBA'].pixels.astype(float)


col, nrm, thick = bake('c'), bake('n'), bake('u')
al = col[..., 3:]
un = lambda x: x[..., :3] / np.maximum(x[..., 3:], 1e-4)
from scipy.ndimage import distance_transform_edt
idx = distance_transform_edt(al[..., 0] < .5, return_distances=False, return_indices=True)   # bleed colour outside the leaves
A, N, T = (un(x)[idx[0], idx[1]] for x in (col, nrm, thick))
Image.fromarray((np.clip(np.concatenate([np.sqrt(np.clip(A, 0, 1)), al], -1), 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/leaf_a.png')
Image.fromarray((np.clip(al[..., 0], 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/leaf_h.png')
Image.fromarray((np.clip(np.stack([N[..., 0], N[..., 1], T[..., 0]], -1), 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/leaf_n.png')
