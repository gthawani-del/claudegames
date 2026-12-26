"""The other 100 m blocks of the city, and what stands in the galis. +Y forward, +Z up, metres.
Usage: areas.py <makehuman assets> <out dir> metro|sea|link|chawl|bazaar|gali
metro: road under the viaduct. sea: Carter Road / Marine Drive, sea on the right. link: cable-stayed bridge.
chawl, bazaar: lanes 5.4 m wide. gali: obstacles and the portal hung with saris."""
import math
import random
import sys
import numpy as np
import blocks
from blocks import *
from blocks import k

WHAT = sys.argv[3]
G = random.Random(sum(map(ord, WHAT)))
SARI = [(.62, .04, .10), (.70, .32, .02), (.05, .24, .42), (.50, .03, .32), (.04, .36, .18), (.72, .55, .06), (.28, .06, .40), (.62, .60, .54)]
STEEL = (.30, .31, .32)


def two(m, a, b, c, d, col, rm=(.8, 0)):
    """A thin sheet, seen from both sides."""
    k.quad(m, a, b, c, d, col=col, rm=rm)
    k.quad(m, d, c, b, a, col=col, rm=rm)


def water(x0, x1, z):
    for j in range(4):
        k.quad('sea', (x0, j * 25, z), (x1, j * 25, z), (x1, j * 25 + 25, z), (x0, j * 25 + 25, z), nu=3)


def palm(x, y, h, seed):
    r = np.random.default_rng(seed)
    lean = r.normal(0, .35, 2)
    p = [np.array([x + lean[0] * t * t, y + lean[1] * t * t, WALK + h * t]) for t in (0, .35, .7, 1)]
    k.tube('solid', p, [.17, .13, .11, .10], 7, col=(.26, .21, .16), rm=(.95, 0), caps=False)
    for i in range(11):
        a = i * 2 * math.pi / 11 + r.normal(0, .12)
        up, L = r.uniform(.2, .95), r.uniform(2.0, 2.7)
        d, n = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
        rib = [p[-1] + d * L * t + np.array([0, 0, up * t * 1.5 - 2.3 * t * t]) for t in np.linspace(0, 1, 6)]
        w = [.10, .34, .42, .38, .26, .04]
        g = r.uniform(.7, 1.15)
        for q in range(5):
            for e in (-1, 1):
                A, B = rib[q], rib[q + 1]
                C, D = B + e * n * w[q + 1] - (0, 0, w[q + 1] * .55), A + e * n * w[q] - (0, 0, w[q] * .55)
                two('cloth2', A, B, C, D, (.10 * g, .21 * g, .045 * g))
    for i in range(4):
        k.ell('solid', p[-1] + (.16 * math.cos(i * 1.6), .16 * math.sin(i * 1.6), -.12), (.10, .10, .12), 6, 4, 2, col=(.16, .20, .05))


def cloths(y, x0, x1, z, seed, long=1.1):
    """A washing line across the lane."""
    r = random.Random(seed)
    k.tube('solid', [(x0, y, z + .1), ((x0 + x1) / 2, y, z - .12), (x1, y, z + .1)], .012, 3, col=(.03, .03, .03), caps=False)
    x = x0 + .3
    while x < x1 - .6:
        w, h = r.uniform(.45, .95), r.uniform(.6, 1) * long
        c, dy = r.choice(SARI), r.uniform(-.12, .12)
        t = z - .08
        two('cloth2', (x, y + dy, t - h), (x + w, y - dy, t - h * r.uniform(.9, 1)), (x + w, y, t), (x, y, t), c)
        x += w + r.uniform(.06, .3)


def bulb(s, y):
    """Lane lamps, where the shader has them: x = +-1.9, z 4.7, every 25 m, alternating."""
    k.tube('solid', [(s * 3.05, y, 4.75), (s * 2.3, y, 4.95), (s * 1.9, y, 4.85)], .02, 5, col=(.05, .05, .05), caps=False)
    k.lathe('solid', (s * 1.9, y, 4.68), [(.24, 0), (.10, .12), (.04, .18)][::-1], 10, 'z', col=(.04, .16, .12), rm=(.4, .2))
    k.ell('lamp', (s * 1.9, y, 4.66), (.075, .075, .09), 7, 5, 2, col=(1, .72, .40))


