# Sculpts the driver (gloves, helmet, torso and arms) from smooth-blended shapes and writes js/driver.js.
# pip install numpy scikit-image fast-simplification ;  python3 tools/driver/make.py
import numpy as np, base64, sys, pathlib
from skimage.measure import marching_cubes
import fast_simplification
A=lambda *v: np.array(v,float)
def smin(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def cap(p,a,b,ra,rb=None):
    rb=ra if rb is None else rb; ab=b-a; t=np.clip(((p-a)@ab)/(ab@ab),0,1); return np.linalg.norm(p-a-t[...,None]*ab,axis=-1)-(ra+(rb-ra)*t)
def ell(p,c,r): q=(p-c)/r; k=np.linalg.norm(q,axis=-1); g=np.linalg.norm(q/r,axis=-1); return k*(k-1)/np.maximum(g,1e-6)
def box(p,c,h,r): q=np.abs(p-c)-h+r; return np.linalg.norm(np.maximum(q,0),axis=-1)+np.minimum(q.max(-1),0)-r
def mesh(f,lo,hi,h,faces,agg=2.5):
    ax=[np.arange(l,u+h,h) for l,u in zip(lo,hi)]; g=np.stack(np.meshgrid(*ax,indexing='ij'),-1); d=f(g)
    v,fc,_,_=marching_cubes(d.astype(np.float32),0,spacing=(h,)*3); v=v+A(*lo)
    v,fc=fast_simplification.simplify(v.astype(np.float32),fc.astype(np.int32),target_count=faces,agg=agg)
    e=h*.7; n=np.stack([f(v+A(*(e*(i==k) for k in range(3))))-f(v-A(*(e*(i==k) for k in range(3)))) for i in range(3)],-1); n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9
    fn=np.cross(v[fc[:,1]]-v[fc[:,0]],v[fc[:,2]]-v[fc[:,0]]); 
    if (fn*n[fc].mean(1)).sum()<0: fc=fc[:,::-1]
    return v,n,fc
def cut(v,n,fc,g): # slice triangles along g=0, so a colour border is a clean line
    V=list(v); N=list(n); q=list(g(v)); F=[]; E={}
    def mid(a,b):
        k=(min(a,b),max(a,b))
        if k not in E: t=np.clip(q[a]/(q[a]-q[b]),.0,1.); E[k]=len(V); V.append(V[a]*(1-t)+V[b]*t); m=N[a]*(1-t)+N[b]*t; N.append(m/(np.linalg.norm(m)+1e-9)); q.append(0.)
        return E[k]
    for a,b,c in fc:
        o=[q[a]>1e-7,q[b]>1e-7,q[c]>1e-7]; k=sum(o)
        if k in (0,3): F.append((a,b,c)); continue
        while not ((o[0]!=o[1]) and (o[0]!=o[2])): a,b,c=b,c,a; o=o[1:]+o[:1]
        ab,ac=mid(a,b),mid(a,c); F+=[(a,ab,ac),(ab,b,c),(ab,c,ac)]
    return np.array(V),np.array(N),np.array(F)
def cuts(m,*gs):
    for g in gs: m=cut(*m,g)
    return m
def shade(f,v,n): # how much open space there is around each point: soft shadows between the fingers
    o=np.zeros(len(v)); 
    for k,h in enumerate((.002,.005,.010,.018)): o+=np.clip(h-f(v+n*h),0,h)/h*(.62**k)
    return np.clip(1-o/1.55,.12,1)
def pack(v,n,fc,reg,occ=None): # split along colour borders so they stay crisp
    r=reg(v[fc].mean(1),n[fc].mean(1)); key={}; V=[];N=[];R=[];F=[]
    for t,q in zip(fc,r):
        o=[]
        for i in t:
            k=(int(i),int(q)); 
            if k not in key: key[k]=len(V); V.append(v[i]); N.append(n[i]); R.append(q)
            o.append(key[k])
        F.append(o)
    V=np.array(V); N=np.array(N); s=float(np.abs(V).max()); b=lambda a: base64.b64encode(a.tobytes()).decode()
    print('verts',len(V),'faces',len(F)); return f"{{s:{s:.6f},v:'{b(np.round(V/s*32767).astype('<i2'))}',n:'{b(np.round(N*127).astype('i1'))}',r:'{b(np.array(R,dtype='u1'))}',i:'{b(np.array(F).astype('<u2').ravel())}'"+(f",a:'{b((shade(occ,V,N)*255).astype('u1'))}'" if occ else '')+'}'

# ---- a gloved left hand holding a grip that runs along y. +x is outwards, -z is towards the driver.
Y=[.037,.0160,-.0045,-.0240]; RR=[.0116,.0121,.0117,.0106]
pol=lambda r,a,y: A(r*np.cos(np.radians(a)),y,r*np.sin(np.radians(a)))
W=A(.036,-.040,-.066); D=A(.30,-.60,-.74); D/=np.linalg.norm(D)
def hand(p):
    d=None
    for i,(y,r) in enumerate(zip(Y,RR)):
        k,pp,q,t=pol(.0345,14,y),pol(.0315,68,y),pol(.0292,122,y),pol(.0282,170,y-.001); f=np.minimum(np.minimum(cap(p,k,pp,r*1.05,r),cap(p,pp,q,r,r*.95)),cap(p,q,t,r*.95,r*.86))
        f=smin(f,np.linalg.norm(p-k-A(.0015,0,.001),axis=-1)-r*1.1,.004) # knuckle
        d=f if d is None else smin(d,f,.0028)
    palm=ell(p,A(.0275,-.003,-.026),A(.0185,.040,.036))
    for i,(y,r) in enumerate(zip(Y,RR)): palm=smin(palm,cap(p,A(.036,-.022-.0065*i,-.052),pol(.0345,14,y),.0125,r*1.06),.007)
    d=smin(d,palm,.0055)
    th=smin(cap(p,A(.016,-.030,-.052),A(.006,.004,-.0375),.0170,.0142),np.minimum(cap(p,A(.006,.004,-.0375),A(-.0125,.0275,-.0335),.0136,.0118),cap(p,A(-.0125,.0275,-.0335),A(-.031,.0375,-.0285),.0118,.0104)),.006)
    d=smin(d,th,.006)
    t=(p-W)@D; q=p-W-t[...,None]*D; rad=np.linalg.norm(q*A(1,1,1),axis=-1)
    d=smin(d,cap(p,A(.030,-.030,-.052),W+D*.012,.0255,.0262),.012)
    cuff=np.maximum(rad-(.0275+.10*np.clip(t,0,.06)+.0011*np.sin(t*520)*(t>.004)),np.maximum(-t-.004,t-.056)) # knitted, slightly flared
    d=smin(d,cuff,.004)
    strap=np.maximum(np.abs(rad-.0300)-.0022,np.abs(t-.0085)-.0075); d=smin(d,strap,.0012)
    # cloth folds near the joints
    fold=.00055*np.sin(p[...,1]*430+p[...,0]*170)*np.exp(-((p[...,2]+.045)/.016)**2)+.0004*np.sin(p[...,0]*620+p[...,1]*300)*np.exp(-(np.linalg.norm(p-A(-.0125,.0275,-.0335),axis=-1)/.010)**2)
    return d+fold
ang=lambda c: np.degrees(np.arctan2(c[:,2],c[:,0])); rgr=lambda c: np.hypot(c[:,0],c[:,2]); wt=lambda c: (c-W)@D
gpad=lambda c: np.maximum(np.maximum(np.abs(((ang(c)-60)%360)-68)/68-1,(rgr(c)-.046)*40),(wt(c)+.004)*40)     # grippy fingers
gin=lambda c: np.maximum((rgr(c)-.030)*60,(wt(c)+.004)*40)
TA=A(-.0185,.010,.005)/np.linalg.norm(A(-.0185,.010,.005)); gth=lambda c: np.where(np.linalg.norm(c-A(-.026,.034,-.030),axis=1)<.024,-((c-A(-.022,.0325,-.0305))@TA),.01)
gkn=[lambda c,y=y: np.maximum(np.maximum(np.abs(c[:,1]-y)-.0062,np.abs(ang(c)-20)*.0006-.0105),.0385-rgr(c)) for y in Y]
gst=lambda c: np.abs(wt(c)-.0085)-.0078
gcu=lambda c: .044-wt(c)
gpi=lambda c: np.maximum(np.abs(wt(c)-.036)-.0022,.02-wt(c))
def hreg(c,n):
    r=np.zeros(len(c),int); r[(gpad(c)<0)|(gin(c)<0)|(gth(c)<0)|(gst(c)<0)]=1
    for g in gkn: r[g(c)<0]=2
    r[(gcu(c)<0)]=1; r[gpi(c)<0]=2; return r
HB=((-.052,-.105,-.135),(.085,.062,.052)); PL=[lambda c,k=k: wt(c)-k for k in (.0007,.0163,.0338,.0382,.044)]; G1=[gpad,gin,gth,*gkn,*PL]
rim=lambda p: np.minimum(cap(p,A(0,-.06,0),A(0,.05,0),.0155),box(p,A(-.075,0,.004),A(.036,.066,.011),.004))
hi=pack(*cuts(mesh(hand,*HB,.0014,int(sys.argv[1]) if len(sys.argv)>1 else 5200),*G1),hreg,lambda p: np.minimum(hand(p),rim(p)))
lo=pack(*cuts(mesh(hand,*HB,.0034,900,3.2),gpad,*[PL[i] for i in (0,1,4)]),hreg)

# ---- helmet, centred on the head. +z is forwards.
def helm(p):
    x,y,z=p[...,0],p[...,1],p[...,2]
    q=np.abs(p)/A(.126,.142,.156); sh=((q**2.25).sum(-1)**(1/2.25)-1)*.132
    chin=ell(p,A(0,-.062,.062),A(.093,.068,.104)); d=smin(sh,chin,.035)
    a=np.arctan2(x,z); band=np.maximum((np.abs(a)-1.32)*.12,np.abs(y-.010)-.037)
    d=d-.0030*np.clip(-band/.004,0,1)                                              # visor stands proud
    sp=box(p,A(0,.082,-.128),A(.062,.0045,.030),.004); d=smin(d,sp,.014)          # little spoiler
    d=smin(d,box(p,A(0,.139,-.012),A(.020,.006,.038),.005),.010)                  # top duct
    for s in (-1,1): d=smin(d,box(p,A(s*.040,-.078,.150),A(.016,.006,.012),.004),.006); d=np.maximum(d,-box(p,A(s*.040,-.078,.164),A(.0125,.0032,.012),.002))
    d=np.maximum(d,-(y+.118-.10*np.clip(-z,0,.2)))                                 # open at the neck
    return d
rnd=lambda u,w,k: np.where((u>-k)&(w>-k),np.hypot(np.maximum(u+k,0),np.maximum(w+k,0))-k,np.maximum(u,w))
def gv(m): return lambda c: rnd((np.abs(np.arctan2(c[:,0],c[:,2]))-1.26)*.13-m,np.abs(c[:,1]-.010-.10*np.clip(.05-c[:,2],0,.2)*.0)-.0315-m,.012)
gtop=lambda c: np.maximum(np.maximum(np.abs(c[:,0])-.0215,np.abs(c[:,2]+.012)-.0395),.1385-c[:,1]); gneck=lambda c: c[:,1]+.110
def helreg(c,n):
    r=np.zeros(len(c),int); r[gv(.0055)(c)<0]=2; r[gv(0)(c)<0]=1; r[gneck(c)<0]=2; r[gtop(c)<0]=2; r[(c[:,1]<-.070)&(c[:,1]>-.086)&(np.abs(np.abs(c[:,0])-.04)<.0165)&(c[:,2]>.150)]=2; return r
helmet=pack(*cuts(mesh(helm,(-.15,-.16,-.19),(.15,.17,.19),.0030,1900,3),gv(.0055),gv(0),gneck,gtop),helreg)

# ---- torso, belts, arms and collar, in car space (z forwards, metres)
def torso(p):
    x,y,z=p[...,0],p[...,1],p[...,2]; ap=p*A(1,1,1); ap=np.stack([np.abs(x),y,z],-1)
    d=ell(ap,A(0,.585,-.010),A(.185,.130,.150)); d=smin(d,cap(ap,A(.06,.690,-.085),A(.165,.665,-.075),.062,.060),.05)
    el=A(.232,.590,.085); wr=A(.166,.668,.250); fold=.0022*np.sin(p@A(60,160,190))*np.sin(p@A(170,-60,90)+1.)
    arm=smin(cap(ap,A(.176,.664,-.070),el,.058,.048),cap(ap,el,wr,.047,.036),.020)+fold; d=smin(d,arm,.018)
    d=d+.0012*np.sin(y*170+np.abs(x)*60)
    belt=np.maximum(d-.0055,np.abs(np.abs(x)-.062)-.0225); d=np.where((y>.60)&(z>-.10),smin(d,belt,.0012),d)
    ring=np.hypot(np.hypot(x,z+.022)-.098,(y-.742)*.8)-.021; ring=np.maximum(ring,z-.052); hans=smin(ring,cap(ap,A(.075,.735,-.02),A(.080,.712,.070),.020,.016),.012); return np.minimum(d,hans)
gbe=lambda c: np.maximum(np.maximum(np.abs(np.abs(c[:,0])-.062)-.0225,.60-c[:,1]),np.maximum(-.10-c[:,2],c[:,2]-.17))
gcol=lambda c: np.minimum(np.hypot(np.hypot(c[:,0],c[:,2]+.022)-.098,(c[:,1]-.742)*.8)-.0235,np.maximum(np.abs(np.abs(c[:,0])-.077)-.021,np.maximum(.711-c[:,1],-c[:,2])))
gsl=lambda c: np.maximum(.15-np.abs(c[:,0]),np.abs(c[:,2]-.018)-.012); gwr=lambda c: np.maximum(.12-np.abs(c[:,0]),.234-c[:,2]); gco=lambda c: np.maximum(np.abs(c[:,0])-.016,.60-c[:,1])
def treg(c,n):
    r=np.zeros(len(c),int); r[gbe(c)<0]=1; r[gco(c)<0]=3; r[gcol(c)<0]=2; r[gsl(c)<0]=3; r[gwr(c)<0]=2; return r
def above(m,y): v,n,f=m; return v,n,f[v[f][:,:,1].max(1)>y]                          # what sits below the cockpit rim is never seen
body=pack(*cuts(above(mesh(torso,(-.31,.44,-.20),(.31,.80,.30),.0095,1500,3),.60),*[lambda c,k=k: c[:,0]-k for k in (-.0845,-.0395,-.016,.016,.0395,.0845)],lambda c: .60-c[:,1],lambda c: c[:,2]+.10,gcol,lambda c: c[:,2]-.006,lambda c: c[:,2]-.030,lambda c: c[:,2]-.234),treg)
out=pathlib.Path(__file__).resolve().parents[2]/'js/driver.js'
out.write_text(f"""// The driver, sculpted by tools/driver/make.py: gloves (fine and light), helmet, and torso with belts and collar.
const raw = {{
hand:{hi},
handLo:{lo},
helmet:{helmet},
torso:{body},
}};
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), store = {{}};
// positions in metres, normals, region per vertex, index
export function sculpt(name) {{
  if (store[name]) return store[name]; const r = raw[name], v = new Int16Array(bytes(r.v).buffer), n = new Int8Array(bytes(r.n).buffer); raw[name] = null;
  return store[name] = {{ pos: Float32Array.from(v, a => a / 32767 * r.s), nor: Float32Array.from(n, a => a / 127), reg: bytes(r.r), ao: r.a && bytes(r.a), idx: new Uint16Array(bytes(r.i).buffer) }};
}}
"""); print(out.stat().st_size)
