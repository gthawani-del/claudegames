"""Gives a game its own copy of library models. Needs numpy and Pillow; --ratio below 1 also needs bpy.

  export.py <item> [<item> ...] --to three|raw|kit --out <dir> [--ratio .4] [--paint r,g,b]

three  one .glb per item for an unmodified three.js / GLTFLoader page: standard materials, textures inside.
       Animated items (meridian-transform) are a skinned mesh with one clip; play it with THREE.AnimationMixer.
raw    models.js for a page without libraries: self.MODELS[item] = { v, i, S, pal, d } with d in base64.
       v vertices of 12 bytes: position int16 x3 (times S / 32767), normal int8 x3, colour number uint8, light uint8, 0.
       Then i indices, uint16. pal[colour number] = [red, green, blue, roughness, metalness, glow], colours linear.
kit    the library file as it is, for the renderer of Delivery Challenge.
Axes: +Y up, forward is -Z, metres. Textures are averaged into colours for raw."""
import argparse
import base64
import io
import json
import os
import sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE + '/blender')
import glb

TX = dict(cloth='rider', clothB='rider', atlas='atlas', plaster='plaster', brick='brick', concrete='concrete', paver='paver', leaf='leaf')
PLAYER = ('paintB', 'clothB', 'fabricB')
GLOW = ('emit', 'lamp')
_im = {}


def image(name):
    """Texture as linear floats 0..1, or None."""
    f = f'{HERE}/textures/{name}.webp'
    if name not in _im:
        _im[name] = np.asarray(Image.open(f).convert('RGB')) / 255. if os.path.exists(f) else None
    return _im[name]


def srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


def webp(a, mode='RGB'):
    f = io.BytesIO()
    Image.fromarray(np.rint(np.clip(a, 0, 1) * 255).astype('u1'), mode).save(f, 'WEBP', quality=82, method=6)
    return f.getvalue()