def lane(kind):
    """Both facades of a gali, 3.05 m from its middle, with a raised step in front."""
    near = 3.05 - FACE
    cols = [CREAM, TEAL, PINK, OCHRE, MINT, LILAC, (.45, .60, .72), (.80, .34, .22)]
    for s in (-1, 1):
        y, n = 0, 0
        while y < 99.9:
            w = min(100 - y, G.choice([9.5, 11, 12.5, 14]))
            if 100 - y - w < 6:
                w = 100 - y
            m = max(2, round(w / (3.1 if kind == 'chawl' else 2.9)))
            if kind == 'chawl':
                shops = ['door'] * m
                if G.random() < .45:
                    shops[G.randrange(m)] = (G.randrange(3), G.choice([0, 3, 6]))
            else:
                shops = [(G.randrange(3), G.randrange(8)) if G.random() < .88 else None for _ in range(m)]
            building(s, y, y + w, G.choice([2, 3, 3]), 'brick' if G.random() < .2 else 'plaster', G.choice(cols), G.choice([T1, T2, T3]), shops, near, seed=int(s * 50 + n + (400 if kind == 'chawl' else 700)))
            y += w
            n += 1
        k.box('concrete', (s * 2.88, 50, .08), (.36, 100, .16), (.40, .37, .33), scale=2, faces='xXZ')
    for i in range(4):
        bulb((1, -1)[i % 2], 12.5 + 25 * i)
        blocks.SIGNS.append({'x': (1, -1)[i % 2] * 1.9, 'y': 4.66, 'z': [round(-12.5 - 25 * i, 2)] * 2, 'c': [1, .62, .30]})


