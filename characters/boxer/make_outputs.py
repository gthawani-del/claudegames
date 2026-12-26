"""Assemble out/frames/*.png into out/jab.mp4 (ffmpeg) and out/sheet.png (a contact sheet, PIL)."""
import glob
import os
import subprocess
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
FR = os.path.join(OUT, "frames")

frames = sorted(glob.glob(os.path.join(FR, "f*.png")))
print(len(frames), "frames")

subprocess.run([
    "ffmpeg", "-y", "-framerate", "30", "-i", os.path.join(FR, "f%03d.png"),
    "-c:v", "libx264", "-pix_fmt", "yuv420p", os.path.join(OUT, "jab.mp4"),
], check=True)

n = len(frames)
cols, rows = 10, (n + 9) // 10
pick = [frames[int(round(i * (n - 1) / (cols * rows - 1)))] for i in range(cols * rows)] if n > cols * rows else frames
thumb = Image.open(pick[0]).size
tw, th = 128, int(128 * thumb[1] / thumb[0])
sheet = Image.new("RGB", (cols * tw, rows * th), (20, 20, 24))
for i, p in enumerate(pick):
    im = Image.open(p).convert("RGB").resize((tw, th))
    sheet.paste(im, ((i % cols) * tw, (i // cols) * th))
sheet.save(os.path.join(OUT, "sheet.png"))
print("wrote", os.path.join(OUT, "jab.mp4"), "and", os.path.join(OUT, "sheet.png"))
