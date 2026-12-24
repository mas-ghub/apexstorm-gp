# a short acted sample of every voice in every mood. The new system copies the mood as well as the voice
import sys,os; sys.path[:0]=['..','.']
os.chdir('/home/claude/tts/v4'); os.makedirs('refs',exist_ok=True)
import numpy as np, soundfile as sf, pyworld as pw
from kokoro_onnx import Kokoro
from script3 import CAST
SR=24000
#        speed shift range ramp accent effort
P={'calm':(1.0,.5,1.25,-.5,.3,0),'cheer':(1.12,4.2,1.45,.6,1.2,.6),'scream':(1.12,7.2,1.5,1.2,1.7,1),'rage':(1.12,4.8,1.6,-1.0,2.6,1),'panic':(1.26,6.0,1.45,1.4,1.0,.7),'smug':(.94,-.6,1.7,-1.2,.8,0),'sad':(.86,-1.6,.95,-2.2,.3,-.5),'laugh':(1.12,4.0,1.7,.4,1.8,.35)}
T={'calm':"Yeah, no, I was just thinking about that. It's funny, isn't it? You wait all week, and then it's over before you know it.",
 'cheer':"Oh, that is brilliant! That is absolutely brilliant! Did you see that? Oh, I love it, I love it! Come on!",
 'scream':"Yes! Yes! Oh my word, yes! I don't believe it! I do not believe it! Go on! Go on!",
 'rage':"No! No, no, no! What are you doing? Are you serious? Get out of my way! I have had enough of this! Enough!",
 'panic':"Oh no, oh no, look out! Look out! Oh, that was close, that was too close! I can't look, I can't look!",
 'smug':"Oh, well done. Well done, you. No, really. That was marvellous. I'm so very proud. What a clever boy.",
 'sad':"Oh. Oh well. I really thought we had it, you know? I really did. Never mind. Never mind.",
 'laugh':"Ha ha ha! Oh, stop it! Oh, ha ha! That is the funniest thing I've ever seen! Ha! Oh dear, oh dear!"}
def shape(x,shift,rng,ramp,acc,eff,fem):
    f,t=pw.harvest(x,SR,f0_floor=65,f0_ceil=620,frame_period=5); f=pw.stonemask(x,f,t,SR); sp=pw.cheaptrick(x,f,t,SR); ap=pw.d4c(x,f,t,SR); v=f>0; n=len(f); lf=np.zeros(n); lf[v]=np.log2(f[v])*12; med=np.median(lf[v])
    e=np.sqrt(sp.sum(1)); e=np.convolve(e,np.ones(9)/9,'same'); e/=np.percentile(e,95)+1e-9; k=.75 if fem else 1; y=med+shift*k+(lf-med)*rng+ramp*np.linspace(-1,1,n)+np.clip(e,0,1.1)*acc
    hi=12*np.log2(540 if fem else 400); y=np.where(y>hi-3,hi-3+3*np.tanh((y-hi+3)/3),y); f2=np.where(v,2**(y/12),0); fr=np.linspace(0,SR/2,sp.shape[1]); db=np.interp(fr,[0,250,700,1600,3200,5000,12000],np.array([-5,-3,0,4,7,5,1])*eff); return pw.synthesize(f2,sp*10**(db/10),ap,SR,5)
FEM={'colour','ishida','varga','moreau','steward'}
if __name__=='__main__':
    k=Kokoro('../kokoro-v1.0.onnx','../voices-v1.0.bin')
    CAST['place']=CAST['lead']
    for sp,(mix,lang,_,_) in CAST.items():
        if sp=='place': continue
        st=sum(k.get_voice_style(v)*w for v,w in mix).astype(np.float32)
        for emo,(s,*q) in P.items(): a,_=k.create(T[emo],voice=st,speed=s,lang=lang); y=shape(a.astype(float),*q,sp in FEM); sf.write(f'refs/{sp}.{emo}.0.wav',y/np.abs(y).max()*.8,SR)
    print(len(os.listdir('refs')))
