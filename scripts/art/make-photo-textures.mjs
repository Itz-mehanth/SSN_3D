// Builds the leaf atlas, ground photographs and cloud map from CC0 Poly Haven pictures.
//   node scripts/art/make-photo-textures.mjs <download folder>
// Downloads what is missing into that folder first. Run it only when the art changes; the results are committed.
import { mkdir, readFile, writeFile, access } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const root = resolve(import.meta.dirname, '../..'), cache = resolve(process.argv[2] ?? join(root, 'data/raw/poly-haven')), out = join(root, 'apps/web/public/world-art')
await mkdir(cache, { recursive: true })
const headers = { 'User-Agent': 'campus-map-build/1.0' }
/** asset, map name in the Poly Haven API, size, format */
async function picture(asset, map, size = '1k', type = 'jpg') {
  const file = join(cache, `${asset}-${map}-${size}.${type}`)
  try { await access(file) } catch {
    const files = await (await fetch(`https://api.polyhaven.com/files/${asset}`, { headers })).json()
    const reply = await fetch(map === 'tonemapped' ? files.tonemapped.url : files[map][size][type].url, { headers })
    if (!reply.ok) throw new Error(`${asset} ${map}: HTTP ${reply.status}`)
    await writeFile(file, Buffer.from(await reply.arrayBuffer()))
  }
  return file
}
const leaves = { island: ['island_tree_01', 'leaves_diff', 'leaves_alpha'], jacaranda: ['jacaranda_tree', 'leaves_diff', 'leaves_alpha'], shrub: ['shrub_01', 'Diffuse', 'Alpha'], round: ['shrub_03', 'Diffuse', 'Alpha'] }
const [cut, bark, palm, lawn, soil, litter, sky] = await Promise.all([
  Promise.all(Object.entries(leaves).map(async ([name, [asset, colour, alpha]]) => {
    const [c, a] = await Promise.all([picture(asset, colour, '2k', 'png'), picture(asset, alpha, '2k', 'png')])
    const size = 1024, [rgba, mask] = await Promise.all([sharp(c).resize(size, size).removeAlpha().ensureAlpha().raw().toBuffer(), sharp(a).resize(size, size).extractChannel(0).raw().toBuffer()])
    for (let i = 0; i < mask.length; i++) rgba[i * 4 + 3] = mask[i]
    return [name, `data:image/png;base64,${(await sharp(rgba, { raw: { width: size, height: size, channels: 4 } }).png().toBuffer()).toString('base64')}`]
  })),
  picture('bark_brown_02', 'Diffuse'), picture('palm_tree_bark', 'Diffuse'), picture('leafy_grass', 'Diffuse'), picture('red_laterite_soil_stones', 'Diffuse'), picture('forest_leaves_03', 'Diffuse'),
  picture('kloofendal_48d_partly_cloudy_puresky', 'tonemapped'),
])
const url = async (file, w, h) => `data:image/png;base64,${(await sharp(file).resize(w, h).png().toBuffer()).toString('base64')}`

