import json,os,sys,shutil
sys.path.insert(0,'/home/claude/tts'); from script3 import S,SAY
O='/home/claude/game/site/voices'; shutil.rmtree(O,ignore_errors=True); os.makedirs(O); M={}; tot=0
for sp,cs in S.items():
    blob=bytearray()
    for c,(tier,ls) in cs.items():
        for i,t in enumerate(ls):
            b=open(f'/home/claude/tts/clips3/{sp}.{c}.{i}.mp3','rb').read(); d=len(b)*8/48000; tot+=d
            for k,v in SAY.items(): t=t.replace(v,k)
            M.setdefault(sp,{}).setdefault(c,[]).append([t,len(blob),len(b),round(d,2)]); blob+=b
    open(f'{O}/{sp}.mp3','wb').write(blob)
json.dump(M,open(O+'/lines.json','w'),ensure_ascii=False,separators=(',',':')); print(round(tot),'s',{f:os.path.getsize(O+'/'+f)//1000 for f in sorted(os.listdir(O))})
