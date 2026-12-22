"""Draws the opening wordmark: one stream of ink that fills S, S and N in turn.

The final letters are true Instrument Sans outlines (OFL). Inside them the ink advances by geodesic distance,
so it follows each stroke the way liquid follows a channel. The leading edge is rounded and slightly swollen,
necks join neighbouring letters and then pinch off. Everything is one signed distance field, so edges stay sharp.

Writes apps/web/public/brand/splash.webp, splash-still.webp and the outline used by the exit in src/splash.ts.
Needs: fonttools brotli scikit-fmm cairocffi scipy numpy Pillow
"""
from pathlib import Path
import math, sys
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from PIL import Image
import cairocffi as cairo, skfmm
from scipy.ndimage import distance_transform_edt, gaussian_filter

root = Path(__file__).resolve().parents[2]; brand = root / 'apps/web/public/brand'
W, H, FPS = 960, 400, 50
INK = np.array([15, 22, 36], np.float32)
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
start = (W - (sum(advance) - tracking) * scale) / 2; base = H / 2 + 134; xs = [start + sum(advance[:i]) * scale for i in range(3)]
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
    return field

def shade(field):
    a = np.clip(.5 - field, 0, 1)[..., None]; return (255 * (1 - a) + INK * a + .5).astype(np.uint8)

count = int((FLOW + SETTLE + .02) * FPS); frames = [Image.fromarray(shade(frame(i / FPS))) for i in range(count)]
still = Image.fromarray(shade(np.minimum.reduce(sdf))); frames.append(still)
frames[0].save(brand / 'splash.webp', save_all=True, append_images=frames[1:], duration=[1000 // FPS] * count + [1000], loop=1, quality=int(sys.argv[1]) if len(sys.argv) > 1 else 82, method=6, minimize_size=True)
still.save(brand / 'splash-still.webp', quality=90, method=6)

pen = SVGPathPen(glyphs, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
for n, x in zip(names, xs): glyphs[n].draw(TransformPen(pen, (scale, 0, 0, -scale, x, base)))
# The exit moves through the widest part of a stroke, so find it in the middle letter.
hole = np.unravel_index(np.argmin(sdf[1]), sdf[1].shape)
(root / 'apps/web/src/wordmark.ts').write_text(f"/** Written by scripts/art/make-splash.py: the same outline the ink settles into. */\nexport const wordmark = {{ width: {W}, height: {H}, seconds: {count / FPS}, through: [{hole[1]}, {hole[0]}] as const, path: '{pen.getCommands()}' }}\n")
print(count, 'frames', (brand / 'splash.webp').stat().st_size // 1024, 'KB', 'half stroke', round(float(stroke), 1), 'necks', necks)
