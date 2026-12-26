"""Builds the tabletop scale model of the campus from what capture.mjs saw.

Writes campus.glb (Android, web) and campus.usdz (iPhone, iPad). Lengths are metres at full size until the very end.
The light is traced here and painted into the textures, so the model looks like a lit maquette in any room."""
import json, os, struct, sys, zlib
import numpy as np, cv2
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh

WORK = os.environ.get('MINI_WORK', os.path.join(os.path.abspath(os.sep), 'tmp', 'ssn-mini', 'work')) + '/'
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..')) + '/'
Image.MAX_IMAGE_PIXELS = None
rng = np.random.default_rng(22)
cap = json.load(open(WORK + 'capture.json')); world = json.load(open(WORK + 'world.json', encoding='utf8')); campus = json.load(open(WORK + 'campus.json', encoding='utf8'))

# ------------------------------------------------------------------ extent
X0, X1 = -885.0, 915.0
TW, TH, STRIP = 4096, 2048, 48            # ground sheet: map on top, three soil-section strips below
MH = TH - 3 * STRIP                        # rows of map
M = (X1 - X0) / TW                         # metres per pixel
Z0 = 21 - MH * M / 2; Z1 = Z0 + MH * M
DEPTH, BASE, RIM, LEDGE = 26.0, 15.0, 13.0, 58.0   # soil block, walnut base, its margin and the front ledge for the name
SCALE = 1 / 1700
LIFT = 2.2  # Heights above the ground are drawn this much taller: at true scale a hostel is only a few millimetres high.
sun = np.array(cap['sun']); sun /= np.linalg.norm(sun)
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)
hexl = lambda h: lin(np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255)

def noise(h, w, cell, seed, octaves=4):
    r = np.random.default_rng(seed); out = np.zeros((h, w), np.float32); amp = 1; tot = 0
    for _ in range(octaves):
        g = r.random((int(h / cell) + 3, int(w / cell) + 3)).astype(np.float32)
        yy, xx = np.meshgrid(np.arange(h) / cell, np.arange(w) / cell, indexing='ij')
        out += amp * map_coordinates(g, [yy, xx], order=1, mode='nearest') if h * w < 3e6 else amp * cv2.resize(g, (int(g.shape[1] * cell), int(g.shape[0] * cell)), interpolation=cv2.INTER_CUBIC)[:h, :w]
        tot += amp; amp *= .55; cell = max(1.5, cell / 2.1)
    return out / tot

# ------------------------------------------------------------------ buildings
P = np.fromfile(WORK + 'P.bin', np.float32).reshape(-1, 3); C = np.fromfile(WORK + 'C.bin', np.float32).reshape(-1, 3)
I = np.fromfile(WORK + 'I.bin', np.uint32).reshape(-1, 3); K = np.fromfile(WORK + 'K.bin', np.uint8)
whole = P.copy(); P[:, 0], P[:, 2] = np.clip(P[:, 0], X0 + .4, X1 - .4), np.clip(P[:, 2], Z0 + .4, Z1 - .4)      # whatever crosses the edge of the board is sawn off flush with it
T = P[I]
cross = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); area = np.linalg.norm(cross, axis=1) / 2
_, inv = np.unique(np.round(whole * 50).astype(np.int64), axis=0, return_inverse=True); J = inv.reshape(-1)[I]; N = J.max() + 1
_, label = connected_components(coo_matrix((np.ones(len(J) * 2), (np.r_[J[:, 0], J[:, 1]], np.r_[J[:, 1], J[:, 2]])), shape=(N, N)), directed=False)
part = label[J[:, 0]]; nc = label.max() + 1
lo = np.full((nc, 3), 1e9); hi = -lo
for k in range(3): np.minimum.at(lo[:, k], part, T[:, :, k].min(1)); np.maximum.at(hi[:, k], part, T[:, :, k].max(1))
size = np.linalg.norm(hi - lo, axis=1); tall = hi[:, 1]
# Only a building that really stands across the edge is sawn. What lies outside, or runs on past the edge like the highway, would be pressed flat against the rim.
Tw_ = whole[I]; a_, b_ = Tw_.min(1), Tw_.max(1); ends = lambda c_, d_, by: (d_[:, 0] > X0 + by) & (c_[:, 0] < X1 - by) & (d_[:, 2] > Z0 + by) & (c_[:, 2] < Z1 - by)
wlo, whi = np.full((nc, 3), 1e9), np.full((nc, 3), -1e9)
for k in range(3): np.minimum.at(wlo[:, k], part, a_[:, k]); np.maximum.at(whi[:, k], part, b_[:, k])
mine_ = ends(a_, b_, .5) | (ends(wlo, whi, 3) & (np.maximum(whi - wlo, 0)[:, [0, 2]].max(1) < 90))[part]
keep = mine_ & (area > .02) & (size[part] > 1.9) & (T[:, :, 1].max(1) > .45) & (tall[part] > .6)
cars = [c for c in cap['cars'] if X0 + 9 < c[0] < X1 - 9 and Z0 + 9 < c[1] < Z1 - 9]      # drawn as two boxes each
print('building triangles', len(I), '->', keep.sum(), 'cars', len(cars))
T, K, cross, area = T[keep], K[keep], cross[keep], area[keep]; FC = C[I[keep]].mean(1)
nrm = cross / np.maximum(1e-9, np.linalg.norm(cross, axis=1, keepdims=True))

