"""Rider texture sheet (suit, skin, shoes, plates, leather). Usage: sheet.py <makehuman textures> <scan dir> <out dir>"""
import sys
import numpy as np
from PIL import Image
MH, SCAN, OUT = sys.argv[1:4]


def lin(im):
    a = np.asarray(im.convert('RGB')) / 255.
    return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)


op = lambda n, s: Image.open(f'{MH}/{n}').resize((s, s), Image.LANCZOS)
A = np.full((1024, 1024, 3), .2)
N = np.zeros((1024, 1024, 3))
N[:] = (.5, .5, .8)
suit = lin(op('outfit_male_casualsuit06.jpg', 704))
sat = suit.max(-1) - suit.min(-1)
top = np.zeros_like(sat, bool)
top[:305] = True
logo = top & (sat > .03)                       # drop the printed logo: the shirt takes the brand colour
from scipy.ndimage import binary_dilation, gaussian_filter
logo = binary_dilation(logo, iterations=5)
suit[logo] = np.median(suit[:305][~logo[:305]], 0)
suit[:305] = suit[:305].mean(-1, keepdims=True) * 1.25
A[0:704, 0:704] = np.clip(suit, 0, 1)
n = np.asarray(op('outfit_male_casualsuit06_normal.jpg', 704).convert('RGB')) / 255.
N[0:704, 0:704, :2] = n[..., :2]
N[0:704, 0:704, 2] = .88
A[0:320, 704:1024] = lin(op('skin_young_asian_male_bare.jpg', 320))
N[0:320, 704:1024, 2] = .55
A[320:640, 704:1024] = lin(op('outfit_shoes02.jpg', 320))
N[320:640, 704:1024, 2] = .6
A[704:1024, 0:512] = lin(Image.open(OUT + '/plates_a.png').resize((512, 320), Image.LANCZOS)) ** 0 * (np.asarray(Image.open(OUT + '/plates_a.png').convert('RGB').resize((512, 320), Image.LANCZOS)) / 255.) ** 2
N[704:1024, 0:512, 2] = .4
im = lambda a, f: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{f}.png')
im(np.sqrt(A), 'rider_a')
im(N, 'rider_n')
