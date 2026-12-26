"""Things the race adds to the street: power-ups, chai, parcel and gate posts. Usage: race.py <out dir>
Every node sits in its own spot, so that none darkens another, and is exported around its own pivot."""
import math
import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../workshop/blender'))
import bpy
from kit import Kit

bpy.ops.wm.read_factory_settings(use_empty=True)
k = Kit()
k.nodes.pop('main')
spot = [0]


def node(n):
    spot[0] += 6
    k.node(n, (spot[0], 0, 1.5))
    return lambda x, y, z: (spot[0] + x, y, 1.5 + z)


# hawai chappal: white footbed, blue sole and straps. Toe towards +Y
o = node('chappal')
W = [(-.150, .040), (-.135, .052), (-.08, .056), (-.02, .050), (.04, .052), (.09, .061), (.125, .054), (.148, .034), (.156, .010)]
for z0, z1, m in ((-.020, 0, (.01, .10, .42)), (0, .008, (.80, .80, .76))):
    for f in (1, -1):
        pts = [(w * f, y) for y, w in W]
        for p, q in zip(pts, pts[1:]):
            a, b = (p, q) if f > 0 else (q, p)
            k.quad('solid', o(a[0], a[1], z0), o(b[0], b[1], z0), o(b[0], b[1], z1), o(a[0], a[1], z1), col=m, rm=(.7, 0))
    for (y, w), (y2, w2) in zip(W, W[1:]):
        k.quad('solid', o(-w, y, z1), o(w, y, z1), o(w2, y2, z1), o(-w2, y2, z1), col=m, rm=(.7, 0))
        k.quad('solid', o(-w2, y2, z0), o(w2, y2, z0), o(w, y, z0), o(-w, y, z0), col=m, rm=(.7, 0))
for s in (1, -1):
    k.tube('solid', [o(0, .095, .006), o(s * .018, .07, .040), o(s * .045, .01, .046), o(s * .050, -.035, .006)], .0085, 6, col=(.01, .13, .55), rm=(.4, 0))

# sutli bomb: a ball wound with green twine, with a wick
o = node('sutli')
k.ell('solid', o(0, 0, 0), (.085, .085, .080), 14, 10, 2.2, col=(.03, .16, .04), rm=(.95, 0))
for i in range(9):
    a = i * math.pi / 9
    ring = [o(.089 * math.cos(t) * math.cos(a), .089 * math.cos(t) * math.sin(a), .084 * math.sin(t)) for t in [q * 2 * math.pi / 14 for q in range(15)]]
    k.tube('solid', ring, .0065, 3, col=(.10, .34, .08) if i % 2 else (.32, .30, .10), rm=(.95, 0), caps=False)
k.tube('solid', [o(0, 0, .08), o(.01, 0, .12), o(.03, .01, .15)], .006, 4, col=(.6, .55, .4), rm=(.9, 0))
k.ell('emit', o(.032, .012, .155), (.014, .014, .018), 7, 5, 2, col=(1, .45, .08))

# diwali rocket: paper tube, cone, stick. Nose towards +Y
o = node('rocket')
ring = lambda y, r: [o(r * math.cos(t), y, r * math.sin(t)) for t in [q * 2 * math.pi / 12 for q in range(12)]]
for y0, y1, c in ((-.10, -.04, (.85, .55, .06)), (-.04, .04, (.62, .02, .03)), (.04, .10, (.85, .55, .06)), (.10, .15, (.62, .02, .03))):
    k.grid('solid', [ring(y1, .036), ring(y0, .036)], col=c, rm=(.45, .2), caps=False)
k.grid('solid', [ring(.26, .002), ring(.15, .046)], col=(.05, .16, .55), rm=(.4, .2), caps=False)
k.grid('solid', [ring(.15, .046), ring(.149, .003)], col=(.05, .16, .55), rm=(.4, .2), caps=False)
k.tube('solid', [o(0, .06, -.042), o(0, -.42, -.042)], .006, 4, col=(.42, .28, .14), rm=(.9, 0))
k.ell('emit', o(0, -.115, 0), (.028, .05, .028), 8, 6, 2, col=(1, .5, .12))

# cutting chai, three times life size so that it reads at 150 km/h
o = node('chai')
k.lathe('solid', o(0, 0, -.24), [(.001, 0), (.135, 0), (.15, .02), (.165, .10), (.185, .34)][::-1], 16, 'z', col=(.46, .19, .05), rm=(.08, 0))
k.lathe('solid', o(0, 0, -.24), [(.185, .34), (.200, .47), (.190, .47), (.176, .345)][::-1], 16, 'z', col=(.70, .66, .60), rm=(.05, .3))
k.lathe('solid', o(0, 0, -.24), [(.001, .352), (.178, .350)][::-1], 16, 'z', col=(.62, .30, .10), rm=(.25, 0))

# the hoop around it
n, m = 40, 8
R, r = .98, .055
rows = [[o((R + r * math.cos(v)) * math.cos(u), r * math.sin(v), (R + r * math.cos(v)) * math.sin(u)) for v in [q * 2 * math.pi / m for q in range(m)]] for u in [q * 2 * math.pi / n for q in range(n + 1)]]
k.grid('emit', rows, col=(1.0, .50, .06), caps=False)

# parcel: taped carton
o = node('parcel')
C = (.50, .30, .15)
c = o(0, 0, 0)
k.box('solid', c, (.62, .50, .46), C, (.9, 0))
k.box('solid', c, (.09, .506, .466), (.72, .56, .34), (.35, 0))
k.box('solid', o(.17, -.2515, .05), (.17, .004, .12), (.8, .8, .76), (.8, 0))
k.box('solid', o(-.18, -.2515, -.10), (.12, .004, .09), (.65, .05, .03), (.8, 0))

# gate: two lattice posts and a beam; render.js hangs the banner
o = node('gate')
for s in (-1, 1):
    for dx, dy in ((-.14, -.14), (.14, -.14), (.14, .14), (-.14, .14)):
        k.tube('solid', [o(s * 7.95 + dx, dy, -1.35), o(s * 7.95 + dx, dy, 5.2)], .022, 5, col=(.42, .43, .44), rm=(.45, .7))
    for i in range(13):
        z = -1.2 + i * .5
        for a, b in (((-.14, -.14), (.14, -.14)), ((.14, .14), (-.14, .14))):
            p, q = (a, b) if i % 2 else (b, a)
            k.tube('solid', [o(s * 7.95 + p[0], p[1], z), o(s * 7.95 + q[0], q[1], z + .5)], .010, 3, col=(.42, .43, .44), rm=(.45, .7), caps=False)
for z in (3.55, 5.15):
    k.tube('solid', [o(-8.1, 0, z), o(8.1, 0, z)], .035, 6, col=(.42, .43, .44), rm=(.45, .7))
k.finish(sys.argv[1] + '/race.glb', ao_dist=.4, rays=24, ground=False)