# ------------------------------------------------------------------ trees
F = np.fromfile(WORK + 'forest.bin', np.int16).reshape(-1, 6)
species = [world['species'][v & 255] if (v & 255) < len(world['species']) else '' for v in F[:, 5]]
tree = np.column_stack([F[:, 0] / 10, F[:, 1] / 10, F[:, 2] / 100, F[:, 3] / 100, F[:, 4] / 1000]).astype(np.float64)
_hard = rtcs.EmbreeScene(); TriangleMesh(_hard, T.astype(np.float32))
roofed = _hard.run(np.column_stack([tree[:, 0], np.full(len(tree), 200.), tree[:, 1]]).astype(np.float32), np.tile([0., -1, 0], (len(tree), 1)).astype(np.float32), query='DISTANCE') < 198.8
# A crown beside a wall is pruned back to it; a branch laid over a roof looks like a tree that floats.
gw, gh = int((X1 - X0) / 1.5), int((Z1 - Z0) / 1.5); ax_, az_ = np.meshgrid(X0 + (np.arange(gw) + .5) * 1.5, Z0 + (np.arange(gh) + .5) * 1.5); over = np.stack([ax_.ravel(), np.full(ax_.size, 200.), az_.ravel()], -1)
built = (_hard.run(over.astype(np.float32), np.tile([0., -1, 0], (len(over), 1)).astype(np.float32), query='DISTANCE') < 197.4).reshape(gh, gw)
built = cv2.morphologyEx(built.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0      # lamp posts and cables are no reason to prune
gap = cv2.distanceTransform((~built).astype(np.uint8), cv2.DIST_L2, 5) * 1.5
tree[:, 3] = np.minimum(tree[:, 3], 2 * (gap[np.clip(((tree[:, 1] - Z0) / 1.5).astype(int), 0, gh - 1), np.clip(((tree[:, 0] - X0) / 1.5).astype(int), 0, gw - 1)] + .6))
ok = ~roofed & (tree[:, 0] > X0 + 5) & (tree[:, 0] < X1 - 5) & (tree[:, 1] > Z0 + 5) & (tree[:, 1] < Z1 - 5)
wide = {'rain', 'neem', 'peltophorum', 'gulmohar', 'pungan', 'alstonia', 'bougainvillea'}; palms = {'coconut', 'date', 'fan', 'areca'}
order = [i for i in np.argsort(-tree[:, 3]) if ok[i]]
from scipy.spatial import cKDTree
def pick(minimum, hug):
    chosen, grid = [], {}
    for i in order:
        s, (x, z, h, c, _) = species[i], tree[i]
        if s in palms or not (s in wide) or c < (1.5 if s == 'bougainvillea' else minimum): continue
        cell = (int(x // 8), int(z // 8))
        if any((x - a) ** 2 + (z - b) ** 2 < (hug * r) ** 2 for u in range(-1, 2) for v in range(-1, 2) for a, b, r in grid.get((cell[0] + u, cell[1] + v), ())): continue
        grid.setdefault(cell, []).append((x, z, c / 2)); chosen.append(i)
    return chosen
# Many greens, close to each other: a wood seen from above is never one colour, and no single tree stands out of it like a dot of paint.
TILE = 6
tones = ['#4d5c2e', '#56642f', '#435428', '#5e6b36', '#4a5d33', '#64702f', '#3f5230', '#59683a', '#6b7336', '#4f6130', '#475527', '#5b6e3c', '#68703d', '#3c4d2b', '#546534', '#4c5a35', '#60692f', '#52663a',
         '#465a2c', '#6e7440', '#58622f', '#3f5533', '#5d6a31', '#4b6036', '#62683a', '#505f2c', '#5a6433', '#6a5f35', '#7d3a5c', '#4d5d2b', '#4d5d2b', '#4d5d2b', '#4d5d2b', '#4d5d2b', '#4d5d2b', '#5c6e30']
sprites = {'rain': [0, 4, 7, 9, 14, 17, 22], 'neem': [1, 3, 5, 8, 11, 12, 16, 19, 24], 'pungan': [2, 6, 10, 13, 15, 18, 21, 23, 25], 'alstonia': [6, 13, 15, 21, 23], 'peltophorum': [5, 8, 19, 20, 26], 'gulmohar': [26, 27, 16], 'bougainvillea': [28]}
def tile_uv(tile, u, v): return np.stack([(tile % TILE + u) * 170 / 1024, (tile // TILE + v) * 170 / 1024], -1)

def crown(x, z, h, c, kind, tile, seed, rings):
    """A lumpy dome, open underneath. Its texture is addressed by direction, so foliage never stretches."""
    r = np.random.default_rng(seed); R = c / 2 * (1.13 if rings == 5 else 1.06); bottom = h * (.02 if kind == 'bougainvillea' else .16); top = h if rings > 5 else min(h, bottom + c * .62)      # with so few sides a tall tree would be a spike
    shape = {36: ((6, 42), (8, 80), (8, 118)), 18: ((6, 58), (6, 112)), 15: ((5, 56), (5, 112)), 5: ((5, 86),)}[rings]
    pts, uv, nor = [[x + r.normal(0, .06) * R, top, z + r.normal(0, .06) * R]], [[.5, .5]], [[0, 1, 0]]
    cy = bottom + (top - bottom) * .46; ry = top - cy; idx = []; start = 1; prev = None; turn = r.random() * 6.283
    for n, deg in shape:
        t = np.radians(deg)
        for k in range(n):
            a = turn + (k + r.normal(0, .12)) / n * 6.2832; lump = 1 + r.normal(0, .085)
            d = np.array([np.sin(t) * np.cos(a), np.cos(t), np.sin(t) * np.sin(a)])
            y = cy + d[1] * ry * lump if deg < 90 else bottom
            wide_ = (np.sin(min(t, 1.62)) ** .8 if deg < 90 else .74) * R * lump
            pts.append([x + np.cos(a) * wide_, y, z + np.sin(a) * wide_]); nor.append(d * [1, 1.15, 1])
            q = deg / 122 * .47; uv.append([.5 + np.cos(a) * q, .5 + np.sin(a) * q])
        ring = list(range(start, start + n)); start += n
        if prev is None: idx += [[0, ring[(k + 1) % n], ring[k]] for k in range(n)]
        else:
            m = len(prev); i = j = 0
            while i < m or j < n:   # stitch two rings of different counts
                if j >= n or (i < m and (i + 1) / m <= (j + 1) / n): idx.append([prev[i % m], prev[(i + 1) % m], ring[j % n]]); i += 1
                else: idx.append([prev[i % m], ring[(j + 1) % n], ring[j % n]]); j += 1
        turn += np.pi / n; prev = ring
    nor = np.array(nor); nor /= np.linalg.norm(nor, axis=1, keepdims=True)
    return np.array(pts), nor, tile_uv(tile, *np.array(uv).T), np.array(idx)

def palm(x, z, h, c, seed, simple=False):
    r = np.random.default_rng(seed); pts, uv, nor, idx = [], [], [], []; L = c * .6; lean = r.normal(0, .5, 2)
    def add(p, n, t, f): b = len(pts); pts.extend(p); nor.extend([n] * len(p)); uv.extend(t); idx.extend([[a + b for a in q] for q in f])
    hx, hz, n = x + lean[0], z + lean[1], 5 if simple else 9
    if simple:
        for k in range(3): a, b = k * 2.094, (k + 1) * 2.094; add([[x + np.cos(a) * .32, 0, z + np.sin(a) * .32], [x + np.cos(b) * .32, 0, z + np.sin(b) * .32], [hx, h * .92, hz]], [np.cos(a + 1), .1, np.sin(a + 1)], [[.05, .95], [.1, .95], [.08, .88]], [[0, 2, 1]])
    for k in range(0 if simple else 3):
        a, b = k * 2.094, (k + 1) * 2.094; w = .15
        add([[x + np.cos(a) * w * 1.5, 0, z + np.sin(a) * w * 1.5], [x + np.cos(b) * w * 1.5, 0, z + np.sin(b) * w * 1.5], [hx + np.cos(b) * w, h * .9, hz + np.sin(b) * w], [hx + np.cos(a) * w, h * .9, hz + np.sin(a) * w]], [np.cos(a + 1), .1, np.sin(a + 1)], [[.05, .95], [.1, .95], [.1, .88], [.05, .88]], [[0, 2, 1], [0, 3, 2]])
    for k in range(n):
        a = (k + r.normal(0, .15)) / n * 6.2832; ux, uz = np.cos(a), np.sin(a); up = r.uniform(.4, 1.2); w = L * (.42 if simple else .3)
        root, bend, tip = [hx, h * .9, hz], [hx + ux * L * .55, h * .9 + up, hz + uz * L * .55], [hx + ux * L, h * .9 + up - L * .42, hz + uz * L]
        add([root, [bend[0] - uz * w, bend[1] - .5, bend[2] + ux * w], [bend[0] + uz * w, bend[1] - .5, bend[2] - ux * w], tip], [ux * .2, .97, uz * .2], [[.5, .05], [.2, .45], [.8, .45], [.5, .82]], [[0, 1, 2], [1, 3, 2]])
    return np.array(pts), np.array(nor), tile_uv(35, *np.array(uv).T), np.array(idx)

def plant(minimum, hug, big, palm_every, sides=(36, 18), least=0, most=99):
    out, base = [[], [], [], []], 0
    todo = [i for i in pick(minimum, hug) if least <= tree[i][3] < most]; count = [0, 0]
    for i in todo:
        x, z, h, c, _ = tree[i]; s = species[i]; opts = sprites[s]; g = crown(x, z, h, c, s, opts[i * 7 % len(opts)], i, sides[0] if c > big else sides[1])
        count[int(c > big)] += 1
        for a, b in zip(out, (g[0], g[1], g[2], g[3] + base)): a.append(b)
        base += len(g[0])
    for n, i in enumerate(k for k in order if species[k] in palms):
        if not palm_every or n % palm_every: continue
        x, z, h, c, _ = tree[i]; g = palm(x, z, h, c, i, sides[1] < 18)
        for a, b in zip(out, (g[0], g[1], g[2], g[3] + base)): a.append(b)
        base += len(g[0])
    res = [np.concatenate(a) for a in out]; print('trees', count, 'triangles', len(res[3])); return res
forest = plant(3.6, .5, 6.2, 1)
# What phones draw: a tree there is a few pixels wide, so one crown stands for its neighbours and only the
# larger trees are rounded. The lesser half is a mesh of its own, so a struggling phone can leave it out.
forest_light, forest_small = plant(5.4, 1.22, 8, 0, (15, 5), least=8), plant(5.4, 1.22, 8, 3, (15, 5), most=8)

# ------------------------------------------------------------------ light
def box(x0, x1, y0, y1, z0, z1):
    v = np.array([[x, y, z] for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]); q = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
    return np.concatenate([v[[[a, b, c], [a, c, d]]] for a, b, c, d in q])
carT, carC = [], []; before_cars = len(T)
paint = [hexl(h) for h in ('#e9e9e6', '#b7babd', '#7b1f23', '#23303f', '#3e4348', '#d9d3c4', '#24506f')]
for k, (x, z, yaw) in enumerate(cars):
    # a car's own length lies along x, turned with the street furniture's yaw plus a quarter
    c_, s_ = np.cos(yaw + np.pi / 2), np.sin(yaw + np.pi / 2); stand = lambda t: np.stack([x + t[..., 0] * c_ + t[..., 2] * s_, t[..., 1], z - t[..., 0] * s_ + t[..., 2] * c_], -1); col = paint[k * 5 % 7]
    carT += [stand(box(-1.95, 1.95, .3, 1.0, -.85, .85)), stand(box(-1.05, .95, 1.0, 1.55, -.74, .74))]; carC += [np.tile(col, (12, 1)), np.tile(col, (12, 1))]
if carT:
    carT = np.concatenate(carT); cr = np.cross(carT[:, 1] - carT[:, 0], carT[:, 2] - carT[:, 0]); down = cr[:, 1] < -1e-6; carT, cr = carT[~down], cr[~down]
    T = np.concatenate([T, carT]); K = np.r_[K, np.full(len(carT), 4, np.uint8)]; FC = np.concatenate([FC, np.concatenate(carC)[~down]]); nrm = np.concatenate([nrm, cr / np.linalg.norm(cr, axis=1, keepdims=True)])
g = 4000; floor = np.array([[[-g, 0, -g], [-g, 0, g], [g, 0, g]], [[-g, 0, -g], [g, 0, g], [g, 0, -g]]], float)
def tracer(tris): s = rtcs.EmbreeScene(); TriangleMesh(s, tris.astype(np.float32)); return s
hard, all_ = tracer(np.concatenate([floor, T])), tracer(np.concatenate([floor, T, forest[0][forest[3]]]))
def hits(scene, o, d): return scene.run(o.astype(np.float32), d.astype(np.float32), query='OCCLUDED') >= 0
def hemisphere(n, count, r):
    u, v = r.random((2, len(n) * count)); q = np.sqrt(u); a = v * 6.2832; l = np.stack([q * np.cos(a), q * np.sin(a), np.sqrt(1 - u)], -1)
    n = np.repeat(n, count, 0); t = np.where(np.abs(n[:, 1:2]) > .9, [[1., 0, 0]], [[0, 1., 0]]); s = np.cross(t, n); s /= np.linalg.norm(s, axis=1, keepdims=True); b = np.cross(n, s)
    return s * l[:, :1] + b * l[:, 1:2] + n * l[:, 2:]
def light(points, normals, sky=40, sunrays=6, chunk=200000):
    """Returns (open sky fraction including a little bounce, sun fraction times cosine)."""
    A, S = np.empty(len(points)), np.empty(len(points)); r = np.random.default_rng(5)
    for a in range(0, len(points), chunk):
        p, n = points[a:a + chunk], normals[a:a + chunk]; d = hemisphere(n, sky, r); o = np.repeat(p + n * .06, sky, 0)
        h = hits(all_, o, d) | (d[:, 1] < 0); A[a:a + chunk] = np.where(h, np.where(d[:, 1] < 0, .34, .16), np.clip(.72 + .5 * d[:, 1], 0, 1.1)).reshape(-1, sky).mean(1)
        cos = np.clip(n @ sun, 0, None); ds = sun + r.normal(0, .018, (len(p) * sunrays, 3)); vis = ~hits(all_, np.repeat(p + n * .06, sunrays, 0), ds); S[a:a + chunk] = vis.reshape(-1, sunrays).mean(1) * cos
    return A, S
SKY, SUN = .52, .92
OPEN = SKY * 1.05 + SUN * sun[1]
lamp = lambda A, S: (SKY * A + SUN * S) / OPEN
tint = lambda A, S: ((SKY * A)[..., None] * np.array([.90, .98, 1.14]) + (SUN * S)[..., None] * np.array([1.045, 1.0, .925])) / OPEN

# topmost solid surface under every texel, so roofs and ground each get their own light
hw, hh = TW // 2, MH // 2
gx, gz = np.meshgrid(X0 + (np.arange(hw) + .5) * 2 * M, Z0 + (np.arange(hh) + .5) * 2 * M); top = np.stack([gx.ravel(), np.full(gx.size, 200.), gz.ravel()], -1); down = np.tile([0., -1, 0], (len(top), 1))
hit = np.concatenate([hard.run(top[a:a + 400000].astype(np.float32), down[a:a + 400000].astype(np.float32), query='DISTANCE') for a in range(0, len(top), 400000)]); height = 200 - np.clip(hit, 0, 200)
pts = top.copy(); pts[:, 1] = height + .05
A, S = light(pts, np.tile([0., 1, 0], (len(pts), 1)), 28, 6)
A, S = A.reshape(hh, hw).astype(np.float32), S.reshape(hh, hw).astype(np.float32); hmap = height.reshape(hh, hw).astype(np.float32)
A = cv2.bilateralFilter(A, 7, .16, 2.2); S = cv2.bilateralFilter(S, 5, .22, 1.2)
shade = tint(cv2.resize(A, (TW, MH), interpolation=cv2.INTER_LINEAR), cv2.resize(S, (TW, MH), interpolation=cv2.INTER_LINEAR))

# ------------------------------------------------------------------ ground sheet
src = np.asarray(Image.open(WORK + 'above.png').convert('RGB')).astype(np.float32) / 255; sm = cap['size'][2] / cap['size'][0]
mx, mz = np.meshgrid((X0 + (np.arange(TW) + .5) * M - cap['x0']) / sm - .5, (Z0 + (np.arange(MH) + .5) * M - cap['z0']) / sm - .5)
albedo = lin(cv2.remap(src, mx.astype(np.float32), mz.astype(np.float32), cv2.INTER_LANCZOS4)).clip(0, 1)
lum = albedo @ [.2126, .7152, .0722]
pix = lambda ring: np.round((np.asarray(ring, float) - [X0, Z0]) / M * 16).astype(np.int32)
def fill(polygons):
    out = np.zeros((MH, TW), np.uint8)
    for rings in polygons: one = np.zeros_like(out); cv2.fillPoly(one, [pix(q) for q in rings], 255, cv2.LINE_AA, 4); out = np.maximum(out, one)
    return out.astype(np.float32) / 255
hard_ground = fill(world['asphalt'] + world['slabRoads'] + world['paths'] + world['paved'] + world['lot'] + [[world['plaza']]] + [q for y in world['amenities']['yards'] for q in y['polygons']] + [a_['polygons'][0] for a_ in campus['areas'] if a_['category'] == 'pitch'])
for l_ in world['lanes']: cv2.polylines(hard_ground, [pix(l_['line'])], False, 1, max(1, int(l_['width'] / M)), cv2.LINE_AA, 4)
# the lake is the largest sheet of water drawn; its reed beds stand out of it by their colour
sheets = [np.array(w).reshape(-1, 3, 2) for w in cap['water']]
spread = lambda w: (lambda u, v: np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]).sum() / 2)(w[:, 1] - w[:, 0], w[:, 2] - w[:, 0])
near_sheet = [spread(w) * (np.abs(w.mean((0, 1))) < [1300, 900]).all() if len(w) else 0 for w in sheets]
lake_ = np.zeros((MH, TW), np.uint8); cv2.fillPoly(lake_, list(pix(sheets[int(np.argmax(near_sheet))])), 1, 8, 4)
reeds = lake_.astype(bool) & ~(albedo[..., 2] > albedo[..., 0] * 1.5); _, spot_, stat_, _ = cv2.connectedComponentsWithStats(reeds.astype(np.uint8)); reeds &= (stat_[:, 4] * M * M > 90)[spot_]      # a post or a bird is no island
water = gaussian_filter((lake_.astype(bool) & ~reeds).astype(np.float32), 1.0)
ponds = np.zeros((MH, TW), np.uint8)
for k, w in enumerate(sheets):
    if k != int(np.argmax(near_sheet)) and len(w): cv2.fillPoly(ponds, list(pix(w)), 1, 8, 4)
fountain = next(s_['position'] for s_ in campus['scenicSpots'] if s_['id'] == 'water-fountain'); cv2.circle(ponds, tuple(int(v) for v in pix(fountain)), int(3.6 / M * 16), 1, -1, 8, 4)
from_shore = cv2.distanceTransform(((water > .5)).astype(np.uint8), cv2.DIST_L2, 5) * M; from_water = cv2.distanceTransform((water <= .5).astype(np.uint8), cv2.DIST_L2, 5) * M
step = lambda a_, b_, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a_) / (b_ - a_), 0, 1))[..., None]
ripple = noise(MH, TW, 60, 3)
lake = hexl('#8f967a') * (1 - step(0, 7, from_shore + ripple * 5 - 2)) + hexl('#5f7f78') * step(0, 7, from_shore + ripple * 5 - 2)
lake = lake * (1 - step(5, 46, from_shore)) + hexl('#365761') * step(5, 46, from_shore); lake = lake * (1 - step(40, 170, from_shore) * .55) + hexl('#294a58') * step(40, 170, from_shore) * .55
lake *= (.9 + .22 * ripple[..., None])
albedo = albedo * 1.32 / (1 + lum[..., None] * .32)                 # a model is seen indoors, a stop below daylight
bank = np.exp(-(from_water / 2.4) ** 2) * (lake_ == 0) * (from_water > 0) ; albedo = albedo * (1 - .5 * bank[..., None]) + hexl('#b3a681') * .5 * bank[..., None]     # wet sand, a line of light round the water
albedo = albedo * (1 - water[..., None]) + lake * water[..., None]
pond_ = gaussian_filter(ponds.astype(np.float32), .8)[..., None]; albedo = albedo * (1 - pond_ * .85) + hexl('#4f7f86') * pond_ * .85
raised = cv2.resize(hmap, (TW, MH), interpolation=cv2.INTER_LINEAR) > .8
road = hard_ground * ~raised * (water < .5)
meadow = np.clip(1 - fill([[campus['boundary']['ring']]]) - road - water, 0, 1) * ~raised * np.clip(1.6 - lum * 6, 0, 1)      # open grass: straw and green in broad drifts, never one flat olive
albedo *= 1 + (meadow * (.16 + .55 * (noise(MH, TW, 190, 41) - .5) + .4 * (noise(MH, TW, 26, 42) - .5)))[..., None] * np.array([1.12, 1.0, .8])
albedo *= 1 + .30 * road[..., None]                                   # tar and paving a little paler than life: at this size they are the drawing
shade_ = shade * (1 - road[..., None] * .42) + np.maximum(shade, tint(np.full((1, 1), .8), np.full((1, 1), .62))) * road[..., None] * .42
# Every plant too small to be modelled is painted, crown by crown, so between the modelled trees there is wood and not bare floor.
veil, veiled = np.zeros((MH, TW, 3), np.float32), np.zeros((MH, TW), np.float32); vr = np.random.default_rng(12); tone_ = np.array([hexl(h) for h in tones])
for i in np.argsort(tree[:, 2]):
    s, (x, z, h, c, _) = species[i], tree[i]
    if s == 'flower' or not (X0 < x < X1 and Z0 < z < Z1): continue
    R = max(.55, c / 2 * (.55 if s in palms else .7 if s in ('scrub', 'croton', 'cycad') else 1.08)) / M; px, pz = (x - X0) / M, (z - Z0) / M
    x0_, x1_, z0_, z1_ = max(0, int(px - R - 1)), min(TW, int(px + R + 2)), max(0, int(pz - R - 1)), min(MH, int(pz + R + 2))
    dz, dx = np.mgrid[z0_:z1_, x0_:x1_] + .5; dx, dz = (dx - px) / R, (dz - pz) / R; q = np.hypot(dx, dz); ang = np.arctan2(dz, dx); q = q / (1 + .13 * np.sin(ang * 3 + i) + .08 * np.sin(ang * 7 + i * 2.3))
    a_ = np.clip((1 - q) * R + .5, 0, 1); up_ = np.sqrt(np.clip(1 - q * q, 0, 1)); l_ = .40 + .34 * up_ + .62 * np.clip(dx * sun[0] + up_ * sun[1] + dz * sun[2], 0, 1)
    opts = sprites.get(s, [2, 9, 18]); col = tone_[opts[i * 7 % len(opts)]] * vr.uniform(.82, 1.16)
    if s in palms: col = tone_[35]
    v_ = veil[z0_:z1_, x0_:x1_]; v_ += (col * l_[..., None] - v_) * a_[..., None]; w_ = veiled[z0_:z1_, x0_:x1_]; w_ += (1 - w_) * a_
grain_ = np.random.default_rng(6).normal(0, 1, (MH, TW)).astype(np.float32); veil *= 1 + .10 * cv2.GaussianBlur(grain_, (0, 0), .8)[..., None] * 1.8
sun5 = np.stack([gx.ravel(), np.full(gx.size, 4.), gz.ravel()], -1); open_ = np.where(hmap.ravel() > 4, 1, ~hits(hard, sun5, np.tile(sun, (len(sun5), 1)))).reshape(hh, hw).astype(np.float32)
open_ = cv2.resize(cv2.GaussianBlur(open_, (0, 0), .8), (TW, MH))[..., None]; under_ = (veiled * (1 - np.clip(road * 1.6, 0, 1)) * ~raised * (1 - water))[..., None]
lit_ = albedo * shade_; lit_ = lit_ * (1 - under_) + veil * .92 * (.5 + .5 * open_) * under_
ground = np.clip(srgb(np.clip(lit_, 0, 1)), 0, 1)
solar = (hmap > 2.5) & (cv2.resize(albedo.astype(np.float32), (hw, hh), interpolation=cv2.INTER_AREA)[..., 2] > 1.35 * cv2.resize(albedo.astype(np.float32), (hw, hh), interpolation=cv2.INTER_AREA)[..., 0])
rough = np.full((TH // 2, TW // 2), .96, np.float32); rough[:hh, :hw] = np.where(cv2.resize(water, (hw, hh)) > .5, .07, np.where(solar, .28, .96))

def section(wx, wz):
    """The cut face of the ground: topsoil, laterite, then weathered charnockite; water where the lake is cut through."""
    n = len(wx); rows = STRIP * 4; d = (np.arange(rows) + .5)[:, None] / rows * DEPTH
    s = np.arange(n) * M; wob = lambda f, k: np.interp(s * f, np.arange(int(s[-1] * f) + 3), np.random.default_rng(k).random(int(s[-1] * f) + 3)) - .5
    grain = noise(rows, n, 14, 8) - .5; t1 = 2.4 + 2 * wob(.02, 1) + 1 * wob(.09, 2); t2 = 13 + 7 * wob(.008, 3) + 2.5 * wob(.05, 4)
    out = np.where((d < t1)[..., None], hexl('#4a3826'), np.where((d < t2)[..., None], hexl('#a4603a'), hexl('#7b756c')))
    mixb = np.clip((d - t2) / 3 + .5, 0, 1)[..., None]; mixa = np.clip((d - t1) / 1.2 + .5, 0, 1)[..., None]
    out = (hexl('#3b2c1f') * (1 - mixa) + hexl('#8a5e45') * mixa) * (1 - mixb) + hexl('#77726a') * mixb
    bands = noise(rows, 64, 9, 21, 3).mean(1)[:, None] - .5; stones = np.clip(noise(rows, n, 5, 31, 2) - .70, 0, 1) * 4 * (d > t2 - 2)
    out = out * (1 + grain[..., None] * .8 + bands[..., None] * .9 + stones[..., None] * .5) * (1.06 - .42 * d[..., None] / DEPTH)
    iz, ix = np.clip(((wz - Z0) / M).astype(int), 0, MH - 1), np.clip(((wx - X0) / M).astype(int), 0, TW - 1); wet = gaussian_filter(lake_[iz, ix].astype(float), 3) > .5; s_ = np.arange(n) * M; dry_ = s_[~wet]
    to_shore = np.abs(s_[:, None] - dry_[None, ::4]).min(1) if len(dry_) else np.full(n, 99.); bed = np.where(wet, 13 * (1 - np.exp(-to_shore / 26)) * (1 + .12 * wob(.02, 7)), 0); under = d < bed; fall = np.clip(d / 13, 0, 1)[..., None] ** .7; blue = (hexl('#7d9f9a') * (1 - fall) + hexl('#173f4e') * fall) * (1 + .5 * (d < .7)[..., None])
    silt = np.clip(1 - np.abs(d - bed - .9) / .9, 0, 1) * (bed > .5); out = out * (1 - .55 * silt[..., None]); out = np.where(under[..., None], blue, out)
    return cv2.resize(np.clip(srgb(np.clip(out, 0, 1)), 0, 1).astype(np.float32), (n, STRIP), interpolation=cv2.INTER_AREA)
xs = X0 + (np.arange(TW) + .5) * M; zs = Z0 + (np.arange(MH) + .5) * M
sheet = np.zeros((TH, TW, 3), np.float32); sheet[:MH] = ground
sheet[MH:MH + STRIP] = section(xs, np.full(TW, Z1 - 2)); sheet[MH + STRIP:MH + 2 * STRIP] = section(xs, np.full(TW, Z0 + 2)) * .8
side = sheet[MH + 2 * STRIP:]; side[:, :MH] = section(np.full(MH, X0 + 2), zs) * .84; side[:, 2048:2048 + MH] = section(np.full(MH, X1 - 2), zs) * .95
Image.fromarray((sheet * 255 + .5).astype(np.uint8)).save(WORK + 'ground.png', compress_level=1)
Image.fromarray(np.dstack([np.zeros_like(rough), rough, np.zeros_like(rough)]).__mul__(255).astype(np.uint8)).save(WORK + 'rough.png')

# ------------------------------------------------------------------ painted sheet for everything upright: colours across, light down
COLS, PW = 64, 1024
flat = nrm[:, 1] > .72
is_car = np.arange(len(T)) >= before_cars
size_of = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) / 2; near_tower = np.hypot(T[:, :, 0].mean(1) - 33.7, T[:, :, 2].mean(1) + 59.9) < 32
drawn = flat & (is_car | (near_tower & (size_of > .12)) | ((T[:, :, 1].min(1) > 1.1) & (size_of > .7)))     # low or tiny tops are already in the picture of the ground
wall = ~flat; glassy = K == 200; key = srgb(FC)
from scipy.cluster.vq import kmeans2
def cluster(mask, k, seed):
    w = np.linalg.norm(np.cross(T[mask, 1] - T[mask, 0], T[mask, 2] - T[mask, 0]), axis=1); p = w ** .5 / (w ** .5).sum(); pick_ = key[mask][rng.choice(mask.sum(), 30000, p=p)]
    cen, _ = kmeans2(pick_, k, minit='++', seed=seed); d = ((key[mask][:, None] - cen[None]) ** 2).sum(-1).argmin(1); return cen, d
column = np.zeros(len(T), int)
cw, dw = cluster(wall & ~glassy, 48, 1); cg, dg = cluster(wall & glassy, 7, 2)
column[wall & ~glassy] = dw; dark = dg.copy()
quad = np.zeros(len(T), int); quad[1:] = np.cumsum(~((K[1:] == K[:-1]) & (np.abs(nrm[1:] - nrm[:-1]).sum(1) < 1e-3) & (np.abs(FC[1:] - FC[:-1]).sum(1) < 1e-6) & ((T[1:, 0] - T[:-1, 0]) ** 2).sum(1) .__lt__(1e-4)))
lit = np.random.default_rng(9).random(quad.max() + 1) < .42                     # these windows glow at night
column[wall & glassy] = 48 + dg + np.where(lit[quad[wall & glassy]], 8, 0)
cols = np.zeros((COLS, 3)); cols[:48] = cw; cols[48:55] = cg; cols[56:63] = cg; cols[55] = cols[63] = [.1, .1, .1]
ramp = np.linspace(0, 1.25, 512)[:, None, None]; base = lin(np.repeat(cols, PW // COLS, 0))[None]
painted = base * ramp * (np.array([.86, .97, 1.16]) * (1 - np.clip(ramp, 0, 1)) + np.array([1.03, 1, .95]) * np.clip(ramp, 0, 1)) * 1.12
solid = np.zeros((1024, PW, 3), np.float32); solid[:512] = srgb(np.clip(painted, 0, 1))
# walnut, and the name set into it in pale maple
wh, ww = 256, 1024
def grain(cell, across, seed): g_ = np.random.default_rng(seed).random((int(wh / across) + 3, int(ww / cell) + 3)).astype(np.float32); return cv2.resize(g_, (int(g_.shape[1] * cell), int(g_.shape[0] * across)), interpolation=cv2.INTER_CUBIC)[:wh, :ww]
yy = np.arange(wh)[:, None]; figure = np.sin((yy / 34 + grain(420, 70, 3) * 2.6 + grain(150, 40, 4) * .5) * 6.283) * .5 + .5            # broad, slow growth rings
fibre = grain(260, 2.2, 5) * .6 + grain(90, 1.3, 6) * .4; pores = np.clip(grain(26, 1.1, 7) - .80, 0, 1) * 5
tone_w = np.clip(.18 + .42 * figure + .55 * (fibre - .3), 0, 1)[..., None]; wood = hexl('#33231a') * (1 - tone_w) + hexl('#71503a') * tone_w; wood = wood * (1 - .38 * np.clip(pores, 0, 1))[..., None]
wood[132:] *= .66; wood[120:128] = wood[120:128] * 1.5 + .012                       # upper half for what faces up, lower half for the sides, a lit line for the bevel between
from PIL import ImageDraw, ImageFont
from fontTools.ttLib import TTFont
_f = TTFont(REPO + 'node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2'); _f.flavor = None; _f.save(WORK + 'sans.ttf')
def sans(size, weight): f = ImageFont.truetype(WORK + 'sans.ttf', size); f.set_variation_by_axes([weight]); return f
def lettering(w, h, draw): m = Image.new('L', (w * 2, h * 2)); draw(ImageDraw.Draw(m)); return np.asarray(m.resize((w, h), Image.LANCZOS)).astype(np.float32) / 255
def name(d):
    d.text((40, 176), 'SSN World', 255, sans(150, 700), anchor='ls'); d.text((860, 174), 'Kalavakkam, Chennai', 255, sans(76, 500), anchor='ls')
def scalebar(d):  # 200 m at half a metre a pixel, and north
    d.line([(1120, 120), (1120, 150), (1920, 150), (1920, 120)], 255, 8); d.line([(1520, 132), (1520, 150)], 255, 8); d.text((1520, 100), '200 m', 255, sans(68, 500), anchor='ms')
    d.polygon([(960, 60), (992, 168), (960, 144), (928, 168)], 255); d.text((880, 168), 'N', 255, sans(64, 600), anchor='ms')
solid[512:768] = srgb(np.clip(wood, 0, 1))
def plate_wood(x0):
    """The very wood the ledge shows behind a line of lettering, so the lettering looks set into it and not stuck on."""
    left, long_, n_ = X0 - RIM + 2.2, X1 - X0 + 2 * RIM - 4.4, int(np.ceil((X1 - X0 + 2 * RIM - 4.4) / 900)); px_ = x0 + (np.arange(ww) + .5) / ww * 512; f = (px_ - left) / long_ * n_; k_ = np.floor(f); f = np.where(k_ % 2 == 0, f - k_, 1 - (f - k_))
    along = (.04 + f * min(.92, long_ / n_ / 1000)) * ww; z_ = Z1 + (LEDGE - 2.2) / 2 + (np.arange(116) + .5 - 58) * .46; across = 3 + (.24 + .22 * (z_ - (Z1 - 1)) / (LEDGE - 1.2)) * 248
    a_, b_ = np.meshgrid(along, across); return cv2.remap(np.clip(wood, 0, 1).astype(np.float32), a_.astype(np.float32), b_.astype(np.float32), cv2.INTER_LINEAR)
for row, art, x_ in ((772, name, X0 + 6), (892, scalebar, X1 - 512 - 6)):
    a = lettering(ww, 116, art)[..., None]; solid[row:row + 116] = srgb(plate_wood(x_) * (1 - a) + hexl('#e8d9bd') * a)
Image.fromarray((np.clip(solid, 0, 1) * 255 + .5).astype(np.uint8)).save(WORK + 'solid.png')
night = np.zeros((1024, PW, 3), np.float32); warm = np.array([[1., .74, .42], [1., .82, .56], [.86, .92, 1.], [1., .7, .36], [1., .84, .6], [1., .78, .48], [.94, .95, 1.], [0, 0, 0]])
night[:512, 56 * 16:] = np.repeat(warm, 16, 0)[None]; Image.fromarray((night * 255).astype(np.uint8)).save(WORK + 'night.png')

# ------------------------------------------------------------------ foliage sprites, painted by direction
S_ = 170; uu, vv = np.meshgrid((np.arange(S_) + .5) / S_ - .5, (np.arange(S_) + .5) / S_ - .5); rad = np.hypot(uu, vv); th = np.minimum(rad / .47, 1.06) * np.radians(122); az = np.arctan2(vv, uu)
D = np.stack([np.sin(th) * np.cos(az), np.cos(th), np.sin(th) * np.sin(az)], -1)
leaves = np.zeros((1024, 1024, 3), np.float32)
def worley(p, n, seed):
    r = np.random.default_rng(seed); q = r.normal(size=(n, 3)); q /= np.linalg.norm(q, axis=1, keepdims=True); d, i = cKDTree(q).query(p.reshape(-1, 3), k=2); return d.reshape(p.shape[:2] + (2,)), i[:, 0].reshape(p.shape[:2]), q
for t, hexa in enumerate(tones):
    if t == 35 or 29 <= t: continue
    d1, i1, q1 = worley(D, 46, t * 7 + 1); d2, i2, q2 = worley(D + noise(S_, S_, 20, t)[..., None] * .05, 520, t * 7 + 2); r = np.random.default_rng(t)
    clump = np.clip(1 - (d1[..., 0] / .36) ** 2, 0, 1); leaf = np.clip(1 - (d2[..., 0] / .1) ** 2, 0, 1)
    bump = q1[i1] * .55 + q2[i2] * .5 + D * .6; bump /= np.linalg.norm(bump, axis=-1, keepdims=True)
    # Leaves pass light on to each other, so the shaded side stays green and never goes black.
    sunlit = np.clip(bump @ sun * .8 + .2, 0, 1) * (.6 + .4 * clump); sky_ = np.clip(.55 + .45 * D[..., 1], 0, 1) * (.55 + .45 * clump) * (.62 + .38 * leaf)
    lum_ = .10 + .56 * sky_ + .86 * sunlit * (.5 + .5 * leaf); base_ = hexl(hexa) * (.84 + .32 * r.random((520, 1)))[i2]
    if t == 27: base_ = np.where((r.random(520) < .10)[i2][..., None], hexl('#9a5636'), base_)      # the last few gulmohar flowers
    if t == 28: base_ = np.where((r.random(520) < .4)[i2][..., None], hexl('#4d5d2b'), base_)
    img = base_ * lum_[..., None] * 1.12; y, x = divmod(t, TILE); leaves[y * S_:(y + 1) * S_, x * S_:(x + 1) * S_] = srgb(np.clip(img, 0, 1))
fv, fu = np.meshgrid(np.arange(S_) / S_, np.arange(S_) / S_, indexing='ij'); rib = np.abs(fu - .5); comb = .5 + .5 * np.sin((fv * 34 + rib * 26) * 6.283 / 2)
frond = hexl('#66752f') * (.35 + .75 * comb * np.clip(1.2 - fv * .5, 0, 1))[..., None]; frond = np.where((rib < .02)[..., None], hexl('#a39a5c'), frond); frond[int(.86 * S_):] = hexl('#7d6a54'); leaves[5 * S_:6 * S_, 5 * S_:6 * S_] = srgb(np.clip(frond, 0, 1))
Image.fromarray((np.clip(leaves, 0, 1) * 255 + .5).astype(np.uint8)).save(WORK + 'leaves.png')

# ------------------------------------------------------------------ upright surfaces: light at each corner
Tw = T[wall]; nw = nrm[wall]; qw = np.unique(quad[wall], return_inverse=True)[1]
cen = np.stack([np.bincount(qw, Tw.mean(1)[:, k]) for k in range(3)], -1) / np.bincount(qw)[:, None]; cen = np.repeat(cen[qw], 3, 0); cn = np.repeat(nw, 3, 0); flatT = Tw.reshape(-1, 3)
_, first, back = np.unique(np.column_stack([np.repeat(qw, 3), np.round(flatT * 50)]).astype(np.int64), axis=0, return_index=True, return_inverse=True)   # both halves of a quad share their light
A, S = light((flatT + (cen - flatT) * .1)[first], cn[first], 48, 8); level = np.clip(lamp(A, S), .02, 1.2)[back.reshape(-1)] ** .7; print('wall light', np.percentile(level, [5, 50, 95]).round(2))
wall_uv = np.stack([np.repeat((column[wall] + .5) / COLS, 3), level / 1.25 * (511 / 1024) + .5 / 1024], -1)
flat_uv = lambda p: np.stack([(p[..., 0] - X0) / (X1 - X0), (p[..., 2] - Z0) / (Z1 - Z0) * (MH / TH)], -1)
def weld(p, uv, n=None):
    k = np.round(np.concatenate([p * 100, uv * 8192] + ([n * 60] if n is not None else []), 1)).astype(np.int64); _, first, inv_ = np.unique(k, axis=0, return_index=True, return_inverse=True); return p[first], uv[first], (n[first] if n is not None else None), inv_.reshape(-1, 3)
quads = {'p': [], 'uv': []}
def face(a, b, c, d, uva, uvb, uvc, uvd, out=quads): out['p'] += [a, b, c, a, c, d]; out['uv'] += [uva, uvb, uvc, uva, uvc, uvd]
E_ = 1 / TW; top_q = {'p': [], 'uv': []}; V = MH / TH
face([X0, 0, Z0], [X0, 0, Z1], [X1, 0, Z1], [X1, 0, Z0], [0, 0], [0, V], [1, V], [1, 0], top_q)
r0 = lambda k: (MH + k * STRIP + 1) / TH; r1 = lambda k: (MH + (k + 1) * STRIP - 1) / TH; D_ = -DEPTH; sr = MH / TW
face([X0, 0, Z1], [X0, D_, Z1], [X1, D_, Z1], [X1, 0, Z1], [0, r0(0)], [0, r1(0)], [1, r1(0)], [1, r0(0)], top_q)
face([X1, 0, Z0], [X1, D_, Z0], [X0, D_, Z0], [X0, 0, Z0], [1, r0(1)], [1, r1(1)], [0, r1(1)], [0, r0(1)], top_q)
face([X0, 0, Z0], [X0, D_, Z0], [X0, D_, Z1], [X0, 0, Z1], [0, r0(2)], [0, r1(2)], [sr, r1(2)], [sr, r0(2)], top_q)
face([X1, 0, Z1], [X1, D_, Z1], [X1, D_, Z0], [X1, 0, Z0], [.5 + sr, r0(2)], [.5 + sr, r1(2)], [.5, r1(2)], [.5, r0(2)], top_q)
# walnut base with a small bevel; its top starts just under the soil block
bx0, bx1, bz0, bz1, by, bb, bev = X0 - RIM, X1 + RIM, Z0 - RIM, Z1 + LEDGE, -DEPTH + 2.5, -DEPTH - BASE, 2.2
wuv = lambda s, t: [s / 1100 % 1, (515 + (t % 1) * 248) / 1024]
def wood_quad(a, b, c, d, L, t0, t1):
    n = max(1, int(np.ceil(L / 900))); a, b, c, d = map(np.array, (a, b, c, d))
    for k in range(n):
        f0, f1 = k / n, (k + 1) / n; s0, s1 = (.04, .04 + min(.92, L / n / 1000))[::1 if k % 2 == 0 else -1]      # each length mirrors the one before, so the grain runs on
        face(a + (d - a) * f0, b + (c - b) * f0, b + (c - b) * f1, a + (d - a) * f1, [s0, wuv(0, t0)[1]], [s0, wuv(0, t1)[1]], [s1, wuv(0, t1)[1]], [s1, wuv(0, t0)[1]])
ix0, ix1, iz0, iz1 = bx0 + bev, bx1 - bev, bz0 + bev, bz1 - bev
wood_quad([ix0, by, Z1 - 1], [ix0, by, iz1], [ix1, by, iz1], [ix1, by, Z1 - 1], ix1 - ix0, .24, .46)
wood_quad([ix0, by, iz0], [ix0, by, Z0 + 1], [ix1, by, Z0 + 1], [ix1, by, iz0], ix1 - ix0, .04, .10)
for a, b in ((ix0, X0 + 1), (X1 - 1, ix1)): wood_quad([a, by, Z0], [a, by, Z1], [b, by, Z1], [b, by, Z0], b - a, .1, .4)
ring_ = [((ix0, iz1), (ix1, iz1), (bx0, bz1), (bx1, bz1)), ((ix1, iz1), (ix1, iz0), (bx1, bz1), (bx1, bz0)), ((ix1, iz0), (ix0, iz0), (bx1, bz0), (bx0, bz0)), ((ix0, iz0), (ix0, iz1), (bx0, bz0), (bx0, bz1))]
for (a, b, c, d) in ring_:
    L = np.hypot(b[0] - a[0], b[1] - a[1]); lo_, hi_ = by - bev, by
    wood_quad([a[0], hi_, a[1]], [c[0], lo_, c[1]], [d[0], lo_, d[1]], [b[0], hi_, b[1]], L, .478, .497)
    wood_quad([c[0], lo_, c[1]], [c[0], bb, c[1]], [d[0], bb, d[1]], [d[0], lo_, d[1]], L, .56, .94)
face([bx0, bb, bz1], [bx0, bb, bz0], [bx1, bb, bz0], [bx1, bb, bz1], *[[.5, 700 / 1024]] * 4)
for x, row in ((X0 + 6, 772), (X1 - 512 - 6, 892)): # lettering, half a metre a pixel
    z = Z1 + (LEDGE - bev) / 2; u0, u1, t0, t1 = 1 / 1024, 1023 / 1024, (row + 1) / 1024, (row + 115) / 1024; hgt = 116 * .5 * .46
    face([x, by + .15, z - 58 * .46], [x, by + .15, z + 58 * .46], [x + 512, by + .15, z + 58 * .46], [x + 512, by + .15, z - 58 * .46], [u0, t0], [u0, t1], [u1, t1], [u1, t0])

parts = {}
Tf = T[drawn].reshape(-1, 3); p = np.concatenate([np.array(top_q['p'], float), Tf]); uv = np.concatenate([np.array(top_q['uv'], float), flat_uv(Tf)])
facing = lambda a: (lambda c: np.repeat(c / np.maximum(1e-9, np.linalg.norm(c, axis=1, keepdims=True)), 3, 0))(np.cross(a[1::3] - a[::3], a[2::3] - a[::3]))
p, uv, n, idx = weld(p, uv, facing(p)); parts['ground'] = (p, uv, n, idx)
wp, wuv_ = Tw.reshape(-1, 3), wall_uv; g3 = np.repeat(glassy[wall], 3)
wpa, wua = np.concatenate([wp[~g3], np.array(quads['p'], float)]), np.concatenate([wuv_[~g3], np.array(quads['uv'], float)])
p, uv, n, idx = weld(wpa, wua, facing(wpa)); parts['walls'] = (p, uv, n, idx)
p, uv, n, idx = weld(wp[g3], wuv_[g3], facing(wp[g3])); parts['glass'] = (p, uv, n, idx)
parts['trees'] = (forest[0], forest[2], forest[1], forest[3]); parts['trees_light'], parts['small_light'] = ((f[0], f[2], f[1], f[3]) for f in (forest_light, forest_small))

# ------------------------------------------------------------------ the phone version of everything upright
# A facade here is a plain rectangle with its windows painted on. One picture holds the facades, and the painted sheet in its corner colours what stays solid.
ATLAS, DENSE, PAD = 2048, 4.6, 3
# the clock tower's curved blades stay solid
tower_ = np.array(campus['landmarks'][[l['id'] for l in campus['landmarks']].index('clock-tower')]['position']) if any(l['id'] == 'clock-tower' for l in campus['landmarks']) else np.array([33.68, -59.91])
upright = np.where((np.abs(nrm[:, 1]) < .2) & (np.hypot(T[:, :, 0].mean(1) - tower_[0], T[:, :, 2].mean(1) - tower_[1]) > 9))[0]
area_ = np.linalg.norm(cross_ := np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) / 2
heading = np.round(np.degrees(np.arctan2(nrm[upright, 2], nrm[upright, 0]))).astype(int) % 360
covered = np.zeros(len(T), bool); facades = []
def grow(mask):
    """Splits a filled grid into few rectangles."""
    left = mask.copy(); out = []
    while left.any():
        i, j = np.argwhere(left)[0]; w = 1
        while i + w < left.shape[0] and left[i + w, j]: w += 1
        h = 1
        while j + h < left.shape[1] and left[i:i + w, j + h].all(): h += 1
        left[i:i + w, j:j + h] = False; out.append((i, i + w, j, j + h))
    return out
for deg in np.unique(heading):
    ids = upright[heading == deg]; nn = np.array([np.cos(np.radians(deg)), 0, np.sin(np.radians(deg))]); side_ = np.array([-nn[2], 0, nn[0]])
    depth = (T[ids] @ nn).mean(1); order_ = np.argsort(depth); cuts = np.where(np.diff(depth[order_]) > .4)[0] + 1
    for group in np.split(ids[order_], cuts):
        if area_[group].sum() < 8: continue
        s_, y_ = T[group] @ side_, T[group][:, :, 1]; s0, s1, y0, y1 = s_.min(1), s_.max(1), y_.min(1), y_.max(1)
        # separate buildings that happen to share a plane
        o = np.argsort(s0); reach_ = np.maximum.accumulate(s1[o]); runs = np.split(o, np.where(s0[o][1:] > reach_[:-1] + .3)[0] + 1)
        for run in runs:
            if area_[group[run]].sum() < 8: continue
            snap = lambda v: np.unique(np.round(v / .1).astype(int)) * .1
            xs_, ys_ = snap(np.r_[s0[run], s1[run]]), snap(np.r_[y0[run], y1[run]]); keep_x = np.r_[True, np.diff(xs_) > .24]; keep_y = np.r_[True, np.diff(ys_) > .24]; keep_x[-1] = keep_y[-1] = True; xs_, ys_ = xs_[keep_x], ys_[keep_y]
            if len(xs_) < 2 or len(ys_) < 2: continue
            mx_, my_ = (xs_[1:] + xs_[:-1]) / 2, (ys_[1:] + ys_[:-1]) / 2; mask = np.zeros((len(mx_), len(my_)), bool)
            for q in run: mask[np.searchsorted(mx_, s0[q] - .02):np.searchsorted(mx_, s1[q] + .02), np.searchsorted(my_, y0[q] - .02):np.searchsorted(my_, y1[q] + .02)] = True
            w_ = area_[group[run]] * ~glassy[group[run]]; plane = np.average(depth[np.searchsorted(ids, group[run])] if False else (T[group[run]] @ nn).mean(1), weights=w_ + 1e-6)
            for a, b, c, d in grow(mask):
                if (xs_[b] - xs_[a]) < 1.6 or (ys_[d] - ys_[c]) < 1.6 or (xs_[b] - xs_[a]) * (ys_[d] - ys_[c]) < 6: continue
                m_s, m_y = s_[run].mean(1), y_[run].mean(1); mine = group[run][(m_s > xs_[a]) & (m_s < xs_[b]) & (m_y > ys_[c]) & (m_y < ys_[d])]
                if area_[mine].sum() < .72 * (xs_[b] - xs_[a]) * (ys_[d] - ys_[c]): continue      # railings and frames have gaps
                facades.append((nn, side_, plane, xs_[a], xs_[b], ys_[c], ys_[d])); covered[mine] = True
span = np.array([(f[4] - f[3], f[6] - f[5]) for f in facades]); print('facades', len(facades), 'covering', covered.sum(), 'of', len(upright), 'triangles,', int(span.prod(1).sum()), 'square metres')
def arrange(dense):
    """Shelves: the right half beside the painted sheet, then the lower half."""
    place = {}; shelves = [(1024, 0, 1024, 1024), (0, 1024, 2048, 1024)]; k = 0; x, y, tallest = shelves[0][0], shelves[0][1], 0
    size_ = np.ceil(span * dense).astype(int) + 2 * PAD
    for f in np.argsort(-size_[:, 1]):
        w, h = size_[f]
        while True:
            bx, by_, bw, bh = shelves[k]
            if w > bw and k == 1: return None
            if x + w <= bx + bw and y + h <= by_ + bh: break
            if x > bx and w <= bw: x, y, tallest = bx, y + tallest, 0
            if y + h > by_ + bh or w > bw:
                k += 1
                if k > 1: return None
                x, y, tallest = shelves[k][0], shelves[k][1], 0
        place[f] = (x, y, w, h); x += w; tallest = max(tallest, h)
    return place
while (place := arrange(DENSE)) is None: DENSE *= .96
print('facade picture', round(DENSE, 2), 'texels a metre')
atlas = np.zeros((ATLAS, ATLAS, 3), np.float32); atlas[:1024, :1024] = solid; glow_ = np.zeros((ATLAS, ATLAS, 3), np.float32); glow_[:1024, :1024] = night
shell = np.where(wall)[0]; walls_only = tracer(T[shell]); per = np.zeros((len(T), 3, 2)); per[shell] = wall_uv.reshape(-1, 3, 2)
light_p, light_n, light_uv = [], [], []
for f, (x, y, w, h) in place.items():
    nn, side_, plane, a, b, c, d = facades[f]; SS = 2
    u = a + ((np.arange(w * SS) + .5) / SS - PAD) / DENSE; v = d - ((np.arange(h * SS) + .5) / SS - PAD) / DENSE; uu_, vv_ = np.meshgrid(np.clip(u, a + .02, b - .02), np.clip(v, c + .02, d - .02))
    o = nn * (plane + .8) + side_ * uu_.reshape(-1, 1); o[:, 1] = vv_.ravel(); r_ = walls_only.run(o.astype(np.float32), np.tile(-nn, (len(o), 1)).astype(np.float32), query='INTERSECT', output=1)
    tri, near_ = r_['primID'], (r_['tfar'] < 1.7) & (r_['primID'] >= 0); bu, bv = r_['u'][:, None], r_['v'][:, None]; q = per[shell[np.where(near_, tri, 0)]]; uv_ = q[:, 0] * (1 - bu - bv) + q[:, 1] * bu + q[:, 2] * bv
    px, py = np.clip(uv_[:, 0] * 1024, 0, 1023).astype(int), np.clip(uv_[:, 1] * 1024, 0, 1023).astype(int); col, gl = solid[py, px], night[py, px]
    if near_.any(): col = np.where(near_[:, None], col, np.median(col[near_], 0)); gl = np.where(near_[:, None], gl, 0)
    down_ = lambda i: i.reshape(h, SS, w, SS, 3).mean((1, 3)); atlas[y:y + h, x:x + w] = down_(col); glow_[y:y + h, x:x + w] = down_(gl)
    P4 = [nn * plane + side_ * s + np.array([0, t, 0]) for s, t in ((a, d), (a, c), (b, c), (b, d))]; U4 = [[(x + PAD + s * DENSE) / ATLAS, (y + PAD + t * DENSE) / ATLAS] for s, t in ((0, 0), (0, d - c), (b - a, d - c), (b - a, 0))]
    turn_ = np.dot(np.cross(P4[1] - P4[0], P4[2] - P4[0]), nn) > 0
    for t in ((0, 1, 2), (0, 2, 3)) if turn_ else ((0, 2, 1), (0, 3, 2)): light_p += [P4[k] for k in t]; light_uv += [U4[k] for k in t]
edge_ = np.linalg.norm(T - np.roll(T, 1, 1), axis=2).max(1); at_tower = np.hypot(T[:, :, 0].mean(1) - tower_[0], T[:, :, 2].mean(1) - tower_[1]) < 9
rest = wall & ~covered & (((area_ > 1.6) & (2 * area_ / edge_ > .7)) | (at_tower & (area_ > .15)) | is_car)      # rails and sills are finer than a hair at this size
print('kept solid', rest.sum(), 'triangles')
rp, ru = T[rest].reshape(-1, 3), per[rest].reshape(-1, 2) * .5; bp, bu_ = np.array(quads['p'], float), np.array(quads['uv'], float) * .5
lp = np.concatenate([np.array(light_p), rp, bp]); lu = np.concatenate([np.array(light_uv), ru, bu_]); p, uv, n, idx = weld(lp, lu, facing(lp)); parts['upright'] = (p, uv, n, idx)
Image.fromarray((np.clip(atlas, 0, 1) * 255 + .5).astype(np.uint8)).save(WORK + 'upright.png'); Image.fromarray((np.clip(glow_, 0, 1) * 255 + .5).astype(np.uint8)).resize((1024, 1024), Image.BOX).save(WORK + 'upright-night.png')

mid_x, mid_z = (bx0 + bx1) / 2, (bz0 + bz1) / 2
save = {}
for k, (p, uv, n, idx) in parts.items():
    a = p[idx]; bad = np.linalg.norm(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]), axis=1) < 1e-7; idx = idx[~bad]
    p = np.where([False, True, False], np.maximum(p, 0) * LIFT + np.minimum(p, 0), p)
    save[k + '_p'] = ((p - [mid_x, bb, mid_z]) * SCALE).astype(np.float32); save[k + '_uv'] = uv.astype(np.float32); save[k + '_i'] = idx.astype(np.uint32)
    if n is not None: n = n / [1, LIFT, 1]; save[k + '_n'] = (n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))).astype(np.float32)
    print(k, 'vertices', len(p), 'triangles', len(idx))
np.savez(WORK + 'parts.npz', **save)
json.dump({'centre': [mid_x, bb, mid_z], 'scale': SCALE, 'lift': LIFT, 'size': [(bx1 - bx0) * SCALE, (24 * LIFT - bb) * SCALE, (bz1 - bz0) * SCALE]}, open(WORK + 'frame.json', 'w'))
print('size', [(bx1 - bx0) * SCALE, (bz1 - bz0) * SCALE])
