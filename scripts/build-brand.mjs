// Turns the SVG marks into the bitmap icons that phones and older browsers ask for.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
const file = (name) => fileURLToPath(new URL(`../apps/web/public/brand/${name}`, import.meta.url))
for (const [source, name, size] of [
  ['favicon.svg', 'icon-48.png', 48],
  ['icon-square.svg', 'icon-180.png', 180], // iPhone rounds the corners itself
  ['mark.svg', 'icon-192.png', 192], ['mark.svg', 'icon-512.png', 512],
  ['icon-maskable.svg', 'icon-maskable-512.png', 512], // Android may crop this to a circle
]) await sharp(file(source), { density: 144 }).resize(size, size).png({ compressionLevel: 9 }).toFile(file(name))
