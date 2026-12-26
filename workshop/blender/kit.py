"""Small mesh kit on top of bpy: parts are collected per material, get ray-cast ambient occlusion, and leave as GLB.
Vertex colour = tint (linear) with occlusion in alpha. Untextured materials carry (roughness, metalness) in UV."""
import math
import numpy as np
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

UNTEX = {'paint', 'paintB', 'fabricB', 'solid', 'cloth2', 'emit', 'lamp', 'glass', 'rim'}


class Part:
    def __init__(self):
        self.v, self.c, self.f, self.uv = [], [], [], []


class Kit:
    def __init__(self):
        self.nodes = {}
        self.node('main')

    def node(self, name, pivot=(0, 0, 0)):
        self.cur = self.nodes.setdefault(name, dict(pivot=pivot, parts={}))
        return self

    def add(self, m, verts, faces, col=(1, 1, 1), rm=(.6, 0), uvs=None):
        """uvs: per-face lists of (u, v), or None for untextured parts. col: one tint or one per vertex."""
        p = self.cur['parts'].setdefault(m, Part())
        b = len(p.v)
        p.v.extend([tuple(map(float, q)) for q in verts])
        p.c.extend(col if hasattr(col[0], '__len__') else [col] * len(verts))
        for k, f in enumerate(faces):
            p.f.append([b + i for i in f])
            p.uv.append(uvs[k] if uvs is not None else [rm] * len(f))

    # ---- primitives
    def box(self, m, c, s, col=(1, 1, 1), rm=(.6, 0), rz=0, rx=0, faces='xXyYzZ', scale=None, bev=0):
        """c centre, s full size. With scale (metres per tile) the faces get planar UVs."""
        x, y, z = (q / 2 for q in s)
        P = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
        F = {'z': (0, 3, 2, 1), 'Z': (4, 5, 6, 7), 'y': (0, 1, 5, 4), 'X': (1, 2, 6, 5), 'Y': (2, 3, 7, 6), 'x': (3, 0, 4, 7)}
        cr, sr, cx, sx = math.cos(rz), math.sin(rz), math.cos(rx), math.sin(rx)

        def T(p):
            a, b, d = p
            b, d = b * cx - d * sx, b * sx + d * cx
            return (a * cr - b * sr + c[0], a * sr + b * cr + c[1], d + c[2])
        V, Fs, U = [], [], []
        for k in faces:
            b = len(V)
            V += [T(P[i]) for i in F[k]]
            Fs.append([b, b + 1, b + 2, b + 3])
            if scale:
                ax = {'z': (0, 1), 'Z': (0, 1), 'y': (0, 2), 'Y': (0, 2), 'x': (1, 2), 'X': (1, 2)}[k]
                off = (c[0], c[1], c[2])
                U.append([((P[i][ax[0]] + off[ax[0]]) / scale, (P[i][ax[1]] + off[ax[1]]) / scale) for i in F[k]])
        self.add(m, V, Fs, col, rm, U if scale else None)

    def quad(self, m, a, b, c, d, uv=None, col=(1, 1, 1), rm=(.6, 0), nu=1, nv=1):
        """a,b,c,d counter-clockwise seen from the front; uv = (u0, v0, u1, v1)."""
        a, b, c, d = map(np.array, (a, b, c, d))
        V, F, U = [], [], []
        for j in range(nv + 1):
            for i in range(nu + 1):
                s, t = i / nu, j / nv
                V.append(tuple((a * (1 - s) + b * s) * (1 - t) + (d * (1 - s) + c * s) * t))
        w = nu + 1
        T = (lambda i, j: (uv[0] + (uv[2] - uv[0]) * i / nu, uv[1] + (uv[3] - uv[1]) * j / nv)) if uv else None
        for j in range(nv):
            for i in range(nu):
                F.append([j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i])
                if uv:
                    U.append([T(i, j), T(i + 1, j), T(i + 1, j + 1), T(i, j + 1)])
        self.add(m, V, F, col, rm, U if uv else None)

    def grid(self, m, rows, col=(1, 1, 1), rm=(.4, 0), closed=True, caps=True, flip=False, matf=None):
        """Skin a list of rings (each a list of points)."""
        n = len(rows[0])
        V = [p for r in rows for p in r]
        groups = {}
        for j in range(len(rows) - 1):
            for i in range(n if closed else n - 1):
                k = (i + 1) % n
                f = [j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i]
                if flip:
                    f.reverse()
                groups.setdefault(matf(j, i) if matf else m, []).append(f)
        if caps and closed:
            g = groups.setdefault(m, [])
            a, b = list(range(n)), [(len(rows) - 1) * n + i for i in range(n)]
            g.append(a[::-1] if not flip else a)
            g.append(b if not flip else b[::-1])
        for mm, F in groups.items():
            key = mm if isinstance(mm, tuple) else (mm, col, rm)
            used = sorted({i for f in F for i in f})
            ix = {o: k for k, o in enumerate(used)}
            self.add(key[0], [V[i] for i in used], [[ix[i] for i in f] for f in F], key[1], key[2])

    def tube(self, m, pts, r, n=8, col=(1, 1, 1), rm=(.4, 0), caps=True):
        pts = [np.array(p, float) for p in pts]
        rr = r if hasattr(r, '__len__') else [r] * len(pts)
        rows, up = [], None
        for i, p in enumerate(pts):
            t = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
            t /= np.linalg.norm(t)
            if up is None:
                up = np.array([0, 0, 1.]) if abs(t[2]) < .9 else np.array([1., 0, 0])
            a = np.cross(t, up)
            a /= np.linalg.norm(a)
            up = np.cross(a, t)
            rows.append([tuple(p + rr[i] * (a * math.cos(q) + up * math.sin(q))) for q in np.arange(n) * 2 * math.pi / n])
        self.grid(m, rows, col, rm, caps=caps)

    def lathe(self, m, c, prof, n=24, axis='x', col=(1, 1, 1), rm=(.5, 0), a0=0, a1=2 * math.pi):
        """prof: list of (radius, along-axis)."""
        full = a1 - a0 > 6.28
        rows = []
        for k in range(n + (0 if full else 1)):
            a = a0 + (a1 - a0) * k / n
            r = []
            for (q, h) in prof:
                u, v = q * math.cos(a), q * math.sin(a)
                r.append({'x': (c[0] + h, c[1] + u, c[2] + v), 'y': (c[0] + v, c[1] + h, c[2] + u), 'z': (c[0] + u, c[1] + v, c[2] + h)}[axis])
            rows.append(r)
        if full:
            rows.append(rows[0])
        self.grid(m, rows, col, rm, closed=False, caps=False, flip=True)

    def loft(self, m, st, n=20, sub=3, col=(1, 1, 1), rm=(.35, 0), caps=True, matf=None):
        """st rows: (y, z, half width, half height, exponent[, tilt]) of superellipse sections across x."""
        st = np.array([list(s) + [0] * (6 - len(s)) for s in st], float)
        k = len(st)
        out = []
        for i in range(k - 1):
            p0, p1, p2, p3 = st[max(i - 1, 0)], st[i], st[i + 1], st[min(i + 2, k - 1)]
            for t in np.arange(sub) / sub:
                out.append(.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
        out.append(st[-1])
        rows = []
        for y, z, w, h, e, ti in out:
            w, h = max(w, .004), max(h, .004)
            r = []
            for a in (np.arange(n) + .5) * 2 * math.pi / n:
                c, s = math.cos(a), math.sin(a)
                q = 2 / max(e, 1.6)
                X, Z = w * math.copysign(abs(c) ** q, c), h * math.copysign(abs(s) ** q, s)
                r.append((X, y + Z * math.sin(ti), z + Z * math.cos(ti)))
            rows.append(r)
        self.grid(m, rows, col, rm, caps=caps, matf=(lambda j, i: matf(j / sub, i)) if matf else None, flip=st[0][0] > st[-1][0])
        return rows

    def ell(self, m, c, r, nu=16, nv=10, e=2., col=(1, 1, 1), rm=(.3, 0), cut=None, matf=None):
        """Superellipsoid."""
        q = 2 / e
        g = lambda t: math.copysign(abs(t) ** q, t)
        rows = []
        for j in range(nv + 1):
            b = -math.pi / 2 + math.pi * j / nv
            if cut and not cut[0] <= j / nv <= cut[1]:
                continue
            cb, sb = max(math.cos(b), .01), math.sin(b)
            rows.append([(c[0] + r[0] * g(cb) * g(math.cos(a)), c[1] + r[1] * g(cb) * g(math.sin(a)), c[2] + r[2] * g(sb)) for a in np.arange(nu) * 2 * math.pi / nu])
        self.grid(m, rows, col, rm, matf=matf)

    # ---- output
    def low(self, name, src, ratio, merge=None, pivot=(0, 0, 0)):
        """Add a decimated copy of the nodes in src; colours and occlusion come from the nearest original vertex."""
        from scipy.spatial import cKDTree
        self.lows = getattr(self, 'lows', {})
        got = {}
        for n in src:
            for m, p in self.nodes[n]['parts'].items():
                g = got.setdefault(merge or m, Part())
                b = len(g.v)
                g.v += p.v
                g.c += p.c
                g.f += [[b + i for i in f] for f in p.f]
                g.uv += p.uv
        self.node(name, pivot)
        for m, g in got.items():
            V, F, U = decimated(g.v, g.f, g.uv, ratio)
            ix = cKDTree(np.array(g.v)).query(np.array(V))[1]
            self.add(m, V, F, [g.c[i] for i in ix], uvs=U)
        self.lows[name] = src

    def finish(self, path, ao_dist=1.5, rays=40, ground=True, smooth=38, extra=None):
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o)
        V, F = [], []
        lows = getattr(self, 'lows', {})
        done = {}
        for name, nd in self.nodes.items():
            for p in (nd['parts'].values() if name not in lows else ()):
                b = len(V)
                V += p.v
                F += [[b + i for i in f] for f in p.f]
        if ground:
            b = len(V)
            V += [(-60, -60, 0), (60, -60, 0), (60, 160, 0), (-60, 160, 0)]
            F.append([b, b + 1, b + 2, b + 3])
        bvh = BVHTree.FromPolygons(V, F)
        g = np.random.default_rng(1)
        u = (np.arange(rays) + .5) / rays
        ph = np.arange(rays) * 2.39996
        H = np.stack([np.sqrt(u) * np.cos(ph), np.sqrt(u) * np.sin(ph), np.sqrt(1 - u)], 1)
        tris = 0
        objs = {}
        for name, nd in self.nodes.items():
            for m, p in nd['parts'].items():
                me = bpy.data.meshes.new(f'{name}.{m}')
                pv = np.array(nd['pivot'], float)
                me.from_pydata((np.array(p.v) - pv).tolist(), [], p.f)
                lay = me.uv_layers.new(name='UVMap')
                lay.data.foreach_set('uv', [c for f in p.uv for q in f for c in q])
                me.shade_smooth()
                me.set_sharp_from_angle(angle=math.radians(smooth))
                # vertex normals for the occlusion rays, averaged per vertex
                nr = np.zeros((len(p.v), 3))
                for poly in me.polygons:
                    for i in poly.vertices:
                        nr[i] += np.array(poly.normal)
                nr /= np.maximum(np.linalg.norm(nr, axis=1, keepdims=True), 1e-6)
                ao = np.ones(len(p.v))
                if name in lows:
                    from scipy.spatial import cKDTree
                    pts = [q for q in done if q[0] in lows[name]]
                    if name != 'proxy':
                        P = np.concatenate([done[q][0] for q in pts])
                        ao = np.concatenate([done[q][1] for q in pts])[cKDTree(P).query(np.array(p.v))[1]]
                elif m not in ('emit', 'lamp', 'sea'):
                    for i, (q, n) in enumerate(zip(p.v, nr)):
                        a = np.cross(n, (1, 0, 0) if abs(n[0]) < .8 else (0, 1, 0))
                        a /= np.linalg.norm(a)
                        d = H[:, :1] * a + H[:, 1:2] * np.cross(n, a) + H[:, 2:] * n
                        o = Vector(q) + Vector(n) * .006
                        s = 0
                        for r in d:
                            h = bvh.ray_cast(o, Vector(r), ao_dist)
                            s += 1 if h[0] is None else min(1, h[3] / ao_dist) ** .6
                        ao[i] = s / rays
                if m == 'leaf':
                    ao = .45 + .55 * ao
                done[(name, m)] = (np.array(p.v), ao)
                ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
                ca.data.foreach_set('color', np.concatenate([np.array(p.c, float)[:, :3], ao[:, None]], 1).astype(np.float32).ravel())
                me.color_attributes.active_color = ca
                mt = bpy.data.materials.get(m) or bpy.data.materials.new(m)
                me.materials.append(mt)
                ob = bpy.data.objects.new(f'{name}.{m}', me)
                ob.location = nd['pivot']
                bpy.context.collection.objects.link(ob)
                objs[ob.name] = ob
                t = sum(len(f) - 2 for f in p.f)
                tris += t
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_vertex_color='ACTIVE',
                                  export_active_vertex_color_when_no_material=True, export_materials='EXPORT', export_animations=False,
                                  export_skins=False, export_morph=False, export_cameras=False, export_lights=False)
        print(path, 'triangles', tris, {n: sum(len(f) - 2 for p in nd['parts'].values() for f in p.f) for n, nd in self.nodes.items()})
        return objs


def decimated(verts, faces, uvs, ratio):
    """Blender collapse-decimate a UV-mapped mesh; returns verts, tri faces, per-corner uvs."""
    me = bpy.data.meshes.new('d')
    me.from_pydata([tuple(v) for v in verts], [], faces)
    l = me.uv_layers.new()
    l.data.foreach_set('uv', [c for f in uvs for q in f for c in q])
    me.validate()
    ob = bpy.data.objects.new('d', me)
    bpy.context.collection.objects.link(ob)
    mod = ob.modifiers.new('d', 'DECIMATE')
    mod.ratio = ratio
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    m2 = ev.to_mesh()
    V = [tuple(v.co) for v in m2.vertices]
    F = [list(p.vertices) for p in m2.polygons]
    ul = m2.uv_layers[0].data
    U = [[tuple(ul[i].uv) for i in p.loop_indices] for p in m2.polygons]
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    return V, F, U


def compact(V, F, U):
    used = sorted({i for f in F for i in f})
    ix = {o: k for k, o in enumerate(used)}
    return [V[i] for i in used], [[ix[i] for i in f] for f in F], U
