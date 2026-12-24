import numpy as np, sherpa_onnx as s, soundfile as sf, pyworld as pw, re
P='m/sherpa-onnx-pocket-tts-2026-01-26/'; Q='m/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/'
_p=_q=None
def pocket(text,ref,sr,temp=.8,steps=2,seed=0,threads=1):
    global _p
    if _p is None: _p=s.OfflineTts(s.OfflineTtsConfig(model=s.OfflineTtsModelConfig(pocket=s.OfflineTtsPocketModelConfig(lm_flow=P+'lm_flow.onnx',lm_main=P+'lm_main.onnx',encoder=P+'encoder.onnx',decoder=P+'decoder.onnx',text_conditioner=P+'text_conditioner.onnx',vocab_json=P+'vocab.json',token_scores_json=P+'token_scores.json'),num_threads=threads,provider='cpu')))
    g=s.GenerationConfig(); g.reference_audio=ref.astype(np.float32); g.reference_sample_rate=sr; g.num_steps=steps; g.extra={'temperature':str(temp),'seed':str(seed),'max_reference_audio_len':'12'}; r=_p.generate(text,g); return np.array(r.samples),r.sample_rate
def super_(text,sid,speed=1.05,steps=10,threads=2):
    global _q
    if _q is None: _q=s.OfflineTts(s.OfflineTtsConfig(model=s.OfflineTtsModelConfig(supertonic=s.OfflineTtsSupertonicModelConfig(duration_predictor=Q+'duration_predictor.int8.onnx',text_encoder=Q+'text_encoder.int8.onnx',vector_estimator=Q+'vector_estimator.int8.onnx',vocoder=Q+'vocoder.int8.onnx',tts_json=Q+'tts.json',unicode_indexer=Q+'unicode_indexer.bin',voice_style=Q+'voice.bin'),num_threads=threads,provider='cpu')))
    g=s.GenerationConfig(); g.sid=sid; g.speed=speed; g.num_steps=steps; g.extra={'lang':'en'}; r=_q.generate(text,g); return np.array(r.samples),r.sample_rate
def stats(x,sr):
    x=np.asarray(x,float); f,t=pw.dio(x,sr,f0_floor=60,f0_ceil=700,frame_period=10); v=f>0
    if v.sum()<5: return dict(f0=0,sd=0,rng=0,dyn=0,dur=len(x)/sr)
    l=12*np.log2(f[v]); n=int(sr*.02); e=np.sqrt(np.convolve(x**2,np.ones(n)/n,'same')[::n])+1e-5; e=20*np.log10(e[e>e.max()*.02]); return dict(f0=round(float(np.median(f[v]))),sd=round(float(l.std()),1),rng=round(float(np.percentile(l,95)-np.percentile(l,5)),1),dyn=round(float(e.std()),1),dur=round(len(x)/sr,2))
