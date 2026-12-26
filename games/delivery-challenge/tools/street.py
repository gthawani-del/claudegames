"""One 100 m block of a western-Mumbai market road, tiling end to end. +Y forward, +Z up, metres.
Usage: street.py <makehuman assets> <out dir>. Lanes 3.5 m x 4, carriageway 15 m between kerbs, footpaths 2.5 m."""
import math
import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../workshop/blender'))
import numpy as np
from blocks import *
from blocks import k

for s in (-1, 1):
    footpath(s)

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


for i, (x, y, h, sp, n) in enumerate([(8.35, 6.5, 7.6, 3.4, 62), (8.35, 34, 8.4, 3.9, 74), (8.35, 50.5, 6.6, 2.9, 50), (8.35, 68.5, 8.8, 4.2, 80), (8.35, 88, 7.4, 3.2, 58),
                                      (-8.35, 18.5, 8.2, 3.8, 72), (-8.35, 38.5, 7.4, 3.4, 62), (-8.35, 57, 8.6, 4.0, 76), (-8.35, 77, 7.6, 3.6, 66), (-8.35, 95, 7.0, 3.0, 54)]):
    tree(x, y, h, sp, i + 3, n)

lamps()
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


for x, y, rz, c in ((7.05, 9.6, -1.25, (.35, .02, .02)), (7.0, 10.5, -1.2, (.03, .03, .035)), (7.05, 44.6, -1.3, (.02, .07, .25)), (7.0, 45.6, -1.22, (.45, .45, .44)), (7.05, 59.6, -1.25, (.05, .05, .055)),
                    (-7.05, 27.2, 1.25, (.42, .30, .02)), (-7.0, 28.2, 1.3, (.03, .03, .035)), (-7.05, 66.3, 1.2, (.30, .02, .10)), (-7.05, 85.5, 1.28, (.03, .12, .10))):
    at(parked(c), x, y, rz)


at(chai, 8.9, 29.2, 1.45, WALK)
at(chai, -8.95, 48.0, -1.62, WALK)
at(cart([(.60, .26, .03), (.40, .03, .02), (.55, .45, .06), (.12, .25, .04)]), 8.6, 62.8, 1.52, 0.18)
at(cart([(.10, .28, .05), (.50, .10, .03), (.55, .32, .05)]), -8.6, 10.2, 1.60, 0.18)
at(cart([(.55, .42, .05), (.12, .22, .05)]), -8.7, 70.2, 1.55, 0.18)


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

save('street')
