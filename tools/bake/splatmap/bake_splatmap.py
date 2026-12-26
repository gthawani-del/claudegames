"""Bake the terrain splat map (technique 13).

Output assets/terrain/splat_1024.png, RGBA, 8 bit, row 0 = z -750 m, column 0 = x -750 m:
  R  slope (1 - normal.y of the exact triangle surface smoothed 2 m, x 2, so 0.5 = normal.y 0.75)
  G  damp sand weight: height above the waterline with a wind-broken edge, plus a faint high-water line
  B  track weight: same formula as world.js buildHeightfield W (1 - smoothstep(0.8 half, half + 3, distance))
     at texel resolution, with a slightly sand-drifted outer edge
  A  crest / hollow: 0.5 + 0.5 * clamp((blur(31 m) - h) / 2.2 + 0.6 * (blur(10 m) - h) / 1.0), <0.5 crest, >0.5 hollow
Usage: /tmp/audit-venv/bin/python -I tools/bake/splatmap/bake_splatmap.py /tmp/bake [res]
"""
import sys, os, json, math, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lightmap'))
import numpy as np
from PIL import Image
from scipy.ndimage import uniform_filter, gaussian_filter
from scipy.spatial import cKDTree
import hfield

def sst(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def vnoise(X, Z, scale, seed):
    rng = np.random.default_rng(seed)
    g = rng.random((int(1500 / scale) + 3,) * 2)
    fx = (X + 750) / scale; fz = (Z + 750) / scale
    i = np.floor(fx).astype(int); j = np.floor(fz).astype(int); u = fx - i; v = fz - j
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
    return (g[j, i] * (1 - u) + g[j, i + 1] * u) * (1 - v) + (g[j + 1, i] * (1 - u) + g[j + 1, i + 1] * u) * v

def main():
    d = sys.argv[1]; res = int(sys.argv[2]) if len(sys.argv) > 2 else 1024
    out_dir = os.path.join(os.path.dirname(__file__), '..', '..', '..', 'assets', 'terrain')
    t0 = time.time()
    meta, H, W, U, C, T = hfield.load(d)
    h = hfield.sampler(H)
    X, Z = hfield.grid(res)
    Y = h(X, Z)
    px = 1500.0 / res
    # slope from the exact surface, lightly smoothed (sigma 2 m) so the 3.4 m triangles do not show as facets
    Ys = gaussian_filter(Y, sigma=2.0 / px, mode='nearest')
    gx = np.gradient(Ys, px, axis=1); gz = np.gradient(Ys, px, axis=0)
    ny = 1 / np.sqrt(1 + gx * gx + gz * gz)
    slope = 1 - ny
    R = np.clip(slope * 2, 0, 1)
    # damp sand: game uses smoothstep(0.95, 0.18, y); bake a noise-broken edge and a faint high-water line
    n1 = vnoise(X, Z, 9.0, 1) * 0.6 + vnoise(X, Z, 3.1, 2) * 0.4
    top = 0.95 + (n1 - 0.5) * 0.35
    damp = sst(top, 0.18, Y)
    line = np.exp(-((Y - (1.02 + (n1 - 0.5) * 0.2)) / 0.07) ** 2) * 0.5 * (vnoise(X, Z, 5.0, 3) > 0.35)
    G = np.clip(damp + line * (1 - damp), 0, 1)
    # track weight at texel resolution (same formula as the heightfield's W)
    tree = cKDTree(T[:, :2])
    dist, idx = tree.query(np.stack([X.ravel(), Z.ravel()], -1), k=1)
    dist = dist.reshape(X.shape); half = T[idx, 2].reshape(X.shape)
    drift = (vnoise(X, Z, 2.3, 4) - 0.5) * 1.6
    B = 1 - sst(half * 0.8, half + 3 + drift, dist)
    # crest / hollow
    big = uniform_filter(Y, size=max(3, int(round(30.7 / px))), mode='nearest')
    small = gaussian_filter(Y, sigma=max(1.0, 3.5 / px), mode='nearest')
    curv = np.clip((big - Y) / 2.2 + 0.6 * (small - Y) / 1.0, -1, 1)
    A = 0.5 + 0.5 * curv
    img = np.clip(np.round(np.stack([R, G, B, A], -1) * 255), 0, 255).astype(np.uint8)
    os.makedirs(out_dir, exist_ok=True)
    f = os.path.join(out_dir, f'splat_{res}.png')
    Image.fromarray(img, 'RGBA').save(f, optimize=True)
    stats = {'res': res, 'texel_m': px, 'slope_max_deg': float(np.degrees(np.arccos(ny.min()))),
             'slope_p99_deg': float(np.degrees(np.arccos(np.percentile(ny, 1)))),
             'steep_frac_over_25deg': float((ny < math.cos(math.radians(25))).mean()),
             'track_frac': float((B > 0.5).mean()), 'damp_frac': float((G > 0.5).mean()), 'erosion': meta['erosion'],
             'source': 'tools/bake/splatmap/bake_splatmap.py from game hf.H dump', 'seconds': round(time.time() - t0, 1)}
    json.dump(stats, open(os.path.join(out_dir, 'splat_meta.json'), 'w'), indent=1)
    print(json.dumps(stats)); print('wrote', f, os.path.getsize(f), 'bytes')

main()
