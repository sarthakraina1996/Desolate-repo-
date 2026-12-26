# bakes and meshes -> files for the page
import numpy as np, base64, json, sys, os
from PIL import Image
D=os.environ.get('CNC','/tmp/cnc')                      # working folder; OUT=sys.argv[1]; os.makedirs(OUT+'/img/cnc',exist_ok=True)
SC=3.0
srgb=lambda x: np.where(x<=.0031308,x*12.92,1.055*np.clip(x,1e-9,None)**(1/2.4)-.055)
lin=lambda x: np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
def soft(a,m,s=1.0,r=2):
    k=np.exp(-np.arange(-r,r+1)**2/(2*s*s)); A=a*m[...,None]; M=m.astype(float)
    for ax in (0,1):
        A=sum(np.roll(A,i,ax)*k[i+r] for i in range(-r,r+1)); M=sum(np.roll(M,i,ax)*k[i+r] for i in range(-r,r+1))
    return np.where(m[...,None],A/np.maximum(M,1e-6)[...,None],a)
def fire(a,m):                                             # lone bright texels
    med=soft(a,m,1.4,2); return np.minimum(a,med*1.6+.02)
def save(n,a,q=86): Image.fromarray((np.clip(srgb(np.clip(a,0,1)),0,1)*255+.5).astype('uint8')).save(f'{OUT}/img/cnc/{n}.webp',quality=q,method=6)
LOOK=json.load(open(f'{D}/look.json'))
meta={}; blob=[]; off=0
def add(a):
    global off
    b=a.tobytes(); b+=b'\0'*(-len(b)%4); blob.append(b); o=off; off+=len(b); return [o,int(a.size)]
