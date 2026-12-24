# finishes the recordings (booth or helmet radio sound), and packs one file per speaker plus one for the strong language
import sys,os; sys.path[:0]=['/home/claude/tts/v4','/home/claude/tts']; os.chdir('/home/claude/tts/v4')
import json, subprocess
from concurrent.futures import ThreadPoolExecutor
import script4, scriptx
V='/home/claude/apexstorm-gp/voices/'; os.makedirs('mp3',exist_ok=True); BR=48
def one(a):
    sp,tag,c,i,emo,cap=a; n=f"{sp}.{tag}.{c.replace(' ','_')}.{i}"; o=f'mp3/{n}.mp3'; lvl={'scream':-12.5,'rage':-13,'cheer':-13.5,'panic':-13.5,'laugh':-14,'smug':-15,'calm':-15.5,'sad':-16}[emo]
    if sp in('lead','colour','place'): f=f"highpass=f=85,equalizer=f=250:t=q:w=1:g=-1.5,equalizer=f=3200:t=q:w=1:g=2.5,acompressor=threshold=-20dB:ratio=2.6:attack=8:release=120:makeup=3,aecho=0.95:0.25:23|41:0.07|0.05,loudnorm=I={lvl}:TP=-1.2:LRA=9"
    else: f=f"highpass=f=230,lowpass=f=5200,equalizer=f=1700:t=q:w=.9:g=4,acompressor=threshold=-22dB:ratio=4:attack=5:release=90:makeup=5,asoftclip=type=tanh:threshold=.8,loudnorm=I={lvl}:TP=-1.2:LRA=7"
    d=json.load(open(f'raw/{n}.json')); cps=len(cap)/d['st']['dur']; lim={'calm':17,'sad':14,'smug':15}.get(emo,21); k=max(.8,lim/cps) if cps>lim else 1; f=f'atempo={k:.3f},'+f+',apad=pad_dur=0.05'
    subprocess.run(['ffmpeg','-v','error','-y','-i',f'raw/{n}.wav','-af',f,'-ar','24000','-ac','1','-c:a','libmp3lame','-b:a',f'{BR}k','-write_xing','0','-id3v2_version','0',o],check=True); return o
def build(S,tag):
    J=[(sp,tag,c,i,e,cap) for sp,cs in S.items() for c,l in cs.items() for i,(e,cap,_) in enumerate(l)]
    with ThreadPoolExecutor(2) as p: files=list(p.map(one,J))
    return zip(J,files)
if __name__=='__main__':
    L={}; blob={}
    for (sp,_,c,i,e,cap),f in build(script4.S,'c'): b=open(f,'rb').read(); B=blob.setdefault(sp,bytearray()); L.setdefault(sp,{}).setdefault(c,[]).append([cap,len(B),len(b),round(len(b)*8/BR/1000,2)]); B+=b
    for sp,B in blob.items(): open(V+sp+'.mp3','wb').write(B)
    json.dump(L,open(V+'lines.json','w'),ensure_ascii=False,separators=(',',':'))
    X={}; B=bytearray()
    for (sp,_,c,i,e,cap),f in build(scriptx.X,'x'): b=open(f,'rb').read(); X.setdefault(sp,{}).setdefault(c,[]).append([cap,len(B),len(b),round(len(b)*8/BR/1000,2)]); B+=b
    open(V+'x.mp3','wb').write(B); json.dump({'size':len(B),'lines':X},open(V+'x.json','w'),ensure_ascii=False,separators=(',',':')); print({k:len(v)//1024 for k,v in blob.items()},'x',len(B)//1024,'KB')
