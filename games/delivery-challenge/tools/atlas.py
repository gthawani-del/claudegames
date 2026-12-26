"""Models the facade parts in Blender and renders them flat into one 8 m x 8 m atlas. Usage: atlas.py <signs.png> <out dir> [size]
atlas_a = albedo x AO (gamma 2), atlas_n = normal.xy + roughness, atlas_e = night glow colour."""
import sys
import random
import bpy
import numpy as np
from PIL import Image

SIGNS, OUT = sys.argv[1], sys.argv[2]
SIZE = int(sys.argv[3]) if len(sys.argv) > 3 else 2048
bpy.ops.wm.read_factory_settings(use_empty=True)
R = random.Random(4)
MATS, V, F, FM = [], [], [], []
KEY = {}


def mat(rgb, rough=.8, glow=None):
    k = (tuple(rgb), rough, glow)
    if k not in KEY:
        KEY[k] = len(MATS)
        MATS.append(k)
    return KEY[k]


def box(x, y, w, h, z0, z1, m):
    """x, y = lower-left corner, z toward the viewer."""
    b = len(V)
    V.extend([(x, y, z0), (x + w, y, z0), (x + w, y + h, z0), (x, y + h, z0), (x, y, z1), (x + w, y, z1), (x + w, y + h, z1), (x, y + h, z1)])
    for f in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        F.append([b + i for i in f])
        FM.append(m)


def cyl(x, y, r, z0, z1, m, n=20):
    b = len(V)
    for k in range(n):
        a = 2 * np.pi * k / n
        V.append((x + r * np.cos(a), y + r * np.sin(a), z0))
        V.append((x + r * np.cos(a), y + r * np.sin(a), z1))
    for k in range(n):
        j = (k + 1) % n
        F.append([b + 2 * k, b + 2 * j, b + 2 * j + 1, b + 2 * k + 1])
        FM.append(m)
    F.append([b + 2 * k + 1 for k in range(n)])
    FM.append(m)


def frame(x, y, w, h, t, z0, z1, m):
    box(x, y, w, t, z0, z1, m)
    box(x, y + h - t, w, t, z0, z1, m)
    box(x, y + t, t, h - 2 * t, z0, z1, m)
    box(x + w - t, y + t, t, h - 2 * t, z0, z1, m)


WALL = mat((.55, .53, .50), .9)
ALU, DARKM, RUST = mat((.42, .42, .42), .45), mat((.05, .05, .055), .5), mat((.16, .075, .04), .85)
GLASS = mat((.018, .024, .028), .06)
WARM = mat((.42, .33, .20), .7, (1.0, .62, .27))
COOL = mat((.40, .42, .40), .7, (.70, .86, .95))
CURT = [mat(c, .9, (c[0] * 1.3, c[1] * .9, c[2] * .55)) for c in ((.45, .28, .16), (.20, .30, .33), (.40, .12, .10), (.44, .40, .30))]
WHITE = mat((.62, .62, .59), .5)
WOODB, WOODG, WOODT = mat((.05, .17, .26), .6), mat((.07, .20, .13), .6), mat((.17, .085, .04), .65)
STONE = mat((.30, .28, .25), .8)


def cell(c, r):
    return c * 2.0, (3 - r) * 2.0


# --- 0: aluminium slider behind a box grille
x, y = cell(0, 0)
box(x, y, 2, 2, -.4, -.02, mat((.03, .03, .03), .9))
box(x, y, 2, 2, -.14, -.10, GLASS)
for i in range(3):
    if i != 1:
        for k in range(9):
            box(x + .12 + i * .6 + k * .063, y + .1, .034, 1.8, -.24, -.14 + .02 * (k % 2), CURT[0])
frame(x, y, 2, 2, .10, -.12, 0, WALL)
frame(x + .10, y + .10, 1.8, 1.8, .05, -.10, -.02, ALU)
for i in (.68, 1.27):
    box(x + i, y + .12, .05, 1.76, -.10, -.03, ALU)
for i in range(13):
    box(x + .11 + i * .147, y + .06, .018, 1.88, .03, .05, DARKM)
