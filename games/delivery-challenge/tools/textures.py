"""Builds the tiling surface, road-map and sky textures. Usage: textures.py <scan dir> <out dir>
Colours are written in gamma 2.0 (value = sqrt(linear)), so the shader decodes with one multiply.
<name>_a.png = albedo, <name>_n.png = normal.x, normal.y, roughness, <name>_h.png = height."""
import os
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom, map_coordinates
from scipy.spatial import cKDTree

SCAN, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)


def srgb2lin(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def load(n, size=None):
    im = Image.open(f'{SCAN}/{n}.png').convert('RGB')
    if size:
        im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im) / 255.


def noise(shape, freq, seed, octaves=5, gain=.5):
    """Tiling fbm in 0..1; freq = lattice cells along each axis."""
    r = np.random.default_rng(seed)
    out, amp, tot = np.zeros(shape), 1., 0.
    fy, fx = freq
    for _ in range(octaves):
        g = r.random((fy, fx))
        y, x = np.mgrid[0:shape[0], 0:shape[1]]
        out += amp * map_coordinates(g, [y * fy / shape[0], x * fx / shape[1]], order=3, mode='grid-wrap')
        tot += amp
        amp *= gain
        fy, fx = min(fy * 2, shape[0]), min(fx * 2, shape[1])
    out /= tot
    return (out - out.min()) / (out.max() - out.min())


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def normal(h, metres, depth):
    k = depth * h.shape[0] / metres / 2
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    n = np.stack([-dx, dy, np.ones_like(h)], -1)   # +Y up in the image
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def save(name, alb=None, nrm=None, rough=None, h=None):
    def w(suffix, a):
        Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{name}_{suffix}.png')
    if alb is not None:
        w('a', np.sqrt(np.clip(alb, 0, 1)))
    if nrm is not None:
        w('n', np.stack([nrm[..., 0] * .5 + .5, nrm[..., 1] * .5 + .5, np.broadcast_to(rough, nrm.shape[:2])], -1))
    if h is not None:
        w('h', h)


