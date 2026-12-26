"""Rider poses for the comic falls, from the same MakeHuman body as the riding pose.
Each pose is one node whose pivot is the middle of the chest, so the game can tumble it about that point.
Usage: falls.py <makehuman assets> <out dir>   (writes falls.glb)"""
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '../../../workshop/blender'))
import bpy
import rider
from rider import Human, ik, axis_rot
from kit import Kit, decimated, compact
from vehicles import SHEET, sheet, helmet, bag, straps

M = 'macrodetails/'
BODY = {M + 'asian-male-young': .5, M + 'caucasian-male-young': .5, M + 'universal-male-young-averagemuscle-averageweight': 1.0}

# hands and feet relative to the hip centre, Blender axes (+Y forward, +Z up, L side at -x). Poles are in MakeHuman axes
# (x to the figure's left, y up, z forward) and say which way elbows and knees point.
ARM_OUT = lambda sx: np.array([sx * .8, -.4, -.5])
POSES = {
    # arms straight over the head, legs together: the game lays it face down for a superman dive
    'stretch': dict(lean=-.05, hand=[(-.13, .06, 1.12), (.13, .06, 1.12)], foot=[(-.07, -.06, -.86), (.07, -.06, -.86)],
                    elbow=[ARM_OUT(1), ARM_OUT(-1)], knee=[np.array([0, 0, 1.])] * 2),
    # arms and legs flung wide: laid on its back
    'star': dict(lean=0, hand=[(-.66, .02, .86), (.66, .02, .86)], foot=[(-.40, .02, -.80), (.40, .02, -.80)],
                 elbow=[np.array([.3, -1, -.3]), np.array([-.3, -1, -.3])], knee=[np.array([.5, 0, 1.])] * 2),
    # a running stride and its mirror, swapped eight times a second
    'runA': dict(lean=.30, hand=[(-.20, .36, .42), (.24, -.30, .12)], foot=[(-.10, .40, -.48), (.10, -.42, -.70)],
                 elbow=[np.array([.4, -1, -.5]), np.array([-.4, -1, -.2])], knee=[np.array([0, .6, 1.]), np.array([0, -.3, 1.])]),
    'runB': dict(lean=.30, hand=[(-.24, -.30, .12), (.20, .36, .42)], foot=[(-.10, -.42, -.70), (.10, .40, -.48)],
                 elbow=[np.array([.4, -1, -.2]), np.array([-.4, -1, -.5])], knee=[np.array([0, -.3, 1.]), np.array([0, .6, 1.])]),
}


def seated_frame(h, S, toM):
    """The riding pose's spine, as rider.build makes it, so the bag can be carried over to the new pose."""
    lean = lambda a: axis_rot([1, 0, 0], a)
    rot = {'root': lean(-.22), 'spine05': lean(-.02), 'spine04': lean(.10), 'spine03': lean(.17), 'spine02': lean(.20), 'spine01': lean(.22),
           'neck01': lean(.10), 'neck03': lean(-.04), 'head': lean(-.02)}
    h.pose(rot, 0)
    off = toM(np.array((0, -.17, .885))) - (h.jpos('upperleg01.L') + h.jpos('upperleg01.R')) / 2
    return h.R['spine03'].copy(), h.T['spine03'].copy(), off


