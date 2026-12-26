from PIL import Image, ImageDraw, ImageFont
f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 18)
rows = []
for p, t in (('p1', 'saqr'), ('p2', 'ghazal'), ('p3', 'oryx'), ('p4', 'wadi')):
    a = Image.open(f'/tmp/ref/{p}.jpg').convert('RGB'); b = Image.open(f'/tmp/bl/out/{t}_render.png').convert('RGB')
    h = 330; a = a.resize((int(a.width * h / a.height), h)); b = b.resize((int(b.width * h / b.height), h))
    r = Image.new('RGB', (a.width + b.width, h)); r.paste(a, (0, 0)); r.paste(b, (a.width, 0)); rows.append((r, a.width))
Wd = max(r.width for r, _ in rows); s = Image.new('RGB', (Wd, 36 + sum(r.height for r, _ in rows)), (20, 20, 20)); d = ImageDraw.Draw(s)
d.text((10, 8), 'Left: your photo.  Right: offline Blender render (Cycles CPU, 48 samples) - not the game', fill='white', font=f)
y = 36
for r, aw in rows: s.paste(r, (0, y)); y += r.height
s.save('/mnt/project-files/desert-racer/footage/phase2/all4_photo_vs_blender.jpg', quality=84)
