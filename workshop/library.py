"""Fills models/ and catalogue.js from the freshly built parts. Usage: library.py <items dir> <import dir>
Items come from blender/items.py, imports from import.mjs, and the rest straight from Delivery Challenge's shipped GLBs."""
import glob
import json
import os
import sys
import bpy  # noqa: F401  (brings mathutils)
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE + '/blender')
import glb

ITEMS, IMPORT = sys.argv[1:3]
DC = HERE + '/../games/delivery-challenge/assets/'
OWN, MH = 'This project', 'CC0 (MakeHuman body and clothes)'
D, RA, SM, SU, MF = 'Delivery Challenge', 'Raftaar', 'Santa Mech', 'Surf', 'Mumbai Transformation film'
PEOPLE, VEH, CITY, PROPS, BEAST = 'Characters', 'Vehicles', 'Buildings and roads', 'Street props', 'Animals'
# id: name, group, game, licence, note, and for nodes of a shipped GLB: file, nodes
META = {
    'scooter': ('Scooter', VEH, D, OWN, 'Handlebar and both wheels are separate parts'),
    'scooter-parked': ('Parked scooter', VEH, D, OWN, 'One piece, for backgrounds'),
    'auto': ('Auto-rickshaw', VEH, D, OWN, ''),
    'taxi': ('Kaali-peeli taxi', VEH, D, OWN, ''),
    'bus': ('Red city bus', VEH, D, OWN, ''),
    'race-car': ('Race car', VEH, RA, OWN, 'Body colour is free to choose. Only good from behind: the nose is rough'),
    'toy-car': ('Parked car', VEH, SM, OWN, ''),
    'meridian-gt': ('Meridian GT supercar', VEH, MF, OWN, 'Hero car of the 2027 film. Body colour is free to choose. All four wheels are separate parts, pivoting on their hubs. For phones, --ratio .4 (27,000 triangles)'),
    'windsurfer': ('Windsurfer with sail', VEH, RA, OWN, ''),
    'surfboard': ('Surfboard', VEH, SU, OWN, ''),
    'rider': ('Delivery rider', PEOPLE, D, MH, 'Seated, with helmet and bag. No skeleton'),
    'bystander-man': ('Man standing', PEOPLE, D, MH, 'No skeleton'),
    'kids': ('Two children playing', PEOPLE, D, MH, 'No skeleton', 'gali', ['kids']),
    'surfer': ('Surfer', PEOPLE, SU, OWN, 'Crouched. Moves only inside Surf'),
    'mira': ('Mira', PEOPLE, SM, OWN, 'Moves only inside Santa Mech'),
    'santa-mech': ('Santa Mech', PEOPLE, SM, OWN, 'Moves only inside Santa Mech'),
    'meridian-robot': ('Meridian GT robot, standing', PEOPLE, MF, OWN, 'The Meridian GT unfolded, 5.2 m tall. Work in progress: from the film\'s Gate E pass 3 save of 2 Jan 2027, before that gate passed. No skeleton'),
    'meridian-robot-lite': ('Meridian GT robot, standing, light', PEOPLE, MF, OWN, 'The same robot with fewer triangles, for phones and for --to raw'),
    'meridian-transform': ('Meridian GT turns into the robot', PEOPLE, MF, OWN, 'Animated: 14 s, car to robot, every part a bone. Only --to three or kit. Work in progress, as meridian-robot'),
    'meridian-transform-lite': ('Meridian GT turns into the robot, light', PEOPLE, MF, OWN, 'The same animation with fewer triangles, for phones. Only --to three or kit'),
    'robot-grunt': ('Robot, standard', PEOPLE, SM, OWN, 'Moves only inside Santa Mech'),
    'robot-fast': ('Robot, fast', PEOPLE, SM, OWN, 'Moves only inside Santa Mech'),
    'robot-boss': ('Robot, boss', PEOPLE, SM, OWN, 'Moves only inside Santa Mech'),
    'cow': ('Garlanded cow', BEAST, D, OWN, 'Stands across the road, not along it', 'gali', ['cow']),
    'shops-plaster': ('Shops with flats, plaster', CITY, D, OWN, 'Front only. Any width, height, colour'),
    'shops-brick': ('Shops with flats, brick', CITY, D, OWN, 'Front only. Any width, height, colour'),
    'office-block': ('Office block', CITY, D, OWN, 'Front only. Any width, height, colour'),
    'chawl-house': ('Chawl house', CITY, D, OWN, 'Front only. Any width, height, colour'),
    'arch': ('House with a passage', CITY, D, OWN, '', 'gali', ['arch']),
    'metro-pier': ('Metro pier', CITY, D, OWN, ''),
    'sea-link-tower': ('Sea Link tower', CITY, D, OWN, 'With its cables'),
    'gate': ('Race gate', CITY, D, OWN, 'The banner is drawn by the game', 'race', ['gate']),
    'tree': ('Rain tree', PROPS, D, OWN, ''),
    'palm': ('Coconut palm', PROPS, D, OWN, ''),
    'christmas-tree': ('Christmas tree', PROPS, SM, OWN, 'With lights and gifts'),
    'street-lamp': ('Street lamp', PROPS, D, OWN, ''),
    'chai-stall': ('Chai stall', PROPS, D, OWN, ''),
    'fruit-cart': ('Fruit cart', PROPS, D, OWN, ''),
    'drums': ('Water drums and gas', PROPS, D, OWN, '', 'gali', ['drums']),
    'washing-line': ('Washing line', PROPS, D, OWN, ''),
    'saris': ('Curtain of saris', PROPS, D, OWN, '', 'gali', ['saris']),
    'parcel': ('Parcel', PROPS, D, OWN, '', 'race', ['parcel']),
    'chai-power-up': ('Cutting chai power-up', PROPS, D, OWN, '', 'race', ['chai']),
    'chappal': ('Flying chappal', PROPS, D, OWN, '', 'race', ['chappal']),
    'sutli-bomb': ('Sutli bomb', PROPS, D, OWN, '', 'race', ['sutli']),
    'rocket': ('Diwali rocket', PROPS, D, OWN, '', 'race', ['rocket']),
}
SURF = {
    'asphalt': ('Asphalt, cracked', 3, 'CC0, Poly Haven (Rob Tuytel)'), 'paver': ('Footpath pavers', 1.2, OWN), 'plaster': ('Painted plaster', 2.4, 'CC0, Poly Haven (Rob Tuytel)'),
    'brick': ('Brick', 2.4, 'CC0, Poly Haven (Rob Tuytel)'), 'concrete': ('Concrete', 2, 'CC0, Poly Haven (Dimitrios Savva)'), 'roadmap': ('Road markings and wear', 0, OWN),
    'atlas': ('Facades, windows, shop signs', 0, 'This project. Lettering: Anek Devanagari, OFL'), 'rider': ('Clothes, skin, number plates', 0, 'CC0 (MakeHuman)'), 'leaf': ('Leafy twig', 0, OWN),
    'labels': ('Brand and gate lettering', 0, 'This project. Lettering: Anek Devanagari, OFL'), 'sky_golden': ('Sky, golden hour', 0, OWN), 'sky_monsoon': ('Sky, monsoon', 0, OWN),
}


