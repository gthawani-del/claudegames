"""Build LOD1 truck GLBs (technique 36, group E_perf).

For each truck body and the shared wheel: gltfpack simplification from the Blender export (/tmp/bl/out/*.glb by
tools/blender/stage2.py), float texture coordinates (no KHR_texture_transform, so the game can map them into the
LOD0 material's texture transform), meshopt compression, then every image/texture is stripped: the game draws LOD1
with the LOD0 materials (same atlas, same patches from other modules), so the textures would only be decoded twice.

Usage: /tmp/audit-venv/bin/python -I tools/bake/lod/make_lod1.py [SRC_DIR]   (writes assets/trucks/*_lod1.pack.glb)
"""
import json, struct, subprocess, sys, os, tempfile

GLTFPACK = '/tmp/audit-src/meshoptimizer-master/build/gltfpack'
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
SRC = sys.argv[1] if len(sys.argv) > 1 else '/tmp/bl/out'
OUT = os.path.join(ROOT, 'assets', 'trucks')
JOBS = [(f'{t}_body.glb', f'{t}_lod1.pack.glb', ['-si', '0.25', '-sp', '-se', '0.02']) for t in ('saqr', 'oryx', 'ghazal', 'wadi')]
JOBS.append(('saqr_wheel.glb', 'wheel_lod1.pack.glb', ['-si', '0.2', '-sp', '-se', '0.05']))


def read_glb(path):
    b = open(path, 'rb').read()
    assert b[:4] == b'glTF'
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack('<I', b[off:off + 4])[0]
    return j, bytearray(b[off + 8:off + 8 + bl])


def write_glb(path, j, binb):
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    binb = bytes(binb) + b'\0' * ((4 - len(binb) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(binb)
    with open(path, 'wb') as f:
        f.write(b'glTF' + struct.pack('<II', 2, total))
        f.write(struct.pack('<I', len(js)) + b'JSON' + js)
        f.write(struct.pack('<I', len(binb)) + b'BIN\0' + binb)


def strip_images(j, binb):
    drop = {im['bufferView'] for im in j.get('images', []) if 'bufferView' in im}
    for k in ('images', 'textures', 'samplers'):
        j.pop(k, None)
    for m in j.get('materials', []):
        p = m.get('pbrMetallicRoughness', {})
        for k in ('baseColorTexture', 'metallicRoughnessTexture'):
            p.pop(k, None)
        for k in ('normalTexture', 'occlusionTexture', 'emissiveTexture'):
            m.pop(k, None)
        for e in m.get('extensions', {}).values():
            for k in [k for k in e if k.endswith('Texture')]:
                e.pop(k)
    # compact buffer 0: keep only the byte ranges that remaining views use (direct or meshopt-compressed)
    ranges = []
    for i, bv in enumerate(j['bufferViews']):
        if i in drop:
            continue
        ext = bv.get('extensions', {}).get('EXT_meshopt_compression')
        if ext and ext['buffer'] == 0:
            ranges.append((ext, 'byteOffset', ext['byteLength']))
        elif bv['buffer'] == 0:
            ranges.append((bv, 'byteOffset', bv['byteLength']))
    out = bytearray()
    for obj, key, ln in sorted(ranges, key=lambda r: r[0].get(r[1], 0)):
        o = obj.get(key, 0)
        while len(out) % 4:
            out.append(0)
        obj[key] = len(out)
        out += binb[o:o + ln]
    # remove the dropped views and renumber references
    remap, views = {}, []
    for i, bv in enumerate(j['bufferViews']):
        if i in drop:
            continue
        remap[i] = len(views)
        views.append(bv)
    j['bufferViews'] = views
    for a in j.get('accessors', []):
        if 'bufferView' in a:
            a['bufferView'] = remap[a['bufferView']]
    j['buffers'][0]['byteLength'] = len(out)
    used = j.get('extensionsUsed', [])
    for e in ('KHR_texture_transform', 'KHR_texture_basisu'):
        if e in used:
            used.remove(e)
    return j, out


def main():
    stats = []
    for src, dst, simp in JOBS:
        sp = os.path.join(SRC, src)
        with tempfile.TemporaryDirectory() as td:
            tmp = os.path.join(td, 'o.glb')
            r = subprocess.run([GLTFPACK, '-i', sp, '-o', tmp, *simp, '-vtf', '-cc', '-v'], capture_output=True, text=True, check=True)
            line = [l for l in r.stdout.splitlines() if l.startswith('output:') and 'triangles' in l][0]
            j, binb = read_glb(tmp)
            j, binb = strip_images(j, binb)
            outp = os.path.join(OUT, dst)
            write_glb(outp, j, binb)
            stats.append({'src': src, 'out': dst, 'gltfpack': ' '.join(simp), 'result': line, 'bytes': os.path.getsize(outp)})
            print(stats[-1])
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lod1_stats.json'), 'w') as f:
        json.dump(stats, f, indent=1)


if __name__ == '__main__':
    main()
