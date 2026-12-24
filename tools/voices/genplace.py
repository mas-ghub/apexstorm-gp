import numpy as np, soundfile as sf, json, subprocess, os
from kokoro_onnx import Kokoro
from script3 import CAST
from excite import excite, SR
from place import L
k=Kokoro('kokoro-v1.0.onnx','voices-v1.0.bin'); mix,lang,speed,_=CAST['lead']; st=sum(k.get_voice_style(v)*w for v,w in mix).astype(np.float32); blob=bytearray(); M={}
for row in L:
    c,tier,t=row[:3]; say=row[3] if len(row)>3 else t; a,sr=k.create(say,voice=st,speed=speed*[1,1.02,1.06,1.06][tier],lang=lang); y=excite(a.astype(np.float64),tier,False); y=y/(np.abs(y).max()+1e-9)*.8; n=c.replace(' ','_'); w=f'place/{n}.wav'; o=f'place/{n}.mp3'; sf.write(w,y,SR)
    f="silenceremove=start_periods=1:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_threshold=-42dB,areverse,highpass=f=110,equalizer=f=2800:t=q:w=1.1:g=3,acompressor=threshold=-22dB:ratio=5:attack=4:release=70:makeup=6,asoftclip=type=tanh:threshold=.9,aecho=0.92:0.4:31|67|110:0.10|0.07|0.04,loudnorm=I=-13:TP=-1.2:LRA=5"
    subprocess.run(['ffmpeg','-v','error','-y','-i',w,'-af',f,'-ar','24000','-ac','1','-c:a','libmp3lame','-b:a','48k','-write_xing','0','-id3v2_version','0',o],check=True)
    b=open(o,'rb').read(); M.setdefault(c,[]).append([t,len(blob),len(b),round(len(b)*8/48000,2)]); blob+=b
V='/home/claude/apexstorm-gp/voices/'; open(V+'place.mp3','wb').write(blob); J=json.load(open(V+'lines.json')); J['place']=M; json.dump(J,open(V+'lines.json','w'),ensure_ascii=False,separators=(',',':')); print('done',len(blob),max(v[0][3] for v in M.values()))
