# Mean / p99 absolute pixel difference between two stills (0-255 scale), optionally inside a box x0,y0,x1,y1.
import sys
import numpy as np
from PIL import Image
a = np.asarray(Image.open(sys.argv[1]).convert('RGB'), dtype=np.float32)
b = np.asarray(Image.open(sys.argv[2]).convert('RGB'), dtype=np.float32)
if len(sys.argv) > 3:
    x0, y0, x1, y1 = map(int, sys.argv[3].split(',')); a = a[y0:y1, x0:x1]; b = b[y0:y1, x0:x1]
d = np.abs(a - b).mean(axis=2)
print(f'mean {d.mean():.2f}  p99 {np.percentile(d, 99):.1f}  max {d.max():.0f}  changed>8 {(d > 8).mean()*100:.1f}%')
