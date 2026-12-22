"""Draws the opening wordmark: one stream of white liquid that fills S, S and N in turn.

The final letters are true Instrument Sans outlines (OFL). Inside them the ink advances by geodesic distance,
so it follows each stroke the way liquid follows a channel. A wave runs underneath in the same liquid. The leading edge is rounded and slightly swollen,
necks join neighbouring letters and then pinch off. Everything is one signed distance field, so edges stay sharp.

Writes apps/web/public/splash/word.webp and word-still.webp, white with transparency.
Needs: fonttools brotli scikit-fmm cairocffi scipy numpy Pillow
"""
from pathlib import Path
import math, sys
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from PIL import Image
import cairocffi as cairo, skfmm
from scipy.ndimage import distance_transform_edt, gaussian_filter, label

root = Path(__file__).resolve().parents[2]; brand = root / 'apps/web/public/splash'; brand.mkdir(exist_ok=True)
W, H, FPS, SIZE = 900, 460, 40, int(sys.argv[1]) if len(sys.argv) > 1 else 760
font = instantiateVariableFont(TTFont(root / 'node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-standard-normal.woff2'), {'wght': 700, 'wdth': 100})
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
cap = font['OS/2'].sCapHeight; scale = 268 / cap; tracking = -10

def flatten(name, x0, y0):
    pen = DecomposingRecordingPen(glyphs); glyphs[name].draw(pen); lines, line = [], []
    at = lambda p: (x0 + p[0] * scale, y0 - p[1] * scale)
    for op, args in pen.value:
        if op == 'moveTo': line = [at(args[0])]
        elif op == 'lineTo': line.append(at(args[0]))
        elif op == 'qCurveTo':
            pts = list(args); p0 = None
            on = [pts[-1]]; offs = pts[:-1]; last = line[-1]
            for i, c in enumerate(offs):
                end = on[0] if i == len(offs) - 1 else ((c[0] + offs[i + 1][0]) / 2, (c[1] + offs[i + 1][1]) / 2)
                a, b, e = last, at(c), at(end)
                line += [((1 - t) ** 2 * a[0] + 2 * t * (1 - t) * b[0] + t * t * e[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * b[1] + t * t * e[1]) for t in np.linspace(0, 1, 14)[1:]]; last = e
        elif op == 'curveTo':
            a, b, c, e = line[-1], at(args[0]), at(args[1]), at(args[2])
            line += [((1 - t) ** 3 * a[0] + 3 * t * (1 - t) ** 2 * b[0] + 3 * t * t * (1 - t) * c[0] + t ** 3 * e[0], (1 - t) ** 3 * a[1] + 3 * t * (1 - t) ** 2 * b[1] + 3 * t * t * (1 - t) * c[1] + t ** 3 * e[1]) for t in np.linspace(0, 1, 18)[1:]]
        elif op in ('closePath', 'endPath') and line: lines.append(line); line = []
    return lines

names = [cmap[ord(c)] for c in 'SSN']; advance = [glyphs[n].width + tracking for n in names]
start = (W - (sum(advance) - tracking) * scale) / 2; base = 306; xs = [start + sum(advance[:i]) * scale for i in range(3)]
K = 4
def signed(lines):
    surface = cairo.ImageSurface(cairo.FORMAT_A8, W * K, H * K); c = cairo.Context(surface); c.scale(K, K)
    for l in lines:
        for p in l: c.line_to(*p)
        c.close_path()
    c.fill(); surface.flush()
    m = np.frombuffer(bytes(surface.get_data()), np.uint8).reshape(H * K, surface.get_stride())[:, :W * K] > 127; s = distance_transform_edt(~m) - distance_transform_edt(m)
    return (s.reshape(H, K, W, K).mean((1, 3)) / K).astype(np.float32)
sdf = [signed(flatten(n, x, base)) for n, x in zip(names, xs)]
stroke = -min(s.min() for s in sdf)            # half the width of a stroke
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

# Necks sit where two letters come closest in their upper half.
necks = []
for a, b in ((0, 1), (1, 2)):
    best = None
    for y in range(int(base - 268 * .86), int(base - 268 * .6)):
        right = np.flatnonzero(sdf[a][y] < 0).max(); left = np.flatnonzero(sdf[b][y] < 0).min()
        if best is None or left - right < best[0]: best = (left - right, y, right, left)
    _, y, right, left = best; necks.append((right - stroke * .35, left + stroke * .35, float(y)))

inside = np.minimum.reduce(sdf) < 0; channel = inside.copy()
for x0, x1, y in necks: channel |= (np.abs(yy - y) < stroke * .45) & (xx > x0 - 2) & (xx < x1 + 2)
first = sdf[0] < -stroke * .55; foot = np.argwhere(first & (yy > base - 268 * .34)); seed = foot[foot[:, 1].argmin()]
# Fast marching gives true round wavefronts; a plain grid search would leave the ink with corners.
spot = np.hypot(yy - seed[0], xx - seed[1]) - 6
travel = skfmm.travel_time(np.ma.MaskedArray(spot, ~channel), np.ones((H, W)), order=2); travel = np.where(np.ma.getmaskarray(travel), np.inf, np.ma.filled(travel, np.inf))
near = distance_transform_edt(~np.isfinite(travel), return_distances=False, return_indices=True)
travel = travel[tuple(near)].astype(np.float32); travel = gaussian_filter(travel, 3)
longest = float(travel[inside].max())

# The wave: three crests that taper to a point at each end, like one brush of the same liquid.
left, right = xs[0] + 6, xs[2] + advance[2] * scale - 26; run = (xx - left) / (right - left)
crest = base + 58 + 13 * np.sin(run * math.pi * 6.0 + .5) * (1 - .25 * run); slope = 13 * math.pi * 6 / (right - left) * np.cos(run * math.pi * 6 + .5)
half = 7.5 * np.clip(np.sin(np.clip(run, 0, 1) * math.pi), 0, 1) ** .55
wave = np.abs(yy - crest) / np.sqrt(1 + slope ** 2) - half; wave = np.maximum(wave, np.maximum(left - xx, xx - right))
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def meet(a, b, r): u, v = a + r, b + r; return np.minimum(np.maximum(u, v), 0) + np.hypot(np.maximum(u, 0), np.maximum(v, 0)) - r
smooth = lambda t: t * t * (3 - 2 * t); unit = lambda t: min(1., max(0., t))

FLOW, SETTLE = 1.72, .42
def frame(t):
    k = unit(t / FLOW); k = .16 * k + .84 * (smooth(k) * .55 + k * .45); reach = k * (longest + stroke * 7) - stroke * .2
    age = reach - travel
    # The head is swollen; just behind it the film runs thin, then fills out to the true outline.
    calm = 1 - smooth(unit((t - FLOW) / SETTLE)); swell = stroke * calm * (.42 * np.exp(-np.maximum(age, 0) / (stroke * 1.5)) - .17 * np.exp(-((age - stroke * 4.2) / (stroke * 2.4)) ** 2))
    field = None
    for s in sdf:
        body = meet(s - swell * np.clip(1 - s / (stroke * .5), 0, 1.35), travel - reach, stroke * .92)
        field = body if field is None else np.minimum(field, body)
    for x0, x1, y in necks:
        arrive = float(travel[int(y), int((x0 + x1) / 2)]); since = (reach - arrive) / stroke
        if since < -1.2: continue
        along = np.clip((xx - x0) / (x1 - x0), 0, 1); width = stroke * (.62 * smooth(unit((since + 1.2) / 2.4)) - 1.02 * smooth(unit((since - 3.4) / 6.5)))
        waist = 4 * along * (1 - along); radius = width - stroke * .30 * waist * smooth(unit((since - 2) / 6))
        neck = np.hypot(xx - (x0 + along * (x1 - x0)), yy - y) - radius
        neck = meet(neck, travel - reach, stroke * .5); grip = stroke * .85 * smooth(unit((width / stroke + .42) / .6))
        if grip > .5: field = smin(field, neck, grip)
    # Surface tension: corners in the moving liquid are rounded off, and nothing smaller than a drop survives.
    if calm > 0: field = gaussian_filter(field, 5) * calm + field * (1 - calm)
    along = left + (right - left) * smooth(unit((t - .62) / 1.15)); head = xx - along
    field = np.minimum(field, meet(wave - 5 * calm * np.exp(-np.maximum(-head, 0) / 34) * (head < 20), head, np.maximum(half * .98, .5)))
    islands, n = label(field < 0)
    if n > 1:
        size = np.bincount(islands.ravel()); field = np.where((size[islands] < 160) & (islands > 0), 1, field)
    return field

def shade(field):
    a = np.clip(.5 - field, 0, 1); out = np.full((H, W, 4), 255, np.uint8); out[..., 3] = a * 255 + .5; return out

count = int((FLOW + SETTLE + .02) * FPS); frames = [Image.fromarray(shade(frame(i / FPS))) for i in range(count)]
still = Image.fromarray(shade(np.minimum(np.minimum.reduce(sdf), wave))); frames.append(still)
# Eight steps of edge softness are indistinguishable in motion and halve the download.
def pack(im):
    im = im.resize((SIZE, round(H * SIZE / W)), Image.LANCZOS); a = np.array(im); a[..., 3] = np.round(a[..., 3] / 255 * 7) / 7 * 255; a[..., :3] = 255; return Image.fromarray(a)
small = [pack(f) for f in frames]
small[0].save(brand / 'word.webp', save_all=True, append_images=small[1:], duration=[1000 // FPS] * count + [1000], loop=1, lossless=True, quality=100, method=6, minimize_size=True)
still.save(brand / 'word-still.webp', quality=1, alpha_quality=90, method=6)
print(count, 'frames', (brand / 'word.webp').stat().st_size // 1024, 'KB')