// The drawn atlas still supplies palm fronds, fans, grass tufts and blossom.
const drawn = join(cache, 'foliage-drawn.webp')
try { await access(drawn) } catch { await writeFile(drawn, await readFile(join(out, 'foliage.webp'))) }

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
const atlas = await page.evaluate(async ({ cut, drawn, bark, palm }) => {
  const load = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i }
  let state = 603110
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 }, between = (a, b) => a + (b - a) * random()
  const sheet = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })] }
  /** Every separate leaf in a photograph, cut to its own canvas and turned so its stalk points down. */
  const pieces = {}
  for (const [name, src] of cut) {
    const [c, x] = sheet(1024), S = 1024; x.drawImage(await load(src), 0, 0)
    const { data } = x.getImageData(0, 0, S, S), seen = new Uint8Array(S * S), found = []
    for (let start = 0; start < S * S; start++) {
      if (seen[start] || data[start * 4 + 3] < 128) continue
      const stack = [start], own = []; seen[start] = 1
      let x0 = S, x1 = 0, y0 = S, y1 = 0
      while (stack.length) { const i = stack.pop(), px = i % S, py = i / S | 0; own.push(i); x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py)
        for (const j of [px && i - 1, px < S - 1 && i + 1, i - S, i + S]) if (j > 0 && j < S * S && !seen[j] && data[j * 4 + 3] > 127) { seen[j] = 1; stack.push(j) } }
      const w = x1 - x0 + 1, h = y1 - y0 + 1, fill = own.length / w / h
      if (own.length < 5000 || fill < .25 || fill > .92 || w > 900) continue
      const mean = own.reduce((t, i) => [t[0] + data[i * 4], t[1] + data[i * 4 + 1]], [0, 0])
      if (mean[1] < mean[0] * (name === 'round' ? .9 : 1.02)) continue // Dead leaves, bark and seed heads.
      const [p, q] = sheet(w, h), image = q.createImageData(w, h)
      for (const i of own) { const k = (((i / S | 0) - y0) * w + i % S - x0) * 4; image.data.set(data.subarray(i * 4, i * 4 + 4), k) }
      q.putImageData(image, 0, 0)
      if (w > h * 1.15) { // A frond lying on its side: the stalk is the thinner end.
        const mass = (from) => own.filter((i) => Math.abs(i % S - from) < w * .12).length, right = mass(x0) < mass(x1), [t, u] = sheet(h, w)
        u.translate(h / 2, w / 2); u.rotate(right ? -Math.PI / 2 : Math.PI / 2); u.drawImage(p, -w / 2, -h / 2); found.push(t)
      } else found.push(p)
    }
    pieces[name] = found
  }
  const CELL = 512, [canvas, pen] = sheet(2048)
  pen.drawImage(await load(drawn), 0, 0)
  const cell = (cx, cy, draw) => { const [c, x] = sheet(CELL); draw(x); pen.clearRect(cx * CELL, cy * CELL, CELL, CELL); pen.drawImage(c, cx * CELL, cy * CELL) }
  /** Branch ends seen from outside the crown: leaves alternate along each twig, dark ones underneath. */
  const bouquet = (sources, { twigs, along, size, tint = '', reach = .47, dots, heads = 0 }) => (x) => {
    const m = CELL / 2, set = sources.flatMap((s) => pieces[s]), all = []
    for (let t = 0; t < twigs; t++) {
      const a = t * 2.39996 + between(-.25, .25), turn = t * 1.7 + 1, away = heads * CELL * Math.sqrt((t + .5) / twigs), length = CELL * (reach - heads * .9) * Math.sqrt((t + 1.5) / (twigs + 1)) + CELL * heads * .12, bend = between(-.5, .5), ox = m + Math.cos(turn) * away + Math.cos(a) * length * .02, oy = m + Math.sin(turn) * away + Math.sin(a) * length * .02, depth = random()
      const at = (f) => { const b = a + bend * f; return [ox + Math.cos(b) * length * f * .86, oy + Math.sin(b) * length * f * .86, b] }
      all.push({ depth: depth - .02, draw() { x.strokeStyle = `rgb(${70 * (.4 + depth * .6)},${54 * (.4 + depth * .6)},${36 * (.4 + depth * .6)})`; x.lineWidth = 3; x.beginPath(); for (let f = 0; f <= 1; f += .1) x.lineTo(...at(f).slice(0, 2)); x.stroke() } })
      for (let k = 0; k < along; k++) {
        const f = (k + .6) / along, [px, py, dir] = at(f), last = k === along - 1, turn = dir + (last ? 0 : (k % 2 ? 1 : -1) * between(.55, 1.05)), leaf = set[Math.floor(random() * set.length)], long = between(...size) * (1 - Math.abs(f - .55) * .4), wide = long * leaf.width / leaf.height * between(.72, 1), light = .5 + depth * .62 + between(-.07, .07)
        all.push({ depth: depth + f * .1, draw() { x.save(); x.translate(px, py); x.rotate(turn + Math.PI / 2); x.filter = `brightness(${light.toFixed(2)}) ${tint}`; x.drawImage(leaf, -wide / 2, -long, wide, long); x.restore() } })
      }
    }
    all.sort((a, b) => a.depth - b.depth).forEach((l) => l.draw())
    x.filter = 'none'
    for (let i = 0; dots && i < dots.count; i++) { const a = random() * 6.283, r = CELL * reach * .9 * Math.sqrt(random()), px = m + Math.cos(a) * r, py = m + Math.sin(a) * r
      for (let n = 0; n < 5; n++) { const b = n * 1.2566 + a; x.fillStyle = `hsl(${dots.hue + between(-6, 6)} ${dots.sat}% ${between(44, 60)}%)`; x.beginPath(); x.ellipse(px + Math.cos(b) * 6, py + Math.sin(b) * 6, 6.5, 4.2, b, 0, 7); x.fill() } }
  }
  cell(0, 0, bouquet(['island', 'shrub'], { heads: .26, twigs: 58, along: 7, size: [44, 64], reach: .43, tint: 'saturate(1.05)' }))
  cell(1, 0, bouquet(['island'], { heads: .26, twigs: 62, along: 7, size: [40, 58], reach: .44, tint: 'brightness(.95) saturate(.9)' }))
  cell(2, 0, bouquet(['jacaranda'], { twigs: 30, along: 4, size: [100, 140], reach: .38 }))
  cell(3, 0, bouquet(['jacaranda'], { twigs: 28, along: 4, size: [100, 140], reach: .38, dots: { count: 60, hue: 8, sat: 78 } }))
  cell(0, 1, bouquet(['jacaranda'], { twigs: 28, along: 4, size: [100, 140], reach: .38, dots: { count: 60, hue: 46, sat: 84 } }))
  // Shrubs are built from upright shoots, stalk at the bottom, two pictures to a cell.
  const half = (cx, cy, draw) => { const [c, x] = sheet(CELL / 2, CELL); draw(x); pen.clearRect(cx * CELL, cy * CELL, CELL / 2, CELL); pen.drawImage(c, cx * CELL, cy * CELL) }
  /** The same photographed leaf in another colour, veins kept. */
  const dyed = (leaf, colour, lift = 1) => { const [c, x] = sheet(leaf.width, leaf.height); x.filter = `brightness(${lift})`; x.drawImage(leaf, 0, 0); x.filter = 'none'; x.globalCompositeOperation = 'color'; x.fillStyle = colour; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(leaf, 0, 0); return c }
  const stamp = (x, leaf, px, py, turn, long, wide, light) => { x.save(); x.translate(px, py); x.rotate(turn + Math.PI / 2); x.filter = `brightness(${light.toFixed(2)})`; x.drawImage(leaf, -wide / 2, -long, wide, long); x.restore() }
  const pick = (set) => set[Math.floor(random() * set.length)]
  /** One shoot: a bent stem with side twigs, leaves in pairs that get smaller towards the tip, and whatever flowers at its ends. */
  const shoot = ({ leaf, size, twigs = 6, along = 6, narrow = 1, open = .85, from = .12, flower, tall = .9 }) => (x) => {
    const W = CELL / 2, all = [], bend = between(-.16, .16), stem = (f) => [W / 2 + Math.sin(f * 2.2) * bend * W, CELL * (1 - .005 - tall * f)]
    const branch = (at, f0, scale, depth, tip) => {
      all.push({ depth: depth - .03, draw() { x.strokeStyle = `rgb(${84 * (.45 + depth * .5)},${70 * (.45 + depth * .5)},${44 * (.45 + depth * .5)})`; x.lineWidth = 3.4 * scale + .8; x.beginPath(); for (let f = 0; f <= 1; f += .125) x.lineTo(...at(f)); x.stroke() } })
      for (let k = 0; k < along; k++) for (const side of [-1, 1]) {
        const f = f0 + (1 - f0) * (k + between(.2, .8)) / along, [px, py] = at(f), [qx, qy] = at(Math.min(1, f + .05)), [ox, oy] = at(Math.max(0, f - .05)), dir = Math.atan2(qy - oy, qx - ox)
        const l = pick(leaf), long = between(...size) * (1.12 - f * .42) * (.75 + scale * .25), light = .52 + depth * .5 + f * .14 + between(-.08, .08)
        all.push({ depth: depth + f * .12 + between(-.04, .04), draw() { stamp(x, l, px, py, dir + side * open * between(.7, 1.2), long, long * l.width / l.height * narrow * between(.7, 1), light) } })
      }
      if (tip && (scale === 1 || depth > .28)) { const [px, py] = at(1); all.push({ depth: depth + .3, draw() { tip(x, px, py, scale, .62 + depth * .42) } }) }
    }
    for (let t = 0; t < twigs; t++) {
      const f = .14 + .66 * (t + random() * .6) / twigs, side = t % 2 ? 1 : -1, [px, py] = stem(f), reach = W * between(.3, .42), up = CELL * between(.1, .2)
      branch((g) => [px + side * reach * Math.sin(g * 1.35), py - up * g * (.55 + g * .45)], .15, .7, random() * .8, flower)
    }
    branch(stem, from, 1, .75, flower)
    all.sort((a, b) => a.depth - b.depth).forEach((l) => l.draw())
  }
  /** Ixora: a dome of small four-petalled florets, darker buds between them. */
  const dome = (x, px, py, scale, light) => {
    const r = 40 * scale; px = Math.min(CELL / 2 - r - 6, Math.max(r + 6, px)); py = Math.max(r + 4, py)
    for (let n = 0; n < 46; n++) {
      const a = n * 2.39996, d = r * Math.sqrt((46 - n) / 46), qx = px + Math.cos(a) * d, qy = py + Math.sin(a) * d * .72, turn = random() * 1.57, lit = light * (1 - (d / r) * .22 + (py - qy) / r * .22)
      x.fillStyle = `hsl(${between(4, 14)} 84% ${between(42, 54) * lit}%)`
      for (let p = 0; p < 4; p++) { const b = turn + p * 1.5708; x.beginPath(); x.ellipse(qx + Math.cos(b) * 4.6, qy + Math.sin(b) * 4.6, 4.8, 2.5, b, 0, 7); x.fill() }
      x.fillStyle = `hsl(20 80% ${30 * lit}%)`; x.fillRect(qx - 1, qy - 1, 2, 2)
    }
  }
  /** Bougainvillea: loose clusters of three papery bracts round a cream flower, thickest at the end of a cane. */
  const bracts = pieces.round.flatMap((l) => [dyed(l, 'hsl(308 88% 42%)', 1.05), dyed(l, 'hsl(316 88% 44%)', 1.2)])
  const papery = (x, px, py, scale, light) => {
    for (let n = 0; n < 13; n++) {
      const qx = Math.min(CELL / 2 - 20, Math.max(20, px + between(-38, 38) * scale)), qy = Math.max(20, py + between(-24, 58) * scale), turn = random() * 6.28, lit = light * between(.8, 1.2)
      for (let p = 0; p < 3; p++) { const long = between(13, 18); stamp(x, pick(bracts), qx, qy, turn + p * 2.094, long, long * .86, lit) }
      x.fillStyle = '#efe6c0'; x.beginPath(); x.arc(qx, qy, 1.6, 0, 7); x.fill()
    }
  }
  const glossy = pieces.island.map((l) => dyed(l, 'hsl(98 46% 30%)', .95)), fresh = pieces.shrub.concat(pieces.island).map((l) => dyed(l, 'hsl(84 52% 36%)', 1.1))
  const painted = pieces.island.flatMap((l) => [dyed(l, 'hsl(52 78% 45%)', 1.5), dyed(l, 'hsl(88 50% 34%)', 1.05), dyed(l, 'hsl(12 72% 42%)', 1.15), dyed(l, 'hsl(34 78% 46%)', 1.35), dyed(l, 'hsl(92 45% 30%)', .95)])
  /** The face of a clipped hedge: small leaves to every edge, dark ones deep inside, a few holes right through. */
  cell(2, 1, (x) => {
    const holes = Array.from({ length: 6 }, () => [between(60, 450), between(60, 450), between(7, 15)]), all = []
    for (let n = 0; n < 2300; n++) {
      const px = between(20, 492), py = between(20, 492), depth = Math.pow(random(), .8)
      if (holes.some(([a, b, r]) => Math.hypot(px - a, py - b) < r)) continue
      if (Math.min(px, py, 512 - px, 512 - py) < 26 && random() < .4) continue
      all.push([depth, px, py])
    }
    all.sort((a, b) => a[0] - b[0]).forEach(([depth, px, py]) => { const l = pick(fresh), long = between(20, 31); stamp(x, l, px, py, -Math.PI / 2 + between(-1.5, 1.5), long, long * l.width / l.height * between(.75, 1.05), .24 + Math.pow(depth, 1.4) * .95) })
  })
  half(3, 2, shoot({ leaf: fresh, size: [32, 46], twigs: 10, along: 9 }))
  half(1, 1, shoot({ leaf: fresh, size: [24, 34], twigs: 13, along: 8, flower: papery })); half(1.5, 1, shoot({ leaf: fresh, size: [24, 36], twigs: 12, along: 8, flower: papery }))
  half(3, 1, shoot({ leaf: painted, size: [74, 104], twigs: 6, along: 6, narrow: .62, open: .75, tall: .8 })); half(3.5, 1, shoot({ leaf: painted, size: [66, 96], twigs: 7, along: 6, narrow: .6, open: .7, tall: .82 }))
  half(2, 3, shoot({ leaf: glossy, size: [48, 68], twigs: 7, along: 7, flower: dome, tall: .86 })); half(2.5, 3, shoot({ leaf: glossy, size: [48, 68], twigs: 6, along: 7, flower: dome, tall: .86 }))
  half(3, 3, shoot({ leaf: pieces.island, size: [36, 58], twigs: 9, along: 8 })); half(3.5, 3, shoot({ leaf: pieces.shrub.concat(pieces.island), size: [34, 54], twigs: 9, along: 8 }))
  // Bedding: a low clump of small leaves with single blooms standing clear of it.
  half(3.5, 2, (x) => {
    for (let n = 0; n < 90; n++) { const a = between(-2.9, -.24), d = 80 * Math.sqrt(random()), depth = random(), l = pick(glossy), long = between(26, 40); stamp(x, l, 128 + Math.cos(a) * d, 508 + Math.sin(a) * d * 1.3, a + between(-.6, .6), long, long * l.width / l.height, .45 + depth * .6) }
    for (let n = 0; n < 15; n++) {
      const px = between(26, 230), py = 512 - between(130, 300) * (1 - Math.abs(px - 128) / 330), r = between(13, 19), tilt = between(.55, .95)
      x.strokeStyle = 'rgb(66,92,38)'; x.lineWidth = 2.6; x.beginPath(); x.moveTo(128 + (px - 128) * .5, 480); x.quadraticCurveTo(px, py + 60, px, py); x.stroke()
      for (let ring = 2; ring > 0; ring--) for (let p = 0; p < 9; p++) { const b = p * .698 + ring * .35, d = r * ring * .3; x.fillStyle = `hsl(${between(2, 12)} 82% ${between(40, 52) + (2 - ring) * 6}%)`; x.beginPath(); x.ellipse(px + Math.cos(b) * d, py + Math.sin(b) * d * tilt, r * .42, r * .25, b, 0, 7); x.fill() }
      x.fillStyle = 'hsl(42 80% 48%)'; x.beginPath(); x.arc(px, py, r * .2, 0, 7); x.fill()
    }
  })
  const tile = async (cx, cy, src, filter) => { const i = await load(src); cell(cx, cy, (x) => { x.filter = filter; x.drawImage(i, 0, 0, CELL, CELL) }) }
  await tile(0, 3, bark, 'brightness(.85) saturate(.55)'); await tile(1, 3, palm, 'brightness(.9) saturate(.8)')
  return { png: canvas.toDataURL('image/png'), counts: Object.fromEntries(Object.entries(pieces).map(([k, v]) => [k, v.length])) }
}, { cut, drawn: `data:image/webp;base64,${(await readFile(drawn)).toString('base64')}`, bark: await url(bark, 512, 512), palm: await url(palm, 512, 512) })
await browser.close()
console.log('leaves cut out:', atlas.counts)

