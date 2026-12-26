"""A head-and-shoulders bust from the MakeHuman CC0 anatomical body (same base mesh and shape
targets as workshop/blender/rider.py). Built as an experiment: can a photo be turned into a 3D
figure using the game's own asset pipeline?

This does NOT reconstruct anyone's actual face. Per the project's own rule for working from a
photo reference (see the blender-real-human skill): take build, age, hair, skin tone and mood
from a photo, never copy a real person's identity. So this picks MakeHuman's own parametric
sliders to loosely match the reference photo's apparent build (stocky, 40s, South Asian,
close-cropped dark hair, light stubble), not a fitted or scanned likeness. The face shape is
whatever those sliders produce, not the photo's.

Usage: build.py <makehuman assets> <out dir>
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '../../../workshop/blender'))
import rider
from rider import Human, axis_rot
from kit import Kit, compact

SKIN = (0.52, 0.36, 0.26)  # a medium-brown tone, in the range of the reference photo's, not sampled from it
HAIR = (0.045, 0.035, 0.03)
BROW = (0.07, 0.05, 0.04)
IRIS = (0.10, 0.065, 0.04)


def figure(src):
    # macro blend: the codebase's established proxy for a South Asian appearance is an even mix of
    # MakeHuman's 'asian' and 'caucasian' corners (there is no separate South Asian corner); 'old' and
    # 'maxweight' push the build older and stockier, matching the photo's apparent build.
    M = 'macrodetails/'
    BODY = {
        M + 'asian-male-old': 0.5, M + 'caucasian-male-old': 0.5, M + 'universal-male-old-averagemuscle-maxweight': 1.0,
        # the macro blend above leaves the mouth slightly parted; close it (a known quirk of this pipeline's
        # macro combination, also present on the in-game riders, just hidden there by distance and helmets)
        'mouth/mouth-upperlip-middle-down': 0.55, 'mouth/mouth-lowerlip-middle-up': 0.55,
        'mouth/mouth-upperlip-ext-down': 0.35, 'mouth/mouth-lowerlip-ext-up': 0.35,
    }
    h = Human(src, BODY)
    skin = h.P[h.b['regions'] < 10]
    S = 1.72 / (skin[:, 1].max() - skin[:, 1].min())
    fromM = lambda p: np.stack([-p[:, 0], p[:, 2], p[:, 1]], 1) * S
    h.pose({}, 0)  # rest pose: arms are not posed or exported, only the bust is kept
    return h, S, fromM


def bust(k, src):
    h, S, fromM = figure(src)
    neck_cut = h.jpos('neck01')[1] - 3.6  # MH Y (height): well below the base of the neck, into the chest
    body = dict(pos=h.P, W=h.W, fv=h.b['faceVerts'], fu=h.b['faceUVs'], uv=h.b['uvs'].reshape(-1, 2), fs=np.full(len(h.b['faceVerts']) // 4, 4))
    skinned = h.skin(body['pos'], body['W'])
    faces, fu, uv, k0 = body['fv'], body['fu'], body['uv'], 0
    out_f, out_fu = [], []
    for s in body['fs'].astype(int):
        f = faces[k0:k0 + s]
        if (h.b['regions'][f] < 10).all() and skinned[f, 1].min() > neck_cut:
            keep = [i for i in range(s) if f[i] not in f[:i]]
            if len(keep) > 2:
                out_f.append([int(f[i]) for i in keep])
                out_fu.append([int(fu[k0 + i]) for i in keep])
        k0 += s
    P = fromM(skinned)
    z0 = P[[i for f in out_f for i in f], 2].min()
    P[:, 2] -= z0  # the cut, not the soles, sits at z = 0
    eL = fromM(h.jpos('eye.L')[None])[0]
    eR = fromM(h.jpos('eye.R')[None])[0]
    eL[2] -= z0
    eR[2] -= z0
    hd = (eL + eR) / 2  # eye height/depth: a reliable anatomical reference (the 'head' bone origin is not)
    # the body faces +Y (rider.py); scalp and jaw vertex groups, by height and position relative to the eye line
    skin_mask = (h.b['regions'] < 10) & (skinned[:, 1] > neck_cut)
    top = P[skin_mask, 2].max()  # the head's own top, not the rest pose's raised hands (which are taller)
    behind = P[:, 1] < hd[1] - 0.05  # well behind the eye line: ears, temples, back and sides of the skull
    scalp = (P[:, 2] > top - 0.07) | (behind & (P[:, 2] > top - 0.19))  # a modest hairline in front, down past the ears behind it
    jaw = (P[:, 2] < hd[2] - 0.02) & (P[:, 2] > hd[2] - 0.135) & (P[:, 1] > hd[1] + 0.02) & (np.abs(P[:, 0]) < 0.11)
    # brows: painted onto the skull surface itself (flush with the brow ridge by construction), not a floating shape.
    # a narrow band just above each eye, inside the eye-to-eye width, frontal.
    brow = (
        (P[:, 2] > hd[2] + 0.012) & (P[:, 2] < hd[2] + 0.034) & (P[:, 1] > hd[1] - 0.02)
        & (np.abs(np.abs(P[:, 0]) - abs(eL[0])) < 0.020)
    )
    rnd = np.random.default_rng(1)
    stipple = 0.75 + 0.25 * rnd.random(len(P))  # uneven, so stubble doesn't read as a flat painted patch
    mottle = 0.88 + 0.24 * rnd.random(len(P))  # a little per-vertex variation, so skin doesn't read as flat plastic
    skin_tone = np.array(SKIN) * mottle[:, None]
    col = np.where(
        scalp[:, None], HAIR,
        np.where(brow[:, None], BROW, np.where(jaw[:, None], skin_tone * (0.6 + 0.3 * stipple[:, None]), skin_tone)),
    )
    used = sorted({i for f in out_f for i in f})
    col = col[used]
    V, F, U = compact([tuple(p) for p in P], out_f, [[uv[i] for i in q] for q in out_fu])
    k.add('cloth', V, F, [tuple(c) for c in col], uvs=U)
    # eyes: a white sclera sphere and a darker iris disc at each eye-bone position (+Y is out of the face)
    for e in (eL, eR):
        out = np.array([0, 1, 0.02])
        k.ell('cloth', tuple(e), (0.0115, 0.012, 0.0115), 10, 8, 2.2, col=(0.92, 0.9, 0.86))
        k.ell('cloth', tuple(e + out * 0.0095), (0.0062, 0.0062, 0.003), 10, 6, 2, col=IRIS)
    return h


if __name__ == '__main__':
    SRC, OUT = sys.argv[1], sys.argv[2]
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = Kit()
    k.nodes.pop('main')
    k.node('bust')
    bust(k, SRC)
    k.finish(OUT + '/bust.glb', ao_dist=0.35, rays=32, ground=False)
