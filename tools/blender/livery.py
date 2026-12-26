# Livery atlas for the Saqr 300, drawn with Pillow + raqm (Arabic shaping). Layout (2048 x 1024):
#   rows   0-352: left side (body x > 0), front at the left edge
#   rows 352-704: right side (body x < 0), front at the right edge
#   rows 704-1024, cols 0-1024: tailgate (1.92 m x 0.78 m)
#   rows 704-1024, cols 1024-1100: plain paint strip, height-graded mud (for every other painted face)
import numpy as np, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter
AW, AH = 2048, 1024
FRONT, REAR, Y0, Y1 = 2.62, 2.62, 0.55, 1.45   # side band covers z -REAR..FRONT, y Y0..Y1
SIDE_H = 352
ARABIC_FONT = '/usr/share/fonts/truetype/freefont/FreeSerifBold.ttf'
LATIN_BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def noise(w, h, scale, seed):
    rng = np.random.default_rng(seed); out = np.zeros((h, w))
    for o in range(4):
        s = scale / (2 ** o); gw, gh = max(2, int(w / s) + 2), max(2, int(h / s) + 2)
        g = rng.random((gh, gw)); im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        out += np.asarray(im, float) / 255 * (0.5 ** o)
    return out / 1.875
def side(spec, flip, mudline):
    W = AW; H = SIDE_H; PX = W / (FRONT + REAR)
    im = Image.new('RGB', (W, H), spec['paint']); d = ImageDraw.Draw(im)
    U = lambda z: (FRONT - z) * PX if not flip else (z + REAR) * PX
    V = lambda y: (Y1 - y) / (Y1 - Y0) * H
    # dune bands from the front door back to the tail
    for col, yA, yB, ph in [('#f2b233', 0.86, 1.08, 0.4), ('#e87a1c', 0.76, 0.94, 1.8), ('#b8461a', 0.66, 0.74, 2.4)]:
        pts = []
        for k in range(41):
            t = k / 40; z = 0.95 + (-REAR - 0.95) * t
            pts.append((U(z), V(yA + (yB - yA) * t + 0.05 * math.sin(t * 6.3 + ph))))
        pts += [(U(-REAR), H), (U(0.95), H)]; d.polygon(pts, fill=col)
    # retro sunset disc on the rear door, cut by stripes of body colour
    cx, cy, r = U(-0.45), V(0.98), 0.27 * PX
    disc = Image.new('RGB', (int(2 * r), int(2 * r))); dd = ImageDraw.Draw(disc)
    for yy in range(int(2 * r)):
        t = yy / (2 * r); c = (255, int(210 - 120 * t), int(63 - 40 * t)); dd.line([(0, yy), (2 * r, yy)], fill=c)
    for k in range(5):
        yy = r + r * (0.08 + k * 0.19); dd.rectangle([0, yy, 2 * r, yy + r * (0.035 + k * 0.022)], fill=spec['paint'])
    m = Image.new('L', disc.size, 0); ImageDraw.Draw(m).ellipse([0, 0, 2 * r - 1, 2 * r - 1], fill=255)
    im.paste(disc, (int(cx - r), int(cy - r)), m)
    # dune ridge with a camel caravan
    d.polygon([(cx - 1.7 * r, cy + 1.15 * r), (cx - 0.5 * r, cy + 0.35 * r), (cx + 0.4 * r, cy + 0.6 * r), (cx + 1.9 * r, cy + 1.15 * r)], fill='#46160a')
    def camel(x, y, s):
        d.ellipse([x - 15 * s, y - 26 * s, x + 15 * s, y - 10 * s], fill='#190a04'); d.ellipse([x - 10 * s, y - 32 * s, x + 4 * s, y - 20 * s], fill='#190a04')
        d.polygon([(x + 10 * s, y - 20 * s), (x + 18 * s, y - 34 * s), (x + 25 * s, y - 33 * s), (x + 15 * s, y - 16 * s)], fill='#190a04')
        for lx in (-11, -6, 6, 11): d.rectangle([x + lx * s, y - 12 * s, x + lx * s + 3 * s, y], fill='#190a04')
    for k in range(4): camel(cx - 1.0 * r + k * 0.5 * r * (1 if not flip else 1), cy + 0.55 * r + (k % 2) * 4, 1.1)
    # Arabic name on the bed side, white
    fa = ImageFont.truetype(ARABIC_FONT, 92, layout_engine=ImageFont.Layout.RAQM)
    d.text((U(-1.78), V(1.24)), 'سفينة الصحراء', font=fa, fill='white', anchor='mm', direction='rtl', language='ar')
    # race number panel on the front door
    nx, ny, pw = U(0.62), V(1.36), 0.38 * PX
    d.rectangle([nx - pw / 2, ny, nx + pw / 2, ny + pw], fill='white', outline='#111', width=4)
    d.rectangle([nx - pw / 2, ny, nx + pw / 2, ny + pw * 0.2], fill='#26262a')
    d.text((nx, ny + pw * 0.1), 'SAFINA RALLY', font=ImageFont.truetype(LATIN_BOLD, 18), fill='white', anchor='mm')
    d.text((nx, ny + pw * 0.58), spec['number'], font=ImageFont.truetype(LATIN_BOLD, 80), fill='#111', anchor='mm')
    d.rectangle([nx - pw / 2, ny + pw * 0.86, nx + pw / 2, ny + pw], fill='#c8102e')
    # door seams and handles (double cab: front door 1.12..0.06, rear door 0.06..-0.98)
    for zc in (1.12, 0.06, -0.98): d.line([(U(zc), V(1.30)), (U(zc), V(0.62))], fill=(30, 8, 8), width=3)
    for zc in (1.12, 0.06):
        u = U(zc - 0.16); d.rounded_rectangle([u - 26, V(1.22), u + 26, V(1.22) + 12], 4, fill=(25, 25, 25))
    # mud: brown wash up to the mud line, splatter above it, heavier around the arches
    a = np.asarray(im, float); n1 = noise(W, H, 90, 3 + flip); n2 = noise(W, H, 5, 7 + flip)
    ys = np.linspace(Y1, Y0, H)[:, None]
    line = mudline + (n1 - 0.5) * 0.22
    mud = np.clip((line - ys) / 0.12, 0, 1)
    spl = np.clip((n2 - 0.70) * 10, 0, 1) * np.clip((line + 0.22 - ys) / 0.22, 0, 1)
    for zc in (1.62, -1.55):
        zz = np.array([((FRONT - (u / PX)) if not flip else (u / PX - REAR)) for u in range(W)])[None, :]
        dist = np.sqrt((zz - zc) ** 2 + (ys - 0.50) ** 2); mud = np.maximum(mud, np.clip((0.72 - dist) / 0.12, 0, 1) * 0.85 * np.clip((n1 - 0.3) * 4, 0, 1))
    m = np.clip(np.maximum(mud, spl * 0.85), 0, 1)[..., None]
    mudC = np.stack([0.42 + 0.14 * n2, 0.30 + 0.10 * n2, 0.19 + 0.06 * n2], -1) * 255
    a = a * (1 - m * 0.93) + mudC * m * 0.93
    rough = (0.32 + m[..., 0] * 0.6)
    return Image.fromarray(a.clip(0, 255).astype(np.uint8)), rough
