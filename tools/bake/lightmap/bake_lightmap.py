"""Bake the terrain lightmap (technique 9).

Output assets/terrain/lightmap_1024.png, RGB, 8 bit, row 0 = z -750 m, column 0 = x -750 m:
  R  sky visibility (ambient occlusion), time independent: 16 azimuths, horizon angle relative to the
     local tangent plane up to 160 m, visibility = mean cos^2(horizon)
  G  sun shadow for SUN_PRESETS.midday   (1 = fully shadowed), same soft-penumbra model as world.js bakeShadow
  B  sun shadow for SUN_PRESETS.golden
Usage: /tmp/audit-venv/bin/python -I tools/bake/lightmap/bake_lightmap.py /tmp/bake [res]
"""
import sys, os, json, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
import hfield

SUN = {  # copied from js/world.js SUN_PRESETS (elev, azim in degrees)
    'midday': (42.0, 215.0),
    'golden': (11.0, 245.0),
}

def sun_vec(elev, azim):
    e, a = math.radians(elev), math.radians(azim)
    v = np.array([math.cos(e) * math.sin(a), math.sin(e), math.cos(e) * math.cos(a)])
    return v / np.linalg.norm(v)

def main():
    d = sys.argv[1]; res = int(sys.argv[2]) if len(sys.argv) > 2 else 1024
    out_dir = os.path.join(os.path.dirname(__file__), '..', '..', '..', 'assets', 'terrain')
    meta, H, *_ = hfield.load(d)
    h = hfield.sampler(H)
    X, Z = hfield.grid(res)
    Y = h(X, Z)
    hmax = float(H.max()) + 1.0
    t0 = time.time()
    # ---- sun shadows (G, B)
    shadows = {}
    for name, (el, az) in SUN.items():
        s = sun_vec(el, az)
        L = math.hypot(s[0], s[2]); lx, lz, tanE = s[0] / L, s[2] / L, s[1] / L
        y0 = Y + 0.25
        occ = np.zeros_like(Y)
        alive = np.ones(Y.shape, bool)
        t = 1.0; steps = 0
        while t < 420:
            ry = y0 + t * tanE
            alive &= ry < hmax
            if not alive.any(): break
            hs = h(X + lx * t, Z + lz * t)
            o = (hs - ry) / (0.05 * t + 0.6)
            occ = np.where(alive, np.maximum(occ, o), occ)
            t = t * 1.045 + 0.35; steps += 1
        shadows[name] = np.clip(occ, 0, 1)
        print(f'{name}: {steps} steps, shadowed fraction {float((shadows[name] > 0.5).mean()):.3f}', flush=True)
    # ---- sky visibility (R)
    e = 1500.0 / res
    gx = (h(X + e, Z) - h(X - e, Z)) / (2 * e); gz = (h(X, Z + e) - h(X, Z - e)) / (2 * e)
    NA = 16; vis = np.zeros_like(Y)
    ts = [1.2]
    while ts[-1] < 160: ts.append(ts[-1] * 1.32 + 0.4)
    for k in range(NA):
        a = (k + 0.5) / NA * 2 * math.pi; dx, dz = math.cos(a), math.sin(a)
        plane = np.arctan(gx * dx + gz * dz)  # tangent plane rise angle along this azimuth
        hor = np.full_like(Y, -np.pi / 2)
        for t in ts:
            hor = np.maximum(hor, np.arctan((h(X + dx * t, Z + dz * t) - Y) / t))
        rel = np.clip(hor - plane, 0, np.pi / 2)
        vis += np.cos(rel) ** 2
    vis /= NA
    print(f'AO: {len(ts)} steps x {NA} azimuths, mean {float(vis.mean()):.3f}, min {float(vis.min()):.3f}', flush=True)
    img = np.stack([vis, shadows['midday'], shadows['golden']], -1)
    img = np.clip(np.round(img * 255), 0, 255).astype(np.uint8)
    os.makedirs(out_dir, exist_ok=True)
    f = os.path.join(out_dir, f'lightmap_{res}.png')
    Image.fromarray(img, 'RGB').save(f, optimize=True)
    json.dump({'res': res, 'size_m': 1500, 'texel_m': 1500 / res, 'channels': {'r': 'sky visibility', 'g': 'sun shadow midday', 'b': 'sun shadow golden'},
               'sun': SUN, 'erosion': meta['erosion'], 'source': 'tools/bake/lightmap/bake_lightmap.py from game hf.H dump',
               'ao_mean': float(vis.mean()), 'seconds': round(time.time() - t0, 1)},
              open(os.path.join(out_dir, 'lightmap_meta.json'), 'w'), indent=1)
    print('wrote', f, os.path.getsize(f), 'bytes in', round(time.time() - t0, 1), 's')

main()
