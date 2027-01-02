"""The Meridian GT of the 2027 greeting film, as library items. Usage: meridian.py <sources dir> <out dir> [car] [robot] [transform]
<sources dir> holds copies of the film's files (they are not public, so fetch.sh cannot get them):
  meridian_gt_gateB_locked.blend          the car as locked at Gate B (196 parts, before the robot seams)
  meridian_gt_transformation_pass3.blend  car and robot in one hierarchy, keyed over 420 frames at 30 fps
Writes meridian-gt.glb, meridian-robot.glb (through kit.py, like every other item) and meridian-transform.glb,
and -lite versions of the last two with fewer triangles; meridian-transform is
a plain glTF with a skin and one animation, which library.py copies as it is.
The film's materials are procedural Cycles node trees. Here each one becomes a flat tint with roughness and metalness,
as on every other item; baked occlusion supplies the shading. Part names in the film's files have L and R the other way
round (their +Y is the car's left), so the wheel nodes here are named by where the wheel really is."""
import math
import os
import struct
import sys
import json
import numpy as np
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from kit import Kit
import glb

SRC, OUT, only = sys.argv[1], sys.argv[2], set(sys.argv[3:])
CAR = 'meridian_gt_gateB_locked.blend'
TRANSFORM = 'meridian_gt_transformation_pass3.blend'
GLASS = ('glass', (.02, .024, .026), (.05, 0))
# film material: (library material, linear tint, (roughness, metalness)). paintB takes the player's colour.
MATS = {
    'MGT_paint_red': ('paintB', (1, 1, 1), (.3, .2)), 'PAINT_RED': ('paintB', (1, 1, 1), (.3, .2)), 'PAINT_RED_DARK': ('paintB', (.4, .4, .4), (.35, .2)),
    'MGT_carbon_fibre': ('carbon', (.016, .016, .018), (.32, 0)), 'GRAPHITE': ('solid', (.035, .036, .04), (.42, .9)),
    'MGT_glass_tinted': GLASS, 'MGT_glass_clear': GLASS, 'MGT_tail_lens_red': ('glass', (.25, .004, .004), (.05, 0)),
    'MGT_led_white': ('emit', (.92, .95, 1), (.3, 0)), 'MGT_tail_red_emissive': ('emit', (1, .02, .01), (.2, 0)), 'OPTIC': ('emit', (1, .6, .1), (.05, 0)),
    'MGT_screen': ('emit', (.06, .13, .27), (.05, 0)),
    'MGT_tyre_tread': ('rubber', (.018, .018, .019), (.85, 0)), 'MGT_tyre_sidewall': ('rubber', (.022, .022, .023), (.65, 0)), 'RUBBER': ('rubber', (.018, .018, .02), (.82, 0)),
    'MGT_rim_gunmetal': ('rim', (.16, .165, .17), (.28, 1)), 'MGT_brake_disc': ('solid', (.25, .25, .26), (.5, 1)),
    'MGT_alu_brushed': ('metal', (.8, .81, .82), (.26, 1)), 'MGT_alu_polished': ('metal', (.91, .92, .92), (.08, 1)), 'ALU_BRUSHED': ('metal', (.62, .62, .64), (.28, 1)),
    'ALU_POLISHED': ('metal', (.85, .85, .87), (.1, 1)), 'CHROME_ROD': ('metal', (.92, .92, .93), (.05, 1)), 'MGT_chrome_dark': ('metal', (.06, .06, .065), (.08, 1)),
    'MGT_exhaust_titanium': ('metal', (.263, .233, .274), (.18, 1)), 'MGT_mech_steel': ('metal', (.48, .48, .49), (.36, 1)), 'STEEL': ('metal', (.3, .3, .31), (.38, 1)),
    'MGT_anodised_bronze': ('metal', (.342, .133, .022), (.3, 1)), 'ANODISED': ('metal', (.11, .085, .06), (.3, 1)), 'BRASS': ('metal', (.6, .42, .18), (.3, 1)),
    'HYDRAULIC_LINE': ('solid', (.55, .22, .05), (.45, .3)), 'MGT_grille_mesh': ('solid', (.02, .02, .022), (.4, .8)),
    'MGT_leather_cognac': ('solid', (.147, .027, .007), (.45, 0)), 'MGT_alcantara_black': ('solid', (.02, .02, .021), (.95, 0)),
    '': ('metal', (.3, .3, .31), (.38, 1)),                              # parts of the robot without a material
    'MGT_trim_plastic': ('solid', (.012, .012, .013), (.5, 0)), 'MGT_panel_gap_black': ('solid', (.004, .004, .004), (.9, 0)), 'MGT_underbody': ('solid', (.01, .01, .01), (.7, 0)),
}


