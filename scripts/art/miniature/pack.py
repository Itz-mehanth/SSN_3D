"""Packs what build.py made into campus.glb (web and Android) and campus.usdz (iPhone and iPad)."""
import json, os, struct, sys
import numpy as np
from PIL import Image
WORK = os.environ.get('MINI_WORK', os.path.join(os.path.abspath(os.sep), 'tmp', 'ssn-mini', 'work')) + '/'
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..')) + '/'
OUT = REPO + 'apps/web/public/ar/'; os.makedirs(OUT, exist_ok=True)
Z = np.load(WORK + 'parts.npz'); frame = json.load(open(WORK + 'frame.json'))
def jpeg(name, q, size=None):
    im = Image.open(WORK + name + '.png').convert('RGB')
    if size: im = im.resize(size, Image.LANCZOS)
    im.save(WORK + name + '.jpg', quality=q, subsampling=0 if name == 'upright' else 2, optimize=True); return WORK + name + '.jpg'
SURFACES = [('ground', 'ground', None, 'rough'), ('upright', 'upright', .8, None), ('trees', 'leaves', .95, None), ('small', 'leaves', .95, None)]

def glb(path):
    images = [jpeg('ground', 96), jpeg('upright', 96), jpeg('leaves', 95), jpeg('rough', 80)]; which = {'ground': 0, 'upright': 1, 'leaves': 2, 'rough': 3}
    blob, views, acc, meshes, nodes, mats = bytearray(), [], [], [], [], []
    def view(b, target=None):
        while len(blob) % 4: blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(b), **({'target': target} if target else {})}); blob.extend(b); return len(views) - 1
    def accessor(a, kind, target, **kw):
        ct = {np.dtype('float32'): 5126, np.dtype('uint32'): 5125, np.dtype('uint16'): 5123}[a.dtype]; acc.append({'bufferView': view(a.tobytes(), target), 'componentType': ct, 'count': len(a), 'type': kind, **kw}); return len(acc) - 1
    for name, tex, rough, rtex in SURFACES:
        k = name + '_light' if tex == 'leaves' else name; p, uv, i = Z[k + '_p'], Z[k + '_uv'], Z[k + '_i']
        at = {'POSITION': accessor(p, 'VEC3', 34962, min=p.min(0).tolist(), max=p.max(0).tolist()), 'TEXCOORD_0': accessor(uv.astype(np.float32), 'VEC2', 34962)}
        if k + '_n' in Z: at['NORMAL'] = accessor(Z[k + '_n'], 'VEC3', 34962)
        pbr = {'baseColorTexture': {'index': which[tex]}, 'metallicFactor': 0, 'roughnessFactor': 1 if rtex else rough}
        if rtex: pbr['metallicRoughnessTexture'] = {'index': which[rtex]}
        mats.append({'name': name, 'pbrMetallicRoughness': pbr, 'doubleSided': False})
        meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': accessor(i.reshape(-1), 'SCALAR', 34963), 'material': len(mats) - 1}]}); nodes.append({'name': name, 'mesh': len(meshes) - 1})
    imgs = [{'bufferView': view(open(f, 'rb').read()), 'mimeType': 'image/jpeg'} for f in images]
    while len(blob) % 4: blob.append(0)
    doc = {'asset': {'version': '2.0', 'generator': 'SSN World', 'copyright': 'Map data (c) OpenStreetMap contributors, ODbL'}, 'scene': 0, 'scenes': [{'name': 'SSN World', 'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': mats, 'accessors': acc, 'bufferViews': views,
           'buffers': [{'byteLength': len(blob)}], 'images': imgs, 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}], 'textures': [{'source': i, 'sampler': 0} for i in range(len(imgs))]}
    j = json.dumps(doc, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob)); print(path, os.path.getsize(path) / 1e6)

BUDGET = 6.4e6
def usdz(path):
    # Apple's viewer takes no compressed geometry, so the pictures give way until the file is small enough.
    for q in range(90, 58, -4):
        pack_usdz(path, q)
        if os.path.getsize(path) <= BUDGET: return print(path, os.path.getsize(path) / 1e6, 'MB at picture quality', q)
    sys.exit(f'campus.usdz is {os.path.getsize(path) / 1e6} MB, over the budget')
