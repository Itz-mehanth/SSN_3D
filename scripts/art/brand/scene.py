"""Ray-traces the link-preview picture: the real campus model, with the letters SSN standing in its trees.
   python3 scene.py out.exr scale samples   (needs what render.sh has already exported)"""
import bpy, json, math, os, sys
import numpy as np
from mathutils import Matrix, Vector
WORK = os.environ['BRAND_WORK'] + '/'; HERE = os.path.dirname(os.path.abspath(__file__)) + '/'; REPO = os.path.abspath(HERE + '../../..') + '/'
out, scale, spp = sys.argv[1], float(sys.argv[2]), int(sys.argv[3])
opt = dict(az=174, dist=138, up=32, side=-37, tan=.58, hor=.36, size=40, lx=-25, lz=-70, turn=0, sun=-1.0, el=.47)   # camera, letters and sun
opt.update({k: float(v) for k, v in (a.split('=') for a in sys.argv[4:] if '=' in a)})
W, H = 2400, 1260
STEP = lambda i: .17 + (.18 if i == 0 else .34 + (i - 1) * .16)   # terrace heights, from landmarks.ts
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene

def mat(name, build):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; build(t.nodes, t.links, t.nodes['Principled BSDF']); return m
def mesh(name, P, F, material=None, smooth=False):
    me = bpy.data.meshes.new(name); P = np.asarray(P, np.float32); F = np.asarray(F, np.int32)
    me.vertices.add(len(P)); me.vertices.foreach_set('co', P.ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel())
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, F.shape[1])); me.polygons.foreach_set('loop_total', np.full(len(F), F.shape[1]))
    me.update(calc_edges=True); me.polygons.foreach_set('use_smooth', np.full(len(F), smooth)); o = bpy.data.objects.new(name, me); S.collection.objects.link(o)
    if material: me.materials.append(material)
    return o
toB = lambda p: np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)      # three.js metres (y up, -z north) to Blender (z up)

# ---- camera: level, with the lens shifted down, so towers and letters stay upright
TX, TZ = 33.68, -59.91                                          # clock tower
az = math.radians(opt['az']); fx, fz = math.sin(az), -math.cos(az); look = Vector((-fx, fz, 0)); right = Vector((look.y, -look.x, 0))
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); S.collection.objects.link(co); S.camera = co
cam.sensor_width = 36; cam.lens = 18 / opt['tan']; cam.clip_end = 9000
eye = Vector((TX + fx * opt['dist'], -(TZ + fz * opt['dist']), opt['up'])) + right * opt['side']
co.location = eye; heading = math.atan2(look.y, look.x); co.rotation_euler = (math.pi / 2, 0, heading - math.pi / 2)
cam.shift_y = (opt['hor'] * H - H / 2) / W

# ---- buildings, paving, landmarks
D = WORK + 'data/'
P = np.fromfile(D + 'P.bin', np.float32).reshape(-1, 3); C = np.fromfile(D + 'C.bin', np.float32).reshape(-1, 3)
I = np.fromfile(D + 'I.bin', np.uint32).reshape(-1, 3); K = np.fromfile(D + 'K.bin', np.uint8)
def wall(n, l, p):
    c = n.new('ShaderNodeVertexColor'); c.layer_name = 'c'; t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = .5; t.inputs['Detail'].default_value = 6
    m = n.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = 'MULTIPLY'; m.inputs[0].default_value = .2
    l.new(c.outputs['Color'], m.inputs[6]); l.new(t.outputs['Color'], m.inputs[7]); l.new(m.outputs[2], p.inputs['Base Color']); p.inputs['Roughness'].default_value = .75
def glass(n, l, p): p.inputs['Base Color'].default_value = (.02, .045, .07, 1); p.inputs['Roughness'].default_value = .06; p.inputs['Specular IOR Level'].default_value = .9
for name, sel, build in (('solid', K != 200, wall), ('glass', K == 200, glass)):
    u, inv = np.unique(I[sel], return_inverse=True); o = mesh(name, toB(P[u]), inv.reshape(-1, 3), mat(name, build))
    ca = o.data.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.concatenate([C[u], np.ones((len(u), 1), np.float32)], 1).ravel())