/** Colour carried outwards under the transparent parts, so distant leaves do not pick up dark rims. */
const png = Buffer.from(atlas.png.split(',')[1], 'base64'), { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const spread = await sharp(png).resize(128, 128).resize(info.width, info.height, { kernel: 'cubic' }).ensureAlpha().raw().toBuffer()
for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 8) for (let k = 0; k < 3; k++) data[i + k] = spread[i + 3] > 8 ? spread[i + k] : [58, 72, 34][k]
const flat = sharp(data, { raw: info })
await flat.clone().webp({ quality: 82, alphaQuality: 90, exact: true }).toFile(join(out, 'foliage.webp'))
await flat.clone().resize(1024).webp({ quality: 80, alphaQuality: 88, exact: true }).toFile(join(out, 'foliage-1k.webp'))

// Ground photographs, evened out so tiles do not show from the air: the shader supplies the large patches.
for (const [name, file] of [['lawn', lawn], ['soil', soil], ['litter', litter]]) {
  const wide = 768, fine = await sharp(file).resize(wide, wide).removeAlpha().raw().toBuffer(), tiled = await sharp(file).resize(wide, wide).removeAlpha().toBuffer()
  const soft = await sharp(tiled).blur(60).raw().toBuffer(), { channels } = await sharp(tiled).stats(), even = Buffer.alloc(fine.length)
  for (let i = 0; i < fine.length; i++) even[i] = Math.max(0, Math.min(255, fine[i] - (soft[i] - channels[i % 3].mean) * .8))
  await sharp(even, { raw: { width: wide, height: wide, channels: 3 } }).webp({ quality: 74 }).toFile(join(out, `${name}.webp`))
  console.log(name, 'mean', channels.map((c) => Math.round(c.mean)).join(' '))
}