def tailgate(spec):
    W, H = 1024, 320; im = Image.new('RGB', (W, H), spec['paint']); d = ImageDraw.Draw(im)
    d.text((W / 2, 70), 'S A Q R', font=ImageFont.truetype(LATIN_BOLD, 46), fill=(240, 240, 240), anchor='mm')
    d.rectangle([W / 2 - 120, 150, W / 2 + 120, 222], fill='white', outline='#111', width=5); d.rectangle([W / 2 - 120, 150, W / 2 - 66, 222], fill='#7a1f3d')
    d.text((W / 2 + 26, 188), spec['number'], font=ImageFont.truetype(LATIN_BOLD, 58), fill='#111', anchor='mm')
    d.text((210, 230), 'الصقر', font=ImageFont.truetype(ARABIC_FONT, 92, layout_engine=ImageFont.Layout.RAQM), fill='white', anchor='mm', direction='rtl', language='ar')
    d.text((W - 190, 230), 'SAFINA', font=ImageFont.truetype(LATIN_BOLD, 40), fill='white', anchor='mm')
    a = np.asarray(im, float); n = noise(W, H, 40, 11); ys = np.linspace(1, 0, H)[:, None]
    m = (np.clip((0.22 + (n - 0.5) * 0.2 - ys) / 0.1, 0, 1) + np.clip((n - 0.8) * 6, 0, 1) * 0.5).clip(0, 1)[..., None]
    a = a * (1 - m * 0.9) + np.array([108, 78, 50]) * m * 0.9
    return Image.fromarray(a.clip(0, 255).astype(np.uint8)), 0.32 + m[..., 0] * 0.6
def atlas(spec, mudline=0.92):
    base = Image.new('RGB', (AW, AH), spec['paint']); rough = np.full((AH, AW), 0.32)
    L, rl = side(spec, False, mudline); R, rr = side(spec, True, mudline)
    base.paste(L, (0, 0)); base.paste(R, (0, SIDE_H)); rough[:SIDE_H] = rl; rough[SIDE_H:2 * SIDE_H] = rr
    T, rt = tailgate(spec); base.paste(T, (0, 704)); rough[704:1024, :1024] = rt
    # plain strip: v runs from y = 0.4 (bottom of strip) to y = 2.4 (top), mud graded with height
    strip = np.zeros((320, 76, 3)); ys = np.linspace(2.4, 0.4, 320)[:, None]
    mm = np.clip((mudline - 0.08 - ys) / 0.15, 0, 1)
    pc = np.array([int(spec['paint'][i:i + 2], 16) for i in (1, 3, 5)], float)
    strip[:] = pc * (1 - mm[..., None] * 0.9) + np.array([108, 78, 50]) * mm[..., None] * 0.9
    base.paste(Image.fromarray(strip.astype(np.uint8)), (1024, 704)); rough[704:1024, 1024:1100] = 0.32 + mm * 0.6
    rm = np.zeros((AH, AW, 3), np.uint8); rm[..., 1] = (rough * 255).clip(0, 255); rm[..., 2] = int(0.15 * 255)
    return base, Image.fromarray(rm)
if __name__ == '__main__':
    b, r = atlas({'paint': '#a3101a', 'number': '300'}, mudline=0.80); b.save('/tmp/bl/saqr_atlas.png'); r.save('/tmp/bl/saqr_rm.png')
    b.resize((1024, 512)).save('/tmp/bl/saqr_atlas_small.jpg')
