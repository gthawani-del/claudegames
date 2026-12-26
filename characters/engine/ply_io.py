"""Minimal reader for the binary_little_endian PLY files in character-handoff/design/parts/:
float x,y,z + uchar r,g,b per vertex, then a uchar-count/int-index face list. No external dependency."""
import struct


def read_ply(path):
    with open(path, "rb") as f:
        data = f.read()
    header_end = data.index(b"end_header\n") + len(b"end_header\n")
    header = data[:header_end].decode("ascii").splitlines()
    n_vert = n_face = 0
    section = None
    for line in header:
        parts = line.split()
        if not parts:
            continue
        if parts[0] == "element":
            section = parts[1]
            if section == "vertex":
                n_vert = int(parts[2])
            elif section == "face":
                n_face = int(parts[2])
    off = header_end
    verts = []
    colors = []
    vfmt = "<3f3B"
    vsize = struct.calcsize(vfmt)
    for _ in range(n_vert):
        x, y, z, r, g, b = struct.unpack_from(vfmt, data, off)
        off += vsize
        verts.append((x, y, z))
        colors.append((r / 255.0, g / 255.0, b / 255.0))
    faces = []
    for _ in range(n_face):
        (count,) = struct.unpack_from("<B", data, off)
        off += 1
        idx = struct.unpack_from("<%di" % count, data, off)
        off += 4 * count
        faces.append(idx)
    return verts, colors, faces
