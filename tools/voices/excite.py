import numpy as np, soundfile as sf, pyworld as pw, subprocess, os, sys
from concurrent.futures import ProcessPoolExecutor
from script3 import S, CAST
SR=24000
def excite(x,tier,fem):
    if tier==0: return x
    f,t=pw.harvest(x,SR,f0_floor=65,f0_ceil=620,frame_period=5); f=pw.stonemask(x,f,t,SR); sp=pw.cheaptrick(x,f,t,SR); ap=pw.d4c(x,f,t,SR)
    v=f>0; n=len(f)
    if v.sum()<8: return x
    lf=np.zeros(n); lf[v]=np.log2(f[v])*12; med=np.median(lf[v])
    e=np.sqrt(sp.sum(1)); e=np.convolve(e,np.ones(9)/9,'same'); e=e/(np.percentile(e,95)+1e-9)
    shift=[0,2.2,4.6,6.6][tier]*(.78 if fem else 1); rng=[1,1.25,1.42,1.5][tier]; ramp=[0,.4,.8,1.5][tier]
    prog=np.linspace(-1,1,n)
    y=med+shift+(lf-med)*rng+ramp*prog+np.clip(e,0,1.1)*[0,.5,1.1,1.6][tier]
    hi=12*np.log2(520 if fem else 390); y=np.where(y>hi-3,hi-3+3*np.tanh((y-hi+3)/3),y)
    f2=np.where(v,2**(y/12),0)
    fr=np.linspace(0,SR/2,sp.shape[1])
    # raised vocal effort: less bass, more bite, slightly higher formants
    db=np.interp(fr,[0,250,700,1600,3200,5000,12000],np.array([-5,-3,0,4,7,5,1])*[0,.35,.75,1][tier]); g=10**(db/10)
    w=1+[0,.012,.026,.036][tier]; src=np.clip(np.arange(sp.shape[1])/w,0,sp.shape[1]-1); i0=src.astype(int); fr1=src-i0; i1=np.minimum(i0+1,sp.shape[1]-1)
    sp2=(sp[:,i0]*(1-fr1)+sp[:,i1]*fr1)*g
    # hold the big vowel near the end, like a real shout
    rate=np.ones(n); 
    if tier>=2:
        best=(0,0); i=int(n*.45)
        while i<n:
            if v[i] and e[i]>.45:
                j=i
                while j<n and v[j] and e[j]>.4: j+=1
                if j-i>best[1]-best[0]: best=(i,j)
                i=j
            i+=1
        a,b=best
        if b-a>10: m=(b-a)//4; rate[a+m:b-m]=1/[1,1,1.3,1.6][tier]
    pos=[];p=0.
    while p<n-1: pos.append(p); p+=rate[int(p)]
    pos=np.array(pos); ii=pos.astype(int)
    return pw.synthesize(np.ascontiguousarray(f2[ii]),np.ascontiguousarray(sp2[ii]),np.ascontiguousarray(ap[ii]),SR,5)
def one(job):
    sp,c,i,tier=job; r=f'raw/{sp}.{c}.{i}.wav'; o=f'clips3/{sp}.{c}.{i}.mp3'
    x,_=sf.read(r); x=x.astype(np.float64); fem=sp in('colour','ishida','varga','moreau','steward')
    y=excite(x,tier,fem); y=y/(np.abs(y).max()+1e-9)*.8; w=f'/tmp/{sp}.{c}.{i}.wav'; sf.write(w,y,SR)
    trim="silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_threshold=-42dB,areverse"
    if CAST[sp][3]: f=trim+",highpass=f=360,highpass=f=360,lowpass=f=3600,acompressor=threshold=-24dB:ratio=8:attack=3:release=60:makeup=8,volume=6dB,asoftclip=type=tanh,lowpass=f=3900,loudnorm=I=-14:TP=-1.5:LRA=5"
    else: f=trim+",highpass=f=110,equalizer=f=2800:t=q:w=1.1:g=3,acompressor=threshold=-22dB:ratio=5:attack=4:release=70:makeup=6,asoftclip=type=tanh:threshold=.9,aecho=0.92:0.4:31|67|110:0.10|0.07|0.04,loudnorm=I=-13:TP=-1.2:LRA=5"
    subprocess.run(['ffmpeg','-v','error','-y','-i',w,'-af',f,'-ar','24000','-ac','1','-c:a','libmp3lame','-b:a','48k','-write_xing','0','-id3v2_version','0',o],check=True); os.remove(w)
    return 1
if __name__=='__main__':
    os.makedirs('clips3',exist_ok=True)
    jobs=[(sp,c,i,tier) for sp,cs in S.items() for c,(tier,ls) in cs.items() for i in range(len(ls))]
    if len(sys.argv)>1: jobs=[j for j in jobs if f'{j[0]}.{j[1]}' in sys.argv[1:]]
    with ProcessPoolExecutor(2) as p: print(sum(p.map(one,jobs,chunksize=4)))