def voronoi(n, count, seed):
    r = np.random.default_rng(seed)
    p = r.random((count, 2))
    q = np.concatenate([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
    ids = np.tile(np.arange(count), 9)
    y, x = np.mgrid[0:n, 0:n] / n
    d, i = cKDTree(q).query(np.stack([y, x], -1).reshape(-1, 2), k=2)
    return d[:, 0].reshape(n, n), d[:, 1].reshape(n, n), ids[i[:, 0]].reshape(n, n)


def scan_nrm(name, size):
    s = load(name + '_nrm', size) * 2 - 1
    return s / np.maximum(np.linalg.norm(s, axis=-1, keepdims=True), 1e-6)


def cracks(n, seed):
    """Alligator and long cracks, 0 = none, 1 = crack centre."""
    y, x = np.mgrid[0:n, 0:n].astype(float)
    wx, wy = (noise((n, n), (6, 6), seed + 1) - .5) * n * .10, (noise((n, n), (6, 6), seed + 2) - .5) * n * .10
    d1, d2, _ = voronoi(n, 130, seed)
    e = map_coordinates(d2 - d1, [y + wy, x + wx], order=1, mode='grid-wrap')
    where = sm(.56, .74, noise((n, n), (3, 3), seed + 3, 3))
    a = (1 - sm(.0, .0052, e)) * where
    d1, d2, _ = voronoi(n, 7, seed + 9)
    e = map_coordinates(d2 - d1, [y + wy * 1.6, x + wx * 1.6], order=1, mode='grid-wrap')
    b = (1 - sm(.0, .006, e)) * sm(.42, .6, noise((n, n), (4, 4), seed + 5, 2))
    return np.maximum(a, b), where


# ---- asphalt, 3 m tile
N = 1024
if os.path.exists(f'{SCAN}/asphalt_alb.png'):
    alb = srgb2lin(load('asphalt_alb', N))
    nr = scan_nrm('asphalt_nrm'[:-4], N)
    ht = load('asphalt_h', N)[..., 0]
    ht = (ht - ht.min()) / (np.ptp(ht) + 1e-6)
    ro = load('asphalt_rgh', N)[..., 0]
    c, w = cracks(N, 21)
    ht = np.clip(ht * .55 + .4 - c * .6, 0, 1)
    n2 = normal(gaussian_filter(1 - c, 1, mode='wrap'), 3, .012)
    nr = nr + np.stack([n2[..., 0], n2[..., 1], 0 * c], -1)
    nr /= np.linalg.norm(nr, axis=-1, keepdims=True)
    alb = alb * (1 - .72 * c)[..., None]
    alb *= .085 / alb.mean()
    save('asphalt', alb, nr, np.clip(ro + .1 * c, 0, 1), ht)
else:
    d1, d2, i = voronoi(N, 26000, 3)
    tone = rng.random(26000)[i]
    stone = 1 - sm(.0, .0042, d1)
    tz = load('floor.terrazzo_alb', N).mean(-1)
    tz = (tz - gaussian_filter(tz, 12, mode='wrap')) * 1.6
    pl = load('wall.plaster-white_alb', N).mean(-1)
    pl = (pl - pl.mean()) * .8
    c, w = cracks(N, 21)
    mac = noise((N, N), (4, 4), 31, 4)
    base = .060 + .035 * (tone - .5) * stone * 2 * (tone > .35) + .05 * tz * .5 + .05 * pl + .03 * (mac - .5)
    base = np.where((tone > .93) & (stone > .3), base + .07 * stone, base)
    base = np.clip(base, .012, .4) * (1 - .75 * c)
    alb = base[..., None] * np.array([1.04, 1.0, .955])
    fine = stone * (.35 + .65 * tone)
    h = np.clip(.50 + .22 * (fine - .4) + .18 * (mac - .5) + .10 * pl * 3 - .55 * c, 0, 1)
    save('asphalt', alb, normal(h, 3, .011), np.clip(.80 + .12 * (tone - .5) - .08 * stone + .1 * c, 0, 1), h)

# ---- interlocking footpath pavers, 1.2 m tile
N = 512
y, x = np.mgrid[0:N, 0:N] / N
cols, rows = 6, 12
wob = .012 * np.sin(x * cols * 4 * np.pi)
yy = (y + wob) * rows
row = np.floor(yy).astype(int) % rows
xx = x * cols + (row % 2) * .5 + .05 * np.sin(yy * 2 * np.pi)
col = np.floor(xx).astype(int) % cols
u, v = np.abs(xx % 1 - .5) * 2, np.abs(yy % 1 - .5) * 2
joint = np.maximum(sm(.90, .985, u), sm(.80, .97, v))
tone = np.random.default_rng(5).random((rows, cols))[row, col]
pl = load('wall.plaster-white_alb', N)
gr = pl.mean(-1) / pl.mean()
red = (row % 6 < 2)[..., None]
cA, cB = np.array([.245, .215, .180]), np.array([.265, .095, .060])
dirt = noise((N, N), (4, 4), 8, 5)
alb = np.where(red, cB, cA) * (.72 + .5 * tone[..., None]) * gr[..., None] ** 1.3
alb = alb * (1 - .55 * joint[..., None]) * (.72 + .45 * dirt[..., None])
alb = alb + joint[..., None] * .015 * np.array([1, .85, .6])
h = np.clip((1 - joint) * (.78 + .22 * tone) + .10 * (gr - 1), 0, 1)
hs = gaussian_filter(h, .8, mode='wrap')
save('paver', alb, normal(hs, 1.2, .007), np.clip(.86 - .08 * tone, 0, 1), h)

# ---- photoscanned walls (Poly Haven, 512 px)
for name, src, grade in (('plaster', 'wall.plaster-white', None), ('brick', 'wall.brick-red', None), ('concrete', 'wall.concrete', None)):
    a = srgb2lin(load(src + '_alb'))
    orm = load(src + '_orm')
    if name == 'plaster':      # neutral, mean 0.62: tinted per building by vertex colour
        g = a.mean(-1, keepdims=True)
        a = (g * .75 + a * .25)
        a = a / a.mean() * .60
        a = np.clip(.60 + (a - .60) * 1.15, .05, 1)
    lum = a.mean(-1)
    if name == 'brick':
        sat = a.max(-1) - a.min(-1)
        h = gaussian_filter(sm(.10, .28, sat / (a.max(-1) + .05) * .4) * .8 + orm[..., 0] * .2, 1.0, mode='wrap')
        a = a * .62
    else:
        h = gaussian_filter(lum, 1, mode='wrap')
    h = (h - h.min()) / np.ptp(h)
    save(name, a * orm[..., :1] ** .5, scan_nrm(src, 512), orm[..., 1], h)

# ---- road map, 15 m x 100 m, tiles along the street. R puddle depth, G grime, B patch/wear; H = shop-light spill
W, L = 256, 1024
X = (np.arange(W) + .5) / W * 15 - 7.5
Z = (np.arange(L) + .5) / L * 100
x, z = np.meshgrid(X, Z)
n1 = noise((L, W), (22, 3), 41, 5)
n2 = noise((L, W), (60, 9), 42, 4)
track = sum(np.exp(-((x - c) / .42) ** 2) for l in (-5.25, -1.75, 1.75, 5.25) for c in (l - .8, l + .8))
gutter = sm(5.9, 7.4, np.abs(x))
dep = .50 * n1 + .16 * n2 + .13 * track + .22 * gutter - .10
hand = [(1.2, 14, 1.3, 2.9), (-2.4, 23, 1.1, 2.0), (2.9, 36, 1.5, 3.4), (.2, 47, 1.1, 2.2), (-3.6, 58, 1.7, 3.8), (2.0, 71, 1.4, 3.1), (-1.0, 84, 1.5, 3.0), (5.4, 93, 1.2, 3.5), (6.4, 28, .9, 6), (-6.5, 74, .9, 7)]
for px, pz, rx, rz in hand:
    dz = (z - pz + 50) % 100 - 50
    r = np.sqrt(((x - px) / rx) ** 2 + (dz / rz) ** 2) + (n2 - .5) * .9
    dep += .34 * np.exp(-r * r * 1.1)
puddle = np.clip((dep - .28) / .5, 0, 1)
oil = np.zeros_like(x)
r = np.random.default_rng(12)
for _ in range(90):
    px, pz, s = r.choice([-5.25, -1.75, 1.75, 5.25]) + r.normal(0, .35), r.random() * 100, r.uniform(.08, .5)
    dz = (z - pz + 50) % 100 - 50
    oil = np.maximum(oil, r.uniform(.3, .9) * np.exp(-(((x - px) / s) ** 2 + (dz / (s * r.uniform(1, 3))) ** 2)))
grime = np.clip(.35 * noise((L, W), (30, 5), 43, 5) + oil * .8 + .5 * gutter * noise((L, W), (90, 10), 44, 3), 0, 1)
patch = np.zeros_like(x)
for px, pz, wx, wz, t in [(-5.2, 9, 1.4, 4.5, .9), (3.4, 20, 1.1, 7, .8), (0, 33, 7.5, .55, 1), (-1.9, 44, 1.2, 3, .7), (5.3, 55, 1.5, 6, .9), (1.7, 64, .5, 12, .85), (-4.6, 80, 1.8, 3.4, .8), (3.2, 90, 1.3, 2.6, 1)]:
    dz = np.abs((z - pz + 50) % 100 - 50)
    e = np.minimum(wx - np.abs(x - px), wz - dz) + (n2 - .5) * .18
    patch = np.maximum(patch, t * sm(0, .1, e))
save('roadmap')
Image.fromarray((np.stack([puddle, grime, np.clip(.5 * patch + .4 * np.clip(track, 0, 1) * n1, 0, 1)], -1) * 255).astype(np.uint8)).save(f'{OUT}/roadmap_a.png')
spill = np.zeros_like(x)
for s, zs in ((1, (5, 17, 31, 38, 52, 60, 76, 90)), (-1, (9, 15, 29, 45, 57, 70, 78, 95))):
    for c in zs:
        dz = (z - c + 50) % 100 - 50
        spill += np.exp(-(dz / 3.4) ** 2) * np.exp(-np.abs(s * 9.5 - x) / 3.6)
Image.fromarray((np.clip(spill, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/roadmap_h.png')


# ---- skies: full azimuth x elevation (-10..90 deg), linear / 4, gamma 2
def fbm3(p, seed, octaves):
    r = np.random.default_rng(seed)
    out, a, t = 0, 1, 0
    for o in range(octaves):
        g = r.random((32, 32, 8))
        out = out + a * map_coordinates(g, [p[..., 0] * 2 ** o, p[..., 1] * 2 ** o, p[..., 2] * 2 ** o], order=1, mode='grid-wrap')
        t += a
        a *= .52
    return out / t


W, H = 1536, 384
az = (np.arange(W) + .5) / W * 2 * np.pi
el = np.radians(90 - (np.arange(H) + .5) / H * 100)
az, el = np.meshgrid(az, el)
D = np.stack([np.sin(az) * np.cos(el), np.sin(el), -np.cos(az) * np.cos(el)], -1)
for name in ('golden', 'monsoon'):
    up = np.clip(D[..., 1], 0, 1)
    pl = D[..., [0, 2]] / (np.maximum(D[..., 1], 0) + .16)[..., None]
    q = np.concatenate([pl * 1.5 + 20, np.zeros_like(up)[..., None]], -1)
    warp = fbm3(q * .8, 5, 3)
    if name == 'golden':
        S = np.array([np.sin(np.radians(-10)) * np.cos(np.radians(21)), np.sin(np.radians(21)), -np.cos(np.radians(-10)) * np.cos(np.radians(21))])
        mu = np.clip(D @ S, -1, 1)
        t = up[..., None] ** .55
        hor, zen = np.array([1.30, .80, .44]), np.array([.17, .30, .52])
        sky = hor * (1 - t) + zen * t
        sky = sky * (.62 + .38 * (mu[..., None] * .5 + .5)) + np.array([1.0, .56, .24]) * (.42 * np.exp((mu - 1) * 7)[..., None] + 1.3 * np.exp((mu - 1) * 60)[..., None])
        f = fbm3(q * [1.0, .55, 1] + warp[..., None] * .9, 9, 7)
        d = sm(.47, .72, f) * sm(.02, .20, up)
        lit = fbm3(q * [1.0, .55, 1] + warp[..., None] * .9 - np.array([S[0], S[2], 0]) * .12, 9, 6)
        edge = np.clip(.55 + (f - lit) * 5, .15, 1.25)[..., None]
        cloud = np.array([1.5, .92, .55]) * edge * (.55 + .75 * np.exp((mu - 1) * 2.2)[..., None]) + np.array([.20, .20, .27])
        sky = sky * (1 - d[..., None] * .82) + cloud * d[..., None] * .82
    else:
        f = fbm3(q * [1.1, .8, 1] + warp[..., None] * 1.6, 19, 7)
        glow = np.exp(-up * 3.6)[..., None]
        sky = np.array([.020, .026, .042]) + np.array([.105, .072, .050]) * glow
        sky = sky * (.45 + 1.25 * sm(.30, .72, f))[..., None] + np.array([.05, .032, .02]) * (np.exp(-up * 9) * (.6 + .6 * np.cos(az - .3)))[..., None]
        sky *= 1.25
    a = np.sqrt(np.clip(sky / 4, 0, 1))
    a = a + (np.random.default_rng(1).random(a.shape) - .5) / 255
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/sky_{name}.png')
