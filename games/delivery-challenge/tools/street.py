"""One 100 m block of a western-Mumbai market road, tiling end to end. +Y forward, +Z up, metres.
Usage: street.py <makehuman assets> <out dir>. Lanes 3.5 m x 4, carriageway 15 m between kerbs, footpaths 2.5 m."""
import json
import sys
import math
import os
import random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from kit import Kit, decimated
import vehicles as veh

SRC, OUT = sys.argv[1], sys.argv[2]
R = random.Random(11)
KERB, WALK, FACE = 7.5, .18, 10.25
bpy.ops.wm.read_factory_settings(use_empty=True)
k = Kit()
k.node('static')
k.nodes.pop('main')


class layer:
    """Parts added inside go to their own layer: 'detail' is drawn close by only, 'wire' not at all on the CPU tier."""
    def __init__(self, name):
        self.name = name

    def __enter__(self):
        k.node(self.name)

    def __exit__(self, *a):
        k.node('static')


def cell(c, r, w=1, h=1, inset=.004):
    """Atlas cell (column, row from the top) as (u0, v0, u1, v1)."""
    return (c / 4 + inset, 1 - (r + h) / 4 + inset, (c + w) / 4 - inset, 1 - r / 4 - inset)


SIGNS = []     # every sign board, for the halos of technique 12


def sign(i):
    c, r = i % 2, i // 2
    return (c / 4 + .002, .25 - (r + 1) / 16 + .002, (c + 1) / 4 - .002, .25 - r / 16 - .002)


WIN = [cell(0, 0), cell(1, 0), cell(2, 0), cell(3, 0)]
SHUT, AC, TIN = cell(0, 2), (.7535, .3785, .9195, .4975), (.752, .252, .998, .368)
SHOPS = [cell(0, 1, 2), cell(2, 1, 2), cell(1, 2, 2)]


def face_quad(m, s, x, y0, y1, z0, z1, uv, col=(1, 1, 1), nu=1, nv=1):
    """A quad on a facade; s=+1 is the right side of the road (its front looks to -X)."""
    a, b = (y1, y0) if s > 0 else (y0, y1)
    k.quad(m, (s * x, a, z0), (s * x, b, z0), (s * x, b, z1), (s * x, a, z1), uv, col, nu=nu, nv=nv)


def wall(m, s, x, y0, y1, z0, z1, col, tile=2.4):
    n, h = max(1, round((y1 - y0) / 2.6)), max(1, round((z1 - z0) / 2.2))
    face_quad(m, s, x, y0, y1, z0, z1, (0, z0 / tile, (y1 - y0) / tile, z1 / tile), col, n, h)