for i in range(5):
    box(x + .06, y + .10 + i * .44, 1.88, .026, .05, .07, DARKM)
for k in range(5):
    cyl(x + .35 + k * .3, y + .2, .09, -.02, .10, mat((.24, .09, .045), .85))
    for q in range(26):
        a, b = R.uniform(-.14, .14), R.uniform(0, .34)
        box(x + .35 + k * .3 + a, y + .26 + b, .05, .04, .0 + R.random() * .06, .07 + R.random() * .07, mat(R.choice([(.05, .13, .03), (.08, .19, .04), (.10, .16, .05)]), .6))
# --- 1: painted timber casements, one leaf open
x, y = cell(1, 0)
box(x, y, 2, 2, -.5, -.42, WARM)
frame(x, y, 2, 2, .12, -.2, 0, WALL)
frame(x + .12, y + .12, 1.76, 1.76, .07, -.2, -.02, WOODB)
box(x + .975, y + .15, .05, 1.7, -.2, -.02, WOODB)
box(x + .15, y + 1.36, 1.7, .05, -.2, -.02, WOODB)
for a in (.19, 1.03):
    frame(x + a, y + .19, .78, 1.15, .07, -.12, -.06, WOODB)
    for k in range(2):
        box(x + a + .07, y + .52 + k * .38, .64, .035, -.12, -.07, WOODB)
    box(x + a + .07, y + .26, .64, 1.0, -.105, -.10, GLASS if a > .5 else CURT[3])
for k in range(4):
    box(x + .2 + k * .42, y + 1.43, .36, .38, -.12, -.10, GLASS)
for k in range(15):
    box(x + .17 + k * .116, y + .15, .014, 1.72, -.05, -.035, DARKM)
box(x + .02, y, 1.96, .10, 0, .10, STONE)
# --- 2: balcony door with side light and washing
x, y = cell(2, 0)
box(x, y, 2, 2, -.5, -.42, COOL)
frame(x, y, 2, 2, .09, -.2, 0, WALL)
frame(x + .09, y, .82, 1.91, .08, -.15, -.03, WOODT)
box(x + .17, y + .08, .66, .85, -.12, -.07, WOODT)
box(x + .25, y + .16, .50, .69, -.08, -.045, WOODT)
box(x + .17, y + .95, .66, .88, -.12, -.10, GLASS)
frame(x + .95, y + .62, .97, 1.29, .06, -.15, -.03, WOODT)
box(x + 1.0, y + .67, .87, 1.2, -.13, -.11, CURT[1])
box(x + .91, y, 1.09, .62, -.2, -.0, WALL)
for k, c in enumerate([(.35, .05, .05), (.55, .55, .5), (.07, .15, .35), (.5, .36, .07), (.2, .33, .2), (.42, .42, .45)]):
    box(x + .08 + k * .31, y + .72 - .1 * (k % 3), .25, .78 + .1 * (k % 3), .10, .125 + .01 * (k % 2), mat(c, .92))
box(x + .02, y + 1.49, 1.96, .012, .11, .122, DARKM)
# --- 3: stair-well jali and louvres
x, y = cell(3, 0)
box(x, y, 2, 2, -.3, -.26, mat((.10, .10, .09), .9, (.45, .33, .18)))
for i in range(6):
    for j in range(6):
        frame(x + i / 3, y + j / 3, 1 / 3, 1 / 3, .045, -.2, 0, WALL)
        box(x + i / 3 + .15, y + j / 3 + .03, .035, .27, -.16, -.02, WALL)
        box(x + i / 3 + .03, y + j / 3 + .15, .27, .035, -.16, -.02, WALL)


