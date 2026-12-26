"""Builds every item of the library on its own, standing at the origin. Usage: items.py <makehuman assets> <out dir> [item ...]
Blender axes here (+Y forward, +Z up); the GLB comes out with +Y up and forward = -Z."""
import math
import sys
import numpy as np
import blocks
import vehicles as veh
from blocks import *

SRC, OUT, only = sys.argv[1], sys.argv[2], sys.argv[3:]


def moved(fn, x, y=0, z=0):
    """Run a builder that places its part somewhere on the street, and bring the part back to the origin."""
    def f():
        fn()
        for nd in blocks.k.nodes.values():
            for p in nd['parts'].values():
                p.v = [(a - x, b - y, c - z) for a, b, c in p.v]
    return f


def scooter():
    veh.scooter(blocks.k)         # comes with nodes main, steer, wheelF, wheelR


def rider():
    k = blocks.k
    k.node('rider')
    J = veh.human_parts(SRC, (0, -.17, .885), (.292, .345, 1.045), (.125, .24, .445), .34, k)
    h = (J['head'] + J['top']) / 2
    veh.helmet(k, (0, h[1] + .035, h[2] + .035), 'paint')
    veh.bag(k)
    veh.straps(k, J)


def house(*a, **kw):
    return moved(lambda: building(1, *a, **kw), FACE, a[1] / 2)


ITEMS = {
    'scooter': scooter,
    'rider': rider,
    'auto': lambda: veh.auto(blocks.k),
    'taxi': lambda: veh.car(blocks.k),
    'bus': lambda: veh.bus(blocks.k),
    'scooter-parked': parked((.35, .02, .02)),
    'tree': moved(lambda: tree(8.35, 0, 7.6, 3.4, 3, 62), 8.35, 0, WALK),
    'palm': moved(lambda: palm(9.9, 0, 6.8, 1), 9.9, 0, WALK),
    'street-lamp': moved(lambda: lamp(1, 0), 7.85),
    'chai-stall': chai,
    'fruit-cart': cart([(.60, .26, .03), (.40, .03, .02), (.55, .45, .06), (.12, .25, .04)]),
    'bystander-man': moved(lambda: person(0, 0, 0, (.10, .22, .42), (.55, .55, .6), 1, .12), 0, 0, WALK),
    'washing-line': lambda: cloths(0, -2.1, 2.1, 3.2, 4),
    'metro-pier': lambda: pier(0),
    'sea-link-tower': lambda: (tower(1, 0), tower(-1, 0), blocks.k.box('concrete', (0, 0, 38.5), (2.3, 2.4, 11), (.74, .73, .70), scale=2.4, faces='xXyYZ')),
    'shops-plaster': house(0, 12.4, 3, 'plaster', CREAM, T2, [(0, 0, BLUE), (2, 2)], seed=1),
    'shops-brick': house(0, 12.4, 2, 'brick', (.95, .92, .9), T1, [(0, 3, ORG), (1, 5), (2, 4)], seed=3),
    'office-block': house(0, 18, 6, 'concrete', (.42, .50, .56), T1, [(2, 2), (1, 1), (0, 0)], seed=33),
    'chawl-house': house(0, 11, 2, 'plaster', MINT, T2, ['door', 'door', 'door'], seed=56),
}
for name, fn in ITEMS.items():
    if only and name not in only:
        continue
    k = blocks.k = Kit()
    k.nodes.pop('main')
    k.node('static')                            # blocks.layer comes back to this one
    big = name in ('metro-pier', 'sea-link-tower', 'shops-plaster', 'shops-brick', 'office-block', 'chawl-house', 'tree')
    fn()
    k.nodes = {{'static': 'main'}.get(n, n): v for n, v in k.nodes.items() if v['parts']}
    k.finish(f'{OUT}/{name}.glb', ao_dist=3.2 if big else .8, rays=32)
