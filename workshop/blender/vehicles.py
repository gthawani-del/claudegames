"""Hero scooter with rider, and the traffic. Axes: +Y forward, +Z up, metres. Usage: vehicles.py <makehuman assets> <out dir>"""
import sys
import math
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
import rider
from kit import Kit, decimated, compact

BLACK, TYRE, DARK, CHROME, GREY = (.018, .018, .02), (.012, .012, .013), (.03, .03, .032), (.55, .55, .56), (.16, .16, .17)
RED, AMBER, HEAD = (1.0, .03, .015), (1.0, .32, .02), (1.0, .93, .78)
# rider sheet, 1024 px: suit 704, right column skin and shoes 320, bottom row plates 512, leather 320
SHEET = {'suit': (0, 320 / 1024, 704 / 1024), 'body': (704 / 1024, 704 / 1024, 320 / 1024), 'shoes': (704 / 1024, 384 / 1024, 320 / 1024)}


def sheet(part, uv):
    x, y, s = SHEET[part]
    return [(x + (u % 1.0001) * s, y + (v % 1.0001) * s) for u, v in uv]


def plate(x0, y0, x1, y1):
    """Rectangle of the 512 x 512 sign-sheet quadrant (pixels from top left) in rider-sheet UV."""
    return (x0 / 1024, (320 - y1 * 320 / 512) / 1024, x1 / 1024, (320 - y0 * 320 / 512) / 1024)


def wheel(k, c, r, w, spokes, tyre_n=28, full=True):
    if not full:      # parked and distant wheels: tyre, dark rim, no spokes modelled
        k.lathe('solid', c, [(r * .66, -w * .4), (r * .95, -w * .45), (r, 0), (r * .95, w * .45), (r * .66, w * .4)], tyre_n, col=TYRE, rm=(.85, 0))
        k.lathe('solid', c, [(.001, w * .25), (r * .66, w * .25)], tyre_n, col=(.12, .12, .125), rm=(.4, .8))
        k.lathe('solid', c, [(r * .66, -w * .25), (.001, -w * .25)], tyre_n, col=(.12, .12, .125), rm=(.4, .8))
        return
    k.lathe('solid', c, [(r * .70, -w * .42), (r * .86, -w * .5), (r * .97, -w * .36), (r, 0), (r * .97, w * .36), (r * .86, w * .5), (r * .70, w * .42)], tyre_n, col=TYRE, rm=(.85, 0))
    k.lathe('solid', c, [(r * .70, w * .42), (r * .66, w * .38), (r * .62, w * .1), (r * .62, -w * .1), (r * .66, -w * .38), (r * .70, -w * .42)], tyre_n, col=(.30, .30, .31), rm=(.3, .9))
    k.lathe('solid', c, [(.001, w * .55), (r * .2, w * .52), (r * .22, w * .3), (r * .22, -w * .3), (r * .2, -w * .52), (.001, -w * .55)], 12, col=GREY, rm=(.4, .8))
    for i in range(spokes):
        a = i * 2 * math.pi / spokes
        p = lambda q: (c[0], c[1] + math.cos(a) * q, c[2] + math.sin(a) * q)
        k.tube('rim', [p(r * .18), p(r * .65)], [r * .10, r * .065], 4, col=(.33, .33, .34), rm=(.3, .9), caps=False)


def human_parts(src, seat, grip, foot, ratio, k, tint_shirt=True, helmet=True, punch=None):
    o, J = rider.build(src, seat, grip, foot, punch)
    for n, (p, f, fu, uv) in o.items():
        if n == 'body' and helmet:
            top = J['neck01'][2] + .135
            keep = [i for i, q in enumerate(f) if min(p[j][2] for j in q) < top]
            f, fu = [f[i] for i in keep], [fu[i] for i in keep]
        U = [sheet(n, [uv[i] for i in q]) for q in fu]
        V, F, U = compact([tuple(q) for q in p], f, U)
        if n == 'body':      # arms need less than hands
            V, F, U = decimated(V, F, U, ratio * .62)
        else:
            V, F, U = decimated(V, F, U, ratio * (.8 if n == 'shoes' else 1))
        if n == 'suit':
            lim = SHEET['suit'][1] + SHEET['suit'][2] * .565
            for shirt in (True, False):
                idx = [i for i, u in enumerate(U) if (np.mean([q[1] for q in u]) > lim) == shirt]
                v2, f2, u2 = compact(V, [F[i] for i in idx], [U[i] for i in idx])
                k.add('clothB' if shirt and tint_shirt else 'cloth', v2, f2, (1, 1, 1) if shirt else (.62, .66, .74), uvs=u2)
        else:
            k.add('cloth', V, F, (.50, .33, .235) if n == 'body' else (.8, .8, .8), uvs=U)
    return J