// Wall and roof relief in one picture: red is painted plaster, green concrete, blue clay pantiles. Grey 128 is the average.
const relief = await Promise.all([['white_plaster_rough_01', 3.2], ['concrete_floor_worn_001', 1.6], ['clay_roof_tiles_02', 1.15]].map(async ([id, gain]) => {
  const grey = await sharp(await picture(id, 'Diffuse')).resize(768, 768).greyscale().toBuffer(), fine = await sharp(grey).raw().toBuffer(), soft = await sharp(grey).blur(80).raw().toBuffer()
  return Uint8Array.from({ length: 768 * 768 }, (_, i) => Math.max(0, Math.min(255, 128 + (fine[i] - soft[i]) * gain)))
}))
await sharp(Buffer.from(Uint8Array.from({ length: 768 * 768 * 3 }, (_, i) => relief[i % 3][Math.floor(i / 3)])), { raw: { width: 768, height: 768, channels: 3 } }).webp({ quality: 76 }).toFile(join(out, 'walls.webp'))

// Clouds: red says how much cloud, green how brightly it is lit. The sky's own colours come from the time of day.
const W = 2048, H = 512, above = await sharp(sky, { limitInputPixels: false }).extract({ left: 0, top: 0, width: 8192, height: 2048 }).resize(W, H, { fit: 'fill' }).removeAlpha().raw().toBuffer(), cloud = Buffer.alloc(W * H * 3)
const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
for (let i = 0; i < W * H; i++) {
  const [r, g, b] = above.subarray(i * 3, i * 3 + 3), y = (i / W | 0) / H, bright = (r + g + b) / 765, pale = 1 - (b - r) / Math.max(1, b)
  const cover = step(.62, .86, pale + (bright - .6) * .25 - step(.75, 1, y) * .06)
  cloud[i * 3] = cover * 255; cloud[i * 3 + 1] = step(.42, 1, bright) * 255
}
await sharp(cloud, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 80 }).toFile(join(out, 'clouds.webp'))
