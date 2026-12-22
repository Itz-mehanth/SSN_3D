"""Draws the SSN student outfits onto Kenney's CC0 character layout.

Faces, hair and shoes start from Kenney's originals (apps/web/public/characters/kenney/skins) and are
recoloured; every garment is drawn here. Alpha marks cloth that takes the player's chosen colour:
opaque pixels keep their colour, half-transparent pixels are multiplied by it.

Texture layout, in pixels: head 0-640 x 0-480 (face centre x=320); back of torso 192-448 x 500-740, upside
down; front of torso 192-448 x 750-1024; arms run outward from the torso to x=0 and x=640; legs 640-1024 x 768-1024.
"""
from pathlib import Path
import cairocffi as cairo, cv2, numpy as np

root = Path(__file__).resolve().parents[2]
src = root / 'apps/web/public/characters/kenney/skins'
out = root / 'apps/web/public/characters/students'
out.mkdir(exist_ok=True)
S = 1024
def rgb(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))

def person(name, tone, hair, shoe=None):
    """Kenney head, hands and shoes with a new complexion and hair colour."""
    im = cv2.cvtColor(cv2.imread(str(src / f'{name}.png'), cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)
    hsv = cv2.cvtColor(im, cv2.COLOR_RGB2HSV).astype(int); h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    if 'feminine' in name: im[:480, 320:640] = im[:480, 319::-1]; hsv = cv2.cvtColor(im, cv2.COLOR_RGB2HSV).astype(int); h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    f = im.astype(np.float32) / 255
    skin = (h > 3) & (h < 14) & (s > 85) & (s < 175) & (v > 195)
    f[skin] *= np.array(rgb(tone)) / np.array([0.965, 0.565, 0.44])
    head = np.zeros((S, S), bool); head[:480, :640] = True
    dark = head & (v < 130) & (s > 60); f[dark] = f[dark] / max(0.05, f[60, 320].max()) * np.array(rgb(hair)) if f[60, 320].max() < 0.6 else np.array(rgb(hair))
    streak = head & (h > 70) & (h < 95) & (s > 80); f[streak] = np.array(rgb(hair)) * 1.9
    if shoe is not None:
        zone = np.zeros((S, S), bool); zone[0:525, 640:828] = True
        whole = zone & ~skin & ((v > 60) | (np.mgrid[0:S, 0:S][0] > 130)); f[whole] = np.array(rgb(shoe)) * (0.55 + 0.45 * v[whole, None] / 255)
        f[130:525, 828:1024] = np.array(rgb(tone)); f[525:763, 640:1024] = np.array(rgb(tone))  # painted gloves become hands
        f[540:960, 0:192] = np.array(rgb(tone)); f[540:960, 448:640] = np.array(rgb(tone))      # and sleeves become forearms
    return np.clip(f, 0, 1)

class Cloth:
    def __init__(self, base):
        self.base = base
        self.colour = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); self.c = cairo.Context(self.colour)
        self.mask = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S); self.m = cairo.Context(self.mask)
    def paint(self, draw, colour, tint=False, width=None, alpha=1):
        for ctx, value in ((self.c, (*rgb(colour), alpha)), (self.m, ((1, 1, 1) if tint else (0, 0, 0)) + (alpha,))):
            ctx.save(); ctx.new_path(); draw(ctx); ctx.set_source_rgba(*value)
            if width: ctx.set_line_width(width); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.stroke()
            else: ctx.fill()
            ctx.restore()
    def rect(self, x, y, w, h, colour, tint=False, alpha=1): self.paint(lambda c: c.rectangle(x, y, w, h), colour, tint, alpha=alpha)
    def poly(self, pts, colour, tint=False, alpha=1): self.paint(lambda c: ([c.line_to(*p) for p in pts], c.close_path()), colour, tint, alpha=alpha)
    def line(self, pts, colour, width, tint=False, alpha=1): self.paint(lambda c: [c.line_to(*p) for p in pts], colour, tint, width, alpha)
    def dot(self, x, y, r, colour, tint=False): self.paint(lambda c: c.arc(x, y, r, 0, 7), colour, tint)
    def text(self, t, x, y, size, colour, turn=0):
        self.c.save(); self.c.translate(x, y); self.c.rotate(turn); self.c.select_font_face('DejaVu Sans', 0, 1); self.c.set_font_size(size)
        e = self.c.text_extents(t); self.c.move_to(-e[2] / 2 - e[0], size * 0.36); self.c.set_source_rgb(*rgb(colour)); self.c.show_text(t); self.c.restore()
        self.m.save(); self.m.translate(x, y); self.m.rotate(turn); self.m.select_font_face('DejaVu Sans', 0, 1); self.m.set_font_size(size); self.m.move_to(-e[2] / 2 - e[0], size * 0.36); self.m.set_source_rgb(0, 0, 0); self.m.show_text(t); self.m.restore()
    def top(self, sleeve, colour='#f4f4f4', tint=True):
        """Shirt body with sleeves ending `sleeve` pixels from the wrist."""
        self.rect(192, 480, 256, 544, colour, tint)
        self.rect(sleeve, 560, 200, 380, colour, tint); self.rect(440, 560, 200 - sleeve, 380, colour, tint)
        for x in (196, 444): self.line([(x, 520), (x, 1020)], '#000000', 7, tint, 0.12)
        self.line([(192, 508), (448, 508)], '#000000', 9, tint, 0.16); self.line([(192, 1014), (448, 1014)], '#000000', 9, tint, 0.16)
        for x in (sleeve + 5, 635 - sleeve): self.line([(x, 560), (x, 940)], '#000000', 8, tint, 0.16)
    def legs(self, colour, stitch='#000000', crease=False):
        self.rect(616, 762, 408, 262, colour)
        for x in (832, 1018, 616): self.line([(x, 780), (x, 1024)], stitch, 4, alpha=0.3)
        self.line([(606, 776), (1024, 776)], stitch, 5, alpha=0.35)
        self.line([(640, 1016), (1024, 1016)], stitch, 6, alpha=0.3)
        if crease:
            for x in (690, 780, 880, 975): self.line([(x, 800), (x, 1010)], '#ffffff', 3, alpha=0.12)
    def straps(self, colour='#1c2129'):
        for x in (252, 388): self.line([(x, 744), (x, 930)], colour, 17); self.line([(x, 744), (x, 690)], colour, 17)
    def neck(self, colour, r=30, tint=False): self.paint(lambda c: (c.save(), c.translate(320, 744), c.scale(1.5, 1), c.arc(0, 0, r, 0, 7), c.restore()), colour, tint)
    def lanyard(self, x=350, strap='#174a8c'):
        self.line([(268, 746), (x - 4, 872)], strap, 8); self.line([(372, 746), (x, 872)], strap, 8)
        self.rect(x - 21, 872, 40, 54, '#ffffff'); self.rect(x - 21, 872, 40, 12, strap); self.rect(x - 13, 889, 15, 18, '#c08a62'); self.rect(x - 13, 912, 26, 4, '#8a97a8')
    def eyes(self, y=220, lashes=False):
        for side in (-1, 1):
            x = 321 + side * 35; self.paint(lambda c: (c.save(), c.translate(x, y), c.scale(8.5, 10 if lashes else 9), c.arc(0, 0, 1, 0, 7), c.restore()), '#120e0d'); self.dot(x + 3, y - 3.5, 2.4, '#ffffff')
            if lashes: self.line([(x + side * 6, y - 7), (x + side * 13, y - 11)], '#120e0d', 3.5)
    def brows(self, hair, y=198, thin=False):
        for side in (-1, 1): self.paint(lambda c: (c.move_to(321 + side * 20, y + 2), c.curve_to(321 + side * 30, y - 7, 321 + side * 42, y - 6, 321 + side * 50, y + 2)), hair, False, 5 if thin else 8)
    def boy(self, tone, hair):
        self.dot(276, 197, 9, tone); self.rect(262, 190, 45, 18, tone); self.rect(332, 185, 46, 20, tone); self.rect(300, 256, 50, 36, tone)
        self.brows(hair); self.eyes(); self.paint(lambda c: (c.move_to(303, 263), c.curve_to(312, 273, 332, 273, 341, 263)), '#5c2f22', False, 5)
    def girl(self, tone, hair):
        self.rect(244, 168, 153, 100, tone); self.rect(286, 262, 68, 36, tone)
        self.paint(lambda c: (c.move_to(320, 160), c.curve_to(300, 168, 262, 186, 243, 236), c.line_to(222, 236), c.line_to(222, 140), c.line_to(420, 140), c.line_to(420, 236), c.line_to(399, 236), c.curve_to(380, 186, 340, 168, 320, 160), c.close_path()), hair)
        self.line([(320, 60), (320, 158)], tone, 3, alpha=0.55)
        self.brows(hair, 203, True); self.eyes(223, True); self.paint(lambda c: (c.move_to(313, 243), c.curve_to(317, 247, 325, 247, 329, 243)), '#5c2f22', False, 4, 0.6)
        self.paint(lambda c: (c.move_to(303, 261), c.curve_to(312, 275, 332, 275, 341, 261), c.curve_to(332, 266, 312, 266, 303, 261)), '#a8323c')
    def save(self, name):
        def read(s): return np.frombuffer(bytes(s.get_data()), np.uint8).reshape(S, S, 4)[..., [2, 1, 0, 3]].astype(np.float32) / 255
        c, m = read(self.colour), read(self.mask)
        pix = self.base * (1 - c[..., 3:]) + c[..., :3]
        # A gentle shade towards each hem and under the arms grounds the flat colours.
        shade = np.ones((S, S), np.float32); yy = np.mgrid[0:S, 0:S][0]
        shade[750:, 192:448] = 1 - 0.12 * ((yy[750:, 192:448] - 750) / 274); shade[500:740, 192:448] = 0.88 + 0.12 * ((yy[500:740, 192:448] - 500) / 240); shade[768:, 640:] = 1 - 0.16 * ((yy[768:, 640:] - 768) / 256)
        pix *= shade[..., None]
        rgba = np.dstack([pix[..., ::-1], 1 - 0.5 * m[..., :1]])
        cv2.imwrite(str(out / f'{name}.webp'), (np.clip(rgba, 0, 1) * 255 + 0.5).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 92])