def loose(path, mixed):
    """Parts written by import.mjs: turned so that forward is -Z, and welded. mixed: the faces look both ways, only the normals are right."""
    out = []
    for p in json.load(open(path)):
        A = [np.array(p[k], float).reshape(-1, n) for k, n in (('P', 3), ('N', 3), ('C', 4), ('U', 2))]
        for a in A[:2]:
            a[:, [0, 2]] *= -1
        size = np.ptp(A[0], 0).max()
        key = np.concatenate([np.rint(A[0] / size * 60000), np.rint(A[1] * 100), np.rint(A[2] * 400), np.rint(A[3] * 100)], 1).astype(int)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1)
        I = (inv[np.array(p['I'])] if 'I' in p else inv).reshape(-1, 3)
        I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]
        P, N, C, U = (a[first] for a in A)
        back = (np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]) * N[I].sum(1)).sum(1) < 0
        if mixed:
            I[back] = I[back][:, ::-1]
        out.append(dict(node=p['node'], mat=p['mat'], pivot=np.zeros(3), P=P, N=N, C=C, U=U, I=I))
    return out


def outward(parts):
    """Turns pieces that were modelled inside out, so that a game may draw front faces only."""
    V = np.concatenate([p['P'] for p in parts])
    at = np.cumsum([0] + [len(p['P']) for p in parts])
    size = np.ptp(V, 0).max()
    tree = BVHTree.FromPolygons(V.tolist(), np.concatenate([p['I'] + o for p, o in zip(parts, at)]).tolist())
    g = np.random.default_rng(2)
    turned = 0
    for p in parts:
        I = p['I']
        _, w = np.unique(np.rint(p['P'] / size * 30000).astype(int), axis=0, return_inverse=True)
        W = w.reshape(-1)[I]
        edge, root = {}, list(range(len(I)))

        def find(a):
            while root[a] != a:
                root[a] = root[root[a]]
                a = root[a]
            return a
        for f, (a, b, c) in enumerate(W.tolist()):
            for e in ((a, b), (b, c), (c, a)):
                edge.setdefault(e, []).append(f)
        for (a, b), fs in edge.items():                                  # neighbours that agree on which side is the front
            for f in fs[:1]:
                for h in edge.get((b, a), ())[:1]:
                    root[find(f)] = find(h)
        comp = np.array([find(f) for f in range(len(I))])
        T = p['P'][I]
        n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
        area = np.linalg.norm(n, axis=1)
        for q in np.unique(comp):
            F = np.flatnonzero((comp == q) & (area > 0))
            if not len(F):
                continue
            open_ = [0, 0]
            for f in g.choice(F, 24, p=area[F] / area[F].sum()):
                u = n[f] / area[f]
                c = T[f].mean(0)
                for _ in range(6):
                    d = g.normal(size=3)
                    d /= np.linalg.norm(d)
                    d = d + u if d @ u > 0 else -d + u
                    for k, s in enumerate((1, -1)):
                        open_[k] += tree.ray_cast(Vector(c + u * s * size * 1e-4), Vector(d * s))[0] is None
            if open_[1] > open_[0] * 1.6 + 6:
                turned += len(F)
                sel = comp == q
                mine = np.unique(I[sel])
                if not np.isin(I[~sel], mine).any():
                    p['N'][mine] *= -1
                    I[sel] = I[sel][:, ::-1]
                else:                                                     # shares vertices with a piece that stays
                    k = len(p['P'])
                    new = np.zeros(k, int)
                    new[mine] = np.arange(len(mine)) + k
                    I[sel] = new[I[sel]][:, ::-1]
                    for a in 'PNUC':
                        p[a] = np.concatenate([p[a], p[a][mine] * (-1 if a == 'N' else 1)])
    return turned


