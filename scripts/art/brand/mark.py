"""Draws the SSN World mark: the clock tower's two blades, one in sun and one in shade, in its pool on the red walk.
   python3 mark.py font.ttf   writes the SVGs in apps/web/public/brand; npm run brand:build turns them into icons."""
import os, sys
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../apps/web/public/brand/')
BLUE, NAVY, POOL, RED, BRICK, STEP, RISER, SUN, SHADE = '#1d64b0', '#0f2c55', '#154a86', '#d2553a', '#9c3725', '#eaf1f8', '#8fb3d6', '#ffffff', '#a9c8e8'
n = lambda v: f'{v:.1f}'.rstrip('0').rstrip('.')
ellipse = lambda cy, rx, ry, c: f'<ellipse cx="256" cy="{n(cy)}" rx="{n(rx)}" ry="{n(ry)}" fill="{c}"/>'
drum = lambda cy, rx, ry, h, top, side: f'<path d="M{n(256 - rx)} {n(cy)}v{n(h)}a{n(rx)} {n(ry)} 0 0 0 {n(2 * rx)} 0v{n(-h)}z" fill="{side}"/>' + ellipse(cy, rx, ry, top)

def mark(top=44, foot=364, blade=54, gap=17, flare=46, dial=41, hands=True, walk=(218, 82), steps=(156, 56)):
    s = drum(374, *walk, 30, RED, BRICK) + drum(362, *steps, 14, STEP, RISER)
    reach = blade + gap / 2 + flare; s += ellipse(361, reach + 16, (reach + 16) * .335, POOL)
    bend = top + (foot - top) * .56; drop = reach * .13
    for side, colour in ((-1, SUN), (1, SHADE)):
        a = 256 + side * gap / 2; b = a + side * blade; c = b + side * flare
        s += (f'<path d="M{n(a)} {n(top)}L{n(b)} {n(top + 18)}V{n(bend)}C{n(b)} {n(bend + (foot - bend) * .62)} {n(b + side * flare * .35)} {n(foot - drop * .9)} {n(c)} {n(foot - drop * .2)}'
              f'Q{n(a + side * blade * .7)} {n(foot + drop)} {n(a)} {n(foot + drop * 1.05)}z" fill="{colour}"/>')
    y = top + dial * 1.9
    s += f'<circle cx="256" cy="{n(y)}" r="{n(dial)}" fill="{NAVY}"/>'
    if hands: s += f'<path d="M256 {n(y - dial * .58)}V{n(y)}L{n(256 + dial * .42)} {n(y + dial * .26)}" fill="none" stroke="#fff" stroke-width="{n(dial * .23)}" stroke-linecap="round" stroke-linejoin="round"/>'
    return s

def words(text, size, x, y, fill, spacing=-.02):
    f = TTFont(sys.argv[1]); glyphs, names, k = f.getGlyphSet(), f.getBestCmap(), size / f['head'].unitsPerEm; pen = SVGPathPen(glyphs, ntos=n)
    for ch in text:
        g = glyphs[names[ord(ch)]]; g.draw(TransformPen(pen, (k, 0, 0, -k, x, y))); x += (g.width + spacing * f['head'].unitsPerEm) * k
    return f'<path d="{pen.getCommands()}" fill="{fill}"/>', x

svg = lambda box, body, title='SSN World': f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" role="img" aria-label="{title}">{body}</svg>\n'
def write(name, text): open(OUT + name, 'w').write(text); print(name, len(text), 'bytes')
tile = lambda r: f'<rect width="512" height="512"{f" rx={chr(34)}{r}{chr(34)}" if r else ""} fill="{BLUE}"/>'
small = dict(top=34, foot=362, blade=64, gap=22, flare=48, dial=48, hands=False, walk=(228, 88), steps=(170, 63))
write('mark.svg', svg('0 0 512 512', tile(116) + mark()))
write('favicon.svg', svg('0 0 512 512', tile(104) + mark(**small)))
write('icon-square.svg', svg('0 0 512 512', tile(0) + f'<g transform="translate(256 262) scale(.9) translate(-256 -256)">{mark()}</g>'))
write('icon-maskable.svg', svg('0 0 512 512', tile(0) + f'<g transform="translate(256 264) scale(.74) translate(-256 -256)">{mark()}</g>'))
for name, ink in (('logo.svg', NAVY), ('logo-white.svg', '#ffffff')):
    path, end = words('SSN World', 300, 610, 362, ink); write(name, svg(f'0 0 {n(end + 10)} 512', tile(116) + mark() + path))