# ---- the ground is the site's own ground, photographed from straight above
cap = json.load(open(WORK + 'mini/capture.json')); x0, z0, gw, gh = cap['x0'], cap['z0'], cap['size'][2], cap['size'][3]
def ground(n, l, p):
    t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(WORK + 'mini/above.png'); h = n.new('ShaderNodeHueSaturation'); h.inputs['Value'].default_value = 1.35; h.inputs['Saturation'].default_value = 1.12; l.new(t.outputs[0], h.inputs['Color']); l.new(h.outputs[0], p.inputs['Base Color']); p.inputs['Roughness'].default_value = .95; p.inputs['Specular IOR Level'].default_value = .2
g = mesh('ground', [(x0, -z0 - gh, .1), (x0 + gw, -z0 - gh, .1), (x0 + gw, -z0, .1), (x0, -z0, .1)], [[0, 1, 2, 3]], mat('ground', ground))
g.data.uv_layers.new(name='uv').data.foreach_set('uv', [0, 0, 1, 0, 1, 1, 0, 1])
def plain(n, l, p):
    t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = .006; t.inputs['Detail'].default_value = 9; r = n.new('ShaderNodeValToRGB'); a, b = r.color_ramp.elements
    a.color, a.position, b.color, b.position = (.035, .06, .016, 1), .38, (.16, .16, .06, 1), .64
    q = n.new('ShaderNodeNewGeometry'); l.new(q.outputs['Position'], t.inputs['Vector']); l.new(t.outputs[0], r.inputs[0]); l.new(r.outputs[0], p.inputs['Base Color']); p.inputs['Roughness'].default_value = 1
R = 7000; mesh('plain', [(-R, -R, -.3), (R, -R, -.3), (R, R, -.3), (-R, R, -.3)], [[0, 1, 2, 3]], mat('plain', plain))
world = json.load(open(REPO + 'apps/web/public/world/phase-1/world.json'))
def water(n, l, p):
    p.inputs['Base Color'].default_value = (.02, .10, .15, 1); p.inputs['Roughness'].default_value = .05; p.inputs['IOR'].default_value = 1.333
    q = n.new('ShaderNodeNewGeometry'); t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = .35; t.inputs['Detail'].default_value = 5; b = n.new('ShaderNodeBump'); b.inputs['Distance'].default_value = .12
    l.new(q.outputs['Position'], t.inputs['Vector']); l.new(t.outputs[0], b.inputs['Height']); l.new(b.outputs[0], p.inputs['Normal'])
wet = mat('water', water)
lake = bpy.data.curves.new('lake', 'CURVE'); lake.dimensions = '2D'; lake.fill_mode = 'BOTH'; sp = lake.splines.new('POLY'); sp.points.add(len(world['lake']) - 1); sp.use_cyclic_u = True
for q, (x, z) in zip(sp.points, world['lake']): q.co = (x, -z, 0, 1)
o = bpy.data.objects.new('lake', lake); o.location.z = .16; S.collection.objects.link(o); lake.materials.append(wet)

# ---- traffic on the main road, keeping left
road = np.array(next(l for r in json.load(open(REPO + 'apps/web/public/world/phase-1/campus.json'))['driveRoads'] for l in r['lines'] if r['id'] == 'way/384463571'))
def car_paint(n, l, p):
    c = n.new('ShaderNodeVertexColor'); c.layer_name = 'c'; l.new(c.outputs['Color'], p.inputs['Base Color']); l.new(c.outputs['Alpha'], p.inputs['Roughness']); p.inputs['Coat Weight'].default_value = .5; p.inputs['Coat Roughness'].default_value = .08
shiny = mat('vehicle', car_paint); V = json.load(open(D + 'vehicles.json')); models = {}
for name, q in V.items():
    p = np.array(q['P'], np.float32).reshape(-1, 3); o = mesh(name, toB(p), np.arange(len(p)).reshape(-1, 3), shiny); o.data.color_attributes.new('c', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.repeat(np.array(q['C'], np.float32).reshape(-1, 4), 3, 0).ravel()); S.collection.objects.unlink(o); models[name] = o.data
def drive(name, x, west):
    i = int(np.searchsorted(road[:, 0], x)) - 1; a, b = road[i], road[i + 1]; t = (x - a[0]) / (b[0] - a[0]); at = a + (b - a) * t; d = (b - a) / np.linalg.norm(b - a) * (-1 if west else 1)
    left = np.array([d[1], -d[0]]); at = at + left * 1.95; o = bpy.data.objects.new(name, models[name]); o.location = (at[0], -at[1], .22); o.rotation_euler = (0, 0, math.atan2(-d[1], d[0]) + math.pi / 2); S.collection.objects.link(o)
