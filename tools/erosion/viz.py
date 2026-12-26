import numpy as np
from PIL import Image, ImageDraw, ImageFont
H0=np.load('H0.npy'); H1=np.load('H1.npy'); dh=np.load('delta_hydro.npy'); R=2
def shade(h):
    gy,gx=np.gradient(h,R); nx,ny,nz=-gx,-gy,np.ones_like(h); L=np.array([-0.6,-0.5,0.62]); L/=np.linalg.norm(L)
    s=(nx*L[0]+ny*L[1]+nz*L[2])/np.sqrt(nx*nx+ny*ny+1); s=np.clip(s,0,1)
    base=np.stack([0.86*s+0.1,0.72*s+0.08,0.52*s+0.05],-1); return (np.clip(base,0,1)*255).astype(np.uint8)
def dmap(d,lim):
    t=np.clip(d/lim,-1,1); r=np.where(t>0,255,255*(1+t)); g=255*(1-np.abs(t)); b=np.where(t<0,255,255*(1-t))
    return np.stack([r,g,b],-1).astype(np.uint8)
# crop an inland 500 m window (rows are z, cols are x)
sl=(slice(400,650),slice(300,550))
f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',18)
tiles=[('Before erosion',shade(H0)[sl]),('After run-off + sand slumping',shade(H1)[sl]),('Run-off only: cut blue, fill red (±1 m)',dmap(dh[sl],1.0)),('Total change: cut blue, fill red (±2 m)',dmap((H1-H0)[sl],2.0))]
S=500; out=Image.new('RGB',(S*2,S*2+30),(20,20,20)); d=ImageDraw.Draw(out)
for k,(t,a) in enumerate(tiles):
    im=Image.fromarray(a).resize((S,S),Image.NEAREST if k>1 else Image.BILINEAR); x,y=(k%2)*S,30+(k//2)*S; out.paste(im,(x,y)); d.rectangle([x,y,x+S,y+26],fill=(0,0,0)); d.text((x+8,y+3),t,fill='white',font=f)
d.text((8,5),'Offline erosion of the dune field, 500 m x 500 m window, 2 m grid (top-down, sun from the top left)',fill='white',font=f)
out.save('/tmp/erode/erosion_sheet.jpg',quality=88)