# 1. College tee and jeans
k = Cloth(person('skater-masculine', '#a06a45', '#191413', '#d9dde2'))
k.boy('#a06a45', '#191413'); k.top(128); k.legs('#2f4c78', '#e0b070'); k.neck('#a06a45', 26); k.paint(lambda c: (c.save(), c.translate(320, 744), c.scale(1.5, 1), c.arc(0, 0, 29, 0, 7), c.restore()), '#ffffff', False, 7)
k.text('SSN', 320, 850, 50, '#ffffff'); k.straps()
k.save('skater-masculine')

# 2. Kurti, dupatta, leggings
k = Cloth(person('skater-feminine', '#b27b54', '#15100f', '#c9973f'))
k.girl('#b27b54', '#15100f'); k.top(66); k.legs('#ece6da', '#a89878'); k.neck('#b27b54', 28)
gold = '#e9c266'
for y in (1000, 520): k.rect(192, y - 12, 256, 22, gold)
for x in (72, 552): k.rect(x, 560, 16, 380, gold)
k.paint(lambda c: (c.save(), c.translate(320, 744), c.scale(1.5, 1.25), c.arc(0, 0, 31, 0, 7), c.restore()), gold, False, 7); k.line([(320, 784), (320, 856)], gold, 6)
for y in range(880, 985, 34):
    for i, x in enumerate(range(214, 440, 34)): k.dot(x + (17 if (y // 34) % 2 else 0), y, 4.5, gold)
for y in range(550, 725, 34):
    for x in range(214, 440, 34): k.dot(x + (17 if (y // 34) % 2 else 0), y, 4.5, gold)
k.poly([(236, 742), (296, 742), (448, 958), (448, 1024), (424, 1024)], '#c2325f'); k.poly([(236, 742), (296, 742), (448, 566), (448, 500), (420, 500)], '#c2325f')
k.line([(238, 748), (426, 1022)], gold, 6); k.line([(238, 738), (422, 502)], gold, 6)
k.dot(320, 196, 4.5, '#b01a34')
k.save('skater-feminine')

# 3. Formals: checked shirt, belt, ID card
k = Cloth(person('criminal-masculine', '#8a5838', '#141111', '#1d1a18'))
k.rect(262, 192, 52, 26, '#8a5838'); k.rect(333, 188, 48, 26, '#8a5838'); k.rect(354, 226, 24, 36, '#8a5838'); k.brows('#141111', 199); k.eyes()
k.top(12); k.legs('#3c424d', '#15181d', True)
for i in range(0, 640, 22):
    k.line([(i, 560), (i, 940)], '#000000', 2.5, True, 0.16) if i < 192 or i > 448 else k.line([(i, 500), (i, 1024)], '#000000', 2.5, True, 0.16)
for y in range(500, 1024, 22): k.line([(192, y), (448, y)], '#000000', 2.5, True, 0.16)
for y in range(560, 940, 22): k.line([(12, y), (192, y)], '#000000', 2.5, True, 0.16); k.line([(448, y), (628, y)], '#000000', 2.5, True, 0.16)
k.neck('#8a5838', 24); k.rect(312, 770, 16, 254, '#e2e2e2', True)
for y in range(796, 1000, 42): k.dot(320, y, 4, '#ffffff')
k.poly([(276, 744), (318, 784), (290, 812), (262, 760)], '#ffffff', True); k.poly([(364, 744), (322, 784), (350, 812), (378, 760)], '#ffffff', True)
k.rect(362, 838, 50, 52, '#dedede', True); k.rect(384, 822, 5, 32, '#174a8c')
k.rect(640, 762, 384, 20, '#1b1512'); k.rect(724, 760, 26, 24, '#b9bec4'); k.lanyard(338)
k.save('adventurer')

# 4. Hoodie and jeans
k = Cloth(person('skater-feminine', '#96613f', '#1c1210', '#eef0f2'))
k.girl('#96613f', '#1c1210'); k.top(16); k.legs('#1f2836', '#7f8fa6'); k.neck('#96613f', 24)
k.paint(lambda c: (c.save(), c.translate(320, 744), c.scale(1.55, 1.1), c.arc(0, 0, 33, 0, 7), c.restore()), '#cfcfcf', True, 16)
k.poly([(256, 736), (384, 736), (366, 664), (320, 640), (274, 664)], '#d6d6d6', True); k.line([(256, 736), (274, 664), (320, 640), (366, 664), (384, 736)], '#000000', 5, True, 0.2)
k.poly([(248, 916), (392, 916), (414, 1000), (226, 1000)], '#dcdcdc', True); k.line([(248, 916), (226, 1000)], '#000000', 5, True, 0.25); k.line([(392, 916), (414, 1000)], '#000000', 5, True, 0.25)
k.line([(300, 780), (297, 846)], '#ffffff', 5); k.line([(340, 780), (343, 838)], '#ffffff', 5)
for x in (16, 594): k.rect(x, 560, 30, 380, '#c9c9c9', True)
k.rect(192, 1000, 256, 24, '#c9c9c9', True); k.text('SSN', 320, 882, 40, '#ffffff'); k.straps('#5e1f33')
k.save('cyborg-feminine')

# 5. Lab coat over a coloured shirt
k = Cloth(person('skater-masculine', '#7d4e33', '#120f0f', '#2a2a2c'))
k.boy('#7d4e33', '#120f0f')
for x in (286, 356): k.paint(lambda c: c.rectangle(x - 19, 207, 38, 29), '#16181c', False, 4)
k.line([(305, 217), (337, 217)], '#16181c', 4); k.line([(267, 215), (236, 210)], '#16181c', 4); k.line([(375, 215), (406, 210)], '#16181c', 4)
k.top(12, '#f3f5f7', False); k.legs('#2b303a', '#0f1216', True)
k.poly([(262, 742), (378, 742), (322, 900)], '#f0f0f0', True); k.neck('#7d4e33', 23)
k.poly([(258, 742), (322, 904), (296, 912), (236, 790)], '#e3e7eb'); k.poly([(382, 742), (322, 904), (348, 912), (404, 790)], '#e3e7eb')
k.line([(258, 742), (322, 904), (322, 1024)], '#a9b3bd', 4); k.line([(382, 742), (322, 904)], '#a9b3bd', 4)
for y in (930, 975): k.dot(334, y, 5, '#8f9aa6')
k.rect(362, 836, 46, 46, '#e7ebee'); k.line([(362, 838), (408, 838)], '#a9b3bd', 4); k.rect(374, 822, 5, 28, '#c22c2c'); k.rect(386, 820, 5, 30, '#174a8c')
for x in (212, 362): k.line([(x, 962), (x + 56, 962)], '#a9b3bd', 5)
k.line([(320, 520), (320, 600)], '#c3ccd4', 4)
k.save('criminal-masculine')
print(*[f'{p.name} {p.stat().st_size // 1024}KB' for p in sorted(out.glob('*.webp'))])
