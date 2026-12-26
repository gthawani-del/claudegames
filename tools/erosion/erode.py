"""Offline terrain erosion for Safina Dune Rally.
Thermal: dry sand slumps until no slope exceeds the angle of repose (about 34 degrees).
Hydraulic: light rain run-off on a virtual-pipe water grid (Mei et al. 2007 style), carving shallow
wadis and laying the sediment in hollows. Output: height change (metres) on the game's 441x441 grid.
Deterministic: no random numbers; fixed iteration counts."""
import numpy as np, json, sys, time
from scipy import ndimage
meta = json.loads(sys.argv[1]); n, R = meta['n'], meta['R']
H0 = np.fromfile('h.f32', np.float32).reshape(n, n).astype(np.float64)
shore = np.fromfile('shore.f32', np.float32).reshape(n, n)
mask = np.clip((shore - 30) / 60, 0, 1)          # no erosion on the beach, full strength 90 m inland
H = H0.copy()
def slope_deg(h):
    # steepest drop to any of the 8 neighbours, the same measure the angle of repose is applied to
    m = np.zeros_like(h)
    for dy, dx, dist in [(-1,0,1.0),(1,0,1.0),(0,-1,1.0),(0,1,1.0),(-1,-1,2**0.5),(-1,1,2**0.5),(1,-1,2**0.5),(1,1,2**0.5)]:
        m = np.maximum(m, (h - np.pad(h, 1, mode='edge')[1+dy:1+dy+h.shape[0], 1+dx:1+dx+h.shape[1]]) / (dist * R))
    return np.degrees(np.arctan(m))
s0 = slope_deg(H0)
NB = [(-1,0,1.0),(1,0,1.0),(0,-1,1.0),(0,1,1.0),(-1,-1,2**0.5),(-1,1,2**0.5),(1,-1,2**0.5),(1,1,2**0.5)]
def shift(a, dy, dx):  # value of the neighbour at (y+dy, x+dx), edges clamped
    return np.pad(a, 1, mode='edge')[1+dy:1+dy+a.shape[0], 1+dx:1+dx+a.shape[1]]
def thermal(H, talus_deg, iters, rate=0.5):
    t = np.tan(np.radians(talus_deg)) * R
    for _ in range(iters):
        out = np.zeros_like(H); tot = np.zeros_like(H); diffs = []
        for dy, dx, dist in NB:
            d = H - shift(H, dy, dx) - t * dist
            d = np.where(d > 0, d, 0); diffs.append(d); tot += d
        mx = np.max(np.stack(diffs), axis=0)
        move = rate * mx * 0.5 * mask
        frac = np.where(tot > 0, move / np.maximum(tot, 1e-9), 0)
        dH = -move
        for (dy, dx, dist), d in zip(NB, diffs):
            dH += shift(d * frac, -dy, -dx)   # receiver gets from the cell at (y-dy, x-dx)
        H = H + dH
    return H
def hydraulic(H, iters, rain=0.002, Kc=0.12, Ks=0.03, Kd=0.02, Ke=0.015, dt=0.25):
    g = 9.81; A = 1.0; l = R
    W = np.zeros_like(H); S = np.zeros_like(H)
    fL = np.zeros_like(H); fR = np.zeros_like(H); fT = np.zeros_like(H); fB = np.zeros_like(H)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float64)
    for it in range(iters):
        W += rain * dt * mask
        Ht = H + W
        def fl(f, dy, dx): return np.maximum(0, f + dt * A * g * (Ht - shift(Ht, dy, dx)) / l)
        fL, fR, fT, fB = fl(fL, 0, -1), fl(fR, 0, 1), fl(fT, -1, 0), fl(fB, 1, 0)
        out = fL + fR + fT + fB
        K = np.minimum(1, W * l * l / np.maximum(out * dt, 1e-12))
        fL *= K; fR *= K; fT *= K; fB *= K
        inflow = shift(fR, 0, -1) + shift(fL, 0, 1) + shift(fB, -1, 0) + shift(fT, 1, 0)
        Wn = np.maximum(0, W + dt * (inflow - (fL + fR + fT + fB)) / (l * l))
        Wm = 0.5 * (W + Wn) + 1e-6
        u = (shift(fR, 0, -1) - fL + fR - shift(fL, 0, 1)) / (2 * l * Wm)
        v = (shift(fB, -1, 0) - fT + fB - shift(fT, 1, 0)) / (2 * l * Wm)
        W = Wn
        gy, gx = np.gradient(H, R); sinA = np.sin(np.arctan(np.hypot(gx, gy)))
        C = Kc * np.maximum(sinA, 0.05) * np.hypot(u, v) * np.clip(W / 0.05, 0, 1)
        er = np.where(C > S, Ks * (C - S), 0) * mask; dep = np.where(C <= S, Kd * (S - C), 0)
        H = H - er + dep; S = S + er - dep
        s_tot = S.sum()
        S = np.maximum(ndimage.map_coordinates(S, [yy - v * dt / l, xx - u * dt / l], order=1, mode='nearest'), 0)
        S *= s_tot / max(S.sum(), 1e-12)  # semi-Lagrangian advection is not mass-conserving; renormalise
        W *= (1 - Ke * dt)
    H = H + S  # drop the sediment still carried by the water where it is
    return H, W
t = time.time()
cfgs = json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}
thermal_on, hydro_on = cfgs.get('thermal', True), cfgs.get('hydraulic', True)
if hydro_on: H, Wf = hydraulic(H, cfgs.get('hiters', 400)); th = time.time() - t
else: th = 0
if thermal_on: H = thermal(H, cfgs.get('talus', 34.0), cfgs.get('titers', 120))
tt = time.time() - t - th
s1 = slope_deg(H); d = H - H0
stats = dict(grid=f'{n}x{n} at {R} m', hydraulic_s=round(th, 1), thermal_s=round(tt, 1),
  mass_change_m3=round(float(d.sum() * R * R), 1), max_cut_m=round(float(-d.min()), 2), max_fill_m=round(float(d.max()), 2),
  mean_abs_change_m=round(float(np.abs(d).mean()), 3), cells_changed_over_10cm_pct=round(float((np.abs(d) > 0.1).mean() * 100), 1),
  slope_p99_before_deg=round(float(np.percentile(s0[mask > 0.99], 99)), 1), slope_p99_after_deg=round(float(np.percentile(s1[mask > 0.99], 99)), 1),
  slope_max_before_deg=round(float(s0[mask > 0.99].max()), 1), slope_max_after_deg=round(float(s1[mask > 0.99].max()), 1),
  cells_over_34deg_before_pct=round(float((s0[mask > 0.99] > 34).mean() * 100), 2), cells_over_34deg_after_pct=round(float((s1[mask > 0.99] > 34.5).mean() * 100), 2))
print(json.dumps(stats))
# resample the change onto the game grid (441 x 441 vertices, 1500 m)
gv = 441; c = np.linspace(0, n - 1, gv)
# fade the change to zero over the last 40 m before the edge of the 1.5 km heightfield
ax = np.minimum(np.arange(n), np.arange(n)[::-1]) * R; edge = np.clip(np.minimum.outer(ax, ax) / 40.0, 0, 1); d = d * edge
G = ndimage.map_coordinates(d, np.meshgrid(c, c, indexing='ij'), order=1)
np.save('delta_full.npy', d); np.round(G * 100).astype(np.int16).tofile('erosion_delta_441.i16')
np.save('H0.npy', H0); np.save('H1.npy', H)