def figure(src, p):
    h = Human(src, BODY)
    skin = h.P[h.b['regions'] < 10]
    S = 1.72 / (skin[:, 1].max() - skin[:, 1].min())
    toM = lambda v: np.array([-v[0], v[2], v[1]]) / S
    fromM = lambda q: np.stack([-q[:, 0], q[:, 2], q[:, 1]], 1) * S
    Rs, Ts, offs = seated_frame(h, S, toM)
    lean = lambda a: axis_rot([1, 0, 0], a)
    rot = {}
    for b, k in (('spine04', .3), ('spine03', .6), ('spine02', .8), ('spine01', 1), ('neck01', .7), ('head', .2)):
        rot[b] = lean(p['lean'] * k)
    h.pose(rot, 0)
    hip = (h.jpos('upperleg01.L') + h.jpos('upperleg01.R')) / 2
    for i, (s, sx) in enumerate((('L', 1), ('R', -1))):
        t = hip + toM(np.array(p['hand'][i]))
        a, b = ik(h, 'upperarm01.' + s, 'lowerarm01.' + s, 'wrist.' + s, t, p['elbow'][i])
        rot['upperarm01.' + s] = rot['upperarm02.' + s] = a
        rot['lowerarm01.' + s] = rot['lowerarm02.' + s] = rot['wrist.' + s] = b
        h.pose(rot, 0)
        t = hip + toM(np.array(p['foot'][i]))
        a, b = ik(h, 'upperleg01.' + s, 'lowerleg01.' + s, 'foot.' + s, t, p['knee'][i])
        rot['upperleg01.' + s] = rot['upperleg02.' + s] = a
        rot['lowerleg01.' + s] = rot['lowerleg02.' + s] = rot['foot.' + s] = b
        h.pose(rot, 0)
    # carry points of the riding pose (bag, straps) with the chest
    Rp, Tp = h.R['spine03'], h.T['spine03']

    def carry(V):
        m = np.array([toM(np.array(v)) for v in V]) - offs
        rest = (m - Ts) @ Rs          # Rs^T (m - Ts), row-wise
        return fromM(rest @ Rp.T + Tp)
    suit, shoe = h.proxy('outfit_male_casualsuit06'), h.proxy('shoes_shoes02')
    b = h.b
    dele = np.zeros(len(h.P), bool)
    dele[suit['dele']] = dele[shoe['dele']] = True
    body = dict(pos=h.P, W=h.W, fv=b['faceVerts'], fu=b['faceUVs'], uv=b['uvs'].reshape(-1, 2), fs=np.full(len(b['faceVerts']) // 4, 4))
    out = {}
    for n, o in (('body', body), ('suit', suit), ('shoes', shoe)):
        q = fromM(h.skin(o['pos'], o['W']))
        faces, fu, k = [], [], 0
        for s in o['fs'].astype(int):
            f = o['fv'][k:k + s]
            if n != 'body' or not (dele[f].any() or (b['regions'][f] > 9).any()):
                keep = [i for i in range(s) if f[i] not in f[:i]]
                if len(keep) > 2:
                    faces.append([int(f[i]) for i in keep])
                    fu.append([int(o['fu'][k + i]) for i in keep])
            k += s
        out[n] = (q, faces, fu, o['uv'])
    J = {n: fromM(h.jpos(n)[None])[0] for n in ('head', 'neck01', 'spine03')}
    J['top'] = fromM(h.jpos('head', 'tail')[None])[0]
    return out, J, carry


def pose(k, src, name, p, ratio=.16):
    o, J, carry = figure(src, p)
    k.node(name, tuple(J['spine03']))
    for n, (P, f, fu, uv) in o.items():
        if n == 'body':
            top = J['neck01'][2] + .135
            keep = [i for i, q in enumerate(f) if min(P[j][2] for j in q) < top]
            f, fu = [f[i] for i in keep], [fu[i] for i in keep]
        U = [sheet(n, [uv[i] for i in q]) for q in fu]
        V, F, U = compact([tuple(q) for q in P], f, U)
        V, F, U = decimated(V, F, U, ratio * (.62 if n == 'body' else .8 if n == 'shoes' else 1))
        if n == 'suit':
            lim = SHEET['suit'][1] + SHEET['suit'][2] * .565
            for shirt in (True, False):
                idx = [i for i, u in enumerate(U) if (np.mean([q[1] for q in u]) > lim) == shirt]
                v2, f2, u2 = compact(V, [F[i] for i in idx], [U[i] for i in idx])
                k.add('clothB' if shirt else 'cloth', v2, f2, (1, 1, 1) if shirt else (.62, .66, .74), uvs=u2)
        else:
            k.add('cloth', V, F, (.50, .33, .235) if n == 'body' else (.8, .8, .8), uvs=U)
    hd = (J['head'] + J['top']) / 2
    up = J['top'] - J['neck01']
    up /= np.linalg.norm(up)
    helmet(k, (0, hd[1] + .035, hd[2] + .035) if name.startswith('run') else tuple(hd + up * .05), 'paint')
    # bag and straps are modelled on the riding pose; build them apart and move them with the chest
    tmp = Kit()
    tmp.node('x')
    bag(tmp)
    straps(tmp, None)
    for m, part in tmp.nodes['x']['parts'].items():
        k.add(m, carry(part.v), part.f, part.c, uvs=part.uv)


if __name__ == '__main__':
    SRC, OUT = sys.argv[1], sys.argv[2]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = Kit()
    k.nodes.pop('main')
    for n, p in POSES.items():
        pose(k, SRC, n, p)
    k.finish(OUT + '/falls.glb', ao_dist=.5, rays=24, ground=False)
    for n, nd in k.nodes.items():
        print(n, 'pivot', [round(v, 3) for v in nd['pivot']])
