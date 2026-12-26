# Livery atlases for all four trucks, drawn with Pillow + raqm (Arabic shaping). Layout (2048 x 1024):
#   rows   0-352: left side (body x > 0), front at the left edge
#   rows 352-704: right side (body x < 0), front at the right edge
#   rows 704-1024, cols 0-1024: tailgate / rear door panel
#   rows 704-1024, cols 1024-1100: plain paint strip, height-graded mud (every other painted face)
import numpy as np, math, sys, json
from PIL import Image, ImageDraw, ImageFont
AW, AH, SIDE_H = 2048, 1024, 352
Y0, Y1 = 0.55, 1.45
AR_F = '/usr/share/fonts/truetype/freefont/FreeSerifBold.ttf'; LB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def noise(w, h, scale, seed):
    rng = np.random.default_rng(seed); out = np.zeros((h, w))
    for o in range(4):
        s = scale / (2 ** o); gw, gh = max(2, int(w / s) + 2), max(2, int(h / s) + 2)
        g = rng.random((gh, gw)); im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        out += np.asarray(im, float) / 255 * (0.5 ** o)
    return out / 1.875
def hexc(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
def side(sp, flip):
    FR, RE = sp['front'], sp['rear']; W = AW; H = SIDE_H; PX = W / (FR + RE)
    im = Image.new('RGB', (W, H), sp['paint']); d = ImageDraw.Draw(im)
    U = lambda z: (FR - z) * PX if not flip else (z + RE) * PX
    V = lambda y: (Y1 - y) / (Y1 - Y0) * H
    lv = sp['livery']
    if lv == 'sunset':
        z0 = sp.get('band_from', 0.95)
        for col, yA, yB, ph in [('#f2b233', 0.86, 1.08, 0.4), ('#e87a1c', 0.76, 0.94, 1.8), ('#b8461a', 0.66, 0.74, 2.4)]:
            pts = []
            for k in range(41):
                t = k / 40; z = z0 + (-RE - z0) * t
                pts.append((U(z), V(yA + (yB - yA) * t + 0.05 * math.sin(t * 6.3 + ph))))
            pts += [(U(-RE), H), (U(z0), H)]; d.polygon(pts, fill=col)
        cx, cy, r = U(sp.get('sun_z', -0.45)), V(0.98), 0.27 * PX
        disc = Image.new('RGB', (int(2 * r), int(2 * r))); dd = ImageDraw.Draw(disc)
        for yy in range(int(2 * r)):
            t = yy / (2 * r); dd.line([(0, yy), (2 * r, yy)], fill=(255, int(210 - 120 * t), int(63 - 40 * t)))
        for k in range(5):
            yy = r + r * (0.08 + k * 0.19); dd.rectangle([0, yy, 2 * r, yy + r * (0.035 + k * 0.022)], fill=sp['paint'])
        m = Image.new('L', disc.size, 0); ImageDraw.Draw(m).ellipse([0, 0, 2 * r - 1, 2 * r - 1], fill=255)
        im.paste(disc, (int(cx - r), int(cy - r)), m)
        d.polygon([(cx - 1.7 * r, cy + 1.15 * r), (cx - 0.5 * r, cy + 0.35 * r), (cx + 0.4 * r, cy + 0.6 * r), (cx + 1.9 * r, cy + 1.15 * r)], fill='#46160a')
        def camel(x, y, s):
            d.ellipse([x - 15 * s, y - 26 * s, x + 15 * s, y - 10 * s], fill='#190a04'); d.ellipse([x - 10 * s, y - 32 * s, x + 4 * s, y - 20 * s], fill='#190a04')
            d.polygon([(x + 10 * s, y - 20 * s), (x + 18 * s, y - 34 * s), (x + 25 * s, y - 33 * s), (x + 15 * s, y - 16 * s)], fill='#190a04')
            for lx in (-11, -6, 6, 11): d.rectangle([x + lx * s, y - 12 * s, x + lx * s + 3 * s, y], fill='#190a04')
        for k in range(4): camel(cx - 1.0 * r + k * 0.5 * r, cy + 0.55 * r + (k % 2) * 4, 1.1)
        fa = ImageFont.truetype(AR_F, sp.get('ar_size', 92), layout_engine=ImageFont.Layout.RAQM)
        d.text((U(sp.get('ar_z', -1.78)), V(sp.get('ar_y', 1.24))), 'سفينة الصحراء', font=fa, fill=sp.get('ar_col', 'white'), anchor='mm', direction='rtl', language='ar')
    elif lv == 'stripes':
        # white door panel with two swooshes running from the rear arch to the front door
        d.polygon([(U(1.10), V(1.22)), (U(-0.95), V(1.22)), (U(-0.95), V(0.70)), (U(1.10), V(0.70))], fill='#f1f1ef')
        for col, yA, yB, wd in [('#f2b233', 0.80, 1.06, 0.05), ('#1b2f78', 0.74, 0.98, 0.04)]:
            pts = []
            for k in range(31):
                t = k / 30; z = -1.5 + (1.05 + 1.5) * t; y = yA + (yB - yA) * (t ** 1.6)
                pts.append((U(z), V(y + wd)))
            for k in range(30, -1, -1):
                t = k / 30; z = -1.5 + (1.05 + 1.5) * t; y = yA + (yB - yA) * (t ** 1.6)
                pts.append((U(z), V(y - wd)))
            d.polygon(pts, fill=col)
        d.text((U(-0.45), V(0.80)), 'SAFINA MOTORSPORT', font=ImageFont.truetype(LB, 22), fill='#1b2f78', anchor='mm')
    else:   # plain: two small rally stickers on the rear quarter
        for k, t in enumerate(('SAFINA RALLY', 'DUNE CUP')):
            x = U(-1.05 - k * 0.0); y = V(1.30 - k * 0.12)
            d.rectangle([x - 70, y - 14, x + 70, y + 14], fill='#efefe8'); d.text((x, y), t, font=ImageFont.truetype(LB, 17), fill='#222', anchor='mm')
    # race number panel on the front door
    nx, ny, pw = U(sp.get('num_z', 0.62)), V(1.36), 0.38 * PX
    d.rectangle([nx - pw / 2, ny, nx + pw / 2, ny + pw], fill='white', outline='#111', width=4)
    d.rectangle([nx - pw / 2, ny, nx + pw / 2, ny + pw * 0.2], fill='#26262a')
    d.text((nx, ny + pw * 0.1), 'SAFINA RALLY', font=ImageFont.truetype(LB, 18), fill='white', anchor='mm')
    d.text((nx, ny + pw * 0.58), sp['number'], font=ImageFont.truetype(LB, 80), fill='#111', anchor='mm')
    d.rectangle([nx - pw / 2, ny + pw * 0.86, nx + pw / 2, ny + pw], fill='#c8102e')
    seam = tuple(int(c * 0.25) for c in hexc(sp['paint']))
    for zc in sp['seams']: d.line([(U(zc), V(1.30)), (U(zc), V(0.62))], fill=seam, width=3)
    for zc in sp['seams'][:2]:
        u = U(zc - 0.16); d.rounded_rectangle([u - 26, V(1.22), u + 26, V(1.22) + 12], 4, fill=(25, 25, 25))
    # mud
    a = np.asarray(im, float); n1 = noise(W, H, 90, 3 + flip); n2 = noise(W, H, 5, 7 + flip)
    ys = np.linspace(Y1, Y0, H)[:, None]; line = sp['mudline'] + (n1 - 0.5) * 0.22
    mud = np.clip((line - ys) / 0.12, 0, 1)
    spl = np.clip((n2 - 0.70) * 10, 0, 1) * np.clip((line + 0.22 - ys) / 0.22, 0, 1)
    zz = np.array([((FR - (u / PX)) if not flip else (u / PX - RE)) for u in range(W)])[None, :]
    for zc in (sp['zf'], sp['zr']):
        dist = np.sqrt((zz - zc) ** 2 + (ys - 0.50) ** 2); mud = np.maximum(mud, np.clip((0.72 - dist) / 0.12, 0, 1) * 0.85 * np.clip((n1 - 0.3) * 4, 0, 1))
    m = np.clip(np.maximum(mud, spl * 0.85), 0, 1)[..., None] * sp.get('mud_amt', 1.0)
    mudC = np.stack([0.42 + 0.14 * n2, 0.30 + 0.10 * n2, 0.19 + 0.06 * n2], -1) * 255
    a = a * (1 - m * 0.93) + mudC * m * 0.93
    return Image.fromarray(a.clip(0, 255).astype(np.uint8)), 0.32 + m[..., 0] * 0.6
def tailgate(sp):
    W, H = 1024, 320; im = Image.new('RGB', (W, H), sp['paint']); d = ImageDraw.Draw(im)
    tc = sp.get('tail_col', (240, 240, 240))
    d.text((W / 2, 70), sp['tail_text'], font=ImageFont.truetype(LB, sp.get('tail_size', 46)), fill=tc, anchor='mm')
    d.rectangle([W / 2 - 120, 150, W / 2 + 120, 222], fill='white', outline='#111', width=5); d.rectangle([W / 2 - 120, 150, W / 2 - 66, 222], fill='#7a1f3d')
    d.text((W / 2 + 26, 188), sp['number'], font=ImageFont.truetype(LB, 58), fill='#111', anchor='mm')
    if sp.get('tail_ar'): d.text((210, 230), sp['tail_ar'], font=ImageFont.truetype(AR_F, 92, layout_engine=ImageFont.Layout.RAQM), fill='white', anchor='mm', direction='rtl', language='ar')
    d.text((W - 190, 230), 'SAFINA', font=ImageFont.truetype(LB, 40), fill=tc, anchor='mm')
    a = np.asarray(im, float); n = noise(W, H, 40, 11); ys = np.linspace(1, 0, H)[:, None]
    m = (np.clip((0.22 + (n - 0.5) * 0.2 - ys) / 0.1, 0, 1) + np.clip((n - 0.8) * 6, 0, 1) * 0.5).clip(0, 1)[..., None] * sp.get('mud_amt', 1.0)
    a = a * (1 - m * 0.9) + np.array([108, 78, 50]) * m * 0.9
    return Image.fromarray(a.clip(0, 255).astype(np.uint8)), 0.32 + m[..., 0] * 0.6
def atlas(sp):
    base = Image.new('RGB', (AW, AH), sp['paint']); rough = np.full((AH, AW), 0.32)
    L, rl = side(sp, False); R, rr = side(sp, True)
    base.paste(L, (0, 0)); base.paste(R, (0, SIDE_H)); rough[:SIDE_H] = rl; rough[SIDE_H:2 * SIDE_H] = rr
    T, rt = tailgate(sp); base.paste(T, (0, 704)); rough[704:1024, :1024] = rt
    strip = np.zeros((320, 76, 3)); ys = np.linspace(2.4, 0.4, 320)[:, None]
    mm = np.clip((sp['mudline'] - 0.08 - ys) / 0.15, 0, 1) * sp.get('mud_amt', 1.0)
    pc = np.array(hexc(sp['paint']), float)
    strip[:] = pc * (1 - mm[..., None] * 0.9) + np.array([108, 78, 50]) * mm[..., None] * 0.9
    base.paste(Image.fromarray(strip.astype(np.uint8)), (1024, 704)); rough[704:1024, 1024:1100] = 0.32 + mm * 0.6
    rm = np.zeros((AH, AW, 3), np.uint8); rm[..., 1] = (rough * 255).clip(0, 255); rm[..., 2] = int(0.15 * 255)
    return base, Image.fromarray(rm)
if __name__ == '__main__':
    from specs import SPECS
    for k in (sys.argv[1:] or SPECS):
        b, r = atlas(SPECS[k]); b.save(f'/tmp/bl/{k}_atlas.png'); r.save(f'/tmp/bl/{k}_rm.png'); print('atlas', k)
