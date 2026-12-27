"""Speaks scripts/art/voice-script.txt with Kokoro-82M (Apache 2.0) and writes small mono MP3 clips.

Needs: pip install kokoro-onnx soundfile sherpa-onnx, ffmpeg, and the two model files from
https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0 in the folder given as argument 1.
With a folder of sherpa-onnx whisper small.en files as argument 2, every clip is transcribed back and compared.

Kokoro has no Indian English voice. Its Hindi speakers are used instead, and the American phonemes are moved
to the sounds of Indian English: retroflex t and d, dental th, tapped r, and plain long o and e.
"""
import difflib, json, re, subprocess, sys
from pathlib import Path
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

root = Path(__file__).resolve().parents[2]; out = root / 'apps/web/public/voices'; out.mkdir(exist_ok=True)
models = Path(sys.argv[1]); only = sys.argv[3] if len(sys.argv) > 3 else ''
k = Kokoro(str(models / 'kokoro-v1.0.onnx'), str(models / 'voices-v1.0.bin'))
v = lambda name: k.get_voice_style(name)
def mix(*parts): return sum(v(n) * w for n, w in parts).astype(np.float32)
# Blends give each person their own voice while staying close to a native speaker.
cast = {
    'priya': (mix(('hf_alpha', 1.0)), 1.08), 'kavya': (mix(('hf_beta', .72), ('af_heart', .28)), 1.12),
    'arjun': (mix(('hm_omega', .75), ('am_puck', .25)), 1.14), 'karthik': (mix(('hm_psi', .85), ('am_michael', .15)), 1.06),
    'prof': (mix(('hm_omega', .6), ('bm_george', .4)), .98), 'vignesh': (mix(('hm_psi', .6), ('am_echo', .4)), 1.12),
    'guard': (mix(('hm_psi', .55), ('am_fenrir', .45)), 1.1), 'master': (mix(('hm_omega', .65), ('am_onyx', .35)), 1.04),
    'nila': (mix(('hf_alpha', .55), ('af_bella', .45)), 1.05),
}
def indian(p):
    p = p.replace('ɾ', 'ʈ')                                   # American flapped t
    for a, b in (('ɜːɹ', 'ɜːɾ'), ('ɚ', 'əɾ'), ('oʊ', 'oː'), ('eɪ', 'eː'), ('θ', 't'), ('ð', 'd'), ('ɹ', 'ɾ'), ('w', 'ʋ'), ('v', 'ʋ')): p = p.replace(a, b)
    p = re.sub(r'(?<!ʈ)t(?!ʃ)', 'ʈ', p) if False else p
    return p
def phonemes(text):
    parts = []
    for piece in re.split(r'(\{[^}]*\})', text):
        if piece.startswith('{'): parts.append(k.tokenizer.phonemize(piece[1:-1].split('|')[1], 'ta').strip())
        elif piece.strip():
            mapped = k.tokenizer.phonemize(piece, 'en-us')
            # Retroflex stops for English t and d; "th" words keep the softer dental sound.
            mapped = mapped.replace('tʃ', 'ʧ').replace('dʒ', 'ʤ').replace('t', 'ʈ').replace('d', 'ɖ')
            parts.append(indian(mapped).strip())
        elif piece: parts.append('')
    said = ' '.join(x for x in parts if x)
    return re.sub(r'\s+([,.!?])', r'\1', said).replace('ɡ', 'ɡ')

asr = None
if len(sys.argv) > 2 and sys.argv[2] != '-':
    import sherpa_onnx
    a = Path(sys.argv[2]); asr = sherpa_onnx.OfflineRecognizer.from_whisper(str(a / 'small.en-encoder.int8.onnx'), str(a / 'small.en-decoder.int8.onnx'), str(a / 'small.en-tokens.txt'), num_threads=2)
plain = lambda s: re.sub(r'[^a-z0-9 ]', '', s.lower().replace('-', ' ')).split()

lines, count, poor = [], {}, []
for raw in (root / 'scripts/art/voice-script.txt').read_text(encoding='utf8').splitlines():
    if not raw.strip() or raw.startswith('#'): continue
    who, mood, text = [p.strip() for p in raw.split('|', 2)]
    key = (who, mood); count[key] = count.get(key, 0) + 1
    name = re.sub(r'[^a-z0-9]+', '-', f'{who}-{mood}-{count[key]}'.lower())
    shown = re.sub(r'\{([^|]*)\|[^}]*\}', r'\1', text)
    shown = shown.replace('S S N', 'SSN').replace('C S E', 'CSE').replace('I T', 'IT').replace('I D', 'ID')
    shown = re.sub(r'\b([A-Z]) (?=[A-Z]\b)', r'\1', shown)  # any other letters read one by one
    mp3 = out / f'{name}.mp3'
    if only and not re.search(only, name) and mp3.exists():
        seconds = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(mp3)], capture_output=True, text=True).stdout)
    else:
        style, speed = cast[who]
        audio, rate = k.create(phonemes(text), voice=style, speed=speed, is_phonemes=True)
        loud = np.sqrt(np.mean(audio[np.abs(audio) > .02] ** 2)); audio = np.tanh(audio * (.16 / loud) * 1.05)
        seconds = len(audio) / rate
        if asr:
            stream = asr.create_stream(); stream.accept_waveform(rate, audio); asr.decode_stream(stream)
            score = difflib.SequenceMatcher(None, plain(re.sub(r'\{[^}]*\}', '', text)), plain(stream.result.text)).ratio()
            if score < .8: poor.append((round(score, 2), name, shown, stream.result.text.strip()))
        wav = Path('/tmp') / f'{name}.wav'; sf.write(wav, audio, rate)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(wav), '-ac', '1', '-ar', '24000', '-b:a', '40k', str(mp3)], check=True); wav.unlink()
    lines.append({'id': name, 'who': who, 'mood': mood, 'text': shown, 'seconds': round(seconds, 2)})
(root / 'apps/web/src/voice-lines.json').write_text(json.dumps(lines, ensure_ascii=False, indent=0) + '\n', encoding='utf8')
print(len(lines), 'clips', sum(f.stat().st_size for f in out.glob('*.mp3')) // 1024, 'KB', round(sum(l['seconds'] for l in lines)), 's')
for p in sorted(poor): print(*p, sep=' | ')