def share(name, t):
    """How many of an object's triangles to keep. The finest parts of the film car are far finer than a game can draw."""
    if t < 200:
        return t
    k = (.02 if 'inner_shell' in name or name.startswith('liner') else .035 if name.startswith('tyre') else .09 if t > 8000 else .16)
    return max(200, int(t * k))


def shape(o, dg, ratio=None, M=None):
    """Evaluated triangles of one object in world space: verts, faces, material per face."""
    ev = o.evaluated_get(dg)
    m = ev.to_mesh()
    m.calc_loop_triangles()
    V = np.array([v.co for v in m.vertices], float).reshape(-1, 3)
    F = np.array([t.vertices for t in m.loop_triangles], int).reshape(-1, 3)
    fm = np.array([t.material_index for t in m.loop_triangles], int)
    names = [s.material.name if s.material else '' for s in o.material_slots] or ['']
    ev.to_mesh_clear()
    if ratio is not None and len(F) and ratio < 1:
        me = bpy.data.meshes.new('d')
        me.from_pydata(V.tolist(), [], F.tolist())
        me.polygons.foreach_set('material_index', fm.tolist())
        for n in names:
            me.materials.append(bpy.data.materials.get(n))
        ob = bpy.data.objects.new('d', me)
        bpy.context.collection.objects.link(ob)
        d = ob.modifiers.new('d', 'DECIMATE')
        d.ratio, d.use_collapse_triangulate = ratio, True
        e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        m2 = e.to_mesh()
        m2.calc_loop_triangles()
        V = np.array([v.co for v in m2.vertices], float).reshape(-1, 3)
        F = np.array([t.vertices for t in m2.loop_triangles], int).reshape(-1, 3)
        fm = np.array([m2.polygons[t.polygon_index].material_index for t in m2.loop_triangles], int)
        e.to_mesh_clear()
        bpy.data.objects.remove(ob)
        bpy.data.meshes.remove(me)
    W = np.array(M if M is not None else ev.matrix_world)
    V = V @ W[:3, :3].T + W[:3, 3]
    return V, F, [names[min(i, len(names) - 1)] for i in fm]


def split(V, F, mats):
    """(library material, tint, rm) -> compact verts, faces."""
    out = {}
    mats = np.array(mats)
    for n in np.unique(mats):
        lib = MATS.get(n, ('solid', (.5, .5, .5), (.5, 0)))
        if n not in MATS:
            print('  no entry for material', n)
        f = F[mats == n]
        used, inv = np.unique(f, return_inverse=True)
        out.setdefault(lib, []).append((V[used], inv.reshape(-1, 3)))
    return out


def objs_of(names=None, skip=()):
    for o in bpy.data.objects:
        if o.type not in ('MESH', 'CURVE', 'FONT') or o.hide_render or any(s in o.name for s in skip):
            continue
        if names is None or o.name in names:
            yield o


