// Shrinks campus-raw.glb: WebP pictures and meshopt geometry for the web page, Draco for Google's viewer.
import { statSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, EXTTextureWebP, KHRDracoMeshCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { draco, quantize, reorder, textureCompress, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import draco3d from 'draco3dgltf'
import sharp from 'sharp'
const WORK = (process.env.MINI_WORK ?? '/tmp/ssn-miniature') + '/', OUT = new URL('../../../apps/web/public/ar/', import.meta.url).pathname
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRDracoMeshCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'draco3d.encoder': await draco3d.createEncoderModule() })

const web = await io.read(WORK + 'campus-raw.glb')
for (const mesh of web.getRoot().listMeshes()) if (mesh.getName() !== 'trees') for (const p of mesh.listPrimitives()) p.setAttribute('NORMAL', null) // flat faces need none
await web.transform(weld(), reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 15, quantizeTexcoord: 16, quantizeNormal: 8 }), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82, effort: 6 }))
web.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
await io.write(OUT + 'campus.glb', web)
const android = await io.read(WORK + 'campus-raw.glb')
await android.transform(draco({ quantizePosition: 14, quantizeTexcoord: 13, quantizeNormal: 8 }))
await io.write(OUT + 'campus-android.glb', android)
await sharp(WORK + 'night.png').webp({ quality: 60 }).toFile(OUT + 'night.webp')
for (const f of ['campus.glb', 'campus-android.glb', 'night.webp']) console.log(f, (statSync(OUT + f).size / 1e6).toFixed(2) + ' MB')
