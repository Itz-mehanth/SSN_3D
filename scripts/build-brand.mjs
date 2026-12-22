import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
const source = fileURLToPath(new URL('../apps/web/public/brand/social-preview.svg', import.meta.url))
const output = fileURLToPath(new URL('../apps/web/public/brand/social-preview.png', import.meta.url))
await sharp(source, { density: 144 }).resize(1200, 630).png().toFile(output)

const icon = fileURLToPath(new URL('../apps/web/public/brand/favicon.svg', import.meta.url))
for (const size of [192,512]) {
  await sharp(icon,{density:288}).resize(size,size,{fit:'contain',background:'#101D3D'}).flatten({background:'#101D3D'}).png().toFile(fileURLToPath(new URL(`../apps/web/public/brand/icon-${size}.png`,import.meta.url)))
}
