"""Quantises the GLBs, converts textures to WebP and writes assets/pack.js, so the page opens from disk.
Usage: pack.py <texture dir> <glb dir> <assets dir>"""
import base64
import io
import json
import struct
import sys
import numpy as np
from PIL import Image

TEX, GLB, OUT = sys.argv[1:4]


def quantise(path):
    b = open(path, 'rb').read()
    L = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + L])
    bn = b[28 + L:]
    blob, views, accs, meshes, nodes = bytearray(), [], [], [], []
    T = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}
    N = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

    def read(i):
        a = j['accessors'][i]
        v = j['bufferViews'][a['bufferView']]
        n = N[a['type']]
        return np.frombuffer(bn, '<' + T[a['componentType']], a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n), a['componentType']

    def put(arr, ct, ty, norm=False, idx=False, mm=False):
        while len(blob) % 4:
            blob.append(0)
        raw = arr.tobytes()
        stride = arr.shape[1] * arr.itemsize if not idx else 0
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(raw), target=34963 if idx else 34962, **({} if idx else {'byteStride': stride})))
        blob.extend(raw)
        a = dict(bufferView=len(views) - 1, componentType=ct, count=len(arr), type=ty)
        if norm:
            a['normalized'] = True
        if mm:
            a['min'], a['max'] = arr[:, :3].min(0).tolist(), arr[:, :3].max(0).tolist()
        accs.append(a)
        return len(accs) - 1

    for nd in j['nodes']:
        if 'mesh' not in nd:
            continue
        pr = j['meshes'][nd['mesh']]['primitives'][0]
        A = pr['attributes']
        P = read(A['POSITION'])[0].astype(float)
        lo, hi = P.min(0), P.max(0)
        c, s = (lo + hi) / 2, max((hi - lo).max() / 2, 1e-4)
        q = np.zeros((len(P), 4), '<i2')
        q[:, :3] = np.rint((P - c) / s * 32767)
        nr = np.zeros((len(P), 4), 'i1')
        nr[:, :3] = np.rint(read(A['NORMAL'])[0] * 127)
        uv = read(A['TEXCOORD_0'])[0].astype('<f4')
        col, ct = read(A['COLOR_0'])
        col = col.astype(float) / {5126: 1, 5123: 65535, 5121: 255}[ct]
        co = np.clip(col, 0, 1.999)
        co[:, :3] = np.sqrt(co[:, :3] / 2)             # tint range 0..2, gamma 2
        ix = read(pr['indices'])[0].reshape(-1, 1)
        big = len(P) > 65535
        v3 = lambda a, ct, norm: put(a, ct, 'VEC3', norm)
        prim = dict(attributes=dict(), indices=put(ix.astype('<u4' if big else '<u2'), 5125 if big else 5123, 'SCALAR', idx=True))
        # VEC3 accessors over 4-component strides keep the data 4-byte aligned
        i = put(q, 5122, 'VEC4', True, mm=True); accs[i]['type'] = 'VEC3'; prim['attributes']['POSITION'] = i
        i = put(nr, 5120, 'VEC4', True); accs[i]['type'] = 'VEC3'; prim['attributes']['NORMAL'] = i
        prim['attributes']['TEXCOORD_0'] = put(uv, 5126, 'VEC2')
        prim['attributes']['COLOR_0'] = put(np.rint(co * 255).astype('u1'), 5121, 'VEC4', True)
        meshes.append(dict(primitives=[prim]))
        t = np.array(nd.get('translation', [0, 0, 0]), float)
        nodes.append(dict(name=nd['name'], mesh=len(meshes) - 1, translation=(t + c).tolist(), scale=[s] * 3, extras=dict(pivot=t.tolist())))
    g = dict(asset=dict(version='2.0', generator='delivery-challenge pack.py'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'],
             scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    blob += b'\0' * (-len(blob) % 4)
    return struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob)


out, total = {}, 0
Q = dict(asphalt_a=84, asphalt_n=80, asphalt_h=70, atlas_a=82, atlas_n=74, atlas_e=74, rider_a=86, rider_n=80, sky_golden=92, sky_monsoon=92)
SIZE = dict(atlas_n=1024, atlas_e=1024)
for n in ('asphalt', 'paver', 'plaster', 'brick', 'concrete', 'roadmap', 'atlas', 'rider', 'leaf', 'sky', 'labels'):
    for s in ('a', 'n', 'h', 'e', 'golden', 'monsoon'):
        try:
            im = Image.open(f'{TEX}/{n}_{s}.png')
        except FileNotFoundError:
            continue
        k = f'{n}_{s}'
        im = im.convert('L' if s == 'h' else 'RGB')
        if k in SIZE:
            im = im.resize((SIZE[k],) * 2, Image.LANCZOS)
        f = io.BytesIO()
        im.save(f, 'WEBP', quality=Q.get(k, 82), method=6)
        out[k] = 'data:image/webp;base64,' + base64.b64encode(f.getvalue()).decode()
        total += len(f.getvalue())
        print(f'{k:14s}{im.size}  {len(f.getvalue()) // 1024} KB')
em = (np.asarray(Image.open(f'{TEX}/atlas_e.png').convert('RGB')) / 255.) ** 2.2
H, W = em.shape[:2]


def halos(block):
    """Colour of each sign board: the mean of its emission map. Single lamps bring their own."""
    rows = []
    for s in json.load(open(f'{GLB}/signs_{block}.json')):
        c = np.array(s.get('c', (1, 1, 1)))
        if 'uv' in s:
            u0, v0, u1, v1 = s['uv']
            c = em[int((1 - v1) * H):int((1 - v0) * H), int(u0 * W):int(u1 * W)].mean((0, 1))
        rows.append([s['x'], round(s['y'], 2), *s['z'], *(round(float(x), 3) for x in c / max(c.max(), 1e-3))])
    return rows


def model(n):
    b = quantise(f'{GLB}/{n}.glb')
    open(f'{OUT}/{n}.glb', 'wb').write(b)
    print(f'{n}.glb  {len(b) // 1024} KB')
    return base64.b64encode(b).decode()


HEAD = '/* Generated by tools/pack.py. Sources and licences: ASSETS.md */\n'
out['signs'] = halos('street')
for n in ('hero', 'punchL', 'punchR', 'race', 'gali', 'auto', 'taxi', 'bus', 'street'):
    out[n + '.glb'] = model(n)
open(f'{OUT}/pack.js', 'w').write(HEAD + 'self.DC_PACK=' + json.dumps(out, separators=(',', ':')) + ';\n')
# the other areas load after the lobby is up, one file each
for n in ('metro', 'sea', 'link', 'chawl', 'bazaar'):
    open(f'{OUT}/area-{n}.js', 'w').write(HEAD + '(self.DC_AREA=self.DC_AREA||{}).' + n + '=' + json.dumps({'glb': model(n), 'signs': halos(n)}, separators=(',', ':')) + ';\n')