# --- shops, 4 m x 2 m each
def shop(x, y, kind):
    lamp = (1.0, .90, .72)
    back = mat((.45, .43, .38), .8, lamp)
    box(x, y, 4, 2, -1.2, -1.15, back)
    pal = {'kirana': [(.6, .08, .05), (.65, .42, .04), (.06, .28, .10), (.7, .7, .62), (.05, .12, .45), (.55, .20, .05), (.45, .03, .2)],
           'medical': [(.65, .68, .66), (.10, .38, .24), (.55, .60, .65), (.08, .25, .48), (.65, .30, .15), (.68, .66, .5)],
           'mobile': [(.05, .05, .06), (.12, .12, .14), (.4, .05, .08), (.05, .2, .5), (.6, .6, .62), (.5, .35, .05)]}[kind]
    rows = 6 if kind != 'mobile' else 7
    for r in range(rows):
        yy = y + .55 + r * 1.4 / rows
        box(x + .05, yy - .03, 3.9, .03, -1.15, -.86, WHITE if kind != 'kirana' else WOODT)
        cx = x + .08
        while cx < x + 3.85:
            w = R.uniform(.05, .15) if kind != 'mobile' else R.uniform(.07, .11)
            n = R.randint(1, 4)
            c = R.choice(pal)
            g = tuple(round(min(1, (q * .9 + .06) * l), 3) for q, l in zip(c, lamp))
            m = mat(c, .5, g)
            hh = R.uniform(.5, .92) * 1.4 / rows - .02
            for _ in range(n):
                if cx + w < x + 3.92:
                    box(cx, yy, w * .92, hh, -1.12, -.92 + R.uniform(-.03, .05), m)
                    cx += w
            cx += R.uniform(0, .02)
    top = mat((.24, .16, .09), .5) if kind == 'kirana' else mat((.5, .52, .53), .35)
    box(x + .25, y, 2.7, .62, -.75, -.32, top)
    box(x + .30, y + .10, 2.6, .44, -.33, -.31, mat((.2, .22, .22), .1, (.30, .27, .2)))
    for k in range(18):
        c = R.choice(pal)
        box(x + .34 + k * .14, y + .12 + .2 * (k % 2), .12, .16, -.32, -.29, mat(c, .4, tuple(round(q * .7, 3) for q in c)))
    if kind == 'kirana':
        for k in range(5):
            xx = x + .18 + k * .52
            box(xx, y + .02, .44, .34, -.26, .04, mat((.33, .27, .17), .95))
            c = [(.55, .42, .15), (.5, .16, .05), (.6, .56, .42), (.25, .12, .05), (.45, .38, .2)][k]
            box(xx + .03, y + .30, .38, .09, -.23, .02, mat(c, .95))
        for k in range(16):
            for q in range(5):
                box(x + .1 + k * .245, y + 1.28 + q * .115, .10, .10, -.06, -.02, mat(R.choice(pal), .3, tuple(round(z * .4, 3) for z in R.choice(pal))))
    # shopkeeper silhouette
    sx = x + 3.25
    shirt = mat(R.choice([(.35, .38, .42), (.12, .2, .32), (.4, .3, .2)]), .9, (.25, .22, .17))
    box(sx - .20, y + .0, .40, .72, -.62, -.42, mat((.05, .05, .07), .9))
    box(sx - .23, y + .70, .46, .56, -.62, -.38, shirt)
    cyl(sx, y + 1.42, .105, -.62, -.40, mat((.17, .085, .05), .7, (.24, .13, .07)))
    cyl(sx, y + 1.47, .112, -.66, -.45, mat((.01, .01, .01), .8))
    box(x + .4, y + 1.90, 3.2, .035, -.8, -.7, mat((.9, .9, .85), .4, (1.0, .97, .9)))
    frame(x, y, 4, 2, .06, -.3, 0, mat((.20, .20, .21), .6))


sx, sy = cell(0, 1)
shop(sx, sy, 'kirana')
sx, sy = cell(2, 1)
shop(sx, sy, 'medical')
sx, sy = cell(1, 2)
shop(sx, sy, 'mobile')
# --- rolling shutter
x, y = cell(0, 2)
SH = mat((.13, .20, .24), .55)
for k in range(24):
    box(x + .05, y + .06 + k * .0808, 1.9, .058, -.10, -.045, SH)
    box(x + .05, y + .06 + k * .0808 + .058, 1.9, .023, -.10, -.075, SH)
