// Shrinks campus-raw.glb: WebP pictures and meshopt geometry for the web page, Draco for Google's viewer.
import { statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, EXTTextureWebP, KHRDracoMeshCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { draco, prune, quantize, reorder, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import draco3d from 'draco3dgltf'
import sharp from 'sharp'
import { OUT, WORK } from './places.mjs'
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRDracoMeshCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'draco3d.encoder': await draco3d.createEncoderModule() })

/** Most the files may weigh: what they weighed before, so a denser campus never makes the page slower to open. */
const BUDGET = { web: 2.3e6, android: 3.4e6 }
/** Presses the pictures a little harder each time until the file fits. */
async function fit(doc, name, format, from, budget) {
  const pictures = doc.getRoot().listTextures().map((t) => [t, t.getImage()])
  for (let quality = from; quality >= 52; quality -= 4) {
    for (const [t, source] of pictures) { t.setImage(new Uint8Array(await (format === 'webp' ? sharp(source).webp({ quality, effort: 6 }) : sharp(source).jpeg({ quality, mozjpeg: true })).toBuffer())); t.setMimeType(`image/${format}`) }
    if (format === 'webp') doc.createExtension(EXTTextureWebP).setRequired(true)
    const bytes = await io.writeBinary(doc)
    if (bytes.byteLength <= budget) { writeFileSync(path.join(OUT, name), bytes); return console.log(name, 'picture quality', quality) }
  }
  throw new Error(`${name} does not fit in ${budget / 1e6} MB`)
}
const web = await io.read(path.join(WORK, 'campus-raw.glb'))
// The page draws the painted light as it is, so it needs no normals and no roughness.
for (const mesh of web.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) p.setAttribute('NORMAL', null)
for (const m of web.getRoot().listMaterials()) m.setMetallicRoughnessTexture(null)
await web.transform(prune(), weld(), reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 15, quantizeTexcoord: 16, quantizeNormal: 8 }))
web.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
await fit(web, 'campus.glb', 'webp', 84, BUDGET.web)
const android = await io.read(path.join(WORK, 'campus-raw.glb'))
await android.transform(draco({ quantizePosition: 14, quantizeTexcoord: 13, quantizeNormal: 8 }))
await fit(android, 'campus-android.glb', 'jpeg', 88, BUDGET.android)
await sharp(path.join(WORK, 'upright-night.png')).webp({ quality: 70 }).toFile(path.join(OUT, 'night.webp'))
for (const f of ['campus.glb', 'campus-android.glb', 'night.webp']) console.log(f, (statSync(path.join(OUT, f)).size / 1e6).toFixed(2) + ' MB')