def building(s, y0, y1, floors, mat_, col, trim, shops, setback=0, seed=0):
    r = random.Random(seed)
    x, w, gf, fh = FACE + setback, y1 - y0, 3.35, 3.05
    top = gf + floors * fh
    # upper wall, and pier strips at street level
    wall(mat_, s, x, y0, y1, gf, top + .9, col)
    wall('concrete', s, x + .02, y0, y1, 0, gf, (.42, .40, .37))
    for y, f in ((y0, 'y'), (y1, 'Y')):      # flanks
        a, b = (x, x + 9) if s > 0 else (-x - 9, -x)
        if f == 'y':
            k.quad(mat_, (a, y, 0), (b, y, 0), (b, y, top + .9), (a, y, top + .9), (0, 0, 9 / 2.4, (top + .9) / 2.4), tuple(q * .92 for q in col), nu=3, nv=max(2, floors))
        else:
            k.quad(mat_, (b, y, 0), (a, y, 0), (a, y, top + .9), (b, y, top + .9), (0, 0, 9 / 2.4, (top + .9) / 2.4), tuple(q * .92 for q in col))
    k.box('concrete', (s * (x + .02), (y0 + y1) / 2, top + .95), (.34, w + .1, .14), (.55, .53, .50), scale=2)
    for f in range(floors + 1):               # floor bands
        k.box('concrete', (s * (x - .03), (y0 + y1) / 2, gf + f * fh - .02), (.16, w, .20), trim, scale=2, faces='xXzZ')
    bays = max(2, round(w / 2.9))
    bw = w / bays
    style = [r.randrange(4) for _ in range(bays)]
    for f in range(floors):
        z = gf + f * fh
        for b in range(bays):
            c = y0 + (b + .5) * bw
            st = style[b]
            if st == 2 or (st == 0 and r.random() < .35):   # balcony
                d = .95
                k.box('concrete', (s * (x - d / 2), c, z + .02), (d, bw * .92, .14), (.5, .48, .45), scale=2)
                face_quad('atlas', s, x - .02, c - .98, c + .98, z + .12, z + 2.35, WIN[2])
                pc = R.choice([col, trim, (.42, .30, .18)])
                k.box(mat_, (s * (x - d + .04), c, z + .55), (.07, bw * .92, .92), pc, scale=2.4)
                for e in (-1, 1):
                    k.box(mat_, (s * (x - d / 2), c + e * bw * .46, z + .55), (d, .07, .92), pc, scale=2.4, faces='yYZ')
                if r.random() < .5:
                    face_quad('atlas', s, x - d - .005, c - bw * .42, c + bw * .42, z + 1.0, z + 2.55, WIN[0])
                    k.box('solid', (s * (x - d / 2), c, z + 2.58), (d + .1, bw * .9, .05), (.10, .16, .20), (.6, .2))
            else:
                ww = 1.62 if st != 3 else 1.2
                uv = WIN[st]
                z0, z1 = z + .85, z + 2.38
                if st == 0:                                  # projecting grille box
                    face_quad('atlas', s, x - .34, c - ww / 2, c + ww / 2, z0, z1, uv)
                    with layer('detail'):
                        k.box('solid', (s * (x - .17), c, (z0 + z1) / 2), (.33, ww, z1 - z0), (.05, .05, .055), (.7, .3), faces='yYz')
                    k.box('solid', (s * (x - .19), c, z1 + .03), (.44, ww + .12, .04), (.12, .17, .19), (.6, .3))
                else:
                    face_quad('atlas', s, x - .025, c - ww / 2, c + ww / 2, z0, z1, uv)
                    k.box('concrete', (s * (x - .26), c, z1 + .10), (.52, ww + .36, .075), (.52, .50, .47), scale=2)
                if r.random() < .38:                         # condenser under the window
                    zc = z + .42
                    face_quad('atlas', s, x - .345, c - .46, c + .46, zc - .32, zc + .32, AC)
                    with layer('detail'):
                        k.box('solid', (s * (x - .19), c, zc), (.30, .92, .64), (.52, .52, .49), (.6, 0), faces='yYZz')
    # rainwater pipes and cables
    for q in (y0 + .35, y1 - .5 - r.random()):
        with layer('detail'):
            k.tube('solid', [(s * (x - .10), q, .2), (s * (x - .10), q, top + .5)], .055, 5, col=R.choice([(.10, .10, .10), (.32, .31, .29), (.25, .10, .05)]), rm=(.6, 0), caps=False)
    # shops
    y = y0 + .25
    for i, kind in enumerate(shops):
        sw = (w - .5) / len(shops)
        c, half = y + sw / 2, sw / 2 - .14
        if kind is None:
            face_quad('atlas', s, x - .02, c - half, c + half, .22, 2.55, (SHUT[0], SHUT[1], SHUT[2], SHUT[3]))
        else:
            face_quad('atlas', s, x - .02, c - half, c + half, .22, 2.55, SHOPS[kind[0]])
        sg = kind[1] if kind else r.randrange(8)
        lx, zb, zt = .42, 2.55, 3.38
        a, b = (c + half + .1, c - half - .1) if s > 0 else (c - half - .1, c + half + .1)
        k.quad('atlas', (s * (x - .16), a, zb), (s * (x - .16), b, zb), (s * (x - lx), b, zt), (s * (x - lx), a, zt), sign(sg))
        SIGNS.append({'x': round(s * (x - .3), 2), 'y': (zb + zt) / 2, 'z': [round(-c - half, 2), round(-c + half, 2)], 'uv': sign(sg)})
        k.box('solid', (s * (x - .15), c, 2.52), (.26, 2 * half + .2, .06), (.06, .06, .06), (.7, .2))
        if kind and len(kind) > 2:                           # tarpaulin on poles
            tc, e = kind[2], x - 2.0
            n = 8
            for q in range(n):
                p, p2 = c - half + 2 * half * q / n, c - half + 2 * half * (q + 1) / n
                cc = tc if q % 2 else tuple(min(1, v * .55 + .30) for v in tc)
                A, B, C_, D = (s * (x - .2), p, 2.62), (s * (x - .2), p2, 2.62), (s * e, p2, 2.26 - .05 * math.sin(q * 2.2)), (s * e, p, 2.26 - .05 * math.sin((q - 1) * 2.2))
                k.quad('cloth2', A, B, C_, D, col=cc, rm=(.8, 0))
                k.quad('cloth2', D, C_, B, A, col=cc, rm=(.8, 0))
            for p in (c - half + .06, c + half - .06):
                k.tube('solid', [(s * e, p, WALK), (s * e, p, 2.24)], .022, 5, col=(.24, .22, .20), rm=(.5, .5), caps=False)
        y += sw
    # roofline: tanks, parapet clutter
    for q in range(r.randint(1, 3)):
        c = (s * (x + 1.2 + r.random() * 2), y0 + 1.5 + r.random() * (w - 3), top + .9)
        k.lathe('solid', c, [(.62, 0), (.66, .3), (.62, .6), (.66, .9), (.60, 1.15), (.30, 1.32), (.28, 1.42), (.01, 1.44)][::-1], 10, 'z', col=(.02, .02, .022), rm=(.5, 0))
    k.box(mat_, (s * (x + 2.6), y0 + w * .6, top + 1.7), (2.6, 2.8, 2.5), col, scale=2.4, faces='xXyYZ')