# ---- the car, as it was locked at Gate B
LEAVE = ('grille_mesh', 'taillight_lens', 'headlamp_lens', 'projector_lens', 'wishbone', 'damper', 'spring_', 'tie_rod', 'upright', 'subframe',
         'engine_block', 'cam_cover', 'intake_plenum', 'engine_bay_liner', 'studio', 'rear_bulkhead', 'carbon_tub_floor')
SPIN = ('tyre_', 'rim_', 'lug_bolt_', 'centre_cap_', 'brake_disc_')


def car():
    bpy.ops.wm.open_mainfile(filepath=f'{SRC}/{CAR}')
    dg = bpy.context.evaluated_depsgraph_get()
    R = np.array([[0, -1, 0], [1, 0, 0], [0, 0, 1]], float)        # the film car faces +X; the library wants +Y
    k = Kit()
    hubs = {}
    for o in objs_of(skip=LEAVE):
        if any(o.name.startswith(s) for s in SPIN):
            q = o.name.rsplit('_', 2)
            corner = q[-1] if q[-1] in ('FL', 'FR', 'RL', 'RR') else q[-2]
            c = R @ np.array(bpy.data.objects['tyre_' + corner].matrix_world.translation)
            node = 'wheel' + corner[0] + ('L' if c[0] < 0 else 'R')
            hubs[node] = c
        else:
            node = 'main'
        t = sum(len(p.vertices) - 2 for p in o.evaluated_get(dg).to_mesh().polygons)
        o.evaluated_get(dg).to_mesh_clear()
        V, F, M = shape(o, dg, share(o.name, t) / max(t, 1))
        V = V @ R.T
        k.node(node, tuple(hubs.get(node, (0, 0, 0))))
        for (m, tint, rm), pieces in split(V, F, M).items():
            for v, f in pieces:
                k.add(m, v.tolist(), f.tolist(), tint, rm)
    k.nodes = {n: d for n, d in k.nodes.items() if d['parts']}
    k.finish(f'{OUT}/meridian-gt.glb', ao_dist=1.2, rays=24)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if not only or 'car' in only:
        car()


# ---- the robot and the transformation, from one file
def budget(objs, dg, total, floor):
    """Per-object triangle targets that add up to about total; parts under floor triangles stay whole."""
    t = {}
    for o in objs:
        m = o.evaluated_get(dg).to_mesh()
        t[o.name] = sum(len(p.vertices) - 2 for p in m.polygons)
        o.evaluated_get(dg).to_mesh_clear()
    lo, hi = 0., 1.
    for _ in range(40):
        k = (lo + hi) / 2
        s = sum(n if n < floor else max(floor, n * k * (.4 if name.startswith('liner') else 1)) for name, n in t.items())
        lo, hi = (k, hi) if s < total else (lo, k)
    return {name: 1 if n < floor else max(floor, n * lo * (.4 if name.startswith('liner') else 1)) / n for name, n in t.items()}


def smooth(V, F, fm, angle=38):
    """Corner normals as Blender shades them (smooth, sharp above angle); vertices split where the normal breaks."""
    me = bpy.data.meshes.new('n')
    me.from_pydata(V.tolist(), [], F.tolist())
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(angle))
    N = np.zeros((len(F) * 3, 3))
    me.corner_normals.foreach_get('vector', N.ravel()) if len(F) else None
    ix = np.array([l.vertex_index for l in me.loops], int)
    bpy.data.meshes.remove(me)
    key = np.concatenate([ix[:, None], np.rint(N * 200)], 1).astype(int)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return V[ix[first]], N[first], inv.reshape(-1, 3), fm


def owner(o):
    while o is not None and not (o.animation_data and o.animation_data.action):
        o = o.parent
    return o.name if o else 'ROOT'


