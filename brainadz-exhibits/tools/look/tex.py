# surfaces for the stall: oak boards, oak veneer, slate, terrazzo, carpet, cloth, moss, concrete. All repeat without a seam.
import numpy as np, sys, os
from PIL import Image
OUT=os.environ.get('OUT','tex')
def rnd(seed): return np.random.default_rng(seed)
def noise(h,w,sy,sx,seed,octaves=1,fall=.5):
    """soft random field that repeats; sy, sx: size of the blobs in pixels"""
    r=rnd(seed); fy=np.fft.fftfreq(h)[:,None]; fx=np.fft.rfftfreq(w)[None]; out=np.zeros((h,w)); a=1
    for o in range(octaves):
        k=2.0**o; g=np.exp(-2*np.pi**2*((fy*sy/k)**2+(fx*sx/k)**2)*.5)
        n=np.fft.irfft2(np.fft.rfft2(r.standard_normal((h,w)))*g,(h,w)); out+=a*n/n.std(); a*=fall
    return out/out.std()
srgb=lambda x: np.where(x<=.0031308,x*12.92,1.055*np.clip(x,1e-9,None)**(1/2.4)-.055)
lin=lambda x: np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
hexl=lambda s: lin(np.array([int(s[i:i+2],16) for i in (1,3,5)])/255.)
def save(n,a,size=None,q=82):
    im=Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8'))
    if size: im=im.resize(size,Image.LANCZOS)
    im.save(f'{OUT}/{n}.webp',quality=q,method=6); print(n,im.size,os.path.getsize(f'{OUT}/{n}.webp')//1024,'KB')
def normal(n,H,metres,depth,rough=None,size=None,q=84):
    """H 0..1 height; depth in metres; the blue channel carries roughness, because the page rebuilds z"""
    h,w=H.shape; px=metres/w
    dx=(np.roll(H,-1,1)-np.roll(H,1,1))*depth/(2*px); dy=(np.roll(H,-1,0)-np.roll(H,1,0))*depth/(2*px)
    L=np.sqrt(dx*dx+dy*dy+1); r=np.full_like(H,.5) if rough is None else rough
    save(n,np.dstack([-dx/L*.5+.5,dy/L*.5+.5,r]),size,q)
def wood(u,v,seed,h,w,fig=1.0):
    """one board: u along the grain, v across, in metres. Cut from a round log, so arches and straight grain both come out"""
    r=rnd(seed); off=r.uniform(-.09,.09); deep=r.uniform(.05,.16); tilt=r.uniform(-.018,.018)
    a=r.uniform(0,6.28,4); wob=.010*np.sin(u*2.1+a[0])+.005*np.sin(u*5.3+a[1])+.0022*np.sin(u*13+a[2])
    y=v-off+wob*fig; z=deep+tilt*u*3+.006*np.sin(u*1.7+a[3])*fig
    return np.sqrt(y*y+z*z)
def boards(N,metres,rows,seed,tones,lengths,joint,fig=1.0):
    h=w=N; r=rnd(seed); px=metres/N; X,Y=np.meshgrid((np.arange(w)+.5)*px,(np.arange(h)+.5)*px)
    warp=noise(h,w,10,130,seed+1,2)*.0012+noise(h,w,40,420,seed+2)*.0022
    fine=noise(h,w,.55,34,seed+3); pores=noise(h,w,.6,15,seed+4); fleck=noise(h,w,2.6,7,seed+5); broad=noise(h,w,26,260,seed+6)
    col=np.zeros((h,w,3)); H=np.ones((h,w)); R=np.full((h,w),.5); bw=metres/rows
    for j in range(rows):
        y0=j*bw; ys=slice(round(y0/px),round((y0+bw)/px)); x=r.uniform(0,metres); start=x; left=metres
        while left>1e-6:
            L=min(left,r.uniform(*lengths)); 
            if left-L<.45: L=left
            u=(X[ys]-x)%metres; m=u<L; v=Y[ys]-y0-bw/2
            s=int(r.integers(1e9)); d=wood(u+r.uniform(0,3),v,s,h,w,fig)+warp[ys]
            ring=(d/r.uniform(.0042,.0072))%1.0; late=np.clip((ring-.45)/.5,0,1)**1.8*np.clip((1-ring)/.07,0,1)
            t=hexl(tones[int(r.integers(len(tones)))])*(1+r.normal(0,.035))
            k=1-.20*late-.045*np.clip(fine[ys],-2,2)-.10*np.clip(pores[ys]-1.25,0,1.4)+.03*np.clip(fleck[ys]-1.2,0,1)+.035*broad[ys]
            c=t[None,None]*k[...,None]*np.array([1,1-.018,1-.05])**(late[...,None]*2.2)
            e=np.minimum(np.minimum(u,L-u),np.minimum(v+bw/2,bw/2-v)); edge=np.clip(e/joint,0,1)
            hh=edge*.75+.25-.055*late-.09*np.clip(pores[ys]-1.0,0,1.2)
            col[ys][m]=(c*(.42+.58*np.clip(e/(joint*.75),0,1)[...,None]))[m]; H[ys][m]=hh[m]; R[ys][m]=(.44+.10*late+.10*np.clip(pores[ys]-1,0,1))[m]
            x=(x+L)%metres; left-=L
    return col,H,R
def mean_to(c,hexv):
    t=hexl(hexv); return c*(t/c.reshape(-1,3).mean(0))
what=sys.argv[1:]
if 'planks' in what:
    c,H,R=boards(2048,2.4,14,5,['#c3a27c','#cbab86','#bd9b74','#c8a57d','#d0b18d'],(1.1,2.1),.0016)
    c=mean_to(c,'#c4a37d'); save('planks',srgb(c),None,70); normal('planks-n',H,2.4,.0016,R,(1024,1024),80)
if 'veneer' in what:
    c,H,R=boards(1024,1.2,3,17,['#c9a983','#c6a57e','#ccad88'],(1.2,1.2),.00001,.7)
    # leaves of veneer are butted, not grooved
    c=mean_to(c,'#c8a780'); save('veneer',srgb(c),None,76); normal('veneer-n',H,1.2,.0007,R,(512,512),78)
if 'slate' in what:
    N=1024; m=2.4 # four large tiles of 1.2 x 1.2 m
    n1=noise(N,N,60,60,1,5,.62); n2=noise(N,N,9,9,2,4,.7); ridge=1-np.abs(noise(N,N,70,42,3,4,.55)); vein=np.clip((ridge-.90)/.1,0,1)**2*np.clip(noise(N,N,120,120,4)+.3,0,1)
    k=1+.10*n1+.05*n2+.03*noise(N,N,3,60,11,2)
    x=np.arange(N)*m/N; g=np.minimum(np.abs((x+.6)%1.2-.6),1); G=np.minimum(g[:,None],g[None]); groove=np.clip(1-G/.0022,0,1)
    var=np.kron(np.array([[1.0,.93],[.95,1.04]]),np.ones((N//2,N//2)))
    c=hexl('#4b4e53')[None,None]*(k*var)[...,None]*np.array([1.02,1,.97])*(1+.02*vein[...,None])
    c=c*(1-.6*groove[...,None]); save('slate',srgb(c),None,74)
    normal('slate-n',np.clip(.5+.06*n1+.05*n2,0,1)*(1-groove),m,.0011,np.clip(.30+.05*n1+.04*n2+.4*groove,0,1),(1024,1024),78)
if 'terrazzo' in what:
    N=1024; r=rnd(9); from PIL import ImageDraw
    im=Image.new('RGB',(N*2,N*2),tuple(int(v) for v in srgb(hexl('#e6e2da'))*255)); d=ImageDraw.Draw(im); ht=Image.new('L',(N*2,N*2),0)
    tones=['#c9c2b6','#b3aca0','#8e8a84','#d8cfc0','#f4f1ea','#a89a86','#6f6c69','#ddd8ce']
    for i in range(9000):
        s=abs(r.normal(0,1))**1.5*7+2.4; cx,cy=r.uniform(0,2*N,2); n=int(r.integers(4,8)); a=np.sort(r.uniform(0,6.28,n)); rr=s*r.uniform(.6,1.15,n); P=np.stack([np.cos(a)*rr*r.uniform(.7,1.2),np.sin(a)*rr],1)
        f=tuple(int(v) for v in np.clip(srgb(hexl(tones[int(r.integers(8))])*(1+r.normal(0,.07))),0,1)*255)
        for ox in (-2*N,0,2*N):
            for oy in (-2*N,0,2*N):
                if -40<cx+ox<2*N+40 and -40<cy+oy<2*N+40: d.polygon([tuple(p) for p in P+[cx+ox,cy+oy]],fill=f)
    a=np.asarray(im.resize((N,N),Image.LANCZOS))/255.; a=a*(1+.012*noise(N,N,30,30,3,3)[...,None]); save('terrazzo',a,None,78)
if 'carpet' in what:
    N=512; m=.42
    t=noise(N,N,2.4,2.4,1)+.6*noise(N,N,1.2,1.2,2); big=noise(N,N,60,60,3,3); H=np.clip(.5+.2*t,0,1)
    save('carpet',np.clip(.86+.075*t+.012*big,0,1),None,60); normal('carpet-n',H,m,.0034,np.full((N,N),.96),None,60)
if 'cloth' in what:
    N=512; m=.16; n=40; x=(np.arange(N)+.5)/N*n; X,Y=np.meshgrid(x,x)
    X=X+.10*noise(N,N,24,24,1); Y=Y+.10*noise(N,N,24,24,2)
    over=(np.floor(X)+np.floor(Y))%2; fx=np.abs(np.sin(np.pi*(X%1))); fy=np.abs(np.sin(np.pi*(Y%1)))
    warp=fx**.7*(.55+.45*np.sin(np.pi*(Y%1))); weft=fy**.7*(.55+.45*np.sin(np.pi*(X%1))); H=np.where(over>0,warp,weft)
    H=np.clip(H*(1+.10*noise(N,N,1.2,1.2,3)),0,1); tone=noise(N,N,2.2,50,5)*.03+noise(N,N,50,2.2,6)*.03
    save('cloth',np.clip(.74+.24*H+tone,0,1),None,70); normal('cloth-n',H,m,.0011,np.full((N,N),.9),None,74)
if 'moss' in what:
    N=1024; m=1.0; r=rnd(3); H=np.zeros((N,N)); y,x=np.mgrid[0:N,0:N]
    for i in range(950):
        s=r.uniform(12,46); cx,cy=r.uniform(0,N,2); dx=(x-cx+N/2)%N-N/2 if s>99 else None
        R=int(s)+1; ix=(np.arange(-R,R+1)+int(cx))%N; iy=(np.arange(-R,R+1)+int(cy))%N; gy,gx=np.mgrid[-R:R+1,-R:R+1]; b=np.sqrt(np.clip(1-(gx**2+gy**2)/s**2,0,1))*s/46+r.uniform(0,.35)*((gx**2+gy**2)<s*s)
        sub=H[np.ix_(iy,ix)]; H[np.ix_(iy,ix)]=np.maximum(sub,b)
    f=noise(N,N,1.4,1.4,7)+.8*noise(N,N,3,3,8); H=H/H.max(); hh=np.clip(H*.8+.05*f+.05,0,1)
    k=np.clip(.25+1.0*hh+.10*f,.05,1.5); hue=noise(N,N,46,46,9)
    c=hexl('#5c7f42')[None,None]*k[...,None]*(1+hue[...,None]*np.array([.16,.05,.02])); save('moss',srgb(np.clip(c,0,1)),(768,768),66); normal('moss-n',hh,m,.03,np.full((N,N),.95),(512,512),62)
if 'concrete' in what:
    N=1024; a=noise(N,N,110,110,1,5,.6); b=noise(N,N,4,4,2,3,.7); s=np.clip(noise(N,N,3,3,5)-2.3,0,1)
    save('concrete',np.clip(.90+.030*a+.013*b-.1*s,0,1),(1024,1024),64)
if 'marble' in what:
    N=1024; w1=noise(N,N,120,120,1,4,.5); y,x=np.mgrid[0:N,0:N]/N
    def v(seed,sx,sy,sharp): 
        n=noise(N,N,sy,sx,seed,5,.55); return np.exp(-np.abs(n)*sharp)
    A=v(3,190,110,16)*np.clip(noise(N,N,150,150,4)+.4,0,1); B=v(6,90,60,26)*np.clip(noise(N,N,90,90,8)+.1,0,1)*.6
    k=np.clip(1-.42*A-.24*B-.035*(w1>0)*w1,0,1); c=hexl('#efeeec')[None,None]*(k[...,None]**np.array([1,1.0,.96])); save('marble',srgb(c),None,76)