frame(x, y, 2, 2, .06, -.1, 0, mat((.10, .11, .12), .6))
box(x + .9, y + .07, .2, .07, -.05, .0, DARKM)
# --- AC condenser (left half), meter box, fan grille
x, y = cell(3, 2)
box(x, y, 2, 2, -.2, -.02, WALL)
box(x + .02, y + 1.02, 1.36, .96, -.02, .2, WHITE)
cyl(x + .55, y + 1.5, .40, .2, .205, DARKM, 40)
for k in range(12):
    rr = .04 + k * .032
    for a in range(40):
        t = a / 40 * 2 * np.pi
        cyl(x + .55 + rr * np.cos(t), y + 1.5 + rr * np.sin(t), .007, .2, .222, WHITE, 5)
for k in range(14):
    box(x + 1.06, y + 1.10 + k * .06, .26, .03, .2, .215, mat((.4, .4, .39), .5))
# corrugated tin (tileable strip)
for k in range(20):
    box(x + k * .1, y, .055, .96, .0, .03, mat((.21, .25, .27), .5))
    box(x + k * .1 + .055, y, .045, .96, -.01, .0, mat((.15, .18, .20), .6))
for k in range(26):
    box(x + R.random() * 1.9, y + R.random() * .9, R.uniform(.02, .1), R.uniform(.01, .05), .0, .032, RUST)
box(x + 1.44, y + 1.05, .52, .9, -.02, .1, mat((.22, .23, .22), .6))
box(x + 1.50, y + 1.40, .40, .45, .1, .115, GLASS)
for k in range(3):
    cyl(x + 1.58 + k * .12, y + 1.2, .035, .1, .13, DARKM)
# --- bus / auto side windows strip and manhole
x, y = cell(2, 3)
box(x, y, 2, 2, -.1, -.02, mat((.09, .085, .08), .9))
cyl(x + .5, y + 1.5, .46, -.02, 0, mat((.12, .115, .11), .55), 48)
cyl(x + .5, y + 1.5, .40, 0, .012, mat((.085, .08, .078), .5), 48)
for i in range(-7, 8):
    for j in range(-7, 8):
        if i * i + j * j < 46:
            box(x + .5 + i * .05 - .014, y + 1.5 + j * .05 - .014, .028, .028, .012, .026, mat((.14, .13, .125), .45))
box(x + 1.02, y + 1.02, .96, .96, -.02, 0, mat((.11, .105, .10), .6))
for k in range(11):
    box(x + 1.07 + k * .082, y + 1.08, .042, .84, 0, .004, mat((.006, .006, .006), .9))
for k in range(4):
    xx = x + k * .5
    box(xx, y, .5, 1, -.02, 0, mat((.36, .028, .022), .4))
    box(xx + .03, y + .42, .44, .50, -.02, .002, GLASS)
    box(xx + .03, y + .66, .44, .02, .002, .02, ALU)
    box(xx, y + .30, .5, .05, 0, .004, mat((.6, .5, .3), .4))
x, y = cell(3, 3)
box(x, y, 2, 2, -.1, -.02, mat((.4, .2, .05), .9))

me = bpy.data.meshes.new('a')
me.from_pydata(V, [], F)
ob = bpy.data.objects.new('a', me)
bpy.context.collection.objects.link(ob)
for i in range(len(MATS)):
    m = bpy.data.materials.new(str(i))
    m.use_nodes = True
    m.node_tree.nodes.clear()
    me.materials.append(m)
me.polygons.foreach_set('material_index', FM)
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = 24
s.cycles.use_denoising = False
s.cycles.max_bounces = 0
s.cycles.pixel_filter_type = 'BOX'
s.cycles.filter_width = 1.0
s.render.resolution_x = s.render.resolution_y = SIZE
w = bpy.data.worlds.new('w')
s.world = w
cam = bpy.data.cameras.new('c')
cam.type = 'ORTHO'
cam.ortho_scale = 8
co = bpy.data.objects.new('c', cam)
co.location = (4, 4, 5)
bpy.context.collection.objects.link(co)
s.camera = co
s.render.image_settings.file_format = 'OPEN_EXR'
s.render.image_settings.color_depth = '32'
s.view_settings.view_transform = 'Raw'


