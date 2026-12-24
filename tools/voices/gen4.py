import sys,os; sys.path[:0]=['..','.']; os.chdir('/home/claude/tts')
import numpy as np, soundfile as sf, re, difflib, time, json, zlib
from eng import pocket, stats
import sherpa_onnx
sys.path.insert(0,'/home/claude/tts/v4')
import script4, scriptx
from refs import T; os.chdir('/home/claude/tts')
R=sherpa_onnx.OfflineRecognizer.from_whisper(encoder='asr/sherpa-onnx-whisper-base.en/base.en-encoder.int8.onnx',decoder='asr/sherpa-onnx-whisper-base.en/base.en-decoder.int8.onnx',tokens='asr/sherpa-onnx-whisper-base.en/base.en-tokens.txt',num_threads=1)
nrm=lambda s: re.sub(r'[^a-z ]','',s.lower().replace('-',' ')).split()
def hear(x,sr):
    n=int(len(x)*16000/sr); y=np.interp(np.arange(n)*sr/16000,np.arange(len(x)),x); s=R.create_stream(); s.accept_waveform(16000,np.concatenate([y,np.zeros(8000)]).astype(np.float32)); R.decode_stream(s); return s.result.text
def match(t,h): a,b=''.join(nrm(t)),''.join(nrm(h)); return difflib.SequenceMatcher(None,a,b).ratio()
# what each mood should measure like: [least pitch spread, how fast in characters a second]
WANT={'calm':(8,14),'cheer':(14,14),'scream':(14,13),'rage':(14,14),'panic':(13,16),'smug':(10,12),'sad':(8,11.5),'laugh':(14,13)}
def trim(x,sr):
    e=np.sqrt(np.convolve(x**2,np.ones(240)/240,'same')); on=np.where(e>e.max()*.02)[0]; return x[max(0,on[0]-480):on[-1]+2400] if len(on) else x
def takes(text,ref,emo,n,seed):
    best=None
    for i in range(n+3):
        y,sr=pocket(text,ref,24000,[.75,.95,.85,1.05,.65,.8][i%6],2,seed+i*17,1); y=trim(y,sr); h=hear(y,sr); m=match(text,h); s=stats(y,sr); want,cps=WANT[emo]; rate=len(text)/max(.3,s['dur']); sc=m*3+min(1.3,s['rng']/want)*.9-abs(np.log(rate/cps))*.7-(1.5 if s['dur']>len(text)/6+1.2 else 0)
        if best is None or sc>best[0]: best=(sc,m,s,h,y)
        if i>=n-1 and best[1]>.72: break
    return best
def ref(sp,emo):
    p=f'v4/refs/{sp}.{emo}.1.wav'
    if not os.path.exists(p): x,_=sf.read(f'v4/refs/{sp}.{emo}.0.wav'); b=takes(T[emo],x,emo,3,7); sf.write(p,b[4]/np.abs(b[4]).max()*.8,24000); print('ref',sp,emo,round(b[1],2),b[2],flush=True)
    return sf.read(p)[0]
if __name__=='__main__':
    part,of=int(sys.argv[1]),int(sys.argv[2]); os.makedirs('v4/raw',exist_ok=True); W=['lead','colour','eng','kestrel','okafor','marlowe','ishida','varga','lindqvist','moreau','steward','place']; jobs=[]
    for sp in sorted(W,key=lambda s:W.index(s)%of):
        if W.index(sp)%of!=part: continue
        for tag,S in (('x',scriptx.X),('c',script4.S)):
            for c,l in S.get(sp,{}).items(): jobs+=[(sp,tag,c,i,*q) for i,q in enumerate(l)]
    t0=time.time()
    for j,(sp,tag,c,i,emo,cap,say) in enumerate(jobs):
        o=f"v4/raw/{sp}.{tag}.{c.replace(' ','_')}.{i}"
        if os.path.exists(o+'.wav'): continue
        v='lead' if sp=='place' else sp; b=takes(say or cap,ref(v,emo),emo,2,zlib.crc32(o.encode())%9999); sf.write(o+'.wav',b[4]/(np.abs(b[4]).max()+1e-9)*.85,24000); json.dump(dict(m=round(b[1],2),st=b[2],heard=b[3],cap=cap,emo=emo),open(o+'.json','w'))
        if j%10==0: print(part,j,len(jobs),round(time.time()-t0),o,round(b[1],2),b[2],flush=True)
    print('DONE',part)
