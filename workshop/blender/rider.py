"""Seated scooter rider from the MakeHuman CC0 body, clothes and shoes. Blender axes: +Y forward, +Z up, metres."""
import numpy as np
import mhpack


def norm(v):
    return v / max(1e-9, np.linalg.norm(v))


def rot_between(a, b):
    a, b = norm(a), norm(b)
    v, c = np.cross(a, b), float(a @ b)
    if c < -0.9999:
        return -np.eye(3)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def axis_rot(ax, a):
    x, y, z = norm(np.array(ax, float))
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * k @ k


class Human:
    def __init__(self, src, targets):
        self.src = src
        self.meta, b = mhpack.load(src + '/base.pack')
        tm, t = mhpack.load(src + '/targets.pack')
        P = b['positions'].reshape(-1, 3).astype(float)
        for name, w in targets.items():
            o, n, s = tm['targets'][name]
            idx = np.cumsum(t['idx'][o:o + n].astype(np.int64)) % 65536
            d = np.stack([(t[a + 'lo'][o:o + n].astype(np.uint16) | (t[a + 'hi'][o:o + n].astype(np.uint16) << 8)).astype(np.int16)
                          for a in 'xyz'], 1)
            d = np.cumsum(d, 0, dtype=np.int16).astype(float)   # indices and values are both delta coded
            np.add.at(P, idx, d * s * w)
        self.P, self.b = P, b
        n = self.meta['vertexCount']
        names = [x['name'] for x in self.meta['bones']]
        self.names = names
        W = np.zeros((n, len(names)), np.float32)
        vi = np.repeat(np.arange(n), np.diff(b['wOff'].astype(np.int64)))
        W[vi, b['wBone']] = b['wVal']
        self.W = W
        J = self.meta['joints']
        self.head = {x['name']: P[J[x['head']]].mean(0) for x in self.meta['bones']}
        self.tail = {x['name']: P[J[x['tail']]].mean(0) for x in self.meta['bones']}
        self.parent = {x['name']: x['parent'] for x in self.meta['bones']}

    def proxy(self, name):
        m, a = mhpack.load(f'{self.src}/proxies/{name}.pack')
        P = self.P
        sc = np.array([abs(P[i][k] - P[j][k]) / d for k, (i, j, d) in enumerate(m['scale'])])
        r = a['refs'].reshape(-1, 3)
        w = a['weights'].reshape(-1, 3)
        pos = (P[r] * w[..., None]).sum(1) + a['offsets'].reshape(-1, 3) * sc
        W = (self.W[r] * np.abs(w)[..., None]).sum(1)
        W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
        return dict(pos=pos, W=W, fs=a['faceSizes'], fv=a['faceVerts'], fu=a['faceUVs'], uv=a['uvs'].reshape(-1, 2), dele=a['deleteVerts'])

    def pose(self, rot, root):
        """rot: bone -> world rotation applied about its head (children inherit). Returns bone 3x4 matrices."""
        R, T = {}, {}

        def go(b):
            if b in R:
                return
            p = self.parent[b]
            if p is None:
                Rp, Tp = np.eye(3), np.zeros(3)
            else:
                go(p)
                Rp, Tp = R[p], T[p]
            h = self.head[b]
            hw = Rp @ h + Tp
            R[b] = rot[b] if b in rot else Rp
            T[b] = hw - R[b] @ h
        for b in self.names:
            go(b)
        self.R, self.T = R, T
        return R, T

    def jpos(self, b, end='head'):
        return self.R[b] @ (self.head if end == 'head' else self.tail)[b] + self.T[b]

    def skin(self, pos, W):
        R = np.stack([self.R[b] for b in self.names])
        T = np.stack([self.T[b] for b in self.names])
        M = np.einsum('vb,bij->vij', W, R)
        return np.einsum('vij,vj->vi', M, pos) + W @ T


def ik(h, a, b, c, target, pole):
    """Two-bone: joint a -> b -> end c reaches target, middle joint pushed to pole. Returns world rotations for the two bones."""
    A = h.jpos(a)
    ha, hb = h.head[a], h.head[b]
    hc = h.head[c]
    l1, l2 = np.linalg.norm(hb - ha), np.linalg.norm(hc - hb)
    d = target - A
    L = min(np.linalg.norm(d), (l1 + l2) * .995)
    u = norm(d)
    x = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    y = np.sqrt(max(0, l1 * l1 - x * x))
    p = norm(pole - (pole @ u) * u)
    mid = A + u * x + p * y
    end = A + u * L
    return rot_between(hb - ha, mid - A), rot_between(hc - hb, end - mid)