# ---- ground strips (the carriageway itself is drawn by the road shader on one quad)
for s in (-1, 1):
    for j in range(20):
        y = j * 5
        a, b, e = KERB + .15, FACE + .02, 1.2
        P = [(s * a, y, WALK), (s * b, y, WALK), (s * b, y + 5, WALK), (s * a, y + 5, WALK)]
        uv = (0, y / e, (b - a) / e, (y + 5) / e)
        if s < 0:
            P = [P[1], P[0], P[3], P[2]]
        k.quad('paver', *P, uv, nu=2, nv=2)
    for j in range(50):
        y = j * 2
        c = (.62, .36, .02) if j % 2 else (.035, .035, .035)
        k.quad('concrete', *([(s * KERB, y + 2, 0), (s * KERB, y, 0), (s * (KERB + .03), y, WALK), (s * (KERB + .03), y + 2, WALK)][::s]), uv=(0, 0, 1, .1), col=c)
        k.quad('concrete', *([(s * (KERB + .03), y, WALK), (s * (KERB + .15), y, WALK), (s * (KERB + .15), y + 2, WALK), (s * (KERB + .03), y + 2, WALK)][::s]), uv=(0, 0, .1, 1), col=c)

BLUE, GRN, ORG = (.03, .14, .38), (.03, .22, .10), (.55, .16, .02)
CREAM, PINK, TEAL, OCHRE, GREYW, MINT, LILAC = (.86, .72, .48), (.80, .46, .38), (.30, .52, .52), (.80, .50, .20), (.72, .70, .66), (.55, .72, .56), (.60, .52, .66)
T1, T2, T3 = (.62, .60, .56), (.42, .16, .10), (.20, .30, .34)
building(1, 0, 12.4, 3, 'plaster', CREAM, T2, [(0, 0, BLUE), (2, 2)], seed=1)
building(1, 12.4, 24.0, 4, 'plaster', TEAL, T1, [(1, 1), None, (2, 6)], seed=2)
building(1, 27.6, 41.0, 2, 'brick', (.95, .92, .9), T1, [(0, 3, ORG), (1, 5), (2, 4)], .3, seed=3)
building(1, 41.0, 55.0, 4, 'plaster', PINK, T1, [(2, 2, GRN), None, (0, 7)], seed=4)
building(1, 55.0, 66.0, 3, 'concrete', (.80, .78, .74), T3, [(1, 1, BLUE), (0, 0)], seed=5)
building(1, 71.0, 83.5, 3, 'plaster', OCHRE, T2, [(0, 5), (2, 4, ORG)], seed=6)
building(1, 83.5, 100, 5, 'plaster', GREYW, T3, [(2, 6), (1, 1, GRN), None, (0, 0)], seed=7)
building(-1, 0, 13.6, 4, 'plaster', OCHRE, T1, [(2, 7), (0, 3, GRN), None], seed=11)
building(-1, 13.6, 23.5, 2, 'brick', (.85, .8, .78), T1, [(1, 1, BLUE), (0, 5)], .2, seed=12)
building(-1, 23.5, 36.0, 3, 'plaster', MINT, T2, [(0, 0, ORG), (2, 2), None], seed=13)
building(-1, 40.5, 52.5, 5, 'concrete', (.86, .84, .80), T1, [(1, 6), (2, 2, BLUE)], seed=14)
building(-1, 52.5, 64.0, 3, 'plaster', CREAM, T3, [(0, 4), None, (0, 3, GRN)], seed=15)
building(-1, 64.0, 75.5, 4, 'plaster', LILAC, T1, [(2, 7, BLUE), (1, 1)], seed=16)
building(-1, 79.0, 90.0, 2, 'plaster', PINK, T2, [(0, 0, ORG), (2, 6)], .2, seed=17)
building(-1, 90.0, 100, 4, 'brick', (.95, .9, .85), T1, [(1, 5), (0, 4, BLUE)], seed=18)
# side lanes closed by compound walls
for s, a, b in ((1, 24.0, 27.6), (1, 66.0, 71.0), (-1, 36.0, 40.5), (-1, 75.5, 79.0)):
    wall('brick', s, FACE + 5, a, b, 0, 2.4, (.8, .78, .75))
    c = (a + b) / 2
    P = [(s * FACE, a, .02), (s * (FACE + 5), a, .02), (s * (FACE + 5), b, .02), (s * FACE, b, .02)]
    k.quad('concrete', *(P if s > 0 else [P[1], P[0], P[3], P[2]]), uv=(0, 0, 2.5, 2), col=(.35, .33, .30))


