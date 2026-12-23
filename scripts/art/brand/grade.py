"""Puts the sky behind the render, adds distance haze and grades it. grade.py in.exr out.png [horizon tan turn exposure]"""
import os, subprocess, sys
import numpy as np, OpenEXR
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../splash'))
from tone import agx
WORK = os.environ['BRAND_WORK'] + '/'
src, out = sys.argv[1:3]; hor, tan, turn, ev = [float(v) for v in (sys.argv[3:] + ['.36', '.58', '.75', '.62'][len(sys.argv) - 3:])]
far = None
with OpenEXR.File(src) as f:
    for part in f.parts:
        for k, c in part.channels.items():
            if 'Combined' in k: a = c.pixels.astype(np.float32)
            if 'Mist' in k: far = c.pixels.astype(np.float32)
h, w = a.shape[:2]; name = f'{WORK}sky-{w}-{h}-{hor}-{tan}-{turn}.bin'
if not os.path.exists(name): subprocess.run([WORK + 'sky', name, str(w), str(h), 'flat', str(tan), str(hor * h), '-1.9', '0.62', '3', '.50', '.47', '.33', str(turn)], check=True)
sky = np.fromfile(name, np.float32).reshape(h, w, 3)
rgb, al = a[..., :3], a[..., 3:]
if far is not None:
    far = far if far.ndim == 2 else far[..., 0]
    d = np.clip(far, 0, 1)[..., None] * 3000 + 60; haze = 1 - np.exp(-np.maximum(0, d - 220) / 1600); air = np.array([.62, .82, .95], np.float32) * .96
    rgb = rgb * (1 - haze) + air * haze * al
x = agx(rgb + sky * (1 - al), ev); l = (x * [.2126, .7152, .0722]).sum(-1, keepdims=True); x = np.clip((l + (x - l) * 1.12 - .5) * 1.05 + .5, 0, 1)
Image.fromarray((x * 255 + .5).astype(np.uint8)).save(out); print(out, x.shape)