def occlusion(pieces, mats, rays=12, dist=.6):
    """Ambient occlusion of every vertex, in the pose that mats gives each piece."""
    W = [(m @ np.c_[p['P'], np.ones(len(p['P']))].T).T[:, :3] for p, m in zip(pieces, mats)]
    Nn = [p['N'] @ m[:3, :3].T for p, m in zip(pieces, mats)]
    allV = np.concatenate(W)
    at = np.cumsum([0] + [len(w) for w in W])
    tree = BVHTree.FromPolygons(allV.tolist(), np.concatenate([p['I'] + a for p, a in zip(pieces, at)]).tolist()
                                + [[len(allV), len(allV) + 1, len(allV) + 2]] if False else np.concatenate([p['I'] + a for p, a in zip(pieces, at)]).tolist())
    u = (np.arange(rays) + .5) / rays
    ph = np.arange(rays) * 2.39996
    H = np.stack([np.sqrt(u) * np.cos(ph), np.sqrt(u) * np.sin(ph), np.sqrt(1 - u)], 1)
    out = []
    for w, nn in zip(W, Nn):
        ao = np.ones(len(w))
        for i, (q, n) in enumerate(zip(w, nn)):
            a = np.cross(n, (1, 0, 0) if abs(n[0]) < .8 else (0, 1, 0))
            a /= np.linalg.norm(a) or 1
            d = H[:, :1] * a + H[:, 1:2] * np.cross(n, a) + H[:, 2:] * n
            o = Vector(q) + Vector(n) * .004
            s = 0
            for r in d:
                h = tree.ray_cast(o, Vector(r), dist)
                s += 1 if h[0] is None else min(1, h[3] / dist) ** .6
            ao[i] = s / rays
            if q[2] < .02:                                            # the ground
                ao[i] *= .8
        out.append(ao)
    return out


def rig(total, floor):
    """Decimated pieces in their own space, the bone each follows, and every bone's world matrix per frame."""
    bpy.ops.wm.open_mainfile(filepath=f'{SRC}/{TRANSFORM}')
    S = bpy.context.scene
    S.frame_set(1)
    dg = bpy.context.evaluated_depsgraph_get()
    objs = [o for o in objs_of() if o.name != 'BOLT_SRC']
    r = budget(objs, dg, total, floor)
    pieces = []
    for o in objs:
        V, F, M = shape(o, dg, r[o.name], M=np.eye(4))
        if not len(F):
            continue
        for (m, tint, rm), parts in split(V, F, M).items():
            for v, f in parts:
                P, N, I, _ = smooth(v, f, None)
                pieces.append(dict(obj=o.name, bone=owner(o), mat=m, tint=tint, rm=rm, P=P, N=N, I=I))
    bones = sorted({p['bone'] for p in pieces})
    frames = list(range(S.frame_start, S.frame_end + 1))
    world = {n: [] for n in bones}                                    # bone world matrices per frame
    local = {}                                                        # each object's matrix relative to its bone
    for f in frames:
        S.frame_set(f)
        for n in bones:
            world[n].append(np.array(bpy.data.objects[n].matrix_world) if n != 'ROOT' else np.eye(4))
        if f == frames[0]:
            for p in pieces:
                o = bpy.data.objects[p['obj']]
                B = world[p['bone']][0]
                local[p['obj']] = np.linalg.inv(B) @ np.array(o.matrix_world)
    for p in pieces:                                                  # pieces in their bone's space
        L = local[p['obj']]
        p['P'] = p['P'] @ L[:3, :3].T + L[:3, 3]
        q = p['N'] @ np.linalg.inv(L[:3, :3])
        p['N'] = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
    fps = S.render.fps / S.render.fps_base
    print('pieces', len(pieces), 'bones', len(bones), 'triangles', sum(len(p['I']) for p in pieces), 'frames', len(frames))
    return pieces, bones, {n: np.array(v) for n, v in world.items()}, frames, fps


def robot(pieces, world, path):
    """The last frame, the robot standing, as an ordinary item."""
    k = Kit()
    for p in pieces:
        B = world[p['bone']][-1]
        V = p['P'] @ B[:3, :3].T + B[:3, 3]
        k.add(p['mat'], V.tolist(), p['I'].tolist(), p['tint'], p['rm'])
    k.finish(path, ao_dist=.8, rays=16)