for name, x, west in (('bus', -30, 0), ('auto', -52, 1), ('orange', -8, 1), ('white', -72, 0), ('red', -66, 1), ('blue', 10, 0), ('auto', 24, 0), ('white', 40, 1), ('red', 62, 0), ('blue', 84, 1)): drive(name, x, west)

# ---- trees
def leaf(n, l, p):
    t = n.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(D + 'foliage.png'); info = n.new('ShaderNodeObjectInfo'); hs = n.new('ShaderNodeHueSaturation'); rm = n.new('ShaderNodeMapRange')
    rm.inputs['To Min'].default_value = 1.0; rm.inputs['To Max'].default_value = 1.95; l.new(info.outputs['Random'], rm.inputs['Value']); l.new(rm.outputs[0], hs.inputs['Value']); hs.inputs['Saturation'].default_value = 1.05; l.new(t.outputs['Color'], hs.inputs['Color'])
    ao = n.new('ShaderNodeVertexColor'); ao.layer_name = 't'; mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = .5; l.new(hs.outputs[0], mx.inputs[6]); l.new(ao.outputs['Color'], mx.inputs[7])
    l.new(mx.outputs[2], p.inputs['Base Color']); p.inputs['Roughness'].default_value = .62; p.inputs['Specular IOR Level'].default_value = .25
    tr = n.new('ShaderNodeBsdfTranslucent'); l.new(mx.outputs[2], tr.inputs['Color']); ms = n.new('ShaderNodeMixShader'); ms.inputs[0].default_value = .42; l.new(p.outputs[0], ms.inputs[1]); l.new(tr.outputs[0], ms.inputs[2])
    tp = n.new('ShaderNodeBsdfTransparent'); al = n.new('ShaderNodeMixShader'); gt = n.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = .42; l.new(t.outputs['Alpha'], gt.inputs[0]); l.new(gt.outputs[0], al.inputs[0]); l.new(tp.outputs[0], al.inputs[1]); l.new(ms.outputs[0], al.inputs[2]); l.new(al.outputs[0], n['Material Output'].inputs[0])
green = mat('leaf', leaf); T = json.load(open(D + 'trees.json')); proto = {}
for name, t in T.items():
    p = np.array(t['p'], np.float32).reshape(-1, 3); nn = np.array(t['n'], np.float32).reshape(-1, 3); o = mesh('tree_' + name, toB(p), np.array(t['i']).reshape(-1, 3), green, True); me = o.data
    li = np.zeros(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); me.uv_layers.new(name='uv').data.foreach_set('uv', np.array(t['uv'], np.float32).reshape(-1, 2)[li].ravel())
    tone = np.array(t['t'], np.float32).reshape(-1, 2)[:, 0]; me.color_attributes.new('t', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.stack([tone, tone, tone, np.ones_like(tone)], 1).ravel())
    me.normals_split_custom_set_from_vertices(toB(nn).tolist()); S.collection.objects.unlink(o); proto[name] = me
F = np.fromfile(D + 'forest.bin', np.float32).reshape(-1, 6); wood = bpy.data.collections.new('forest'); S.collection.children.link(wood)

# ---- the letters: as wide as a hall, standing on the ground with trees around their feet
font = bpy.data.fonts.load(WORK + 'sans700.ttf'); cu = bpy.data.curves.new('ssn', 'FONT'); cu.body = 'SSN'; cu.font = font; cu.align_x = 'CENTER'; cu.size = opt['size'] / .7; cu.extrude = opt['size'] * .09; cu.bevel_depth = opt['size'] * .006; cu.bevel_resolution = 3; cu.space_character = .97; cu.resolution_u = 24
letters = bpy.data.objects.new('ssn', cu); S.collection.objects.link(letters)
spot = Vector((TX, -TZ, 0)) + look * -opt['lx'] + right * opt['lz']; letters.location = spot + Vector((0, 0, 1.2)); letters.rotation_euler = (math.pi / 2, 0, heading - math.pi / 2 + math.radians(opt['turn']))
def paint(n, l, p): p.inputs['Base Color'].default_value = (.80, .81, .82, 1); p.inputs['Roughness'].default_value = .42
cu.materials.append(mat('paint', paint)); bpy.context.view_layer.update()
half = letters.dimensions.x / 2; print('letters', [round(v, 1) for v in letters.dimensions])

