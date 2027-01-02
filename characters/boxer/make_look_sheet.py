"""Join render_look.py's panels into out/look_sheet.png: guard front, side and three-quarter in fight
gear on top; both face close-ups in gear and both bare-faced below."""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(HERE, "out", "look")
top = ["gear_front", "gear_side", "gear_three_quarter"]
bottom = ["gear_face_three_quarter", "gear_face_other_side", "bare_face_three_quarter", "bare_face_other_side"]


def row(names, width):
    ims = [Image.open(os.path.join(SRC, n + ".png")).convert("RGB") for n in names]
    h = int(width / sum(i.size[0] / i.size[1] for i in ims))
    ims = [i.resize((int(i.size[0] * h / i.size[1]), h)) for i in ims]
    out = Image.new("RGB", (sum(i.size[0] for i in ims), h))
    x = 0
    for i in ims:
        out.paste(i, (x, 0))
        x += i.size[0]
    return out


W = 2160
a, b = row(top, W), row(bottom, W)
sheet = Image.new("RGB", (max(a.size[0], b.size[0]), a.size[1] + b.size[1]))
sheet.paste(a, (0, 0))
sheet.paste(b, (0, a.size[1]))
dst = os.path.join(HERE, "out", "look_sheet.png")
sheet.save(dst)
print("wrote", dst)
