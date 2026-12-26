# textures shared by Blender and the page
import numpy as np, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
def gaussian_filter(a,s,mode='wrap'):
    s=(s,s) if np.isscalar(s) else s
    fy=np.fft.fftfreq(a.shape[0])[:,None]; fx=np.fft.rfftfreq(a.shape[1])[None]
    return np.fft.irfft2(np.fft.rfft2(a)*np.exp(-2*np.pi**2*((fy*s[0])**2+(fx*s[1])**2)),a.shape)
D=os.environ.get('CNC','/tmp/cnc'); os.makedirs(D+'/tex',exist_ok=True)
rng=np.random.default_rng(7)
def noise(h,w,sy,sx,oct=4):
    o=np.zeros((h,w));a=1
    for i in range(oct):
        n=gaussian_filter(rng.standard_normal((h,w)),(sy/2**i,sx/2**i),mode='wrap');o+=a*n/n.std();a*=.5
    return o/o.std()
# --- birch plywood face, 2.44 x 1.22 m, grain along x. Rotary-cut: long soft flames
W,H=2048,1024
y,x=np.mgrid[0:H,0:W].astype(float)
big=noise(H,W,60,420,3); mid=noise(H,W,16,240,3)
phase=y/46+big*1.55+mid*.28
ring=.5+.5*np.sin(phase*2*np.pi*.5); ring=ring**2.6
fine=noise(H,W,.9,34,2); pores=(noise(H,W,.7,9,1)>2.15).astype(float); pores=gaussian_filter(pores,(.5,2.2))
tone=noise(H,W,150,500,2)
base=np.array([222,190,146.])/255; dark=np.array([190,146,96.])/255
k=np.clip(.10+.42*ring+.05*fine+.05*tone,0,1)[...,None]
img=base*(1-k)+dark*k
img*=(1-.16*np.clip(pores,0,1))[...,None]
# three small pin knots
for cx,cy,r in ((420,770,9),(1500,180,7),(1830,640,10),(980,520,5)):
    d=np.hypot((x-cx)/1.7,y-cy)/r
    img*=(1-.5*np.exp(-d**2)-.10*np.exp(-(d-2.1)**2*1.2))[...,None]
# veneer joint
img[:, 1130:1132]*=.93
Image.fromarray((np.clip(img,0,1)*255).astype('uint8')).save(D+'/tex/ply.png')
# --- plywood edge: 13 layers over the height, 0.5 m along x
W,H=1024,128
e=np.zeros((H,W,3)); lay=13
for i in range(lay):
    a,b=int(i*H/lay),int((i+1)*H/lay)
    n=noise(b-a,W,1.2,26 if i%2 else 3,2)
    c=np.array([206,170,122.]) if i%2 else np.array([150,108,68.])
    e[a:b]=c*(1+.05*n[...,None]); e[max(a,1)-1:a+1]*=.72
Image.fromarray(np.clip(e,0,255).astype('uint8')).save(D+'/tex/edge.png')
# --- vacuum bed: black phenolic, 25 mm grid of 6 mm grooves; tile 200 mm
N=512; t=np.full((N,N),52.); g=N//8; t+=3*noise(N,N,1.2,1.2,2)
yy,xx=np.mgrid[0:N,0:N]
for q in (yy%g,xx%g):
    t=np.where(q<15,16,t); t=np.where((q>=15)&(q<17),84,t); t=np.where((q>=g-2),30,t)
dust=np.clip(noise(N,N,14,14,3)*.5,0,1); c=np.stack([t,t*.99,t*.97],-1); c=c*(1-.28*dust[...,None])+np.array([176,146,106])*.28*dust[...,None]
Image.fromarray(np.clip(c,0,255).astype('uint8')).save(D+'/tex/bed.png')
# --- brush: bristles, transparent
W,H=1024,128
a=np.zeros((H,W)); 
for i in range(900):
    x0=rng.uniform(0,W); lean=rng.normal(0,5); L=H-abs(rng.normal(0,7)); v=rng.uniform(.55,1)
    yy=np.arange(int(L)); xs=(x0+lean*(yy/H)**1.6)%W
    for o,s in ((0,1),(1,.55)): a[yy,(xs.astype(int)+o)%W]=np.maximum(a[yy,(xs.astype(int)+o)%W],v*s)
