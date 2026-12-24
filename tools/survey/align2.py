import sys,json,math,numpy as np; sys.path.insert(0,'/tmp')
import atlas; from atlas import CAL,fit,T,D
EX=['my-1999','it-1953','it-1914','pt-2008','tr-2005','de-1927','de-1932','fr-1969']
for k in EX:
    c=json.load(open(D+k+'.geojson'))['features'][0]['geometry']['coordinates']; f=fit[k]['fine']; xs=[p[0] for p in f]; zs=[p[1] for p in f]
    la=sum(q[1] for q in c)/len(c); lo=c[0][0]; kx=111320*math.cos(math.radians(la)); R=[((q[0]-lo)*kx,-(q[1]-la)*110574) for q in c]; R=R[:-1] if math.dist(R[0],R[-1])<1 else R; O=fit[k]['orig']; m=(complex(*O[0])-complex(*O[len(O)//2]))/(complex(*R[0])-complex(*R[len(R)//2])); T[k]=dict(cx=(min(xs)+max(xs))/2,cz=(min(zs)+max(zs))/2,mr=m.real,mi=m.imag)
N=1024; M=160
def uni(p,n=N):
    p=np.asarray(p,float); q=np.vstack([p,p[:1]]); s=np.r_[0,np.cumsum(np.hypot(*np.diff(q[:,:2],axis=0).T))]; u=np.linspace(0,s[-1],n,endpoint=False); return np.stack([np.interp(u,s,q[:,j]) for j in range(q.shape[1])],1),s[-1]
def csm(v,w):
    k=np.hanning(2*w+3)[1:-1]; k/=k.sum(); return np.convolve(np.r_[v[-w:],v,v[:w]],k,'valid')
out={}
for k in CAL+EX:
    d=json.load(open(f'/tmp/tel/{k}.json')); q=T[k]; G,_=uni([(v[0]-q['cx'],v[1]-q['cz']) for v in fit[k]['fine']]); g=G[:,0]+1j*G[:,1]; res=[]
    md=np.median([l['t'] for l in d['laps']])
    for lap in d['laps']:
        if lap['t']>md*1.08: continue
        a=np.array([[float(v) if v not in(None,'None') else np.nan for v in lap[c]] for c in('x','y','z')]).T/10; a=a[~np.isnan(a).any(1)]; a[:,1]*=-1; m=np.r_[True,np.hypot(np.diff(a[:,0]),np.diff(a[:,1]))>.3]; a=a[m]; B,L=uni(a); b=B[:,0]+1j*B[:,1]; best=None
        for rev in(0,1):
            gg=g[::-1] if rev else g; g0=gg-gg.mean(); b0=b-b.mean(); cc=np.fft.ifft(np.fft.fft(g0)*np.conj(np.fft.fft(b0))); s=int(np.argmax(np.abs(cc))); r=np.abs(cc[s])/np.sqrt((np.abs(g0)**2).sum()*(np.abs(b0)**2).sum())
            if best is None or r>best[0]+1e-9: best=(r,rev,s,gg)
        r,rev,s,gg=best; off=np.full(N,float(s))
        for it in range(25):
            t=np.interp((np.arange(N)+off)%N,np.arange(N+1),np.r_[gg,gg[:1]].real)+1j*np.interp((np.arange(N)+off)%N,np.arange(N+1),np.r_[gg,gg[:1]].imag)
            b0=b-b.mean(); t0=t-t.mean(); m=(np.conj(b0)*t0).sum()/(np.abs(b0)**2).sum(); f=m*b0+t.mean(); W=40; ks=(np.arange(N)[:,None]+np.round(off).astype(int)[:,None]+np.arange(-W,W+1)[None,:]); dd=np.abs(f[:,None]-gg[ks%N])+np.abs(np.arange(-W,W+1))[None,:]*.12; off=csm(np.round(off)+dd.argmin(1)-W,14)
        err=np.abs(f-t); st=off[0]%N; u=(np.arange(N)+off-off[0])/N; u=np.maximum.accumulate(u); uu=np.arange(M)/M; zz=np.interp(uu,np.r_[u-1,u,u+1],np.tile(B[:,2],3)); res.append((r,rev,st,u,L,zz,err))
    r,rev,st,u,L,_,err=res[0]; st=np.mean([(x[2]-st+N/2)%N-N/2 for x in res])+st; zz=csm(np.mean([x[5]-x[5].mean() for x in res],0),1); zz-=zz.min(); p0=gg[int(st)%N]; frac=((N-1-st) if rev else st)/N%1
    cor=d['corners'] or {}; fr=[(int(float(c)),round(float(np.interp(float(q2)/L*N,np.arange(N),u)),3)) for c,q2 in zip(cor.get('CornerNumber',[]),cor.get('Distance',[]))]
    gr=np.abs(np.diff(np.r_[zz,zz[0]]))/(L/M); out[k]=dict(name=fit[k].get('name'),rev=int(rev),start=round(float(frac),4),hi=round(float(zz.max()),1),z=[round(float(v),2) for v in zz],corners=fr)
    print(f"{k:8s} {fit[k]['loc'][:12]:12s} {r:.4f} {'REV' if rev else 'ok '} start {frac:.3f} at {p0.real:.0f},{p0.imag:.0f} err {err.mean():.1f}/{err.max():.0f} L {L:.0f} | rng {zz.max():.1f} hi {zz.argmax()/M:.2f} lo {zz.argmin()/M:.2f} steep {gr.max()*100:.0f}% @{gr.argmax()/M:.2f} | {' '.join(f'{c}:{f:.2f}' for c,f in fr)}")
json.dump(out,open('/tmp/atlas/real.json','w'))