if WHAT == 'metro':
    for s in (-1, 1):
        footpath(s)
    GLASSY = (.42, .50, .56)
    building(1, 0, 15, 5, 'concrete', GREYW, T3, [(1, 1), (2, 6)], seed=31)
    building(1, 15, 27, 3, 'plaster', CREAM, T1, [(0, 5, ORG), None], seed=32)
    building(1, 27, 45, 6, 'concrete', GLASSY, T1, [(2, 2), (1, 1), (0, 0)], .2, seed=33)
    building(1, 45, 57, 4, 'plaster', OCHRE, T2, [(0, 4, BLUE), (2, 7)], seed=34)
    building(1, 57, 76, 6, 'plaster', GREYW, T3, [None, (1, 1), (2, 2)], seed=35)
    building(1, 76, 88, 3, 'brick', (.9, .88, .85), T1, [(0, 3, GRN), (0, 5)], .2, seed=36)
    building(1, 88, 100, 5, 'concrete', (.80, .70, .56), T1, [(2, 6), (1, 1)], seed=37)
    building(-1, 0, 13, 4, 'plaster', MINT, T1, [None, (0, 0)], seed=41)
    building(-1, 13, 31, 6, 'concrete', (.72, .74, .74), T3, [(2, 2), (0, 5), (1, 1)], seed=42)
    building(-1, 31, 43, 3, 'plaster', PINK, T2, [(0, 3, ORG), (2, 6)], seed=43)
    building(-1, 43, 61, 5, 'plaster', CREAM, T1, [(1, 1), None, (0, 4)], .2, seed=44)
    building(-1, 61, 73, 4, 'brick', (.9, .86, .82), T1, [(2, 7), (0, 0, BLUE)], seed=45)
    building(-1, 73, 100, 6, 'concrete', GLASSY, T1, [(1, 1), (2, 2), (0, 5), None], seed=46)
    lamps()
    CON = (.60, .59, .56)
    for y in (5, 30, 55, 80):                                 # piers: js/race.js knows these positions
        k.box('concrete', (0, y, 3.9), (1.1, 1.9, 7.8), CON, scale=2.4, faces='xXyY')
        k.box('concrete', (0, y, .14), (1.7, 3.4, .28), (.55, .53, .50), scale=2, faces='xXyYZ')
        for q in range(6):
            k.box('solid', (0, y, .45 + q * .24), (1.13, 1.93, .24), (.70, .42, .02) if q % 2 else (.03, .03, .035), (.6, 0), faces='xXyY')
        rows = [[(-w, y - 1.05, z), (w, y - 1.05, z), (w, y + 1.05, z), (-w, y + 1.05, z)] for w, z in ((.55, 7.4), (1.1, 8.1), (3.1, 8.8), (3.2, 9.2))]
        for a, b in zip(rows, rows[1:]):
            for i in range(4):
                j = (i + 1) % 4
                k.quad('concrete', a[i], a[j], b[j], b[i], (0, 0, 1.6, .5), CON)
    for j in range(20):                                       # box girder
        y = j * 5
        for x0, z0, x1, z1 in ((-2.1, 9.2, 2.1, 9.2), (2.1, 9.2, 2.7, 10.4), (2.7, 10.4, 4.3, 10.7), (4.3, 10.7, 4.3, 12.0), (-2.7, 10.4, -2.1, 9.2), (-4.3, 10.7, -2.7, 10.4), (-4.3, 12.0, -4.3, 10.7)):
            k.quad('concrete', (x0, y + 5, z0), (x1, y + 5, z1), (x1, y, z1), (x0, y, z0), (0, y / 2.4, math.hypot(x1 - x0, z1 - z0) / 2.4, y / 2.4 + 2.08), CON)
        for s in (-1, 1):
            k.box('solid', (s * 4.33, y + 2.5, 11.5), (.03, 5, .34), (.03, .16, .50), (.5, 0), faces='xX')
    k.node('props')
    for x, y, rz, c in ((7.05, 20.6, -1.25, (.05, .05, .055)), (7.0, 21.6, -1.2, (.35, .02, .02)), (7.05, 62, -1.3, (.02, .10, .22)), (-7.05, 34, 1.25, (.45, .45, .44)), (-7.0, 35, 1.3, (.30, .16, .02)), (-7.05, 83, 1.2, (.03, .03, .035))):
        at(parked(c), x, y, rz)
    at(cart([(.55, .42, .05), (.40, .03, .02), (.12, .25, .04)]), 8.6, 51, 1.52, WALK)
    at(chai, -8.95, 48.0, -1.62, WALK)
    for i, (x, y, rz, s, t) in enumerate([(-8.2, 47.2, .8, (.62, .62, .52), (.25, .25, .28)), (-8.1, 48.9, 2.2, (.10, .22, .42), (.5, .5, .55)), (8.4, 30, 3, (.55, .28, .10), (.3, .3, .33)), (8.7, 71, .2, (.7, .7, .68), (.2, .22, .3)), (-8.8, 66, 3.1, (.35, .2, .4), (.4, .4, .42))]):
        person(x, y, rz, s, t, i + 20)

