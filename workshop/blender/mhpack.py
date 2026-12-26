"""Reader for the MakeHuman CC0 packs shipped in the ara3d-data npm package."""
import gzip, json, struct
import numpy as np

TYPES = {'Uint32Array': 'u4', 'Float32Array': 'f4', 'Uint8Array': 'u1', 'Uint16Array': 'u2',
         'Int16Array': 'i2', 'Int32Array': 'i4', 'Int8Array': 'i1'}


def load(path):
    b = gzip.open(path).read()
    n = struct.unpack('<I', b[4:8])[0]
    head = json.loads(b[8:8 + n])
    base = 8 + n
    out = {}
    for a in head['arrays']:
        out[a['name']] = np.frombuffer(b, '<' + TYPES[a['type']], a['length'], base + a['offset']).copy()
    return head['meta'], out
