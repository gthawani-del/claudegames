"""Reads and writes the GLB files of the workshop. numpy only."""
import json
import struct
import numpy as np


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


# ---- the library side: a model is a list of parts dict(node, mat, pivot, P, N, U, C, I), all float
TEXTURED = {'cloth', 'clothB', 'atlas', 'plaster', 'brick', 'concrete', 'paver', 'leaf'}   # all others keep (roughness, metalness) in U
FT = {5120: ('i1', 127), 5121: ('u1', 255), 5122: ('<i2', 32767), 5123: ('<u2', 65535), 5125: ('<u4', 1), 5126: ('<f4', 1)}


def chunks(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + n]), b[28 + n:]


def read(path):
    """Parts of a quantised GLB: positions in metres, linear tints, occlusion in C[:, 3]."""
    j, bn = chunks(path)

    def acc(i):
        a = j['accessors'][i]
        v = j['bufferViews'][a['bufferView']]
        t, div = FT[a['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        size = np.dtype(t).itemsize
        w = v.get('byteStride', n * size) // size
        q = np.frombuffer(bn, t, a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w)[:, :n]
        return q / div if a.get('normalized') else q
    out = []
    for nd in j['nodes']:
        pr = j['meshes'][nd['mesh']]['primitives'][0]
        A = pr['attributes']
        node, mat = nd['name'].rsplit('.', 1)
        C = acc(A['COLOR_0']).astype(float).copy()
        C[:, :3] = C[:, :3] ** 2 * 2
        U = acc(A['TEXCOORD_0']).astype(float).copy()
        if mat not in TEXTURED:
            U[:, 1] = 1 - U[:, 1]                                      # Blender's exporter turned v over
        out.append(dict(node=node, mat=mat, pivot=np.array(nd['extras']['pivot'], float), P=acc(A['POSITION']) * nd['scale'][0] + nd['translation'],
                        N=acc(A['NORMAL']).astype(float), U=U, C=C, I=acc(pr['indices']).reshape(-1, 3).astype(int)))
    return out


class Blob:
    """Collects accessors for a GLB."""
    def __init__(self):
        self.b, self.views, self.accs = bytearray(), [], []

    def raw(self, data, **kw):
        self.b += b'\0' * (-len(self.b) % 4)
        self.views.append(dict(buffer=0, byteOffset=len(self.b), byteLength=len(data), **kw))
        self.b += data
        return len(self.views) - 1

    def put(self, a, ty, ct, idx=False, norm=False, mm=False):
        """a: 2D array in its final type; padded columns beyond the type's width only keep the stride at 4 bytes."""
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[ty]
        v = self.raw(a.tobytes(), target=34963 if idx else 34962, **({} if idx else {'byteStride': a.shape[1] * a.itemsize}))
        d = dict(bufferView=v, componentType=ct, count=len(a), type=ty)
        if norm:
            d['normalized'] = True
        if mm:
            d['min'], d['max'] = a[:, :n].min(0).tolist(), a[:, :n].max(0).tolist()
        self.accs.append(d)
        return len(self.accs) - 1

    def index(self, I):
        big = I.max() > 65534
        return self.put(I.reshape(-1, 1).astype('<u4' if big else '<u2'), 'SCALAR', 5125 if big else 5123, idx=True)

    def glb(self, g):
        self.b += b'\0' * (-len(self.b) % 4)
        g = dict(asset=dict(version='2.0', generator='claudegames workshop'), scene=0, **g, accessors=self.accs, bufferViews=self.views, buffers=[dict(byteLength=len(self.b))])
        js = json.dumps(g, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        return struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(self.b)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(self.b), 0x004E4942) + bytes(self.b)


def write(path, parts, **extras):
    """Quantised GLB in the same layout that quantise() makes."""
    o, nodes, meshes = Blob(), [], []
    for p in parts:
        lo, hi = p['P'].min(0), p['P'].max(0)
        c, s = (lo + hi) / 2, max((hi - lo).max() / 2, 1e-4)
        q, nr = np.zeros((len(p['P']), 4), '<i2'), np.zeros((len(p['P']), 4), 'i1')
        q[:, :3] = np.rint((p['P'] - c) / s * 32767)
        nr[:, :3] = np.rint(p['N'] * 127)
        U = p['U'].copy()
        if p['mat'] not in TEXTURED:
            U[:, 1] = 1 - U[:, 1]
        co = np.clip(p['C'], 0, 1.999)
        co[:, :3] = np.sqrt(co[:, :3] / 2)
        co[:, 3] = np.minimum(co[:, 3], 1)
        at = dict(POSITION=o.put(q, 'VEC3', 5122, norm=True, mm=True), NORMAL=o.put(nr, 'VEC3', 5120, norm=True),
                  TEXCOORD_0=o.put(U.astype('<f4'), 'VEC2', 5126), COLOR_0=o.put(np.rint(co * 255).astype('u1'), 'VEC4', 5121, norm=True))
        meshes.append(dict(primitives=[dict(attributes=at, indices=o.index(p['I']))]))
        nodes.append(dict(name=f"{p['node']}.{p['mat']}", mesh=len(meshes) - 1, translation=c.tolist(), scale=[s] * 3, extras=dict(pivot=[float(x) for x in p['pivot']])))
    K = ['KHR_mesh_quantization']
    g = dict(extensionsUsed=K, extensionsRequired=K, scenes=[dict(nodes=list(range(len(nodes))), extras=extras)], nodes=nodes, meshes=meshes)
    open(path, 'wb').write(o.glb(g))
