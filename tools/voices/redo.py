# another go at anything misheard or rushed
import sys; sys.argv=['x','9','2']
exec(open('/home/claude/tts/v4/gen4.py').read().split("if __name__=='__main__':")[0])
import glob
LIM={'calm':18,'sad':15,'smug':16}; n=0
for tag,S in (('x',scriptx.X),('c',script4.S)):
    for sp,cs in S.items():
        for c,l in cs.items():
            for i,(emo,cap,say) in enumerate(l):
                o=f"v4/raw/{sp}.{tag}.{c.replace(' ','_')}.{i}"; d=json.load(open(o+'.json')); t=say or cap
                if d['m']>=.86 or zlib.crc32(o.encode())%2!=int(__import__('os').environ['P']): continue
                v='lead' if sp=='place' else sp; b=takes(t,ref(v,emo),emo,5,zlib.crc32(o.encode())%9999+3000); n+=1
                if b[1]>d['m']+.02: sf.write(o+'.wav',b[4]/(np.abs(b[4]).max()+1e-9)*.85,24000); json.dump(dict(m=round(b[1],2),st=b[2],heard=b[3],cap=cap,emo=emo),open(o+'.json','w'))
                print(o[7:],d['m'],'->',round(b[1],2),b[3],flush=True)
print('REDONE',n)