n = 0
for x, z, h, c, yaw, s in F:
    v = Vector((x, -z, 0)) - Vector((eye.x, eye.y, 0)); a, b = v.dot(look), v.dot(right)
    if a < 6 or a > 1500 or abs(b) > a * opt['tan'] * 1.12 + 30: continue
    q = Vector((x, -z, 0)) - spot; u, w = q.dot(look), q.dot(right)
    if abs(w) < half + c * .3 and abs(u) < opt['size'] * .1 + c * .42: continue                        # nothing grows through the letters
    if abs(w) < half + 4 and -60 < u < 0 and h > 9 and (x - TX) ** 2 + (z - TZ) ** 2 > 0: h *= 9 / h; c *= .8   # and only low trees in front of them
    o = bpy.data.objects.new('t', proto[world['species'][int(s)]]); o.matrix_world = Matrix.Translation((x, -z, .1)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Diagonal((c, c, h, 1)); wood.objects.link(o); n += 1
# clipped hedges in the tower's two rings of beds, laid out as in landmarks.ts
import random; random.seed(3)
for inner, outer, level, gap in ((21.05, 23.45, 5, .2), (14.75, 17.25, 11, .26)):
    for q in range(8):
        a0, a1, r = q * math.pi / 4 + gap / 2, (q + 1) * math.pi / 4 - gap / 2, inner + .4
        while r < outer - .2:
            a = a0 + .4 / r
            while a < a1:
                kind = 'hedge' if r > outer - 1 else 'flower' if (int(a * 9) + q) % 3 == 0 else 'croton'
                o = bpy.data.objects.new('t', proto[kind]); o.matrix_world = Matrix.Translation((TX + math.cos(a) * r, -(TZ + math.sin(a) * r), STEP(level) + .26)) @ Matrix.Rotation(random.random() * 6, 4, 'Z') @ Matrix.Diagonal((1.05, 1.05, .66, 1)); wood.objects.link(o); a += .78 / r
            r += .78
print('trees', n)

# ---- light: the loading screen's own cloudscape and a low warm sun
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; nn, l = w.node_tree.nodes, w.node_tree.links
env = nn.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(WORK + 'pano.exr'); mp = nn.new('ShaderNodeMapping'); tc = nn.new('ShaderNodeTexCoord'); l.new(tc.outputs['Generated'], mp.inputs[0]); l.new(mp.outputs[0], env.inputs[0]); l.new(env.outputs[0], nn['Background'].inputs[0]); mp.inputs['Rotation'].default_value = (0, 0, -heading)
sd = (look * math.cos(opt['sun'] + math.pi * 0) * -1 + right * math.sin(opt['sun'])).normalized() * math.cos(opt['el']) + Vector((0, 0, math.sin(opt['el'])))
L = bpy.data.lights.new('sun', 'SUN'); L.energy = 6.2; L.angle = math.radians(.8); L.color = (1, .84, .62); lo = bpy.data.objects.new('sun', L); lo.rotation_euler = sd.to_track_quat('Z', 'Y').to_euler(); S.collection.objects.link(lo)

v = S.view_layers[0]; v.use_pass_mist = True; w.mist_settings.start = 60; w.mist_settings.depth = 3000; w.mist_settings.falloff = 'LINEAR'
S.render.resolution_x, S.render.resolution_y, S.render.resolution_percentage = W, H, int(scale * 100); S.render.engine = 'CYCLES'; c = S.cycles; c.device = 'CPU'; c.samples = spp; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
c.use_adaptive_sampling = True; c.adaptive_threshold = .02; c.max_bounces = 7; c.transparent_max_bounces = 24; c.diffuse_bounces = 3; c.glossy_bounces = 2; c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 6
S.render.film_transparent = True; S.view_settings.view_transform = 'Raw'; f = S.render.image_settings
try: f.media_type = 'MULTI_LAYER_IMAGE'
except Exception: pass
f.file_format = 'OPEN_EXR_MULTILAYER'; f.color_depth = '16'; S.render.filepath = out; S.render.threads_mode = 'FIXED'; S.render.threads = 2
bpy.ops.render.render(write_still=True)