def simplify(p, ratio):
    """Collapse-decimates one part in Blender. Seams are closed first, so that they do not tear open."""
    if p['mat'] == 'leaf':                                            # leaf cards would just vanish
        return p
    import bpy
    from kit import decimated
    size = np.ptp(p['P'], 0).max()
    _, first, inv = np.unique(np.rint(p['P'] / size * 20000).astype(int), axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    P, C = p['P'][first], p['C'][first]
    keep = [f for f in p['I'] if len(set(inv[f])) == 3]
    # two sheets back to back share their corners after welding; Blender refuses the second one, so they stay as they are
    if len({tuple(sorted(inv[f])) for f in keep}) < len(keep) * .98 or len(keep) < 60:
        return p
    V, F, U = decimated(P.tolist(), [inv[f].tolist() for f in keep], [p['U'][f].tolist() for f in keep], ratio)
    V, F, U = np.array(V), np.array(F).reshape(-1), np.array(U).reshape(-1, 2)
    d = lambda a, b: ((a[:, None] - b[None]) ** 2).sum(2)
    near = np.concatenate([d(V[i:i + 256], P).argmin(1) for i in range(0, len(V), 256)])
    T = V[F].reshape(-1, 3, 3)
    fn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    un = fn / np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    # smooth normals across edges flatter than 38 degrees
    N = np.zeros((len(F), 3))
    touch = [[] for _ in V]
    for i, v in enumerate(F):
        touch[v].append(i // 3)
    for i, v in enumerate(F):
        a = np.array(touch[v])
        s = fn[a][(un[a] @ un[i // 3]) > .788].sum(0)
        N[i] = s / max(np.linalg.norm(s), 1e-12)
    q = np.concatenate([F[:, None], np.rint(N * 100), np.rint(U * 5000)], 1).astype(int)
    _, f1, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    return dict(p, P=V[F[f1]], N=N[f1], U=U[f1], C=C[near[F[f1]]], I=inv.reshape(-1, 3))


def tint(p, paint):
    c = p['C'].copy()
    if p['mat'] in PLAYER:
        c[:, :3] *= paint
    return c


def pack(p, sel):
    """The faces in sel, with only the vertices that they use."""
    I = p['I'][sel]
    used, inv = np.unique(I, return_inverse=True)
    return used, inv.reshape(-1, 3)


def repaint(data, paint):
    """An animated glTF with its player colour set: the material called paintB carries it."""
    import struct
    n = struct.unpack('<I', data[12:16])[0]
    j = json.loads(data[20:20 + n])
    for m in j['materials']:
        if m['name'] == 'paintB':
            m['pbrMetallicRoughness']['baseColorFactor'] = [float(x) for x in paint] + [1]
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    rest = data[20 + n:]
    return struct.pack('<III', 0x46546C67, 2, 20 + len(js) + len(rest)) + struct.pack('<II', len(js), 0x4E4F534A) + js + rest


# ---- three
def three(parts, paint):
    o = glb.Blob()
    mats, meshes, nodes, images, textures, seen = [], [], [], [], [], {}

    def tex(name, data):
        if name not in seen:
            images.append(dict(bufferView=o.raw(data), mimeType='image/webp'))
            textures.append(dict(extensions=dict(EXT_texture_webp=dict(source=len(images) - 1)), sampler=0))
            seen[name] = len(textures) - 1
        return dict(index=seen[name])

    def add(p, used, I, mat, colour):
        s = np.abs(p['P']).max() or 1
        c = np.ones((len(used), 4))
        if colour is not None:
            c[:, :3] = np.clip(colour[used] * (.35 + .65 * np.clip(p['C'][used, 3:], 0, 1)), 0, 1)
        at = dict(POSITION=o.put(p['P'][used].astype('<f4'), 'VEC3', 5126, mm=True), NORMAL=o.put(p['N'][used].astype('<f4'), 'VEC3', 5126),
                  TEXCOORD_0=o.put((p['U'][used] if p['mat'] in TX else np.zeros((len(used), 2))).astype('<f4'), 'VEC2', 5126),
                  COLOR_0=o.put(np.rint(c * 65535).astype('<u2'), 'VEC4', 5123, norm=True))
        if mat not in mats:
            mats.append(mat)
        node[-1].append(dict(attributes=at, indices=o.index(I), material=mats.index(mat)))

    for name in dict.fromkeys(p['node'] for p in parts):
        node = [[]]
        mine = [p for p in parts if p['node'] == name]
        piv = mine[0]['pivot']
        for p in mine:
            p = dict(p, P=p['P'] - piv)
            c = tint(p, paint)
            if p['mat'] in TX:
                t = TX[p['mat']]
                a = image(t + '_a') ** 2                               # gamma 2 to linear
                m = dict(name=p['mat'], pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.8))
                if t == 'leaf':
                    h = image('leaf_h')[..., :1]
                    m['pbrMetallicRoughness']['baseColorTexture'] = tex(t, webp(np.concatenate([srgb(a), h], 2), 'RGBA'))
                    m.update(alphaMode='MASK', alphaCutoff=.4, doubleSided=True)
                else:
                    m['pbrMetallicRoughness']['baseColorTexture'] = tex(t, webp(srgb(a)))
                    n = image(t + '_n') * 2 - 1
                    z = np.sqrt(np.clip(1 - n[..., 0] ** 2 - n[..., 1] ** 2, 0, 1))
                    m['normalTexture'] = tex(t + 'N', webp(np.stack([n[..., 0], n[..., 1], z], 2) * .5 + .5))
                    if t == 'atlas':                                   # lit windows and signs; raise emissiveIntensity by night
                        m.update(emissiveTexture=tex('atlasE', webp(image('atlas_e'))), emissiveFactor=[.15, .15, .15])
                add(p, *pack(p, slice(None)), m, c[:, :3])
                continue
            # untextured: one material per kind of surface, and one per colour for what glows
            f = p['I'][:, 0]
            key = np.concatenate([np.rint(c[f, :3] * 12)], 1) if p['mat'] in GLOW else np.stack([np.rint(p['U'][f, 0] * 5), np.rint(p['U'][f, 1] * 2)], 1)
            for q in np.unique(key, axis=0):
                sel = (key == q).all(1)
                used, I = pack(p, sel)
                if p['mat'] in GLOW:
                    e = c[used, :3].mean(0)
                    m = dict(name=p['mat'], pbrMetallicRoughness=dict(baseColorFactor=[0, 0, 0, 1], metallicFactor=0, roughnessFactor=1), emissiveFactor=[round(float(min(1, x)), 3) for x in e])
                    add(p, used, I, m, None)
                else:
                    r, k = p['U'][used].mean(0)
                    m = dict(name=p['mat'], pbrMetallicRoughness=dict(metallicFactor=round(float(k), 2), roughnessFactor=round(float(max(r, .05)), 2)))
                    add(p, used, I, m, c[:, :3])
        meshes.append(dict(name=name, primitives=node[0]))
        nodes.append(dict(name=name, mesh=len(meshes) - 1, translation=piv.tolist()))
    g = dict(scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, materials=mats)
    if images:
        g.update(images=images, textures=textures, samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)],
                 extensionsUsed=['EXT_texture_webp'], extensionsRequired=['EXT_texture_webp'])
    return o.glb(g)


# ---- raw
def flat(p, paint):
    """Per-face colour (r, g, b, roughness, metalness, glow), the texture averaged over the face."""
    c = tint(p, paint)[p['I']][..., :3].mean(1)
    if p['mat'] in TX:
        a = image(TX[p['mat']] + '_a')
        H, W = a.shape[:2]
        u = p['U'][p['I']]
        s = 0
        g = [(i, j) for i in range(8) for j in range(8 - i)]
        for i, j in g:
            w = np.array([(i + 1 / 3) / 8, (j + 1 / 3) / 8, 0])
            w[2] = 1 - w.sum()
            q = (u * w[None, :, None]).sum(1)
            s = s + a[(q[:, 1] * H).astype(int) % H, (q[:, 0] * W).astype(int) % W] ** 2
        return np.concatenate([c * s / len(g), np.tile([.8, 0, 0], (len(c), 1))], 1)
    r = p['U'][p['I']].mean(1)
    return np.concatenate([c, r, np.full((len(c), 1), float(p['mat'] in GLOW))], 1)


def raw(parts, paint):
    col = [flat(p, paint) for p in parts]
    A = np.concatenate(col)
    q = np.concatenate([np.rint(srgb(A[:, :3]) * 40), np.rint(A[:, 3:5] * 6), A[:, 5:] * 100], 1)
    step = 1
    while len(np.unique(np.rint(q / step), axis=0)) > 256:             # coarser until the colours fit one byte
        step *= 1.15
    _, inv = np.unique(np.rint(q / step), axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    pal = np.stack([A[inv == i].mean(0) for i in range(inv.max() + 1)])
    S = max(np.abs(p['P']).max() for p in parts)
    rows, at = [], 0
    for p in parts:
        n = len(p['I'])
        ix = p['I'].reshape(-1)
        r = np.zeros((n * 3, 12), 'u1')
        r[:, :6] = np.rint(p['P'][ix] / S * 32767).astype('<i2').view('u1').reshape(-1, 6)
        r[:, 6:9] = np.rint(p['N'][ix] * 127).astype('i1').view('u1').reshape(-1, 3)
        r[:, 9] = np.repeat(inv[at:at + n], 3)
        r[:, 10] = np.rint(np.clip(p['C'][ix, 3], 0, 1) * 255)
        rows.append(r)
        at += n
    v, idx = np.unique(np.concatenate(rows), axis=0, return_inverse=True)
    idx = idx.reshape(-1)
    if len(v) > 65535:
        sys.exit(f'{len(v)} vertices: too many for 16-bit indices, use a smaller --ratio')
    d = v.tobytes() + idx.astype('<u2').tobytes()
    return dict(v=len(v), i=len(idx), S=round(float(S), 5), pal=np.round(pal, 3).tolist(), d=base64.b64encode(d).decode())


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('items', nargs='+')
    a.add_argument('--to', choices=('three', 'raw', 'kit'), required=True)
    a.add_argument('--out', required=True)
    a.add_argument('--ratio', type=float, default=1)
    a.add_argument('--paint', default='.75,.05,.02', help='linear colour of the parts that take the player colour')
    a = a.parse_args()
    paint = np.array([float(x) for x in a.paint.split(',')])
    os.makedirs(a.out, exist_ok=True)
    models = {}
    for id_ in a.items:
        f = f'{HERE}/models/{id_}.glb'
        if not os.path.exists(f):
            sys.exit(f'No item called {id_}. See catalogue.js')
        j, _ = glb.chunks(f)
        if 'skins' in j:                                              # animated items go out as they are
            if a.to == 'raw' or a.ratio < 1:
                sys.exit(f'{id_} is animated: only --to three or kit, at full size. For fewer triangles take {id_}-lite if it exists')
            data = open(f, 'rb').read()
            if a.to == 'three':
                data = repaint(data, paint)
            open(f'{a.out}/{id_}.glb', 'wb').write(data)
            print(f"{id_}: {j['scenes'][0]['extras']['tris']} triangles, {len(data) // 1024} KB, animation {[x['name'] for x in j['animations']]}")
            continue
        parts = glb.read(f)
        n0 = sum(len(p['I']) for p in parts)
        if a.ratio < 1:
            parts = [simplify(p, a.ratio) for p in parts]
        if a.to == 'raw':
            models[id_] = raw(parts, paint)
            size = len(models[id_]['d'])
        else:
            if a.to == 'three':
                data = three(parts, paint)
                open(f'{a.out}/{id_}.glb', 'wb').write(data)
            elif a.ratio == 1:
                data = open(f, 'rb').read()
                open(f'{a.out}/{id_}.glb', 'wb').write(data)
            else:
                glb.write(f'{a.out}/{id_}.glb', parts)
            size = os.path.getsize(f'{a.out}/{id_}.glb')
        print(f"{id_}: {sum(len(p['I']) for p in parts)} of {n0} triangles, {size // 1024} KB")
    if a.to == 'raw':
        f = a.out + '/models.js'
        if os.path.exists(f):
            sys.exit(f + ' is already there: give another folder')
        open(f, 'w').write('// Generated by workshop/export.py\nself.MODELS = ' + json.dumps(models, separators=(',', ':')) + ';\n')