# ---- trees: rain trees over the footpath, each leaf card is a baked twig
def tree(x, y, h, spread, seed, n):
    r = np.random.default_rng(seed)
    s = -1 if x > 0 else 1
    base = np.array([x, y, WALK - .05])
    p = [base, base + (s * .05, .05, h * .30), base + (s * .22, -.05, h * .52)]
    bark = (.15, .115, .085)
    k.tube('solid', p, [.24, .17, .15], 8, col=bark, rm=(.95, 0), caps=False)
    tips = []
    for b in range(6):
        a = b * 1.047 + r.normal(0, .2)
        d = np.array([math.cos(a) + s * .35, math.sin(a), 0])
        q1 = p[2] + d * spread * .35 + (0, 0, h * .22)
        q2 = p[2] + d * spread * .78 + (0, 0, h * .36 + r.normal(0, .15))
        k.tube('solid', [p[2] - (0, 0, .15), q1, q2], [.10, .065, .03], 5, col=bark, rm=(.95, 0), caps=False)
        tips += [q1, q2, (q1 + q2) / 2 + (0, 0, .4), p[2] + d * spread * .15 + (0, 0, h * .42)]
    c0 = p[2] + np.array([s * spread * .2, 0, h * .25])
    for i in range(n):
        t = tips[r.integers(len(tips))]
        o = t + np.clip(r.normal(0, 1, 3), -1.1, 1.1) * np.array([.62, .62, .30]) * spread * .30
        nrm = (o - c0) / np.array([spread, spread, h * .4]) + r.normal(0, .35, 3) + (0, 0, .45)
        nrm /= np.linalg.norm(nrm)
        u = np.cross(nrm, r.normal(0, 1, 3))
        u /= np.linalg.norm(u)
        v = np.cross(nrm, u)
        z = r.uniform(.62, 1.02)
        a, b, c, d = o - u * z - v * z, o + u * z - v * z, o + u * z + v * z, o - u * z + v * z
        g = r.uniform(.75, 1.2)
        yel = r.random()
        k.quad('leaf', a, b, c, d, (0, 0, 1, 1), (g * (.95 + .35 * yel), g, g * (.95 - .25 * yel)))
    for w in range(4):                                     # painted band and planter
        k.box('concrete', (x + (.45 if w == 0 else -.45 if w == 1 else 0), y + (.45 if w == 2 else -.45 if w == 3 else 0), WALK + .08), (.1 if w < 2 else 1.0, 1.0 if w < 2 else .1, .18), (.5, .47, .42), scale=1)
    k.tube('solid', [tuple(base + (0, 0, .15)), tuple(base + (s * .04, .04, 1.15))], [.252, .222], 8, col=(.50, .20, .12), rm=(.9, 0), caps=False)