GL = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]], float)   # Blender to glTF axes


def trs(M):
    m = Matrix(M.tolist())
    t, q, s = m.decompose()
    return np.array(t), np.array([q.x, q.y, q.z, q.w]), np.array(s)


def thin(times, vals, tol, quat=False):
    """Drops keys that straight-line interpolation of their neighbours gives back within tol."""
    keep = [0]
    for i in range(1, len(times) - 1):
        a, b = keep[-1], i + 1
        ok = True
        for j in range(a + 1, b):
            w = (times[j] - times[a]) / (times[b] - times[a])
            v = vals[a] * (1 - w) + vals[b] * w
            if quat:
                v = v / np.linalg.norm(v)
                err = 2 * math.degrees(math.acos(min(1, abs(float(v @ vals[j])))))
            else:
                err = np.abs(v - vals[j]).max()
            if err > tol:
                ok = False
                break
        if not ok:
            keep.append(i)
    keep.append(len(times) - 1)
    return keep


def plain(o, a, ty, mm=False):
    """An accessor that is not vertex data: no stride, no target."""
    d = dict(bufferView=o.raw(a.tobytes()), componentType=5126, count=len(a), type=ty)
    if mm:
        d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
    o.accs.append(d)
    return len(o.accs) - 1


def transform(pieces, bones, world, frames, fps, path, paint=(.75, .05, .02), step=2):
    """glTF with one skinned mesh per material: every part is a bone of its own, and the animation moves the bones."""
    bi = {n: i for i, n in enumerate(bones)}
    first = [world[p['bone']][0] for p in pieces]
    last = [world[p['bone']][-1] for p in pieces]
    ao = [np.maximum(a, b) for a, b in zip(occlusion(pieces, first), occlusion(pieces, last))]
    o = glb.Blob()
    groups = {}
    for p, a, B in zip(pieces, ao, first):
        groups.setdefault((p['mat'], p['rm'], p['tint'] if p['mat'] == 'emit' else None), []).append((p, a, B))
    prims, mats = [], []
    tris = 0
    for (m, rm, glow), items in groups.items():
        P, N, C, U, J, I = [], [], [], [], [], []
        base = 0
        for p, a, B in items:
            V = p['P'] @ B[:3, :3].T + B[:3, 3]                          # bind pose = first frame
            n = p['N'] @ B[:3, :3].T
            P.append(V @ GL[:3, :3].T)
            N.append(n @ GL[:3, :3].T)
            c = np.array(p['tint'], float)[None] * (np.ones((len(V), 1)) if m == 'emit' else (.35 + .65 * a[:, None]))
            C.append(np.c_[np.clip(c, 0, 1), np.ones(len(V))])
            U.append(np.tile(rm, (len(V), 1)))
            J.append(np.full(len(V), bi[p['bone']]))
            I.append(p['I'] + base)
            base += len(V)
        P, N, C, U, J, I = (np.concatenate(x) for x in (P, N, C, U, J, I))
        tris += len(I)
        r, k = rm
        mat = dict(name=m, pbrMetallicRoughness=dict(metallicFactor=float(k), roughnessFactor=float(max(r, .05))))
        if m == 'emit':
            mat['pbrMetallicRoughness'].update(baseColorFactor=[0, 0, 0, 1])
            mat['emissiveFactor'] = [float(x) for x in glow]
        if m == 'paintB':
            mat['pbrMetallicRoughness']['baseColorFactor'] = list(paint) + [1]
        jt = np.zeros((len(P), 4), '<u2')
        jt[:, 0] = J
        wt = np.zeros((len(P), 4), 'u1')
        wt[:, 0] = 255
        at = dict(POSITION=o.put(P.astype('<f4'), 'VEC3', 5126, mm=True), NORMAL=o.put(N.astype('<f4'), 'VEC3', 5126),
                  TEXCOORD_0=o.put(np.rint(np.c_[U, U] * 255).astype('u1'), 'VEC2', 5121, norm=True), COLOR_0=o.put(np.rint(C * 255).astype('u1'), 'VEC4', 5121, norm=True),
                  JOINTS_0=o.put(jt, 'VEC4', 5123), WEIGHTS_0=o.put(wt, 'VEC4', 5121, norm=True))
        prims.append(dict(attributes=at, indices=o.index(I), material=len(mats)))
        mats.append(mat)
    nodes = [dict(name='meridian', mesh=0, skin=0)]
    G = {n: np.array([GL @ M @ GL.T for M in world[n]]) for n in bones}
    ibm = np.stack([np.linalg.inv(G[n][0]).T for n in bones]).astype('<f4').reshape(-1, 16)
    for n in bones:
        t, q, s = trs(G[n][0])
        nodes.append(dict(name=n, translation=t.tolist(), rotation=q.tolist()))
    sk = dict(joints=list(range(1, len(bones) + 1)), inverseBindMatrices=plain(o, ibm, 'MAT4'))
    times = np.array([(f - frames[0]) / fps for f in frames])
    sel = sorted(set(range(0, len(frames), step)) | {len(frames) - 1})
    channels, samplers = [], []
    for j, n in enumerate(bones):
        T, Q = [], []
        for i in sel:
            t, q, s = trs(G[n][i])
            if Q and q @ Q[-1] < 0:
                q = -q
            T.append(t)
            Q.append(q)
        T, Q = np.array(T), np.array(Q)
        tt = times[sel]
        for path_, vals, tol, quat in (('translation', T, .0005, False), ('rotation', Q, .05, True)):
            if np.abs(vals - vals[0]).max() < 1e-6:
                continue
            keep = thin(tt, vals, tol, quat)
            samplers.append(dict(input=plain(o, tt[keep].astype('<f4')[:, None], 'SCALAR', mm=True), output=plain(o, vals[keep].astype('<f4'), 'VEC4' if quat else 'VEC3'),
                                 interpolation='LINEAR'))
            channels.append(dict(sampler=len(samplers) - 1, target=dict(node=j + 1, path=path_)))
    Pb = [p['P'] @ B[:3, :3].T + B[:3, 3] for p, B in zip(pieces, first)]
    Pe = [p['P'] @ B[:3, :3].T + B[:3, 3] for p, B in zip(pieces, last)]
    size = lambda L: [round(float(x), 2) for x in np.ptp(np.concatenate(L), 0)[[0, 2, 1]]]
    g = dict(scenes=[dict(nodes=list(range(len(nodes))), extras=dict(tris=int(tris), bones=len(bones), seconds=round(float(times[-1]), 2),
                                                                        size=size(Pb), size_end=size(Pe), source=TRANSFORM))],
             nodes=nodes, meshes=[dict(name='meridian', primitives=prims)], materials=mats, skins=[sk],
             animations=[dict(name='transform', channels=channels, samplers=samplers)])
    open(path, 'wb').write(o.glb(g))
    print(path, 'triangles', tris, 'bones', len(bones), 'keys', sum(o.accs[s['input']]['count'] for s in samplers), os.path.getsize(path) // 1024, 'KB')


def film(total, floor, tail):
    pieces, bones, world, frames, fps = rig(total, floor)
    robot(pieces, world, f'{OUT}/meridian-robot{tail}.glb')
    transform(pieces, bones, world, frames, fps, f'{OUT}/meridian-transform{tail}.glb')


if __name__ == '__main__' and (not only or only & {'robot', 'transform'}):
    film(80000, 60, '')
    film(26000, 10, '-lite')                                           # for phones, and for --to raw, which needs fewer than 65536 vertices
