"""Speaks lines in character. Each line copies one of our own short performances in `takes`, so a character always
sounds like the same person while the mood changes. Reads one JSON request per line, answers with one JSON per line.

  {"speaker": "juno", "line": "Watch out!", "mood": "warn", "file": "out.wav", "takes": 1}

With more than one take it keeps the best: right words first, then most like the character, then liveliest.
Needs an Apple chip: uv run --python 3.12 --with mlx-audio==0.6.13 art/voices/speak.py
"""
import json, re, sys
from pathlib import Path
import mlx.core as mx, numpy as np, soundfile as sf
from mlx_audio.tts.utils import load

out, sys.stdout = sys.stdout, sys.stderr  # Libraries chat on stdout, which is for answers only.
TAKES = Path(__file__).parent / 'takes'
WORDS = json.loads((TAKES / 'words.json').read_text())
TOO_HIGH = {'juno': 430, 'mika': 370, 'boss': 270}
mx.set_cache_limit(512 * 1024 * 1024)  # Otherwise it keeps gigabytes it no longer needs.
model = load('mlx-community/Qwen3-TTS-12Hz-1.7B-Base-bf16')


def say(speaker, line, mood, seed):
    mx.random.seed(seed)
    parts = model.generate(text=line, lang_code='english', ref_audio=str(TAKES / f'{speaker}-{mood}.flac'),
                           ref_text=WORDS[speaker][mood], max_tokens=30 + len(line) * 2)
    audio = np.concatenate([np.array(p.audio) for p in parts])
    mx.clear_cache()
    return audio


class Judge:
    def __init__(self):
        import librosa
        from mlx_audio.stt.utils import load as load_ears
        self.lib, self.ears = librosa, load_ears('mlx-community/whisper-large-v3-turbo-asr-fp16')
        self.self = {w: np.mean([self.who(sf.read(TAKES / f'{w}-{m}.flac')[0]) for m in moods], axis=0) for w, moods in WORDS.items()}

    def who(self, audio):
        e = np.array(model.extract_speaker_embedding(mx.array(audio.astype(np.float32)))).ravel()
        return e / np.linalg.norm(e)

    def score(self, speaker, line, audio):
        low = self.lib.resample(audio.astype(np.float32), orig_sr=model.sample_rate, target_sr=16000)
        plain = lambda s: re.sub(r"[^a-z0-9 ]", '', s.lower().replace('-', ' ')).split()
        heard = self.ears.generate(mx.array(low), language='en').text
        want, got = plain(line), plain(heard)
        row = list(range(len(got) + 1))
        for i, a in enumerate(want, 1):
            last, row[0] = row[0], i
            for j, b in enumerate(got, 1):
                last, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, last + (a != b))
        wrong = row[-1] / len(want)
        f0, voiced, _ = self.lib.pyin(low, fmin=65, fmax=700, sr=16000)
        f0 = f0[voiced & ~np.isnan(f0)]
        middle = float(np.median(f0)) if len(f0) else 0.0
        swing = float(np.ptp(np.percentile(12 * np.log2(f0 / middle), [5, 95]))) if len(f0) > 8 else 0.0
        same = float(self.who(audio) @ self.self[speaker] / np.linalg.norm(self.self[speaker]))
        slow = max(0.0, len(low) / 16000 - 1.2 - 0.5 * len(want))
        total = -3 * wrong + 2 * same + 0.04 * min(swing, 14) - max(0.0, middle / TOO_HIGH[speaker] - 1) * 3 - slow
        return total, dict(heard=heard.strip(), wrong=round(wrong, 2), same=round(same, 2), swing=round(swing, 1), pitch=round(middle))


judge = None
print('ready', file=out, flush=True)
for request in sys.stdin:
    r = json.loads(request)
    try:
        takes, notes = [say(r['speaker'], r['line'], r['mood'], s) for s in range(r.get('takes', 1))], {}
        best = takes[0]
        if len(takes) > 1:
            judge = judge or Judge()
            marked = [(*judge.score(r['speaker'], r['line'], t), t) for t in takes]
            _, notes, best = max(marked, key=lambda m: m[0])
        sf.write(r['file'], best, model.sample_rate)
        print(json.dumps({'ok': True, **notes}), file=out, flush=True)
    except Exception as error:
        print(json.dumps({'ok': False, 'error': str(error)}), file=out, flush=True)
