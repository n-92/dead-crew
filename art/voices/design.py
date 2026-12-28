"""How the performances in `takes` were made (28 December 2026): Qwen3-TTS VoiceDesign acted each mood 14 times from a
written description, and the set that sounded most like one person was kept. No real person was copied.
Use this to invent a new character: it writes candidates to `bank`, then copy the best ones into `takes`.

  uv run --python 3.12 --with mlx-audio==0.6.13 --with soundfile art/voices/design.py juno
"""
import sys,os,json,numpy as np,mlx.core as mx,soundfile as sf
from mlx_audio.tts.utils import load
who=sys.argv[1]; os.makedirs('bank',exist_ok=True)
D={'juno':'A young American woman, about 25, with a warm, slightly husky, medium-pitched voice. Animated film voice acting.','mika':'A young British woman, about 25, with a low, smooth, cool voice. Animated film voice acting.','boss':'A pompous British man, about 60, with a very deep, rich, booming voice. Animated film villain.'}
C={'cheer':('Yes! Look at that! We actually did it, and it was brilliant!','thrilled, shouting with joy, voice leaping up'),
'warn':('Watch out! There is another one, right behind you! Go, go!','urgent, loud and fast'),
'laugh':('Ha! Did you see his face? That was the best thing ever!','delighted, giggling through the words'),
'dry':('Well. That was very, very clever of him. I am so impressed.','deadpan and sarcastic, dragging out some words'),
'moan':('Oh no. Not again. That is just so unfair, and I am soaked.','grumbling, long-suffering, sighing'),
'warm':('Hey, that was so close! Come on, you have really got this one.','kind and encouraging, smiling, lively')}
B={'pompous':('This town belongs to me! Every brick, every door, every spoon!','grand and theatrical, savouring every word'),
'furious':('Get out! Get off my roof this instant, you horrible little pests!','roaring with rage'),
'panic':('No, no, no! Not my money! Somebody stop them! Please!','panicking, voice cracking'),
'gloat':('Oh, this will be delightful. I have a little surprise for you.','sly, gloating, purring with pleasure'),
'sulk':('Fine. Take it. I never liked that one anyway. I have others.','sulking, sour and wounded')}
m=load('mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-bf16')
for mood,(t,e) in (B if who=='boss' else C).items():
  for i in range(14):
    mx.random.seed(100+i)
    r=np.concatenate([np.array(x.audio) for x in m.generate(text=t,lang_code='english',max_tokens=110,instruct=f'{D[who]} Delivery: {e}.')]); sf.write(f'bank/{who}-{mood}-{i}.wav',r,m.sample_rate)
json.dump({k:v[0] for k,v in (B if who=='boss' else C).items()},open(f'bank/{who}.json','w'))