ANIM = {'meridian-transform', 'meridian-transform-lite'}               # animated: a plain glTF with a skin, copied as it is


def anim(id_, path):
    if os.path.exists(f'{ITEMS}/{id_}.glb'):
        open(path, 'wb').write(open(f'{ITEMS}/{id_}.glb', 'rb').read())
    else:
        print(f'{id_:16s} kept')
    j, _ = glb.chunks(path)
    x = j['scenes'][0]['extras']
    return dict(tris=x['tris'], size=x['size'], size_end=x['size_end'], seconds=x['seconds'], bones=x['bones'], kb=round(os.path.getsize(path) / 1024),
                parts=[m['name'] for m in j['meshes']], animation=[a['name'] for a in j['animations']])


cat = []
for f in glob.glob(HERE + '/models/*.glb'):
    if os.path.basename(f)[:-4] not in META:
        print('not in the list any more:', f)
for id_, (name, group, game, lic, note, *src) in META.items():
    path = f'{HERE}/models/{id_}.glb'
    if id_ in ANIM:
        cat.append(dict(id=id_, name=name, group=group, game=game, licence=lic, note=note, **anim(id_, path)))
        continue
    if src:
        parts = [p for p in glb.read(DC + src[0] + '.glb') if p['node'] in src[1]]
        base = parts[0]['pivot'] - ([0, 1.35, 0] if id_ == 'gate' else [0, 0, 0])
        for p in parts:
            p['P'], p['pivot'], p['node'] = p['P'] - base, np.zeros(3), 'main'
    elif os.path.exists(f'{IMPORT}/{id_}.json'):
        parts = loose(f'{IMPORT}/{id_}.json', game == SU or id_ == 'christmas-tree')
    elif os.path.exists(f'{ITEMS}/{id_}.glb'):
        open(path, 'wb').write(glb.quantise(f'{ITEMS}/{id_}.glb'))
        parts = glb.read(path)
    else:                                                                 # its builder did not run this time: keep the model as it is
        print(f'{id_:16s} kept')
        parts = None
    if parts is None:
        parts = glb.read(path)
    else:
        turned = outward(parts) if game == D else 0
        glb.write(path, parts)
        print(f'{id_:16s} turned {turned}')
    V = np.concatenate([p['P'] for p in parts])
    w, h, d = np.ptp(V, 0)
    cat.append(dict(id=id_, name=name, group=group, game=game, licence=lic, note=note, tris=int(sum(len(p['I']) for p in parts)),
                    size=[round(float(x), 2) for x in (w, h, d)], kb=round(os.path.getsize(path) / 1024), parts=sorted({p['node'] for p in parts})))
tex = [dict(id=k, name=n, tile=t, licence=l, files=[os.path.basename(f) for f in sorted(glob.glob(f'{HERE}/textures/{k}*.webp'))],
            kb=round(sum(os.path.getsize(f) for f in glob.glob(f'{HERE}/textures/{k}*.webp')) / 1024)) for k, (n, t, l) in SURF.items()]
open(HERE + '/catalogue.js', 'w').write('// Generated by library.py\nself.CATALOGUE = ' + json.dumps(dict(models=cat, textures=tex), indent=1, ensure_ascii=False) + ';\n')
print(len(cat), 'models', sum(c['kb'] for c in cat), 'KB,', len(tex), 'textures', sum(t['kb'] for t in tex), 'KB')
for c in cat:
    print(f"{c['id']:16s}{c['tris']:7d}  {c['size']}  {c['kb']} KB {c['parts']}")
