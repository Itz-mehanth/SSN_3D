"""Generates every world texture from scratch (no photographs, no third-party art).

    pip install cairocffi numpy opencv-python-headless
    python scripts/art/make-textures.py apps/web/public/world-art
"""
import math, sys, pathlib
import numpy as np, cv2, cairocffi as cairo

out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(603110)
CELL = 512

def surface(w, h):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    c = cairo.Context(s); c.set_antialias(cairo.ANTIALIAS_BEST); return s, c

def to_rgba(s):
    a = np.frombuffer(s.get_data(), np.uint8).reshape(s.get_height(), s.get_stride() // 4, 4)[:, :s.get_width()].astype(np.float32)
    al = a[..., 3:4]; rgb = np.where(al > 0, a[..., :3] * 255 / np.maximum(al, 1), 0)
    return np.dstack([rgb[..., ::-1], al]).clip(0, 255)

def hexc(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
def mix(a, b, t): return tuple(x + (y - x) * t for x, y in zip(a, b))

def leaf(c, x, y, ang, L, W, col, vein=True, tip=.5):
    c.save(); c.translate(x, y); c.rotate(ang)
    g = cairo.LinearGradient(0, -W, 0, W)
    g.add_color_stop_rgb(0, *mix(col, (1, 1, .75), .20)); g.add_color_stop_rgb(.48, *col)
    g.add_color_stop_rgb(.52, *mix(col, (0, .05, 0), .25)); g.add_color_stop_rgb(1, *mix(col, (0, .05, 0), .12))
    c.move_to(0, 0); c.curve_to(L * .25, -W, L * tip, -W, L, 0); c.curve_to(L * tip, W, L * .25, W, 0, 0)
    c.set_source(g); c.fill()
    if vein:
        c.move_to(0, 0); c.line_to(L * .94, 0); c.set_line_width(max(.7, W * .07)); c.set_source_rgba(*mix(col, (1, 1, .7), .4), .6); c.stroke()
    c.restore()

def cluster(pal, n=230, L=(38, 66), aspect=.36, compound=False, flowers=None, nf=0, fr=9, radius=.46):
    """A branch-tip bouquet seen from outside: dark interior leaves first, bright ones on top."""
    s, c = surface(CELL, CELL); m = CELL / 2; R = CELL * radius
    twigs = [(rng.uniform(0, 2 * math.pi), rng.uniform(.5, .95)) for _ in range(24)]
    for a, r in twigs:
        c.move_to(m, m); c.curve_to(m + math.cos(a + .3) * R * r * .4, m + math.sin(a + .3) * R * r * .4, m + math.cos(a) * R * r * .7, m + math.sin(a) * R * r * .7, m + math.cos(a) * R * r, m + math.sin(a) * R * r)
        c.set_line_width(4); c.set_source_rgb(.22, .17, .11); c.stroke()
    for i in range(n):
        t = i / n; a0, r0 = twigs[rng.integers(len(twigs))]
        rr = R * r0 * math.sqrt(rng.uniform(.03, 1)); aa = a0 + rng.normal(0, .26)
        x, y = m + math.cos(aa) * rr, m + math.sin(aa) * rr
        ang = aa + rng.normal(0, .75); k = rng.uniform(*L)
        x -= math.cos(ang) * k * .5; y -= math.sin(ang) * k * .5
        ex, ey = x + math.cos(ang) * k, y + math.sin(ang) * k
        if math.hypot(ex - m, ey - m) > CELL * .485: continue
        col = mix(hexc(pal[0]), hexc(pal[1]), min(1, t * 1.15)) if t < .7 else mix(hexc(pal[1]), hexc(pal[2]), (t - .7) / .3 * rng.uniform(.3, 1))
        col = tuple(min(1, max(0, v * rng.uniform(.9, 1.1))) for v in col)
        if compound:
            c.move_to(x, y); c.line_to(ex, ey); c.set_line_width(1.6); c.set_source_rgb(*mix(col, (.2, .15, .05), .4)); c.stroke()
            for j in range(9):
                f = (j + 1) / 10; px, py = x + (ex - x) * f, y + (ey - y) * f; q = k * .27 * math.sin(math.pi * (f * .8 + .15))
                for sd in (-1, 1): leaf(c, px, py, ang + sd * 1.15, q, q * .26, col, vein=False)
        else: leaf(c, x, y, ang, k, k * aspect * .5, col)
    for i in range(nf):
        a, r = rng.uniform(0, 2 * math.pi), R * .93 * math.sqrt(rng.uniform(0, 1)); x, y = m + math.cos(a) * r, m + math.sin(a) * r
        col = hexc(flowers[rng.integers(len(flowers))]); k = rng.uniform(fr * .7, fr * 1.3); b = rng.uniform(0, 6)
        for p in range(4): leaf(c, x, y, b + p * math.pi / 2, k, k * .42, mix(col, (1, 1, 1), rng.uniform(0, .18)), vein=False)
        c.arc(x, y, k * .16, 0, 7); c.set_source_rgb(1, .93, .6); c.fill()
    return to_rgba(s)

def frond():
    """One feather-palm frond, base at left, 1024x512."""
    s, c = surface(CELL * 2, CELL); m = CELL / 2
    for layer in range(2):
        for i in range(84):
            f = (i + .5) / 84; x = 60 + f * 900; y = m + math.sin(f * math.pi) * -14
            L = 232 * (math.sin(math.pi * min(1, f * .86 + .15)) ** .7) * rng.uniform(.9, 1.05)
            for sd in (-1, 1):
                ang = sd * (1.22 - f * .62) + rng.normal(0, .035); col = mix(hexc('#38501f'), hexc('#8a9c48'), .22 + .45 * layer + rng.uniform(0, .3))
                leaf(c, x + layer * 4, y, ang, L, 5.6, col, vein=False, tip=.3)
    c.move_to(10, m); c.curve_to(300, m - 12, 700, m - 16, 985, m); c.set_line_width(7); c.set_source_rgb(.55, .53, .29); c.stroke()
    return to_rgba(s)

def fan():
    s, c = surface(CELL, CELL); m = CELL / 2
    c.move_to(m, CELL); c.line_to(m, m + 40); c.set_line_width(9); c.set_source_rgb(.45, .47, .22); c.stroke()
    for layer in range(2):
        for i in range(34):
            a = -math.pi / 2 + (i / 33 - .5) * 4.7; col = mix(hexc('#41601f'), hexc('#8fa850'), .2 + layer * .35 + rng.uniform(0, .35))
            leaf(c, m, m + 40, a + rng.normal(0, .02), rng.uniform(205, 236) * (1 - .14 * abs(math.cos(a)) ** 3), 12, col, vein=True, tip=.45)
    return to_rgba(s)

def tuft():
    s, c = surface(CELL, CELL)
    for i in range(120):
        t = i / 120; x = CELL * (.5 + rng.normal(0, .17)); h = CELL * rng.uniform(.45, .96); lean = (x / CELL - .5) * 260 + rng.normal(0, 46)
        if not 14 < x + lean < CELL - 14: continue
        w = rng.uniform(5, 10); g = cairo.LinearGradient(0, CELL, 0, CELL - h)
        col = mix(hexc('#4c6b27'), hexc('#9db554'), t * .8 + rng.uniform(0, .2)); g.add_color_stop_rgb(0, *mix(col, (.08, .13, .03), .62)); g.add_color_stop_rgb(1, *mix(col, (1, 1, .6), .18))
        c.move_to(x - w / 2, CELL); c.curve_to(x - w / 2, CELL - h * .5, x + lean * .4, CELL - h * .8, x + lean, CELL - h); c.curve_to(x + lean * .4 + w, CELL - h * .75, x + w / 2, CELL - h * .45, x + w / 2, CELL); c.set_source(g); c.fill()
    return to_rgba(s)

def tile_noise(n, freq, oct=5, gain=.55, sx=1, sy=1):
    acc = np.zeros((n, n), np.float32); amp = 1; tot = 0
    for o in range(oct):
        fx, fy = max(1, int(freq * sx * 2 ** o)), max(1, int(freq * sy * 2 ** o))
        if max(fx, fy) > n: break
        g = rng.random((fy, fx), np.float32); g = np.pad(g, ((3, 3), (3, 3)), mode='wrap')
        X = (np.arange(n) + .5) * fx / n - .5 + 3; Y = (np.arange(n) + .5) * fy / n - .5 + 3
        mx, my = np.meshgrid(X.astype(np.float32), Y.astype(np.float32))
        acc += amp * cv2.remap(g, mx, my, cv2.INTER_CUBIC); tot += amp; amp *= gain
    a = acc / tot; return (a - a.min()) / (a.max() - a.min())

def ramp(t, cols):
    cs = np.array([hexc(c) for c in cols], np.float32); p = np.clip(t, 0, 1) * (len(cs) - 1); i = np.clip(p.astype(int), 0, len(cs) - 2); f = (p - i)[..., None]
    return cs[i] * (1 - f) + cs[i + 1] * f

def bark(palm=False):
    n = CELL
    if palm:
        y = np.arange(n)[:, None] / n; t = tile_noise(n, 8, 4); ring = np.abs(((y * 14 + t * .25) % 1) - .5) * 2
        v = .25 + .5 * ring + .25 * tile_noise(n, 24, 3, sy=.3); rgb = ramp(v, ['#4d4236', '#8d7d68', '#b3a48c'])
    else:
        v = .6 * tile_noise(n, 14, 4, sy=.18) + .4 * tile_noise(n, 30, 3); v = np.clip((v - .3) * 2, 0, 1); rgb = ramp(v, ['#33291f', '#6a5846', '#9a8973'])
    return np.dstack([rgb * 255, np.full((n, n), 255, np.float32)])

# --- foliage atlas, 4 x 4 cells of 512 px -------------------------------------------------
A = np.zeros((2048, 2048, 4), np.float32)
def put(col, row, im): h, w = im.shape[:2]; A[row * CELL:row * CELL + h, col * CELL:col * CELL + w] = im
put(0, 0, cluster(['#1f3514', '#456b26', '#8aa844'], 420))                                                   # broad leaf
put(1, 0, cluster(['#1c3116', '#3a5f2a', '#6d9142'], 560, L=(28, 48), aspect=.42))                           # small dark leaf
put(2, 0, cluster(['#223914', '#4d7329', '#93ad4c'], 165, L=(88, 140), compound=True))                       # feathery
put(3, 0, cluster(['#223914', '#4d7329', '#8fa84c'], 100, L=(84, 130), compound=True, flowers=['#e0401c', '#f0622a', '#c92c14'], nf=110, fr=10))
put(0, 1, cluster(['#223914', '#4d7329', '#93ad4c'], 105, L=(84, 130), compound=True, flowers=['#f0bd24', '#e5a51a', '#f6d048'], nf=85, fr=9))
put(1, 1, cluster(['#1f3a18', '#4a7030', '#7e9c48'], 95, L=(30, 50), aspect=.5, flowers=['#c0208c', '#d93aa2', '#a61a80', '#e65bb4'], nf=420, fr=19))
put(2, 1, cluster(['#24401a', '#4f7c2c', '#9bbd4e'], 1100, L=(20, 34), aspect=.55, radius=.485))              # clipped hedge
put(3, 1, cluster(['#4a4a14', '#92942a', '#d6cf56'], 480, L=(28, 50), aspect=.38))                           # yellow croton
put(0, 2, frond()); put(2, 2, fan()); put(3, 2, tuft()); put(0, 3, bark()); put(1, 3, bark(True))
put(2, 3, cluster(['#23401a', '#4c7a2e', '#90b34c'], 260, L=(22, 38), aspect=.45, flowers=['#d8302a', '#f2ece0', '#f0b429', '#dc4f8a'], nf=95, fr=15))  # flower bed
put(3, 3, cluster(['#2d3a18', '#66742f', '#a3a35a'], 200, L=(30, 60), aspect=.22))                           # dry scrub
# Bleed colour under transparent texels so mip levels never pull in black halos.
rgb, al = A[..., :3].copy(), A[..., 3] / 255
for cy in range(4):
    for cx in range(4):
        r = slice(cy * CELL, cy * CELL + CELL), slice(cx * CELL, cx * CELL + CELL); a = al[r]; p = rgb[r] * a[..., None]; mean = p.sum((0, 1)) / max(a.sum(), 1); f = np.where(a[..., None] > .02, rgb[r], 0); w = (a > .02).astype(np.float32); filled = f.copy()
        for k in (5, 15, 45):
            bl = cv2.GaussianBlur(f, (0, 0), k); bw = cv2.GaussianBlur(w, (0, 0), k)[..., None]; est = np.where(bw > .02, bl / np.maximum(bw, 1e-3), mean); filled = np.where((w[..., None] > 0) | (filled.sum(-1, keepdims=True) > 0), filled, np.where(bw > .02, est, 0))
        rgb[r] = np.where(filled.sum(-1, keepdims=True) > 0, filled, mean)
# Lossy colour + separate lossless alpha would need two files; WebP carries both.
im = np.dstack([rgb[..., ::-1], A[..., 3]]).clip(0, 255).astype(np.uint8)
from PIL import Image
pil = Image.fromarray(im[..., [2, 1, 0, 3]], 'RGBA')
pil.save(out / 'foliage.webp', quality=82, method=6, exact=True); pil.resize((1024, 1024), Image.LANCZOS).save(out / 'foliage-1k.webp', quality=80, method=6, exact=True)

# --- tiling ground detail (1024 px): colour is normalised around mid grey, tint lives in the shader
def save(name, a, q=80): Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(out / name, quality=q, method=6)
def norm(h, s):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * s; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * s; z = np.ones_like(h); l = np.sqrt(dx * dx + dy * dy + 1); return np.dstack([(-dx / l) * .5 + .5, (dy / l) * .5 + .5, (z / l) * .5 + .5])
n = 1024
grass = .45 * tile_noise(n, 90, 4) + .35 * tile_noise(n, 40, 4, sy=2.2) + .2 * tile_noise(n, 9, 4); grass = np.clip((grass - .5) * 2.1 + .5, 0, 1)
soil = .5 * tile_noise(n, 12, 6, .6) + .5 * tile_noise(n, 120, 3); peb = tile_noise(n, 70, 2); soil = np.clip((soil - .5) * 1.7 + .5 + (peb > .74) * .22, 0, 1)
litter = np.zeros((n, n), np.float32)
s, c = surface(n, n); c.set_source_rgb(.36, .36, .36); c.paint()
for i in range(5200):
    x, y, a, L = rng.uniform(0, n), rng.uniform(0, n), rng.uniform(0, 6.3), rng.uniform(9, 24); g = rng.uniform(.22, .85)
    for ox in (-n, 0, n):
        for oy in (-n, 0, n):
            if -30 < x + ox < n + 30 and -30 < y + oy < n + 30: leaf(c, x + ox, y + oy, a, L, L * .3, (g, g, g), vein=False)
litter = to_rgba(s)[..., 0] / 255
agg = .6 * tile_noise(n, 200, 2) + .4 * tile_noise(n, 6, 6); asphalt = np.clip((agg - .5) * 1.5 + .5, 0, 1)
save('ground-detail.webp', np.dstack([grass, soil, litter]), 84); save('asphalt.webp', np.dstack([asphalt, tile_noise(n, 5, 5), tile_noise(n, 3, 7, .62)]), 80)
# granite slab paving: 4 x 4 slabs, staggered
pv = np.ones((n, n), np.float32); idx = np.zeros((n, n), np.float32); yy, xx = np.mgrid[0:n, 0:n]; row = yy // 128
xs = (xx + (row % 2) * 128) % n; col = xs // 256; e = np.minimum.reduce([yy % 128, 127 - yy % 128, xs % 256, 255 - xs % 256]); tone = rng.random((8, 4))[row, col]
pave = np.clip(.52 + (tone - .5) * .22 + (tile_noise(n, 60, 4) - .5) * .28 + (tile_noise(n, 5, 4) - .5) * .2, 0, 1) * np.where(e < 4, .5, 1); save('paving.webp', np.dstack([pave, np.clip(e / 5., 0, 1), tile_noise(n, 9, 5)]), 82)
wave = .6 * tile_noise(n // 2, 9, 5, .5) + .4 * tile_noise(n // 2, 22, 4, .5, sy=.7); save('water-n.webp', norm(wave, 14), 88)
print({p.name: p.stat().st_size // 1024 for p in out.iterdir()})