elif WHAT == 'sea':
    footpath(-1)
    footpath(1, 12.6)
    building(-1, 0, 14, 5, 'plaster', CREAM, T1, [None, (0, 5)], .3, seed=51)
    building(-1, 14, 25, 2, 'plaster', PINK, T2, ['door', 'door', (0, 3, ORG)], .2, seed=52)
    building(-1, 27, 43, 6, 'concrete', (.82, .78, .70), T3, [(2, 2), None, (1, 1)], .3, seed=53)
    building(-1, 43, 54, 3, 'plaster', (.74, .80, .82), T1, [(0, 5, BLUE), 'door'], .2, seed=54)
    building(-1, 54, 70, 5, 'plaster', OCHRE, T1, [None, (0, 3), None], .3, seed=55)
    building(-1, 73, 84, 2, 'plaster', MINT, T2, ['door', 'door', 'door'], .2, seed=56)
    building(-1, 84, 100, 6, 'concrete', GREYW, T3, [(2, 6), None, (0, 0)], .3, seed=57)
    for a, b in ((25, 27), (70, 73)):
        wall('brick', -1, FACE + 4, a, b, 0, 2.4, (.8, .78, .75))
    for i, (x, y, h, sp, n) in enumerate([(-8.35, 21, 7.6, 3.4, 58), (-8.35, 62, 8.2, 3.8, 64)]):
        tree(x, y, h, sp, i + 30, n)
    lamps()
    for j in range(25):                                       # sea wall, coping and rocks
        y = j * 4
        k.box('concrete', (12.75, y + 2, .52), (.35, 4, .72), (.60, .56, .50), scale=2, faces='xXZ')
        k.box('concrete', (12.75, y + 2, .92), (.52, 4, .10), (.68, .64, .58), scale=2, faces='xXZ')
    for i in range(54):
        c = G.uniform(.07, .15)
        k.ell('concrete', (13.9 + G.random() * 1.6, G.uniform(0, 100), G.uniform(-.7, .1)), (G.uniform(.5, .9), G.uniform(.5, .9), G.uniform(.4, .7)), 6, 4, 2.6, col=(c * 1.1, c, c * .9))
    water(13, 190, -.75)
    for i, y in enumerate((4, 16, 29, 41, 54, 66, 79, 91)):
        palm(9.9, y, 6.2 + G.random() * 1.6, i + 1)
    k.node('props')
    for y in (10, 35, 60, 85):                                # benches towards the sea
        k.box('concrete', (11.4, y, WALK + .44), (.5, 1.8, .09), (.62, .58, .52), scale=1)
        for q in (-.7, .7):
            k.box('concrete', (11.4, y + q, WALK + .2), (.4, .16, .4), (.5, .47, .42), scale=1, faces='xXyY')
    for x, y, rz, c in ((-7.05, 9, 1.25, (.42, .30, .02)), (-7.0, 10, 1.3, (.03, .03, .035)), (-7.05, 47, 1.2, (.02, .07, .25))):
        at(parked(c), x, y, rz)
    at(cart([(.62, .50, .10), (.55, .45, .06), (.10, .28, .05)]), 9.0, 47.5, 1.6, WALK)
    at(chai, 9.1, 72.5, 1.5, WALK)
    for i, (x, y, rz, s, t) in enumerate([(11.2, 34.6, 1.5, (.70, .30, .10), (.3, .3, .33)), (11.2, 35.4, 1.7, (.55, .08, .25), (.4, .4, .42)), (10.8, 21, 0, (.75, .75, .72), (.2, .22, .3)), (11.3, 60, 1.6, (.2, .35, .5), (.5, .5, .5)),
                                          (8.6, 72.2, .9, (.45, .1, .08), (.5, .5, .55)), (10.6, 87, 3.1, (.2, .4, .25), (.35, .35, .4)), (-9.0, 33, .1, (.6, .6, .55), (.25, .25, .3))]):
        person(x, y, rz, s, t, i + 40)
    for i in range(8):                                        # the Queen's Necklace: more lamps along the wall
        blocks.SIGNS.append({'x': 12.75, 'y': 3.4, 'z': [round(-6 - 12.5 * i, 2)] * 2, 'c': [1, .74, .42]})
        k.tube('solid', [(12.75, 6 + 12.5 * i, .9), (12.75, 6 + 12.5 * i, 3.3)], .045, 6, col=(.05, .08, .07), rm=(.5, .4), caps=False)
        k.ell('lamp', (12.75, 6 + 12.5 * i, 3.42), (.16, .16, .16), 8, 6, 2, col=(1, .80, .5))

