"""Exact game heightfield sampler shared by the lightmap and splat-map bakes.

Reads the arrays dumped from the running game by dump.mjs (hf.H etc., 441 x 441 vertices over 1500 m)
and evaluates heights with the same triangle interpolation as world.js makeGround().height().
"""
import json, os
import numpy as np

SIZE, N = 1500.0, 440
HALF, CELL = SIZE / 2, SIZE / N
V = N + 1


def load(d):
    meta = json.load(open(os.path.join(d, 'meta.json')))
    assert meta['V'] == V, meta
    rd = lambda k: np.fromfile(os.path.join(d, k + '.f32'), dtype=np.float32)
    H, W, U, C = (rd(k).reshape(V, V).astype(np.float64) for k in 'HWUC')  # [j (z), i (x)]
    T = rd('T').reshape(-1, 4).astype(np.float64)  # x, z, half width, track height
    return meta, H, W, U, C, T


def sampler(H):
    """height(x, z) on numpy arrays; outside the square the edge is clamped (game uses naturalHeight-2 there)."""
    Hf = H

    def height(x, z):
        fx = np.clip((x + HALF) / CELL, 0, N - 1e-6)
        fz = np.clip((z + HALF) / CELL, 0, N - 1e-6)
        i = np.floor(fx).astype(np.int32); j = np.floor(fz).astype(np.int32)
        u = fx - i; v = fz - j
        a = Hf[j, i]; b = Hf[j, i + 1]; c = Hf[j + 1, i]; d = Hf[j + 1, i + 1]
        lo = a + (b - a) * u + (c - a) * v
        hi = d + (c - d) * (1 - u) + (b - d) * (1 - v)
        return np.where(u + v <= 1, lo, hi)
    return height


def grid(res):
    """texel-centre world coordinates of a res x res map over the terrain square; row = z, column = x."""
    t = -HALF + (np.arange(res) + 0.5) * (SIZE / res)
    X, Z = np.meshgrid(t, t)
    return X, Z
