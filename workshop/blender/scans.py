"""Unpacks the photoscan textures from fitout-assets models. Usage: scans.py <package dir> <out dir>"""
import base64
import io
import json
import os
import re
import struct
import sys
from PIL import Image

SRC, OUT = sys.argv[1:3]
os.makedirs(OUT, exist_ok=True)
for n in ('wall.brick-red', 'wall.concrete', 'floor.concrete', 'wall.plaster-clay', 'wall.plaster-white', 'wall.stone', 'floor.terrazzo', 'fabric.leather'):
    b = base64.b64decode(re.search(r'"([A-Za-z0-9+/=]+)"', open(f'{SRC}/models/{n}.js').read()).group(1))
    size = struct.unpack('<I', b[12:16])[0]
    j, bn = json.loads(b[20:20 + size]), b[28 + size:]
    m = j['materials'][0]
    p = m['pbrMetallicRoughness']
    for a, t in (('alb', p.get('baseColorTexture')), ('orm', p.get('metallicRoughnessTexture')), ('nrm', m.get('normalTexture'))):
        if t:
            x = j['textures'][t['index']]
            v = j['bufferViews'][j['images'][x.get('source', x.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))]['bufferView']]
            o = v.get('byteOffset', 0)
            Image.open(io.BytesIO(bn[o:o + v['byteLength']])).convert('RGB').save(f'{OUT}/{n}_{a}.png')