elif WHAT == 'link':
    for s in (-1, 1):
        for j in range(25):
            y = j * 4
            k.box('concrete', (s * 7.72, y + 2, .45), (.44, 4, .9), (.62, .61, .58), scale=2, faces='xXZ')
            k.tube('solid', [(s * 7.72, y, .9), (s * 7.72, y, 1.45)], .035, 5, col=STEEL, rm=(.4, .7), caps=False)
        k.tube('solid', [(s * 7.72, 0, 1.45), (s * 7.72, 100, 1.45)], .045, 5, col=(.62, .62, .60), rm=(.4, .4), caps=False)
        for j in range(20):                                   # red and white edge band
            k.box('solid', (s * 7.49, j * 5 + 2.5, .30), (.02, 5, .16), (.60, .05, .03) if j % 2 else (.75, .75, .72), (.5, 0), faces='xX')
        water(8 if s > 0 else -190, 190 if s > 0 else -8, -13)
        # inverted-Y tower: legs outside the deck, joined at 34 m
        for a, b, w0, w1 in (((s * 9.4, 50, -13), (s * 8.6, 50, 9), 1.7, 1.5), ((s * 8.6, 50, 9), (s * .7, 50, 34), 1.5, 1.3)):
            a, b = np.array(a, float), np.array(b, float)
            R0 = [a + (dx * w0, dy * 1.3, 0) for dx, dy in ((-.5, -1), (.5, -1), (.5, 1), (-.5, 1))]
            R1 = [b + (dx * w1, dy * 1.2, 0) for dx, dy in ((-.5, -1), (.5, -1), (.5, 1), (-.5, 1))]
            for i in range(4):
                j = (i + 1) % 4
                k.quad('concrete', R0[i], R0[j], R1[j], R1[i], (0, 0, 1.2, 8), (.74, .73, .70), nv=5)
        for i in range(8):                                    # stays
            for e in (-1, 1):
                k.tube('solid', [(s * 7.95, 50 + e * (6 + i * 5.6), .9), (s * .5, 50 + e * .9, 32 + i * 1.4)], .055, 4, col=(.66, .60, .42), rm=(.5, .2), caps=False)
    k.box('concrete', (0, 50, 38.5), (2.3, 2.4, 11), (.74, .73, .70), scale=2.4, faces='xXyYZ')
    lamps()
    for y in (25, 75):                                        # overhead camera gantry
        k.tube('solid', [(-7.8, y, .5), (-7.8, y, 7.0), (7.8, y, 7.0), (7.8, y, .5)], .11, 6, col=(.40, .41, .42), rm=(.45, .6), caps=False)
        for x in (-5.2, -1.8, 1.8, 5.2):
            k.box('solid', (x, y - .1, 6.7), (.26, .42, .22), (.70, .70, .68), (.4, .1))
            k.box('solid', (x, y - .315, 6.7), (.18, .02, .15), (.01, .01, .012), (.1, 0), faces='y')

elif WHAT == 'chawl':
    lane('chawl')
    for s in (-1, 1):                                         # common gallery along the first floor, turned posts and rail
        for j in range(20):
            y = j * 5
            k.box('solid', (s * 2.58, y + 2.5, 3.42), (.95, 5, .12), (.17, .10, .055), (.8, 0), faces='xXzZ')
            k.box('solid', (s * 2.13, y + 2.5, 4.36), (.08, 5, .08), (.20, .11, .06), (.7, 0), faces='xXzZ')
            k.box('solid', (s * 2.13, y, 4.6), (.12, .12, 2.4), (.10, .20, .16), (.7, 0), faces='xXyY')
            k.box('solid', (s * 2.6, y + 1.2, 3.25), (.9, .09, .22), (.12, .07, .04), (.8, 0), faces='yYz')
            for q in range(10):
                k.box('solid', (s * 2.13, y + .25 + q * .5, 3.9), (.035, .05, .86), (.10, .20, .16), (.7, 0), faces='xXy')
    for i in range(13):
        cloths(4 + i * 7.6, -2.1, 2.1, 5.0 + G.random() * .9, i)
    k.node('props')
    for y in range(6, 98, 9):
        s = 1 if y % 2 else -1
        what = G.randrange(3)
        if what == 0:                                         # blue water drums
            for q in range(2):
                k.lathe('solid', (s * 2.42, y + q * .62, .16), [(.27, 0), (.29, .3), (.27, .6), (.29, .85), (.24, .88), (.01, .89)][::-1], 12, 'z', col=(.02, .10, .34), rm=(.45, 0))
        elif what == 1:
            at(parked(G.choice([(.35, .02, .02), (.03, .03, .035), (.02, .10, .22)])), s * 2.35, y, 0)
        else:                                                 # tulsi and pots
            for q in range(3):
                k.lathe('solid', (s * 2.62, y + q * .42, .16), [(.10, 0), (.15, .26), (.13, .26), (.01, .24)][::-1], 9, 'z', col=(.34, .12, .05), rm=(.9, 0))
                k.ell('solid', (s * 2.62, y + q * .42, .60), (.17, .17, .22), 6, 4, 2, col=(.05, .14, .03), rm=(.8, 0))
    for i, (x, y, rz, c, t) in enumerate([(-2.45, 14, -1.4, (.55, .08, .25), (.55, .08, .25)), (2.45, 33, 1.5, (.75, .75, .72), (.72, .72, .7)), (-2.45, 52, -1.7, (.2, .35, .25), (.4, .4, .4)), (2.45, 70, 1.3, (.70, .45, .05), (.7, .45, .05)), (-2.45, 88, -1.5, (.3, .4, .6), (.3, .3, .33))]):
        person(x, y, rz, c, t, i + 60)