def build(src, seat, grip, foot, punch=None):
    """seat: hip-centre point; grip/foot: right-hand and right-ankle targets, in Blender axes (metres)."""
    M = 'macrodetails/'
    h = Human(src, {M + 'asian-male-young': .5, M + 'caucasian-male-young': .5,
                    M + 'universal-male-young-averagemuscle-averageweight': 1.0})
    # MakeHuman is Y up, Z forward, decimetres. Work in that frame.
    skin = h.P[h.b['regions'] < 10]
    S = 1.72 / (skin[:, 1].max() - skin[:, 1].min())
    toM = lambda v: np.array([-v[0], v[2], v[1]]) / S   # blender -> MH
    hip = (h.head['upperleg01.L'] + h.head['upperleg01.R']) / 2
    rot = {}
    lean = lambda a: axis_rot([1, 0, 0], a)
    h.pose({}, 0)
    rot['root'] = lean(-.22)
    rot['spine05'] = lean(-.02)
    rot['spine04'] = lean(.10)
    rot['spine03'] = lean(.17)
    rot['spine02'] = lean(.20)
    rot['spine01'] = lean(.22)
    rot['neck01'] = lean(.10)
    rot['neck02'] = lean(.0)
    rot['neck03'] = lean(-.04)
    rot['head'] = lean(-.02)
    h.pose(rot, 0)
    off = toM(np.array(seat)) - (h.jpos('upperleg01.L') + h.jpos('upperleg01.R')) / 2
    for s, sx in (('L', 1), ('R', -1)):
        rot['clavicle.' + s] = axis_rot([0, 0, 1], sx * -.10) @ axis_rot([0, 1, 0], sx * -.22) @ rot['spine01']
        h.pose(rot, 0)
        hit = s == punch
        # a punch goes out to the side at shoulder height; otherwise the hand is on the grip
        tg = toM(np.array([.80 * -sx, .16, 1.36]) if hit else np.array([grip[0] * -sx, grip[1], grip[2]])) - off
        a, b = ik(h, 'upperarm01.' + s, 'lowerarm01.' + s, 'wrist.' + s, tg, np.array([0, -.9, -.4]) if hit else np.array([sx * .75, -.7, -.35]))
        # roll the forearm so the palms face down on the grips
        rot['upperarm01.' + s] = a
        rot['upperarm02.' + s] = a
        rot['lowerarm01.' + s] = b
        ax = b @ (h.head['wrist.' + s] - h.head['lowerarm01.' + s])
        rot['lowerarm02.' + s] = axis_rot(ax, sx * .5) @ b
        hand = norm(np.array([sx * 1.0, .02, .25]) if hit else np.array([-sx * .12, -.30, 1.0]))
        cur = h.head['finger3-1.' + s] - h.head['wrist.' + s]
        w = rot_between(b @ cur, hand) @ axis_rot(ax, sx * .55) @ b
        rot['wrist.' + s] = w
        side = norm(np.cross(hand, np.array([0, 1.0, 0])))
        for f in range(2, 6):
            for k, ang in ((1, .75), (2, 1.75), (3, 2.55)):
                rot[f'finger{f}-{k}.{s}'] = axis_rot(-side, ang) @ w
        for k, ang in ((1, .15), (2, .5), (3, .8)):
            rot[f'finger1-{k}.{s}'] = axis_rot(-side, ang) @ w
        h.pose(rot, 0)
        tf = toM(np.array([foot[0] * -sx, foot[1], foot[2]])) - off
        a, b = ik(h, 'upperleg01.' + s, 'lowerleg01.' + s, 'foot.' + s, tf, np.array([sx * .42, .5, 1.0]))
        rot['upperleg01.' + s] = rot['upperleg02.' + s] = a
        rot['lowerleg01.' + s] = rot['lowerleg02.' + s] = b
        rot['foot.' + s] = axis_rot([0, 1, 0], sx * .16)
        for t in range(1, 6):
            for k in (1, 2, 3):
                n = f'toe{t}-{k}.{s}'
                if n in h.names:
                    rot[n] = rot['foot.' + s]
        h.pose(rot, 0)
    out = {}
    suit, shoe = h.proxy('outfit_male_casualsuit06'), h.proxy('shoes_shoes02')
    b = h.b
    dele = np.zeros(len(h.P), bool)
    dele[suit['dele']] = dele[shoe['dele']] = True
    reg = b['regions']
    body = dict(pos=h.P, W=h.W, fv=b['faceVerts'], fu=b['faceUVs'], uv=b['uvs'].reshape(-1, 2), fs=np.full(len(b['faceVerts']) // 4, 4))
    fromM = lambda p: np.stack([-p[:, 0], p[:, 2], p[:, 1]], 1) * S
    for n, o in (('body', body), ('suit', suit), ('shoes', shoe)):
        p = fromM(h.skin(o['pos'], o['W']) + off)
        faces, fu, k = [], [], 0
        for s in o['fs'].astype(int):
            f = o['fv'][k:k + s]
            if n != 'body' or not (dele[f].any() or (reg[f] > 9).any()):
                keep = [i for i in range(s) if f[i] not in f[:i]]  # triangles are stored as quads with a repeated corner
                if len(keep) > 2:
                    faces.append([int(f[i]) for i in keep])
                    fu.append([int(o['fu'][k + i]) for i in keep])
            k += s
        out[n] = (p, faces, fu, o['uv'])
    J = {n: fromM((h.jpos(n) + off)[None])[0] for n in ('head', 'neck01', 'spine01', 'spine03', 'wrist.L', 'wrist.R', 'foot.L', 'foot.R')}
    J['top'] = fromM((h.jpos('head', 'tail') + off)[None])[0]
    return out, J


def standing(src, r):
    """A pedestrian at rest, feet at z = 0, facing +Y. r: numpy generator for small variations."""
    M = 'macrodetails/'
    h = Human(src, {M + 'asian-male-young': .5, M + 'caucasian-male-young': .5, M + 'universal-male-young-averagemuscle-averageweight': 1.0})
    skin = h.P[h.b['regions'] < 10]
    S = r.uniform(1.62, 1.78) / (skin[:, 1].max() - skin[:, 1].min())
    rot = {}
    h.pose(rot, 0)
    tw = r.uniform(-.2, .2)
    for b in ('spine03', 'spine02', 'spine01', 'neck01'):
        rot[b] = axis_rot([0, 1, 0], tw)
    rot['head'] = axis_rot([0, 1, 0], tw * 2.5) @ axis_rot([1, 0, 0], r.uniform(0, .25))
    h.pose(rot, 0)
    for s, sx in (('L', 1), ('R', -1)):
        a = h.jpos('upperarm01.' + s)
        fold = r.random() < .4
        tg = a + (np.array([-sx * 1.2, -2.2, 2.4]) if fold else np.array([sx * .7, -5.1, .5 + r.uniform(-.3, .5)]))
        A, B = ik(h, 'upperarm01.' + s, 'lowerarm01.' + s, 'wrist.' + s, tg, np.array([sx * .8, -.4, -1.0]))
        rot['upperarm01.' + s] = rot['upperarm02.' + s] = A
        rot['lowerarm01.' + s] = rot['lowerarm02.' + s] = rot['wrist.' + s] = B
        h.pose(rot, 0)
    out = {}
    suit, shoe = h.proxy('outfit_male_casualsuit06'), h.proxy('shoes_shoes02')
    b = h.b
    dele = np.zeros(len(h.P), bool)
    dele[suit['dele']] = dele[shoe['dele']] = True
    body = dict(pos=h.P, W=h.W, fv=b['faceVerts'], fu=b['faceUVs'], uv=b['uvs'].reshape(-1, 2), fs=np.full(len(b['faceVerts']) // 4, 4))
    base = min(h.skin(shoe['pos'], shoe['W'])[:, 1])
    for n, o in (('body', body), ('suit', suit), ('shoes', shoe)):
        q = h.skin(o['pos'], o['W'])
        p = np.stack([-q[:, 0], q[:, 2], q[:, 1] - base], 1) * S
        faces, fu, k = [], [], 0
        for s in o['fs'].astype(int):
            f = o['fv'][k:k + s]
            if n != 'body' or not (dele[f].any() or (b['regions'][f] > 9).any()):
                keep = [i for i in range(s) if f[i] not in f[:i]]
                if len(keep) > 2:
                    faces.append([int(f[i]) for i in keep])
                    fu.append([int(o['fu'][k + i]) for i in keep])
            k += s
        p, faces, _ = _compact(p, faces)
        out[n] = (p, faces, fu, o['uv'])
    return out


def _compact(p, faces):
    used = sorted({i for f in faces for i in f})
    ix = {o: k for k, o in enumerate(used)}
    return p[used], [[ix[i] for i in f] for f in faces], None
