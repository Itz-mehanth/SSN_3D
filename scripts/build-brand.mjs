import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
const source = fileURLToPath(new URL('../apps/web/public/brand/social-preview.svg', import.meta.url))
const output = fileURLToPath(new URL('../apps/web/public/brand/social-preview.png', import.meta.url))
await sharp(source, { density: 144 }).resize(1200, 630).png().toFile(output)