elif WHAT == 'bazaar':
    lane('bazaar')
    for i in range(11):                                       # sheets stretched between the houses
        y, c = 5 + i * 9.1, SARI[i % len(SARI)]
        z, L = 4.7 + G.random() * .8, G.uniform(2.4, 4.2)
        n = 6
        for q in range(n):
            a, b = -2.95 + 5.9 * q / n, -2.95 + 5.9 * (q + 1) / n
            sag = lambda x: z - .55 * (1 - (x / 2.95) ** 2)
            two('cloth2', (a, y, sag(a)), (b, y, sag(b)), (b, y + L, sag(b) + .25), (a, y + L, sag(a) + .25), c)
    for i in range(16):                                       # marigold strings and bulbs
        y = 2.5 + i * 6.2
        pts = [(x, y, 4.25 - .55 * (1 - (x / 2.95) ** 2)) for x in np.linspace(-2.95, 2.95, 13)]
        k.tube('solid', pts, .035 if i % 2 else .01, 4, col=(.75, .30, .01) if i % 2 else (.02, .02, .02), rm=(.9, 0), caps=False)
        if not i % 2:
            for p in pts[1:-1:2]:
                k.ell('emit', (p[0], p[1], p[2] - .07), (.05, .05, .07), 5, 4, 2, col=G.choice([(1, .55, .12), (1, .12, .05), (.1, .7, .2), (1, .8, .3)]))
    k.node('props')
    for y in range(5, 98, 7):
        s = 1 if y % 2 else -1
        if G.random() < .5:                                   # sacks of spice and grain
            for q in range(3):
                c = G.choice([(.55, .10, .02), (.60, .38, .04), (.40, .28, .12), (.20, .28, .06)])
                k.lathe('solid', (s * 2.45, y + q * .55, .10), [(.22, 0), (.26, .30), (.24, .46), (.21, .44)][::-1], 9, 'z', col=(.42, .33, .20), rm=(.95, 0))
                k.ell('solid', (s * 2.45, y + q * .55, .53), (.21, .21, .13), 8, 4, 2, col=c, rm=(.95, 0))
        else:                                                 # rolls of cloth standing up
            for q in range(6):
                k.lathe('solid', (s * (2.5 + .1 * (q % 2)), y + q * .22, .1), [(.09, 0), (.09, 1.1 + .1 * (q % 3)), (.01, 1.12 + .1 * (q % 3))][::-1], 7, 'z', col=G.choice(SARI), rm=(.8, 0))
    for i, (x, y, rz, c, t) in enumerate([(-2.45, 9, -1.4, (.7, .7, .66), (.3, .3, .33)), (2.45, 26, 1.5, (.55, .1, .25), (.5, .08, .22)), (-2.45, 41, -1.7, (.2, .3, .5), (.4, .4, .4)), (2.45, 58, 1.3, (.70, .45, .05), (.3, .3, .3)), (-2.45, 77, -1.5, (.6, .3, .1), (.25, .25, .3)), (2.45, 90, 1.5, (.2, .4, .25), (.5, .5, .5))]):
        person(x, y, rz, c, t, i + 70)