def bake(name, samples, wire):
    # emission-only render of one quantity; 'post' reuses the last render
    path = f'{OUT}/bake_{name}.exr'
    if 'post' not in sys.argv:
        for m, spec in zip(me.materials, MATS):
            t = m.node_tree
            t.nodes.clear()
            e, o = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial')
            t.links.new(e.outputs[0], o.inputs[0])
            wire(t, e.inputs[0], spec)
        s.cycles.samples = samples
        s.render.filepath = path
        bpy.ops.render.render(write_still=True)
    import OpenEXR
    c = OpenEXR.File(path).parts[0].channels
    return c['RGB' if 'RGB' in c else 'RGBA'].pixels[..., :3].astype(float)


def w_ao(t, sock, spec):
    n = t.nodes.new('ShaderNodeAmbientOcclusion')
    n.inputs['Distance'].default_value = .55
    n.samples = 1
    t.links.new(n.outputs['Color'], sock)


def flat(f):
    def w(t, sock, spec):
        sock.default_value = (*f(spec), 1)
    return w


alb = bake('col', 4, flat(lambda m: m[0]))
glow = bake('glow', 4, flat(lambda m: m[2] or (0, 0, 0)))
rough = bake('rough', 2, flat(lambda m: (m[1],) * 3))[..., 0]
ao = bake('ao', 24, w_ao)[..., 0]
nrm = np.zeros_like(alb)
nrm[..., 2] = 1     # box faces all look at the viewer; relief comes from edge normals added below
nl = np.maximum(np.linalg.norm(nrm, axis=-1, keepdims=True), 1e-6)
nrm = nrm / nl
edge = np.log(np.clip(ao, .05, 1))
nrm[..., 0] -= np.gradient(edge, axis=1) * .9
nrm[..., 1] += np.gradient(edge, axis=0) * .9
nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
# grime: rain streaks and dust settle on everything
from scipy.ndimage import gaussian_filter, zoom
g = np.random.default_rng(3)
st = gaussian_filter(g.random((SIZE, SIZE)), (SIZE / 40, SIZE / 700))
st = (st - st.min()) / np.ptp(st)
fine = gaussian_filter(g.random((SIZE, SIZE)), 1.2)
fine = (fine - fine.min()) / np.ptp(fine)
alb = alb * (.80 + .3 * st + .16 * (fine - .5))[..., None] * (.22 + .78 * ao ** 1.1)[..., None]
glow = glow * (.35 + .65 * ao)[..., None]
sg = np.asarray(Image.open(SIGNS).convert('RGB').resize((SIZE // 2, SIZE // 2), Image.LANCZOS)) / 255.
sl = np.where(sg <= .04045, sg / 12.92, ((sg + .055) / 1.055) ** 2.4) * .82
q, e = SIZE // 4, SIZE // 8


def paste(sy0, sy1, sx0, sx1, py, px, gl):
    a = sl[int(sy0 * q * 2):int(sy1 * q * 2), int(sx0 * q * 2):int(sx1 * q * 2)]
    h_, w_ = a.shape[:2]
    alb[py:py + h_, px:px + w_] = a * (.86 + .14 * st[py:py + h_, px:px + w_, None])
    nrm[py:py + h_, px:px + w_] = (0, 0, 1)
    rough[py:py + h_, px:px + w_] = .38
    glow[py:py + h_, px:px + w_] = a * gl


paste(0, .5, 0, 1, 3 * q, 0, 1.0)              # signs: two cells wide, upper half of row 3
paste(.5, 1, .5, 1, 3 * q, 3 * q, 0)           # delivery bag panel
alb = np.clip(alb, 0, 1)
im = lambda a, n: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{n}.png')
im(np.sqrt(alb), 'atlas_a')
im(np.stack([nrm[..., 0] * .5 + .5, nrm[..., 1] * .5 + .5, rough], -1), 'atlas_n')
im(np.sqrt(np.clip(glow, 0, 1)), 'atlas_e')
im(np.sqrt(sl[q:, :q]), 'plates_a')
print('materials', len(MATS), 'faces', len(F))
