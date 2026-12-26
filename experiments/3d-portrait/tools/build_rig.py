"""A head-and-shoulders bust built from the Face Director pack's rig.blend: the same MakeHuman/
MPFB (CC0) body mesh as build.py's own pipeline, but with real separate eye, teeth and tongue
meshes and a proper facial rig topology, instead of hand-added primitives.

Only the static head mesh is used here (FD Head/FD Eyes/FD Teeth/FD Tongue, at rest pose) -
no armature, no animation, no AI generation, no likeness. Same rule as build.py: general build,
age, hair and skin tone only, not a reconstruction of any real person's face.

Usage: build_rig.py <rig.blend> <out dir>
"""
import sys

import numpy as np

SKIN = (0.52, 0.36, 0.26)
HAIR = (0.045, 0.035, 0.03)
IRIS = (0.10, 0.065, 0.04)

WANT = ('FD Head', 'FD Eyes', 'FD Teeth', 'FD Tongue')


def load(path):
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n in WANT]
    objs = {}
    for o in dst.objects:
        if o is None:
            continue
        bpy.context.scene.collection.objects.link(o)
        bpy.context.view_layer.update()
        objs[o.name] = o
    return objs


def mesh_arrays(o):
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mw = o.matrix_world
    V = np.array([tuple(mw @ v.co) for v in bm.verts])
    F = [[v.index for v in f.verts] for f in bm.faces]
    matidx = np.array([f.material_index for f in bm.faces])
    bm.free()
    return V, F, matidx


def bust(k, path, front_sign):
    from kit import compact

    objs = load(path)
    head_V, head_F, _ = mesh_arrays(objs['FD Head'])
    eyes_V, eyes_F, eyes_mi = mesh_arrays(objs['FD Eyes'])
    teeth_V, teeth_F, _ = mesh_arrays(objs['FD Teeth'])
    tongue_V, tongue_F, _ = mesh_arrays(objs['FD Tongue'])

    eye_z = eyes_V[:, 2].mean()
    eye_y = eyes_V[:, 1].mean() * front_sign
    top = head_V[:, 2].max()
    cut = eye_z - 0.50  # well below the eye line, into the chest (matches build.py's bust proportions)

    # keep only head faces whose vertices all sit above the cut
    keep = [f for f in head_F if min(head_V[i, 2] for i in f) > cut]
    used = sorted({i for f in keep for i in f})
    y = head_V[:, 1] * front_sign  # front_sign makes +Y "out of the face" regardless of this asset's own convention
    z = head_V[:, 2]
    behind = y < eye_y - 0.05
    scalp = (z > top - 0.07) | (behind & (z > top - 0.19))
    jaw = (z < eye_z - 0.09) & (z > eye_z - 0.16) & (y > eye_y + 0.02) & (np.abs(head_V[:, 0]) < 0.11)
    rnd = np.random.default_rng(1)
    mottle = 0.88 + 0.24 * rnd.random(len(head_V))
    stipple = 0.75 + 0.25 * rnd.random(len(head_V))
    skin_tone = np.array(SKIN) * mottle[:, None]
    col = np.where(scalp[:, None], HAIR, np.where(jaw[:, None], skin_tone * (0.6 + 0.3 * stipple[:, None]), skin_tone))
    V, F, _ = compact([tuple(p) for p in head_V], keep, [[0, 0, 0] for _ in keep])
    k.add('cloth', V, F, [tuple(col[i]) for i in used])

    # eyes: material slots are Eye (sclera), Iris, Pupil - recolor iris to a warm brown, keep the rest
    eye_col = {0: (0.92, 0.9, 0.86), 1: IRIS, 2: (0.03, 0.02, 0.015)}
    eV, eF, eU = compact([tuple(p) for p in eyes_V], eyes_F, [[0, 0, 0] for _ in eyes_F])
    vcol = np.tile(np.array(eye_col[0]), (len(eyes_V), 1))
    for f, m in zip(eyes_F, eyes_mi):
        for i in f:
            vcol[i] = eye_col.get(int(m), eye_col[0])
    k.add('cloth', eV, eF, [tuple(vcol[i]) for i in sorted({i for f in eyes_F for i in f})])

    tV, tF, _ = compact([tuple(p) for p in teeth_V], teeth_F, [[0, 0, 0] for _ in teeth_F])
    k.add('cloth', tV, tF, (0.8, 0.78, 0.72))
    gV, gF, _ = compact([tuple(p) for p in tongue_V], tongue_F, [[0, 0, 0] for _ in tongue_F])
    k.add('cloth', gV, gF, (0.55, 0.25, 0.28))


if __name__ == '__main__':
    import os

    HERE = os.path.dirname(os.path.abspath(__file__))
    sys.path.insert(0, os.path.join(HERE, '../../../workshop/blender'))
    from kit import Kit

    RIG, OUT = sys.argv[1], sys.argv[2]
    FRONT = int(sys.argv[3]) if len(sys.argv) > 3 else 1
    k = Kit()
    k.nodes.pop('main')
    k.node('bust')
    bust(k, RIG, FRONT)
    k.finish(OUT + '/bust_rig.glb', ao_dist=0.35, rays=32, ground=False)