def scooter(k, lod=1.0, steer=True):
    n = 20 if lod == 1 else 10
    sub = 3 if lod == 1 else 1
    seg = 28 if lod == 1 else 12
    # rear body
    k.loft('paintB', [(.10, .47, .10, .10, 2.6), (.02, .53, .135, .16, 2.8), (-.18, .575, .175, .175, 2.8), (-.42, .60, .195, .165, 2.6), (-.64, .635, .17, .125, 2.5), (-.80, .675, .115, .075, 2.4), (-.88, .70, .06, .035, 2.2)], n, sub)
    k.loft('solid', [(.02, .40, .11, .10, 3), (-.25, .39, .125, .11, 3), (-.55, .43, .13, .10, 3), (-.72, .50, .10, .07, 3)], max(8, n // 2), 1, col=DARK, rm=(.7, 0))
    # seat
    k.loft('solid', [(.09, .745, .07, .03, 2.4), (.02, .765, .115, .048, 2.6), (-.18, .775, .145, .05, 2.8), (-.36, .79, .150, .052, 2.8), (-.60, .815, .135, .05, 2.6), (-.73, .82, .09, .03, 2.4)], n, sub, col=(.022, .021, .021), rm=(.55, 0))
    # floorboard and tunnel
    k.box('solid', (0, .27, .335), (.36, .42, .05), DARK, (.8, 0))
    k.box('paintB', (0, .27, .315), (.40, .44, .035), rm=(.35, 0))
    # apron: a curved leg shield with thickness
    rows_f, rows_b = [], []
    nu, nv = (12, 8) if lod == 1 else (6, 3)
    for j in range(nv + 1):
        v = j / nv
        z = .30 + .62 * v
        y = .47 - .11 * v + .05 * math.sin(v * 3.1)
        w = .185 + .075 * math.sin(min(1, v * 1.15) * 2.6) - .05 * v ** 4
        rf = [(w * u, y - .13 * abs(u) ** 2.2 + .012, z) for u in np.linspace(-1, 1, nu + 1)]
        rows_f.append(rf)
        rows_b.append([(x * .97, yy - .035, zz) for x, yy, zz in rf])
    k.grid('paintB', rows_f, rm=(.35, 0), closed=False, flip=True)
    k.grid('solid', rows_b, col=(.05, .05, .052), rm=(.6, 0), closed=False)
    rim_ = [p for p in rows_f[-1]], [p for p in rows_b[-1]]
    k.grid('paintB', [rim_[0], rim_[1]], rm=(.35, 0), closed=False, flip=True)
    for sx in (0, -1):
        k.grid('paintB', [[r[sx] for r in rows_f], [r[sx] for r in rows_b]], rm=(.35, 0), closed=False, flip=sx == -1)
    for s in (-1, 1):       # side trim, vents and badge
        k.tube('solid', [(s * .150, -.06, .60), (s * .184, -.20, .625), (s * .200, -.42, .645), (s * .176, -.64, .675), (s * .125, -.79, .700)], .0075, 4, col=CHROME, rm=(.2, 1))
        for q in range(4):
            k.box('solid', (s * .176, -.13 - q * .035, .515 + q * .003), (.012, .012, .075), BLACK, (.6, 0), rx=.35)
    # tail: light, indicators, plate, fender, rail
    k.ell('emit', (0, -.865, .672), (.085, .03, .032), 12, 6, 3, col=RED)
    for s in (-1, 1):
        k.ell('emit', (s * .125, -.815, .655), (.032, .03, .022), 8, 5, 2.5, col=(.35, .10, .01))
    k.grid('solid', [[(s * .085, -.78 - .13 * t, .58 - .26 * t) for s in (-1, -.4, .4, 1)] for t in np.linspace(0, 1, 4)], col=DARK, rm=(.7, 0), closed=False)
    k.grid('solid', [[(s * .085, -.79 - .13 * t, .58 - .26 * t) for s in (-1, -.4, .4, 1)] for t in np.linspace(0, 1, 4)], col=DARK, rm=(.7, 0), closed=False, flip=True)
    k.quad('cloth', (-.10, -.90, .425), (.10, -.90, .425), (.10, -.865, .505), (-.10, -.865, .505), plate(0, 380, 256, 444))
    k.tube('solid', [(.13, -.45, .80), (.17, -.62, .84), (.14, -.84, .865), (0, -.90, .872), (-.14, -.84, .865), (-.17, -.62, .84), (-.13, -.45, .80)], .012, 6 if lod == 1 else 4, col=(.20, .20, .21), rm=(.3, .9))
    # engine, swingarm, exhaust, stand
    k.loft('solid', [(-.20, .30, .06, .07, 3), (-.40, .27, .085, .085, 3), (-.62, .25, .07, .07, 3), (-.72, .25, .04, .04, 3)], 10, 1, col=(.13, .13, .135), rm=(.45, .6))
    k.tube('solid', [(.10, -.18, .26), (.15, -.32, .21), (.165, -.44, .23)], .018, 6, col=(.2, .19, .18), rm=(.4, .9))
    k.tube('solid', [(.165, -.42, .235), (.172, -.48, .245), (.178, -.80, .30), (.178, -.84, .308)], [.03, .052, .056, .035], 12 if lod == 1 else 6, col=(.05, .05, .052), rm=(.5, .4))
    k.tube('solid', [(.172, -.52, .30), (.176, -.76, .345)], .034, 6, col=(.34, .34, .35), rm=(.25, .9))
    k.tube('solid', [(-.11, -.62, .24), (-.13, -.60, .56)], .022, 6, col=(.4, .06, .03), rm=(.4, .3))
    # front end turns with the bars
    if steer:
        k.node('steer', (0, .43, .86))
    k.loft('paintB', [(.545, .52, .055, .10, 2.4, .25), (.50, .66, .085, .12, 2.6, .25), (.455, .82, .10, .12, 2.6, .2), (.43, .93, .09, .08, 2.6, .1)], n, sub)
    k.ell('paintB', (0, .405, .99), (.165, .115, .078), n, 10 if lod == 1 else 5, 2.5)
    k.ell('emit', (0, .478, .985), (.088, .048, .052), 14 if lod == 1 else 8, 6, 2.4, col=HEAD)
    k.quad('solid', (-.10, .312, .985), (.10, .312, .985), (.085, .352, 1.055), (-.085, .352, 1.055), col=(.02, .02, .022), rm=(.12, 0))
    if lod == 1:
        k.quad('emit', (-.045, .311, 1.002), (.045, .311, 1.002), (.04, .3385, 1.048), (-.04, .3385, 1.048), col=(.04, .16, .17))
        for s in (-1, 1):
            k.ell('emit', (s * .135, .455, .955), (.03, .03, .02), 8, 5, 2.4, col=(.35, .10, .01))
    for s in (-1, 1):
        k.tube('solid', [(s * .12, .39, .995), (s * .21, .37, 1.015), (s * .27, .35, 1.02)], .013, 6, col=GREY, rm=(.35, .8))
        k.tube('solid', [(s * .235, .358, 1.018), (s * .355, .33, 1.02)], .0195, 8, col=BLACK, rm=(.85, 0))
        k.tube('solid', [(s * .20, .41, 1.01), (s * .27, .415, 1.0), (s * .345, .385, .995)], .006, 4, col=CHROME, rm=(.25, .9))
        k.tube('solid', [(s * .19, .38, 1.03), (s * .235, .40, 1.11), (s * .285, .395, 1.17)], .0065, 5, col=BLACK, rm=(.5, 0))
        k.ell('solid', (s * .30, .395, 1.205), (.066, .020, .044), 12 if lod == 1 else 8, 6, 2.6, col=BLACK, rm=(.45, 0))
        k.quad('glass', (s * .30 - .055, .3735, 1.172), (s * .30 + .055, .3735, 1.172), (s * .30 + .052, .3735, 1.238), (s * .30 - .052, .3735, 1.238), col=(.6, .62, .65), rm=(.03, 1))
        k.tube('solid', [(s * .062, .60, .50), (s * .062, .645, .24)], .018, 6, col=(.22, .22, .23), rm=(.35, .8))
    k.lathe('paintB', (0, .64, .235), [(.262, -.062), (.292, -.035), (.298, 0), (.292, .035), (.262, .062)], 14 if lod == 1 else 7, col=(1, 1, 1), rm=(.35, 0), a0=math.radians(5), a1=math.radians(178))
    k.lathe('solid', (0, .64, .235), [(.262, .062), (.288, .033), (.293, 0), (.288, -.033), (.262, -.062)], 14 if lod == 1 else 7, col=DARK, rm=(.8, 0), a0=math.radians(5), a1=math.radians(178))
    if steer:
        k.node('wheelF', (0, .64, .235))
    wheel(k, (0, .64, .235), .235, .092, 5, seg, lod == 1)
    if steer:
        k.node('wheelR', (0, -.62, .235))
    wheel(k, (0, -.62, .235), .235, .10, 5, seg, lod == 1)
    if steer:
        k.node('main')


def helmet(k, c, m='paintB'):
    k.ell(m, c, (.128, .158, .150), 22, 14, 2.15, rm=(.22, 0), cut=(.14, 1), col=(.02, .02, .022), matf=lambda j, i: ('glass', (.02, .022, .025), (.05, 0)) if 3 <= j <= 6 and 2 <= i <= 8 else m)
    k.lathe('paintB', c, [(.1275, -.018), (.1295, -.012), (.1295, .012), (.1275, .018)], 22, 'z', rm=(.25, 0)) if m == 'paint' else None
    for s in (-1, 1):
        k.ell('solid', (c[0] + s * .126, c[1] + .03, c[2] + .0), (.012, .026, .026), 10, 6, 2.4, col=(.25, .25, .26), rm=(.3, .8))
    k.lathe('solid', (c[0], c[1], c[2] - .118), [(.100, -.012), (.122, .0), (.104, .014)], 18, 'z', col=BLACK, rm=(.7, 0))


def bag(k, c=(0, -.365, 1.135)):
    """Insulated delivery bag on the rider's back. render.js puts the brand panel on it."""
    x, y, z = c
    w, d, h = .215, .155, .235
    rows = []
    for t in np.linspace(-1, 1, 9):
        q = (1 - abs(t) ** 5) ** (1 / 5) if abs(t) < 1 else 0
        r = .90 + .10 * q
        rows.append((t, r))
    ring = lambda zz, s: [(x + math.copysign(abs(math.cos(a)) ** .28, math.cos(a)) * w * s, y + math.copysign(abs(math.sin(a)) ** .28, math.sin(a)) * d * s, zz) for a in (np.arange(24) + .5) * 2 * math.pi / 24]
    k.grid('fabricB', [ring(z + h * t, s) for t, s in ((-1, .93), (-.97, .985), (-.9, 1), (-.3, 1.015), (.3, 1.015), (.9, 1), (.97, .985), (1, .93))], rm=(.75, 0))
    yb = y - d * 1.022
    k.quad('solid', (x - .205, yb - .001, z - .205), (x + .205, yb - .001, z - .205), (x + .205, yb - .001, z - .182), (x - .205, yb - .001, z - .182), col=(.62, .64, .60), rm=(.25, .3))
    for zz in (z + h * .93, z - h * .93):
        k.tube('solid', [(x + p[0] * w * 1.0, y + p[1] * d * 1.0, zz) for p in ((-.93, -.98), (.93, -.98), (.98, -.9), (.98, .9), (.93, .98), (-.93, .98), (-.98, .9), (-.98, -.9), (-.93, -.98))], .007, 4, col=BLACK, rm=(.7, 0), caps=False)
    k.tube('solid', [(x - .05, y - .02, z + h), (x - .045, y - .02, z + h + .035), (x + .045, y - .02, z + h + .035), (x + .05, y - .02, z + h)], .010, 5, col=BLACK, rm=(.8, 0))


def straps(k, J):
    for s in (-1, 1):
        pts = [(s * .115, -.215, 1.36), (s * .125, -.135, 1.425), (s * .125, -.045, 1.41), (s * .125, .02, 1.33), (s * .13, .035, 1.20), (s * .155, -.03, 1.06), (s * .17, -.20, 1.0)]
        rows = [[(p[0] - .021, p[1], p[2]), (p[0] + .021, p[1], p[2])] for p in pts]
        k.grid('solid', rows, col=(.02, .02, .022), rm=(.85, 0), closed=False, flip=False)
        k.grid('solid', rows, col=(.02, .02, .022), rm=(.85, 0), closed=False, flip=True)


def car(k, L=3.72, W=.80, col=(.012, .012, .014), roof=(.75, .42, .015), m='paint', H=1.52):
    """Upright hatchback, as the Mumbai taxis are."""
    y0 = -L / 2
    st = [(0, .60, W * .86, .30, 7), (.10, .63, W * .95, .39, 8), (.55, .64, W * .99, .41, 9), (1.3, .64, W, .41, 9), (2.4, .62, W, .39, 9), (3.0, .59, W * .97, .35, 8), (3.5, .54, W * .88, .27, 6), (L, .48, W * .70, .18, 5)]
    k.loft(m, [(y0 + a, z, w, h, e) for a, z, w, h, e in st], 22, 2, col=col, rm=(.32, 0))
    g = [(.07, .96, .0), (.27, 1.0, .9), (.60, 1.0, 1), (1.45, 1.0, 1), (1.58, 1.0, 1), (2.25, .985, .97), (2.85, .95, .02)]
    rows = []
    for a, w, t in g:
        zt = 1.0 + (H - 1.0) * t
        wb, wt = W * .955 * w, W * .84 * w
        wt = wb + (wt - wb) * t
        rows.append([(-wb, y0 + a, 1.0), (-wt, y0 + a + .0, zt - .07 * t), (-wt + .09, y0 + a, zt), (0, y0 + a, zt + .02 * t), (wt - .09, y0 + a, zt), (wt, y0 + a, zt - .07 * t), (wb, y0 + a, 1.0)])

    def mf(j, i):
        glass = ('glass', (.02, .024, .026), (.05, 0))
        if i in (0, 5):
            return glass if j in (2, 4, 1) else (m, roof, (.32, 0))
        if j in (0, 5):
            return glass
        return (m, roof, (.32, 0))
    k.grid(m, rows, col=roof, closed=False, matf=mf)
    for s in (-1, 1):
        k.ell('emit', (s * W * .80, y0 + .055, .74), (.075, .05, .13), 8, 6, 3, col=RED)
        k.ell('emit', (s * W * .66, -y0 - .16, .60), (.13, .10, .07), 8, 6, 3, col=HEAD)
        k.ell('solid', (s * (W + .09), .62, 1.0), (.085, .05, .06), 8, 5, 3, col=col, rm=(.3, 0))
        k.tube('solid', [(s * W * 1.0, y0 + .9, .52), (s * W * 1.0, y0 + 2.8, .52)], .02, 4, col=BLACK, rm=(.7, 0))
        for yy in (y0 + 1.55, y0 + 1.95):
            k.box('solid', (s * W * 1.0, yy, .82), (.02, .13, .022), CHROME, (.3, .8))
        for w_ in (y0 + .62, -y0 - .66):
            k.lathe('solid', (s * (W + .004), w_, .32), [(.001, 0), (.355, 0)][::s], 18, col=(.008, .008, .009), rm=(.95, 0))
    k.box('solid', (0, y0 - .01, .42), (W * 1.7, .10, .16), (.03, .03, .032), (.7, 0))
    k.box('solid', (0, -y0 - .02, .38), (W * 1.45, .10, .16), (.03, .03, .032), (.7, 0))
    k.quad('cloth', (-.25, y0 - .065, .52), (.25, y0 - .065, .52), (.25, y0 - .05, .635), (-.25, y0 - .05, .635), plate(0, 380, 256, 444))
    k.box('solid', (0, .15, H + .06), (.34, .12, .08), (.7, .4, .02), (.4, 0))
    for s in (-1, 1):
        for q, w_ in (('F', -y0 - .66), ('R', y0 + .62)):
            wheel(k, (s * (W - .07), w_, .29), .29, .165, 5, 16)


def auto(k):
    """Three-wheeler: green body, yellow hood."""
    G, Y = (.012, .15, .045), (.72, .40, .012)
    k.loft('paint', [(-1.30, .62, .56, .26, 5), (-1.22, .60, .63, .33, 6), (-.60, .58, .65, .33, 6), (.05, .50, .64, .25, 6), (.45, .48, .56, .22, 5)], 18, 2, col=G, rm=(.4, 0))
    k.loft('paint', [(.40, .62, .56, .36, 4), (.70, .66, .52, .42, 3.4), (1.0, .66, .40, .38, 3), (1.22, .60, .22, .26, 2.6), (1.30, .56, .09, .14, 2.2)], 18, 2, col=G, rm=(.4, 0))
    hood = []
    for y, zt, w in ((-1.30, 1.52, .60), (-1.18, 1.68, .635), (-.5, 1.76, .645), (.2, 1.76, .64), (.62, 1.70, .60), (.74, 1.62, .575)):
        hood.append([(-w, y, zt - .34), (-w, y, zt - .13), (-w + .10, y, zt - .02), (0, y, zt + .035), (w - .10, y, zt - .02), (w, y, zt - .13), (w, y, zt - .34)])
    k.grid('solid', hood, col=Y, rm=(.62, 0), closed=False)
    k.grid('solid', [[(p[0] * .98, p[1], p[2] - .02) for p in r] for r in hood], col=(.05, .04, .03), rm=(.9, 0), closed=False, flip=True)
    k.quad('solid', (-.60, -1.30, .86), (.60, -1.30, .86), (.60, -1.30, 1.42), (-.60, -1.30, 1.42), col=Y, rm=(.65, 0))
    k.quad('glass', (-.32, -1.312, 1.14), (.32, -1.312, 1.14), (.30, -1.312, 1.38), (-.30, -1.312, 1.38), col=(.03, .035, .04), rm=(.08, 0))
    k.quad('glass', (.55, .72, 1.02), (-.55, .72, 1.02), (-.54, .70, 1.60), (.54, .70, 1.60), col=(.03, .035, .04), rm=(.05, 0))
    k.quad('glass', (-.55, .70, 1.02), (.55, .70, 1.02), (.54, .68, 1.60), (-.54, .68, 1.60), col=(.03, .035, .04), rm=(.05, 0))
    for s in (-1, 1):
        for y in (-1.24, -.45, .66):
            k.tube('solid', [(s * .615, y, .85), (s * .61, y, 1.42 if y < -1 else 1.6)], .02, 5, col=BLACK, rm=(.5, .2))
        k.ell('emit', (s * .50, -1.315, .60), (.06, .02, .05), 8, 5, 3, col=RED)
        k.ell('emit', (s * .50, -1.315, .72), (.05, .018, .035), 8, 5, 3, col=(.35, .10, .01))
        k.tube('solid', [(s * .57, .74, 1.30), (s * .70, .80, 1.28)], .008, 4, col=BLACK)
        k.ell('solid', (s * .74, .80, 1.26), (.05, .02, .085), 8, 5, 3, col=BLACK, rm=(.4, 0))
    k.box('solid', (0, -.72, .82), (1.10, .46, .16), (.09, .03, .02), (.6, 0))
    k.box('solid', (0, -1.02, 1.08), (1.10, .10, .44), (.09, .03, .02), (.6, 0))
    k.box('solid', (0, .12, .80), (.62, .36, .12), (.03, .03, .03), (.6, 0))
    # driver: khaki shirt
    k.ell('solid', (0, .10, 1.10), (.20, .13, .28), 10, 8, 2.6, col=(.32, .24, .13), rm=(.9, 0))
    k.ell('solid', (0, .14, 1.47), (.085, .10, .12), 10, 8, 2.1, col=(.12, .06, .035), rm=(.7, 0))
    k.ell('solid', (0, .12, 1.52), (.092, .108, .09), 10, 6, 2.1, col=(.012, .011, .01), rm=(.8, 0))
    for s in (-1, 1):
        k.tube('solid', [(s * .19, .12, 1.28), (s * .27, .32, 1.10), (s * .20, .56, 1.08)], .045, 6, col=(.32, .24, .13), rm=(.9, 0))
    k.ell('emit', (0, 1.27, .74), (.08, .05, .08), 10, 6, 2.4, col=HEAD)
    k.quad('cloth', (-.20, -1.322, .40), (.20, -1.322, .40), (.20, -1.318, .50), (-.20, -1.318, .50), plate(256, 384, 512, 448))
    k.box('solid', (0, -1.31, .36), (1.1, .05, .06), DARK, (.7, 0))
    for c in ((-.50, -.78, .22), (.50, -.78, .22), (0, 1.08, .22)):
        wheel(k, c, .22, .11, 4, 16)


def bus(k):
    L, W, H = 9.2, 1.24, 3.02
    R_ = (.42, .022, .018)
    y0 = -L / 2
    k.loft('paint', [(y0, 1.70, W * .955, 1.24, 9), (y0 + .12, 1.72, W, 1.31, 11), (-y0 - .25, 1.72, W, 1.31, 11), (-y0, 1.64, W * .93, 1.20, 8)], 24, 1, col=R_, rm=(.38, 0))
    for s in (-1, 1):
        x = s * (W + .012)
        a, b = (y0 + .35, -y0 - .5) if s > 0 else (-y0 - .5, y0 + .35)
        for i in range(4):
            p, q = a + (b - a) * i / 4, a + (b - a) * (i + 1) / 4
            k.quad('atlas', (x, p, 1.02), (x, q, 1.02), (x, q, 2.52), (x, p, 2.52), (.5015, .002, .7485, .1245))
        k.ell('emit', (s * .98, y0 - .01, 1.05), (.09, .03, .16), 8, 5, 3, col=RED)
        k.ell('emit', (s * .86, -y0, .84), (.13, .05, .11), 8, 6, 3, col=HEAD)
        for w_ in (y0 + 2.1, -y0 - 1.7):
            wheel(k, (s * (W - .12), w_, .48), .48, .28, 6, 18)
            k.lathe('solid', (s * (W + .006), w_, .50), [(.001, 0), (.58, 0)][::s], 18, col=(.008, .008, .009), rm=(.95, 0))
    k.quad('glass', (-.95, y0 - .012, 1.75), (.95, y0 - .012, 1.75), (.93, y0 - .008, 2.55), (-.93, y0 - .008, 2.55), rm=(.06, 0), col=(.02, .024, .026))
    k.quad('glass', (1.05, -y0 + .012, 1.35), (-1.05, -y0 + .012, 1.35), (-1.02, -y0 + .008, 2.5), (1.02, -y0 + .008, 2.5), rm=(.05, 0), col=(.02, .024, .026))
    k.quad('cloth', (-.95, y0 - .014, 2.62), (.95, y0 - .014, 2.62), (.95, y0 - .012, 2.86), (-.95, y0 - .012, 2.86), plate(0, 448, 512, 512))
    k.quad('cloth', (-.28, y0 - .016, .62), (.28, y0 - .016, .62), (.28, y0 - .015, .76), (-.28, y0 - .015, .76), plate(256, 384, 512, 448))
    k.box('solid', (0, y0, .48), (2.3, .12, .18), DARK, (.7, 0))
    k.quad('atlas', (-.6, y0 - .013, 1.0), (.6, y0 - .013, 1.0), (.6, y0 - .011, 1.55), (-.6, y0 - .011, 1.55), (.6275, .1275, .7485, .2485))


if __name__ == '__main__':
    SRC, OUT = sys.argv[1], sys.argv[2]
    which = sys.argv[3:] or ['hero', 'punch', 'traffic']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    def riding(k, node, ratio, punch=None):
        k.node(node, (0, -.10, .82))
        J = human_parts(SRC, (0, -.17, .885), (.292, .345, 1.045), (.125, .24, .445), ratio, k, punch=punch)
        h = (J['head'] + J['top']) / 2
        helmet(k, (0, h[1] + .035, h[2] + .035), 'paint')
        bag(k)
        straps(k, J)

    if 'hero' in which:
        k = Kit()
        scooter(k)
        riding(k, 'rider', .34)
        k.low('riderL', ['rider'], .42, pivot=(0, -.10, .82))
        k.low('proxy', ['main', 'steer', 'wheelF', 'wheelR', 'rider'], .10, 'solid')   # casts the shadow only
        k.low('far', ['main', 'steer', 'wheelF', 'wheelR', 'rider'], .24)               # a whole rival beyond 20 m
        k.finish(OUT + '/hero.glb', ao_dist=.7, rays=48)
    if 'punch' in which:            # the same rider with one arm thrown out, swapped in for a third of a second
        for s, n in (('L', 'punchL'), ('R', 'punchR')):
            k = Kit()
            k.nodes.pop('main')
            riding(k, n, .15, s)
            k.finish(f'{OUT}/{n}.glb', ao_dist=.5, rays=24)
    if 'traffic' in which:
        for n, f in (('auto', auto), ('taxi', car), ('bus', bus)):
            k = Kit()
            k.node(n)
            k.nodes.pop('main')
            f(k)
            k.low(n + 'L', [n], .34)
            k.finish(f'{OUT}/{n}.glb', ao_dist=1.2, rays=24)