SPECIAL={'bed','decal','brush','edge','ply','clear','screen','lampR','lampY','lampG'}
for n in ('base','bridge','head','tool'):
    if not os.path.exists(f'{D}/out/{n}.npz'): print('no',n); continue
    a=np.load(f'{D}/out/{n}.npy'); m=a[...,3]>0; g=np.load(f'{D}/out/{n}_g.npy')
    L=soft(fire(a[...,:3],m),m,.8)
    up=np.clip((g[...,0]-.35)/.6,0,1); no=np.clip((g[...,2]-.42)*4,0,1); dust=(up*(.25+.5*no))[...,None]*(.9 if n=='base' else .55); cre=(1-np.clip(g[...,1],0,1))[...,None]
    L=L*(1-dust+dust*np.array([.93,.84,.70]))*(1-.22*cre*np.array([.8,.95,1.1]))
    L=1.14*np.clip(L,0,None)**.72                          # open the shadows: the page is a pale room
    save(n,L/SC)
    z=np.load(f'{D}/out/{n}.npz'); names=list(z['names']); lo,hi=z['co'].min(0),z['co'].max(0)
    P=np.round((z['co']-lo)/(hi-lo)*65535).astype('u2'); N=np.round(np.clip(z['n'],-1,1)*127).astype('i1'); U=np.round(np.clip(z['lm'],0,1)*65535).astype('u2')
    node={'lo':lo.tolist(),'hi':hi.tolist(),'parts':{}}
    groups={}
    for i,k in enumerate(names): groups.setdefault(k if k in SPECIAL else 'solid',[]).append(i)
    for k,ids in groups.items():
        t=z['tri'][np.isin(z['mat'],ids)]; tm=z['mat'][np.isin(z['mat'],ids)]
        if not len(t): continue
        lo_=t.reshape(-1); mi=np.repeat(tm,3)
        cols=[P[lo_].astype('i8'),N[lo_].astype('i8'),U[lo_].astype('i8'),mi[:,None].astype('i8')]
        if k in ('bed','decal','brush','edge','ply','screen'): cols.append(np.round(z['uv'][lo_]*4096).astype('i8'))
        R=np.concatenate(cols,1); u,inv=np.unique(R,axis=0,return_inverse=True); inv=inv.reshape(-1)
        # order vertices by first use: compresses and draws better
        first=np.full(len(u),len(inv)); np.minimum.at(first,inv,np.arange(len(inv))); o=np.argsort(first); rank=np.empty_like(o); rank[o]=np.arange(len(o)); u=u[o]; inv=rank[inv]
        e={'p':add(u[:,:3].astype('u2')),'n':add(u[:,3:6].astype('i1')),'l':add(u[:,6:8].astype('u2')),'i':add(inv.astype('u2' if len(u)<65536 else 'u4')),'w':len(u)>=65536}
        if k=='solid': e['m']=add(u[:,8].astype('u1'))
        if len(cols)>4: e['u']=add((u[:,9:11]).astype('f4')/4096)
        node['parts'][k]=e
    node['looks']=[LOOK[k] for k in names]; meta[n]=node; print(n,{k:v['p'][1]//3 for k,v in node['parts'].items()})
for n in ('linkA','linkB'):
    z=np.load(f'{D}/out/{n}.npz'); t=z['tri'].reshape(-1); R=np.concatenate([z['co'][t].round(5),z['n'][t].round(2)],1); u,inv=np.unique(R,axis=0,return_inverse=True)
    meta[n]={'p':add(u[:,:3].astype('f4')),'n':add(np.round(u[:,3:]*127).astype('i1')),'i':add(inv.reshape(-1).astype('u2'))}
raw=b''.join(blob)
open(f'{OUT}/js/cnc-mesh.js','w').write('// The CNC router: shapes made in Blender (tools/cnc), packed as numbers. Do not edit by hand.\nexport const parts = '+json.dumps(meta,separators=(',',':'),default=float)+';\nexport const bytes =\n  "'+base64.b64encode(raw).decode()+'";\n')
import gzip; print('mesh',len(raw)//1024,'KB; gz',len(gzip.compress(base64.b64encode(raw)))//1024)
# floor: concrete x light, fading out
a=np.load(f'{D}/out/floor.npy')[...,:3]; h,w=a.shape[:2]; a=soft(a,np.ones((h,w),bool),1.2,3)
c=lin(np.asarray(Image.open(f'{D}/tex/concrete.png').convert('RGB'))/255.); y,x=np.mgrid[0:h,0:w]; cc=c[(y*760//h*1024//400*1)%1024,(x*1024//400)%1024]
fl=cc*1.62*(1.12*np.clip(a,0,None)**.8)*.5*np.array([1.0,1.0,1.012])
X=(x/w-.5)*10+.3; Z=(y/h-.5)*7.6-.4
r=np.hypot((X-.3)/4.9,(Z+.4)/3.7); al=np.clip((1-r)/.7,0,1); al=al*al*(3-2*al)
im=np.dstack([srgb(np.clip(fl,0,1)),al]); Image.fromarray((np.clip(im,0,1)*255+.5).astype('uint8'),'RGBA').save(f'{OUT}/img/cnc/floor.webp',quality=84,method=6)
s0,sa,sb=[soft(np.load(f'{D}/out/{k}.npy')[...,:3],np.ones((190,220),bool),1.6,4).mean(2) for k in ('sh0','shA','shB')]
A=np.clip(1-sa/s0,0,1); B=np.clip(1-sb/np.maximum(sa,1e-3),0,1); e=np.minimum(1,np.minimum(np.arange(220),219-np.arange(220))/26)[None]
Image.fromarray((np.dstack([np.zeros_like(A)]*3+[A*e])*255).astype('uint8'),'RGBA').save(f'{OUT}/img/cnc/shade-bridge.webp',quality=80,method=6)
Image.fromarray((np.dstack([np.zeros_like(A)]*3+[B*e])*255).astype('uint8'),'RGBA').save(f'{OUT}/img/cnc/shade-head.webp',quality=80,method=6)
save('board',soft(np.load(f'{D}/out/board.npy')[...,:3],np.ones((256,512),bool),2,5)/SC,80)
for n,q,s in (('ply',84,None),('edge',80,(512,64)),('bed',76,(384,384)),('decal',88,None),('brush',80,(512,64))):
    i=Image.open(f'{D}/tex/{n}.png'); i=i.resize(s,Image.LANCZOS) if s else i; i.save(f'{OUT}/img/cnc/{n}.webp',quality=q,method=6)
os.system(f'ls -la {OUT}/img/cnc {OUT}/js/cnc-mesh.js')