def pack_usdz(path, q_):
    from pxr import Gf, Sdf, Usd, UsdGeom, UsdShade, UsdUtils, Vt
    work = WORK + 'usd/'; os.makedirs(work, exist_ok=True)
    for n, q in (('ground', q_), ('upright', q_), ('leaves', q_), ('rough', 70)): os.replace(jpeg(n, q), work + n + '.jpg')
    file = work + 'campus.usdc'
    if os.path.exists(file): os.remove(file)
    stage = Usd.Stage.CreateNew(file); UsdGeom.SetStageUpAxis(stage, UsdGeom.Tokens.y); UsdGeom.SetStageMetersPerUnit(stage, 1)
    root = UsdGeom.Xform.Define(stage, '/SSN_World'); stage.SetDefaultPrim(root.GetPrim()); root.GetPrim().SetAssetInfoByKey('name', 'SSN World'); UsdGeom.Scope.Define(stage, '/SSN_World/Looks')
    def material(name, rough, tex=None, rtex=None, colour=None):
        m = UsdShade.Material.Define(stage, f'/SSN_World/Looks/{name}'); s = UsdShade.Shader.Define(stage, f'{m.GetPath()}/surface'); s.CreateIdAttr('UsdPreviewSurface')
        s.CreateInput('metallic', Sdf.ValueTypeNames.Float).Set(0.0); r = s.CreateInput('roughness', Sdf.ValueTypeNames.Float); r.Set(float(rough)); d = s.CreateInput('diffuseColor', Sdf.ValueTypeNames.Color3f)
        if colour: d.Set(Gf.Vec3f(*colour))
        if tex:
            st = UsdShade.Shader.Define(stage, f'{m.GetPath()}/st'); st.CreateIdAttr('UsdPrimvarReader_float2'); st.CreateInput('varname', Sdf.ValueTypeNames.String).Set('st'); st.CreateOutput('result', Sdf.ValueTypeNames.Float2)
            def sample(file_, out, kind, space):
                t = UsdShade.Shader.Define(stage, f'{m.GetPath()}/{file_}'); t.CreateIdAttr('UsdUVTexture'); t.CreateInput('file', Sdf.ValueTypeNames.Asset).Set(f'./{file_}.jpg'); t.CreateInput('sourceColorSpace', Sdf.ValueTypeNames.Token).Set(space)
                for w in ('wrapS', 'wrapT'): t.CreateInput(w, Sdf.ValueTypeNames.Token).Set('clamp')
                t.CreateInput('st', Sdf.ValueTypeNames.Float2).ConnectToSource(st.ConnectableAPI(), 'result'); t.CreateOutput(out, kind); return t
            d.ConnectToSource(sample(tex, 'rgb', Sdf.ValueTypeNames.Float3, 'sRGB').ConnectableAPI(), 'rgb')
            if rtex: r.ConnectToSource(sample(rtex, 'g', Sdf.ValueTypeNames.Float, 'raw').ConnectableAPI(), 'g')
        m.CreateSurfaceOutput().ConnectToSource(s.ConnectableAPI(), 'surface'); return m
    def mesh(where, p, idx, look, uv=None, n=None, double=False):
        g = UsdGeom.Mesh.Define(stage, where); g.CreateSubdivisionSchemeAttr(UsdGeom.Tokens.none); g.CreatePointsAttr(Vt.Vec3fArray.FromNumpy(np.ascontiguousarray(p, np.float32))); g.CreateFaceVertexCountsAttr(Vt.IntArray.FromNumpy(np.full(len(idx), 3, np.int32))); g.CreateFaceVertexIndicesAttr(Vt.IntArray.FromNumpy(np.ascontiguousarray(idx.reshape(-1), np.int32)))
        g.CreateExtentAttr(Vt.Vec3fArray([Gf.Vec3f(*map(float, p.min(0))), Gf.Vec3f(*map(float, p.max(0)))])); g.CreateDoubleSidedAttr(double)
        if n is not None: g.CreateNormalsAttr(Vt.Vec3fArray.FromNumpy(np.ascontiguousarray(n, np.float32))); g.SetNormalsInterpolation(UsdGeom.Tokens.vertex)
        if uv is not None:
            t = np.ascontiguousarray(np.column_stack([uv[:, 0], 1 - uv[:, 1]]), np.float32); UsdGeom.PrimvarsAPI(g).CreatePrimvar('st', Sdf.ValueTypeNames.TexCoord2fArray, UsdGeom.Tokens.vertex).Set(Vt.Vec2fArray.FromNumpy(t))
        UsdShade.MaterialBindingAPI.Apply(g.GetPrim()).Bind(look); return g
    for name, tex, rough, rtex in SURFACES:
        k = name + '_light' if tex == 'leaves' else name; mesh(f'/SSN_World/{name}', Z[k + '_p'], Z[k + '_i'], material(name, .9 if rtex else rough, tex, rtex), Z[k + '_uv'], Z[k + '_n'])
    # Cars drive their loops: two minutes a lap, so the end of the film meets its beginning.
    life = json.load(open(OUT + 'life.json')); LAP, FPS, STEP = 120, 24, 12; stage.SetTimeCodesPerSecond(FPS); stage.SetFramesPerSecond(FPS); stage.SetStartTimeCode(0); stage.SetEndTimeCode(LAP * FPS)
    s = life['scale']; c = np.array(life['centre']); linear = lambda h: [float((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (1, 3, 5)]
    looks = [material(f'paint{i}', .35, colour=linear(h)) for i, h in enumerate(['#e9e9e6', '#b7babd', '#7b1f23', '#23303f', '#24506f', '#e9b411'])]
    def box(x, y0, y1, z0, z1):
        v = np.array([[a, b, d] for a in (-x, x) for b in (y0, y1) for d in (z0, z1)]); q = np.array([[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]); p = v[q].reshape(-1, 3); a = v[q]; n = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); return p, np.repeat(n / np.linalg.norm(n, axis=1, keepdims=True), 4, 0), np.concatenate([[[4 * k, 4 * k + 1, 4 * k + 2], [4 * k, 4 * k + 2, 4 * k + 3]] for k in range(6)])
    a, b = box(1, .3, 1.3, -2.2, 2.2), box(.9, 1.3, 2, -1.35, .95); P = np.concatenate([a[0], b[0]]) * s; N = np.concatenate([a[1], b[1]]); I = np.concatenate([a[2], b[2] + 24]); UsdGeom.Xform.Define(stage, '/SSN_World/traffic'); k = 0
    for route in life['routes']:
        r = np.array(route).reshape(-1, 2); r = np.vstack([r, r[:1]]); d = np.r_[0, np.cumsum(np.hypot(*np.diff(r, axis=0).T))]
        for i in range(max(2, round(d[-1] / 480))):
            t = np.arange(0, LAP * FPS + 1, STEP); along = (t / (LAP * FPS) + i / max(2, round(d[-1] / 480)) + k * .013) % 1 * d[-1]; j = np.clip(np.searchsorted(d, along, 'right') - 1, 0, len(r) - 2); f = (along - d[j]) / np.maximum(1e-6, d[j + 1] - d[j]); q = r[j] + (r[j + 1] - r[j]) * f[:, None]
            yaw = np.degrees(np.unwrap(np.arctan2(*(r[j + 1] - r[j]).T))); x = UsdGeom.Xform.Define(stage, f'/SSN_World/traffic/car{k}'); move, turn = x.AddTranslateOp(), x.AddRotateYOp()
            for tt, (px, pz), w in zip(t.tolist(), q.tolist(), yaw.tolist()): move.Set(Gf.Vec3d((px - c[0]) * s, (.2 - c[1]) * s, (pz - c[2]) * s), tt); turn.Set(w, tt)
            mesh(f'/SSN_World/traffic/car{k}/body', P, I, looks[k * 5 % 6], n=N); k += 1
    stage.GetRootLayer().Save()
    if os.path.exists(path): os.remove(path)
    here = os.getcwd(); os.chdir(work); print('packed', UsdUtils.CreateNewARKitUsdzPackage(Sdf.AssetPath('campus.usdc'), path)); os.chdir(here)
    from pxr import UsdValidation
    registry = UsdValidation.ValidationRegistry(); tests = registry.GetOrLoadAllValidators(); found = UsdValidation.ValidationContext(tests).Validate(Usd.Stage.Open(path))
    print(len(tests), 'checks'); [print(e.GetType(), e.GetName(), e.GetMessage()[:200]) for e in found[:12]]; print(path, os.path.getsize(path) / 1e6, 'MB', k, 'cars')
if __name__ == '__main__':
    if 'usdz' in sys.argv: usdz(OUT + 'campus.usdz')
    else: glb(WORK + 'campus-raw.glb')
