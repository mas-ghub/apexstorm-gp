import numpy as np, soundfile as sf, os, time
from kokoro_onnx import Kokoro
from script3 import *
k=Kokoro('kokoro-v1.0.onnx','voices-v1.0.bin'); os.makedirs('raw',exist_ok=True)
jobs=[(sp,c,i,t,tier) for sp,cs in S.items() for c,(tier,ls) in cs.items() for i,t in enumerate(ls)]
print(len(jobs),flush=True); t0=time.time()
for n,(sp,c,i,t,tier) in enumerate(jobs):
    o=f'raw/{sp}.{c}.{i}.wav'
    if os.path.exists(o): continue
    mix,lang,speed,_=CAST[sp]; st=sum(k.get_voice_style(v)*w for v,w in mix)
    a,sr=k.create(t,voice=st.astype(np.float32),speed=speed*[1,1.02,1.06,1.06][tier],lang=lang)
    sf.write(o,a,sr)
    if n%50==0: print(n,round(time.time()-t0),flush=True)
print('done',time.time()-t0)