for i, (x, y, h, sp, n) in enumerate([(8.35, 6.5, 7.6, 3.4, 62), (8.35, 34, 8.4, 3.9, 74), (8.35, 50.5, 6.6, 2.9, 50), (8.35, 68.5, 8.8, 4.2, 80), (8.35, 88, 7.4, 3.2, 58),
                                      (-8.35, 18.5, 8.2, 3.8, 72), (-8.35, 38.5, 7.4, 3.4, 62), (-8.35, 57, 8.6, 4.0, 76), (-8.35, 77, 7.6, 3.6, 66), (-8.35, 95, 7.0, 3.0, 54)]):
    tree(x, y, h, sp, i + 3, n)

# ---- lamps: the shader lights the road from exactly these positions (x = +-5.9, z 8.2, every 25 m, alternating)
for i in range(4):
    s, y = (1, -1)[i % 2], 12.5 + 25 * i
    k.tube('solid', [(s * 7.85, y, 0), (s * 7.85, y, 1.2), (s * 7.85, y, 7.4), (s * 7.6, y, 8.05), (s * 6.7, y, 8.32), (s * 6.2, y, 8.34)], [.10, .085, .06, .05, .04, .035], 7, col=(.27, .28, .28), rm=(.5, .6))
    k.box('solid', (s * 5.95, y, 8.33), (.72, .24, .09), (.22, .23, .23), (.5, .5))
    k.quad('lamp', (s * 5.95 - .3, y + .1, 8.275), (s * 5.95 + .3, y + .1, 8.275), (s * 5.95 + .3, y - .1, 8.275), (s * 5.95 - .3, y - .1, 8.275), col=(1, .72, .40))
    k.box('solid', (s * 7.85, y - .02, 1.5), (.26, .22, .5), (.30, .31, .30), (.7, .2))
# overhead cables sag between poles across and along the road
for s, z, sg in ((1, 7.2, .5), (1, 6.85, .7), (-1, 7.25, .55), (-1, 6.7, .8)):
    for a in (0, 50):
        o = 12.5 if s > 0 else 37.5
        pts = [(s * 7.85, a + o - 25 + 50 * t, z - sg * 4 * t * (1 - t)) for t in np.linspace(0, 1, 9)]
        for p, q in zip(pts, pts[1:]):                      # wrap into 0..100
            m = (p[1] + q[1]) / 2 % 100 - (p[1] + q[1]) / 2
            with layer('wire'):
                k.tube('solid', [(p[0], p[1] + m, p[2]), (q[0], q[1] + m, q[2])], .016, 3, col=(.012, .012, .013), rm=(.8, 0), caps=False)
for y, z in ((30, 9.3), (62, 8.9), (92, 10.0)):
    pts = [(-FACE + 2 * FACE * t, y + 5 * t, z - 1.1 * 4 * t * (1 - t)) for t in np.linspace(0, 1, 11)]
    with layer('wire'):
        k.tube('solid', pts, .014, 3, col=(.012, .012, .013), rm=(.8, 0), caps=False)


# ---- street life
k.node('props')


def at(fn, x, y, rz, z=0):
    """Run a builder at the origin, then move what it added."""
    before = {m: len(p.v) for m, p in k.cur['parts'].items()}
    fn()
    if '-v' in sys.argv:
        print(getattr(fn, '__qualname__', fn), {m: sum(len(f) - 2 for f in p.f if f[0] >= before.get(m, 0)) for m, p in k.cur['parts'].items()})
    c, s = math.cos(rz), math.sin(rz)
    for m, p in k.cur['parts'].items():
        for i in range(before.get(m, 0), len(p.v)):
            a, b, d = p.v[i]
            p.v[i] = (a * c - b * s + x, a * s + b * c + y, d + z)


def parked(col):
    def f():
        t = Kit()
        veh.scooter(t, lod=0, steer=False)
        for m, p in t.nodes['main']['parts'].items():
            mm = {'paintB': 'paint', 'rim': 'solid', 'glass': 'solid', 'emit': 'solid'}.get(m, m)
            cc = [col] * len(p.v) if m == 'paintB' else [(.18, .02, .015)] * len(p.v) if m == 'emit' else p.c
            k.add(mm, p.v, p.f, cc, uvs=p.uv)
    return f


