import json,math,numpy as np
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
fit=json.load(open('/tmp/fit.json')); D='/home/claude/bacinger/f1-circuits/circuits/'
CAL=['au-1953','cn-2004','jp-1962','bh-2002','sa-2021','us-2022','ca-1978','es-1991','at-1969','gb-1948','be-1925','hu-1986','nl-1948','it-1922','es-2026','az-2016','sg-2008','us-2012','mx-1962','br-1940','us-2023','qa-2004','ae-2009']
T={}
for k in CAL:
    c=json.load(open(D+k+'.geojson'))['features'][0]['geometry']['coordinates']; la=sum(q[1] for q in c)/len(c); lo=c[0][0]; kx=111320*math.cos(math.radians(la))
    R=[((q[0]-lo)*kx,-(q[1]-la)*110574) for q in c]
    if math.dist(R[0],R[-1])<1: R=R[:-1]
    O=fit[k]['orig']; a=complex(*R[0])-complex(*R[len(R)//2]); b=complex(*O[0])-complex(*O[len(O)//2]); m=b/a; t=complex(*O[0])-m*complex(*R[0])
    f=fit[k]['fine']; xs=[p[0] for p in f]; zs=[p[1] for p in f]; cx=(min(xs)+max(xs))/2; cz=(min(zs)+max(zs))/2
    T[k]=dict(la=la,lo=lo,kx=kx,mr=m.real,mi=m.imag,tx=t.real-cx,tz=t.imag-cz,cx=cx,cz=cz)
json.dump(T,open('/tmp/atlas/T.json','w'))
def geo(k,lat,lon):
    q=T[k]; p=complex(q['mr'],q['mi'])*complex((lon-q['lo'])*q['kx'],-(lat-q['la'])*110574); return p.real+q['tx'],p.imag+q['tz']
if __name__=='__main__':
    for s in range(0,23,4):
        fig,ax=plt.subplots(2,2,figsize=(22,16)); ax=ax.ravel()
        for a in ax: a.axis('off')
        for a,k in zip(ax,CAL[s:s+4]):
            a.axis('on'); q=T[k]; p=[(v[0]-q['cx'],v[1]-q['cz']) for v in fit[k]['fine']]; n=len(p); a.plot([v[0] for v in p]+[p[0][0]],[v[1] for v in p]+[p[0][1]],'k',lw=5,alpha=.55)
            c=[0]; 
            for i in range(n): c.append(c[-1]+math.dist(p[i],p[(i+1)%n]))
            for u in range(0,100,2):
                i=min(range(n),key=lambda i:abs(c[i]/c[-1]-u/100)); a.plot(*p[i],'r.',ms=9 if u%10==0 else 5); a.annotate(str(u),p[i],fontsize=13 if u%10==0 else 10,color='b',xytext=(4,4),textcoords='offset points',weight='bold' if u%10==0 else None)
            nv=complex(q['mr'],q['mi'])*complex(0,-1); nv/=abs(nv); x0=min(v[0] for v in p)-40; z0=min(v[1] for v in p)-40; a.annotate('N',xy=(x0+nv.real*45,z0+nv.imag*45),xytext=(x0,z0),arrowprops=dict(width=2),fontsize=14)
            a.set_aspect('equal'); a.set_xlim(x0-60,max(v[0] for v in p)+70); a.set_ylim(max(v[1] for v in p)+70,z0-60); a.grid(alpha=.4); a.set_title(f"{k} {fit[k]['loc']} {fit[k]['real']}m -> {c[-1]:.0f}  scale {abs(complex(q['mr'],q['mi'])):.2f}",fontsize=14)
        fig.tight_layout(); fig.savefig(f'/tmp/atlas/a{s//4}.png',dpi=52); plt.close(fig)
