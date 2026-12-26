"""Assemble out/frames_comeback/*.png into out/comeback.mp4 and out/comeback_sheet.png."""
import glob
import os
import subprocess

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
FR = os.path.join(OUT, "frames_comeback")

frames = sorted(glob.glob(os.path.join(FR, "f*.png")))
print(len(frames), "frames")

subprocess.run([
    "ffmpeg", "-y", "-framerate", "30", "-i", os.path.join(FR, "f%04d.png"),
    "-c:v", "libx264", "-pix_fmt", "yuv420p", os.path.join(OUT, "comeback.mp4"),
], check=True)

n = len(frames)
cols, rows = 10, 14
cells = cols * rows
pick = [frames[int(round(i * (n - 1) / (cells - 1)))] for i in range(cells)]
thumb = Image.open(pick[0]).size
tw, th = 96, int(96 * thumb[1] / thumb[0])
sheet = Image.new("RGB", (cols * tw, rows * th), (20, 20, 24))
for i, p in enumerate(pick):
    im = Image.open(p).convert("RGB").resize((tw, th))
    sheet.paste(im, ((i % cols) * tw, (i // cols) * th))
sheet.save(os.path.join(OUT, "comeback_sheet.png"))
print("wrote", os.path.join(OUT, "comeback.mp4"), "and", os.path.join(OUT, "comeback_sheet.png"))
