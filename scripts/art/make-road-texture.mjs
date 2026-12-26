// Puts photographed asphalt (Poly Haven asphalt_02, CC0) into the red channel of asphalt.webp.
// Green and blue keep the large-scale wear drawn by make-textures.py. Run after it:
//   node scripts/art/make-road-texture.mjs <folder holding asphalt_02_c.jpg>
import sharp from 'sharp'

const folder = process.argv[2]
if (!folder) throw new Error('Give the folder that holds asphalt_02_c.jpg')
const file = new URL('../../apps/web/public/world-art/asphalt.webp', import.meta.url)
const size = 1024
const { readFile, writeFile } = await import('node:fs/promises')

const old = await sharp(await readFile(file)).removeAlpha().raw().toBuffer()
const photo = await sharp(`${folder}/asphalt_02_c.jpg`).resize(size, size).greyscale().raw().toBuffer()
let sum = 0, squares = 0
for (const v of photo) { sum += v; squares += v * v }
const mean = sum / photo.length, deviation = Math.sqrt(squares / photo.length - mean * mean)
// The shaders expect grain centred on one half with this spread; packing softens it, so it goes in stronger.
const out = Buffer.from(old)
for (let i = 0; i < photo.length; i++) out[i * 3] = Math.max(0, Math.min(255, Math.round(127 + (photo[i] - mean) / deviation * 62)))
const packed = await sharp(out, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 80, smartSubsample: true }).toBuffer()
await writeFile(file, packed)
console.log(`asphalt.webp ${Math.round(packed.length / 1024)} kB`)