for x, y, rz, c in ((7.05, 9.6, -1.25, (.35, .02, .02)), (7.0, 10.5, -1.2, (.03, .03, .035)), (7.05, 44.6, -1.3, (.02, .07, .25)), (7.0, 45.6, -1.22, (.45, .45, .44)), (7.05, 59.6, -1.25, (.05, .05, .055)),
                    (-7.05, 27.2, 1.25, (.42, .30, .02)), (-7.0, 28.2, 1.3, (.03, .03, .035)), (-7.05, 66.3, 1.2, (.30, .02, .10)), (-7.05, 85.5, 1.28, (.03, .12, .10))):
    at(parked(c), x, y, rz)


def chai():
    """Tea stall: tin counter, stove, kettle, glasses, umbrella."""
    k.quad('atlas', (-.75, -.36, .1), (.75, -.36, .1), (.75, -.36, .92), (-.75, -.36, .92), TIN, (1.2, 1.0, .85))
    k.quad('atlas', (.75, .36, .1), (-.75, .36, .1), (-.75, .36, .92), (.75, .36, .92), TIN, (1.2, 1.0, .85))
    k.box('solid', (0, 0, .5), (1.5, .72, .84), (.16, .20, .22), (.5, .5), faces='xX')
    k.box('solid', (0, 0, .94), (1.62, .84, .05), (.42, .42, .42), (.3, .8))
    k.lathe('solid', (-.35, 0, .97), [(.17, 0), (.17, .10), (.15, .12)][::-1], 12, 'z', col=(.05, .05, .05), rm=(.6, .5))
    k.quad('emit', (-.47, -.12, 1.092), (-.23, -.12, 1.092), (-.23, .12, 1.092), (-.47, .12, 1.092), col=(.15, .22, 1.0))
    k.lathe('solid', (-.35, 0, 1.10), [(.14, 0), (.19, .07), (.18, .16), (.09, .24), (.02, .27)][::-1], 14, 'z', col=(.45, .44, .42), rm=(.25, .9))
    for i in range(9):
        k.lathe('solid', (.02 + (i % 3) * .10, -.2 + (i // 3) * .11, .965), [(.028, 0), (.035, .10)][::-1], 7, 'z', col=(.32, .13, .04), rm=(.1, 0))
    for i in range(4):
        k.lathe('solid', (.42 + (i % 2) * .16, -.12 + (i // 2) * .2, .965), [(.07, 0), (.07, .22), (.05, .25), (.01, .26)][::-1], 9, 'z', col=[(.5, .3, .1), (.45, .06, .03), (.6, .55, .3), (.1, .3, .1)][i], rm=(.25, 0))
    k.tube('solid', [(.55, .30, 0), (.55, .30, 2.45)], .02, 6, col=(.3, .3, .3), rm=(.4, .7), caps=False)
    n = 12
    for i in range(n):
        a, b = i * 2 * math.pi / n, (i + 1) * 2 * math.pi / n
        q = lambda t, r_, z: (.55 + r_ * math.cos(t), .3 + r_ * math.sin(t), z)
        c = (.55, .07, .03) if i % 2 else (.62, .50, .12)
        T = [q(a, .02, 2.55), q(a, .75, 2.38), q(b, .75, 2.38), q(b, .02, 2.55)]
        B = [q(a, .75, 2.38), q(a, 1.3, 2.06), q(b, 1.3, 2.06), q(b, .75, 2.38)]
        for f in (T, B):
            k.quad('cloth2', *f, col=c, rm=(.8, 0))
            k.quad('cloth2', *f[::-1], col=c, rm=(.8, 0))


def cart(goods):
    def f():
        k.box('solid', (0, 0, .82), (1.9, 1.0, .07), (.16, .09, .045), (.8, 0))
        for q in (-1, 1):
            k.box('solid', (0, q * .5, .91), (1.9, .04, .14), (.03, .15, .30), (.6, 0))
            k.box('solid', (q * .95, 0, .91), (.04, 1.0, .14), (.03, .15, .30), (.6, 0))
            for p in (-1, 1):
                k.box('solid', (q * .75, p * .4, .42), (.07, .07, .8), (.14, .08, .04), (.8, 0), faces='xXyY')
                k.lathe('solid', (q * .62, p * .55, .30), [(.24, -.015), (.29, -.02), (.29, .02), (.24, .015)], 14, 'y', col=(.03, .03, .03), rm=(.8, 0))
                for a in range(3):
                    t = a * math.pi / 3
                    k.tube('solid', [(q * .62 - .25 * math.cos(t), p * .55, .3 - .25 * math.sin(t)), (q * .62 + .25 * math.cos(t), p * .55, .3 + .25 * math.sin(t))], .008, 3, col=(.4, .4, .4), rm=(.3, .8), caps=False)
        g = random.Random(5)
        for gx in range(8):
            for gy in range(4):
                c = goods[gx // 2 % len(goods)]
                c = tuple(v * g.uniform(.75, 1.2) for v in c)
                k.ell('solid', (-.80 + gx * .225, -.36 + gy * .235, .94 + .05 * g.random()), (.13, .13, .11), 5, 3, 2, col=c, rm=(.45, 0))
                if (gx + gy) % 2 == 0:
                    k.ell('solid', (-.70 + gx * .20, -.26 + gy * .18, 1.05), (.115, .115, .10), 5, 3, 2, col=c, rm=(.45, 0))
    return f


at(chai, 8.9, 29.2, 1.45, WALK)
at(chai, -8.95, 48.0, -1.62, WALK)
at(cart([(.60, .26, .03), (.40, .03, .02), (.55, .45, .06), (.12, .25, .04)]), 8.6, 62.8, 1.52, 0.18)
at(cart([(.10, .28, .05), (.50, .10, .03), (.55, .32, .05)]), -8.6, 10.2, 1.60, 0.18)
at(cart([(.55, .42, .05), (.12, .22, .05)]), -8.7, 70.2, 1.55, 0.18)


# ---- people standing about (decimated from the same CC0 body as the rider)
def person(x, y, rz, shirt, trouser, seed, ratio=.05):
    import rider
    r = np.random.default_rng(seed)
    o = rider.standing(SRC, r)

    def f():
        for n, (p, F, fu, uv) in o.items():
            U = [veh.sheet(n, [uv[i] for i in q]) for q in fu]
            V, F2, U2 = decimated(p, F, U, ratio * {'body': .5, 'shoes': .5, 'suit': 1}[n])
            z = np.array(V)[:, 2]
            if n == 'suit':
                lim = veh.SHEET['suit'][1] + veh.SHEET['suit'][2] * .565
                for top in (True, False):
                    ix = [i for i, u in enumerate(U2) if (np.mean([q[1] for q in u]) > lim) == top]
                    from kit import compact
                    v2, f2, u2 = compact(V, [F2[i] for i in ix], [U2[i] for i in ix])
                    k.add('cloth', v2, f2, shirt if top else trouser, uvs=u2)
            else:
                hair = (z > z.max() - .085) if n == 'body' else z < -9
                back = np.array(V)[:, 1] < np.array(V)[z > z.max() - .2][:, 1].mean() - .01 if n == 'body' else z < -9
                hair = hair | (back & (z > z.max() - .19))
                k.add('cloth', V, F2, [(.02, .016, .014) if h else (.46, .30, .21) if n == 'body' else (.6, .6, .6) for h in hair], uvs=U2)
    at(f, x, y, rz, WALK)


for i, (x, y, rz, s, t) in enumerate([(8.15, 28.6, -.9, (.75, .75, .72), (.35, .38, .42)), (8.2, 30.2, -2.0, (.10, .22, .42), (.55, .55, .6)), (9.7, 29.4, 1.6, (.55, .28, .10), (.4, .4, .42)),
                                      (-8.2, 47.2, .8, (.45, .10, .08), (.5, .52, .58)), (-8.1, 48.9, 2.2, (.62, .62, .52), (.25, .25, .28)), (-9.75, 48.2, -1.6, (.20, .35, .25), (.4, .4, .4)),
                                      (9.6, 62.9, 1.6, (.70, .60, .35), (.30, .30, .33)), (-9.6, 10.4, -1.5, (.35, .20, .40), (.5, .5, .55)), (8.8, 15.5, 3.0, (.68, .30, .28), (.42, .45, .5)), (-9.0, 32.0, .1, (.2, .28, .5), (.5, .5, .5)), (9.1, 79.0, .2, (.6, .62, .66), (.3, .33, .4)), (-9.2, 87.0, 3.1, (.65, .45, .12), (.45, .47, .52))]):
    person(x, y, rz, s, t, i)

# ---- bits: name board, manholes, bollards, bins, crates, bus stop
k.quad('cloth', (8.0 - .75, 3.0, 2.0), (8.0 + .75, 3.0, 2.0), (8.0 + .75, 3.0, 2.42), (8.0 - .75, 3.0, 2.42), veh.plate(0, 248, 512, 376))
for q in (-.7, .7):
    k.tube('solid', [(8.0 + q, 3.03, WALK), (8.0 + q, 3.03, 2.45)], .025, 5, col=(.4, .4, .4), rm=(.5, .5))
for x, y in ((1.9, 24), (-4.9, 51), (3.7, 77)):
    k.quad('atlas', (x - .42, y - .42, .006), (x + .42, y - .42, .006), (x + .42, y + .42, .006), (x - .42, y + .42, .006), (.5025, .1275, .6225, .2475))
for x, y in ((7.2, 19), (-7.2, 62), (7.2, 81), (-7.2, 5)):
    k.quad('atlas', (x - .24, y - .4, .006), (x + .24, y - .4, .006), (x + .24, y + .4, .006), (x - .24, y + .4, .006), (.6275, .1275, .7485, .2485))
for s, a in ((1, 52), (-1, 20)):
    for q in range(5):
        k.lathe('solid', (s * 7.9, a + q * 1.5, WALK), [(.07, 0), (.07, .72), (.05, .78), (.01, .8)][::-1], 8, 'z', col=(.55, .30, .02) if q % 2 else (.03, .03, .03), rm=(.6, 0))
for x, y in ((9.7, 21.5), (-9.7, 35), (9.75, 72), (-9.75, 63)):
    for q in range(5):
        c = [(.40, .05, .03), (.03, .12, .32), (.50, .33, .04), (.05, .22, .09)][q % 4]
        k.box('solid', (x + (q % 2) * .1, y + (q // 2) * .48, WALK + .16 + .3 * (q % 2)), (.36, .44, .28), c, (.55, 0), rz=.1 * q)
for x, y in ((8.05, 41.8), (-8.05, 74.2)):
    k.lathe('solid', (x, y, WALK), [(.20, .05), (.26, .75), (.27, .80), (.02, .84)][::-1], 12, 'z', col=(.02, .16, .07), rm=(.5, 0))

# Split into four 25 m sections, culled and simplified separately. Faces that no camera on the road can see are dropped.
def unseen(p, f):
    q = np.array([p.v[j] for j in f])
    n = np.cross(q[1] - q[0], q[2] - q[0])
    L = np.linalg.norm(n)
    if L < 1e-9:
        return True
    n /= L
    if abs(n[1]) > .15:
        return False
    c = q.mean(0)
    return all(n[0] * (x - c[0]) + n[2] * (z - c[2]) <= 0 for x in (-7, 7) for z in (.15, 3.2))


def split(kit):
    out = Kit()
    out.nodes.clear()
    dropped = 0
    for name, nd in kit.nodes.items():
        for m, p in nd['parts'].items():
            sel = {}
            for i, f in enumerate(p.f):
                if m != 'leaf' and unseen(p, f):
                    dropped += len(f) - 2
                    continue
                y = sum(p.v[j][1] for j in f) / len(f)
                sel.setdefault(min(3, max(0, int(y // 25))), []).append(i)
            for h, ix in sel.items():
                used = sorted({j for i in ix for j in p.f[i]})
                mp = {o: q for q, o in enumerate(used)}
                out.node(f'{name}{h}')
                out.add(m, [p.v[j] for j in used], [[mp[j] for j in p.f[i]] for i in ix], [p.c[j] for j in used], uvs=[p.uv[i] for i in ix])
    print('hidden triangles dropped', dropped)
    for h in range(4):
        out.low(f'propsL{h}', [f'props{h}'], .3)
    return out


if '-n' not in sys.argv:
    json.dump(SIGNS, open(OUT + '/signs.json', 'w'))
    split(k).finish(OUT + '/street.glb', ao_dist=3.2, rays=24)