elif WHAT == 'gali':
    k.nodes.clear()
    spot = 0

    def node(name, fn):
        global spot
        spot += 14
        k.node(name, (spot, 0, 0))
        at(fn, spot, 0, 0)

    def thela():
        cart([(.60, .26, .03), (.40, .03, .02), (.55, .45, .06), (.12, .25, .04)])()
        for q in (-1, 1):
            k.tube('solid', [(q * .3, .5, .84), (q * .3, 1.1, .95)], .022, 5, col=(.16, .09, .045))

    def turned():
        at(thela, 0, 0, math.pi / 2)

    def cow():
        """A zebu standing across the lane: hump, dewlap, painted horns, garland."""
        W = (.62, .58, .50)
        def b():
            k.loft('solid', [(-.95, 1.02, .10, .14, 2), (-.80, 1.02, .25, .30, 2.3), (-.35, .98, .33, .36, 2.4), (.15, .97, .34, .36, 2.4), (.55, 1.04, .30, .36, 2.3), (.80, 1.12, .20, .29, 2.1), (1.02, 1.28, .13, .19, 2), (1.18, 1.38, .11, .14, 2)], n=14, sub=2, col=W, rm=(.85, 0))
            k.ell('solid', (0, .52, 1.42), (.13, .24, .17), 10, 6, 2, col=W, rm=(.85, 0))
            k.loft('solid', [(1.10, 1.46, .09, .11, 2), (1.22, 1.45, .13, .14, 2.2), (1.42, 1.36, .10, .11, 2.2), (1.62, 1.24, .075, .08, 2.4), (1.68, 1.21, .06, .06, 2.4)], n=10, sub=2, col=(.56, .52, .45), rm=(.85, 0))
            k.ell('solid', (0, 1.67, 1.215), (.062, .035, .055), 8, 5, 2, col=(.05, .04, .04), rm=(.4, 0))
            two('solid', (0, .72, .86), (0, 1.05, 1.12), (0, 1.12, 1.30), (0, .80, 1.10), W)
            for s in (-1, 1):
                k.ell('solid', (s * .125, 1.33, 1.44), (.015, .022, .022), 6, 4, 2, col=(.01, .01, .01), rm=(.1, 0))
                k.tube('solid', [(s * .07, 1.18, 1.56), (s * .17, 1.16, 1.68), (s * .20, 1.20, 1.84), (s * .14, 1.24, 1.96)], [.035, .032, .022, .008], 6, col=(.45, .10, .03), rm=(.4, 0))
                k.ell('solid', (s * .22, 1.14, 1.46), (.12, .03, .06), 7, 4, 2, col=(.50, .42, .36), rm=(.9, 0))
                for y in (-.66, .58):
                    k.tube('solid', [(s * .19, y, .92), (s * .19, y + .02, .50), (s * .19, y - .02, .10)], [.12, .062, .055], 7, col=W, rm=(.85, 0), caps=False)
                    k.lathe('solid', (s * .19, y - .02, 0), [(.075, 0), (.06, .11)][::-1], 7, 'z', col=(.03, .025, .02), rm=(.6, 0))
            k.tube('solid', [(0, -.95, 1.12), (0, -1.06, .95), (0, -1.05, .55)], [.04, .025, .02], 5, col=W, caps=False)
            k.ell('solid', (0, -1.05, .45), (.05, .05, .12), 6, 4, 2, col=(.03, .025, .02), rm=(.95, 0))
            for i in range(16):
                t = i * 2 * math.pi / 16
                k.ell('solid', (.24 * math.cos(t), .86 + .10 * math.sin(t), 1.17 + .32 * math.sin(t)), (.05, .05, .05), 5, 4, 2, col=(.75, .28, .01) if i % 3 else (.70, .52, .04), rm=(.9, 0))
        at(b, 0, 0, math.pi / 2)

    def drums():
        for i, (x, y, c) in enumerate([(-.45, 0, (.02, .10, .36)), (.17, .12, (.02, .10, .36)), (.7, -.05, (.42, .06, .04)), (-.1, .66, (.05, .22, .12))]):
            k.lathe('solid', (x, y, 0), [(.27, 0), (.29, .3), (.27, .6), (.29, .85), (.24, .88), (.01, .89)][::-1], 14, 'z', col=c, rm=(.45, 0))
        for x in (-.3, .3):
            k.lathe('solid', (x, -.55, 0), [(.15, 0), (.16, .5), (.10, .58), (.06, .60), (.06, .68), (.01, .69)][::-1], 10, 'z', col=(.45, .05, .03), rm=(.4, .2))

    def kids():
        def kid(x, y, rz, shirt, trouser, seed):
            n = {m: len(p.v) for m, p in k.cur['parts'].items()}
            person(0, 0, 0, shirt, trouser, seed, .06)
            c, s = math.cos(rz), math.sin(rz)
            for m, p in k.cur['parts'].items():
                for i in range(n.get(m, 0), len(p.v)):
                    a, b, d = p.v[i]
                    p.v[i] = ((a * c - b * s) * .74 + x, (a * s + b * c) * .74 + y, (d - WALK) * .74)
        kid(-.55, 0, 2.6, (.65, .10, .05), (.05, .07, .16), 81)
        kid(.55, .5, -2.4, (.05, .25, .55), (.45, .40, .30), 82)
        k.box('solid', (-.20, -.22, .45), (.10, .05, .62), (.62, .42, .20), (.7, 0), rx=.25)
        k.tube('solid', [(-.20, -.31, .75), (-.22, -.38, 1.0)], .02, 5, col=(.05, .05, .05))

    def arch():
        """5 m of house with a passage through it. Front at y = 0; the passage is 3.4 m wide and 3.7 m high."""
        c, t = (.72, .30, .20), (.60, .55, .46)
        for s in (-1, 1):
            k.box('plaster', (s * 2.05, 2.5, 1.85), (.70, 5, 3.7), c, scale=2.4, faces='xXyY')
            k.box('solid', (s * 1.69, -.03, 1.85), (.10, .10, 3.7), (.70, .46, .04), (.6, 0))
            face_quad('atlas', 1, 2.42 if s > 0 else -2.42, .9, 2.7, 5.0, 6.7, WIN[0]) if s < 0 else None
        k.box('plaster', (0, 2.5, 6.2), (4.8, 5, 5.0), c, scale=2.4, faces='xXyYzZ')
        k.box('concrete', (0, 2.5, 8.75), (5.1, 5.3, .16), t, scale=2)
        k.box('solid', (0, -.03, 3.72), (3.48, .10, .12), (.70, .46, .04), (.6, 0))
        for y0, y1 in ((.6, 2.3), (2.9, 4.5)):                # windows towards the road
            k.quad('atlas', (2.42, y0, 5.2), (2.42, y1, 5.2), (2.42, y1, 6.9), (2.42, y0, 6.9), WIN[1])
        for x in (-1.25, 1.25):
            k.quad('atlas', (x - .8, -.02, 6.1), (x + .8, -.02, 6.1), (x + .8, -.02, 7.8), (x - .8, -.02, 7.8), WIN[1 if x > 0 else 0])
        for i in range(9):                                    # paper flags
            x = -2.2 + i * .55
            two('cloth2', (x - .16, -.12, 8.55), (x + .16, -.12, 8.55), (x, -.14, 8.1), (x, -.14, 8.1), SARI[i % 7])

    def saris():
        n, x = 9, -1.68
        for i in range(n):
            w = 3.36 / n + .06
            c = SARI[(i * 3) % len(SARI)]
            for q in range(4):
                z0, z1 = .25 + q * .85, .25 + (q + 1) * .85
                e = lambda z: .10 * math.sin(z * 2.1 + i * 1.7)
                two('cloth2', (x, e(z0), z0), (x + w, e(z0) + .07, z0), (x + w, e(z1) + .07, z1), (x, e(z1), z1), c if q else (.72, .50, .06))
            x += 3.36 / n
        k.tube('solid', [(-1.75, 0, 3.66), (1.75, 0, 3.66)], .025, 5, col=(.4, .4, .4))

    def shutter():
        k.quad('atlas', (-1.7, .05, 0), (1.7, .05, 0), (1.7, .05, 3.7), (-1.7, .05, 3.7), SHUT)

    for f in (turned, cow, drums, kids, arch, saris, shutter):
        node({'turned': 'thela'}.get(f.__name__, f.__name__), f)
    k.low('thelaL', ['thela'], .35, pivot=k.nodes['thela']['pivot'])
    k.finish(OUT + '/gali.glb', ao_dist=1.2, rays=24)
    sys.exit()
save(WHAT)