a[:int(H*.42)]=np.maximum(a[:int(H*.42)],.94)
l=26+18*noise(H,W,20,.8,1)
Image.fromarray(np.dstack([np.clip(l,8,90)]*3+[a*255]).astype('uint8'),'RGBA').save(D+'/tex/brush.png')
# --- decals atlas 1024 x 512
f=lambda s,b=True: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if b else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',s)
im=Image.new('RGB',(1024,512),(236,237,239)); d=ImageDraw.Draw(im)
d.rectangle((0,0,1023,63),fill=(238,184,22))                                  # hazard strip 0..64
for i in range(-1,18): d.polygon([(i*64,64),(i*64+32,64),(i*64+96,0),(i*64+64,0)],fill=(26,26,28))
def warn(x,y,s,sym):
    d.rectangle((x,y,x+s,y+s),fill=(244,196,30)); d.polygon([(x+s*.5,y+s*.1),(x+s*.93,y+s*.86),(x+s*.07,y+s*.86)],fill=(20,20,20))
    d.polygon([(x+s*.5,y+s*.24),(x+s*.81,y+s*.79),(x+s*.19,y+s*.79)],fill=(244,196,30))
    if sym=='bolt': d.polygon([(x+s*.54,y+s*.36),(x+s*.40,y+s*.60),(x+s*.49,y+s*.60),(x+s*.44,y+s*.76),(x+s*.60,y+s*.53),(x+s*.51,y+s*.53)],fill=(20,20,20))
    else: d.rectangle((x+s*.465,y+s*.42,x+s*.535,y+s*.62),fill=(20,20,20)); d.ellipse((x+s*.455,y+s*.66,x+s*.545,y+s*.75),fill=(20,20,20))
warn(0,64,192,'bolt'); warn(192,64,192,'hand')
d.rectangle((384,64,767,255),fill=(196,200,206)); d.rectangle((392,72,759,247),outline=(70,74,82),width=3)         # data plate
for i,t in enumerate(('CNC ROUTER','Table  2500 x 1300 mm','Axes  X  Y  Z','Keep hands clear','of moving parts')): d.text((408,84+i*31),t,font=f(24 if not i else 20,not i),fill=(40,43,50))
d.rectangle((768,64,1023,255),fill=(246,247,248)); d.rectangle((768,64,1023,120),fill=(25,80,160)); d.ellipse((790,140,870,220),fill=(25,80,160)); d.text((786,76),'WEAR',font=f(34),fill='white'); d.text((884,150),'Eyes\nEars',font=f(32),fill=(25,40,90),spacing=8)
d.rectangle((0,256,1023,511),fill=(30,32,36))                                  # keypad 0..512 x 256..512 , rulers
cols=[(58,62,70)]*9+[(46,120,70),(170,40,40),(180,140,40)]
for r in range(4):
    for c in range(8): d.rounded_rectangle((16+c*60,272+r*58,66+c*60,318+r*58),6,fill=cols[(r*8+c)%12],outline=(92,96,104)); d.rectangle((28+c*60,290+r*58,54+c*60,295+r*58),fill=(210,214,220))
d.rectangle((512,256,1023,319),fill=(214,216,220))
for i in range(0,65): d.line((512+i*8,256,512+i*8,256+(34 if i%10==0 else 24 if i%5==0 else 14)),fill=(30,30,34),width=2)
im.save(D+'/tex/decal.png')
# --- concrete, 4 m tile
N=1024; c=.60+.022*noise(N,N,90,90,4)+.012*noise(N,N,2,2,2); s=noise(N,N,.8,.8,1); c-=.05*(s>2.6); c+=.03*(s<-2.8)
c-=.03*np.clip(noise(N,N,30,30,3)-1,0,2)
Image.fromarray((np.clip(np.dstack([c*1.0,c*.992,c*.975]),0,1)*255).astype('uint8')).save(D+'/tex/concrete.png')
