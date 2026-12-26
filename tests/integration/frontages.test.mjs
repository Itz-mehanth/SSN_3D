import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { build } from 'vite'
import { insideRing, makeWalkArea } from '../../apps/web/src/drive-model.ts'
import { root } from '../../scripts/sculta.mjs'

let campus, world, landmarks, fits, floors
before(async () => {
  const read = async (file) => JSON.parse(await readFile(join(root, 'apps/web/public/world/phase-1', file), 'utf8'))
  ;[campus, world] = await Promise.all([read('campus.json'), read('world.json')])
  const { output } = (await build({ configFile: false, logLevel: 'silent', build: { write: false, minify: false, lib: { entry: join(root, 'apps/web/src/world/landmarks.ts'), formats: ['es'] } } }))[0]
  landmarks = await import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)
  const fittings = landmarks.frontageFittings(world.frontages), box = ([x, z], size) => [[[x - size / 2, z - size / 2], [x + size / 2, z - size / 2], [x + size / 2, z + size / 2], [x - size / 2, z + size / 2], [x - size / 2, z - size / 2]]]
  floors = fittings.floors
  const columns = world.buildings.flatMap(({ shelter }) => (shelter?.columns ?? []).flatMap(({ at, size }) => at.map((p) => box(p, size))))
  fits = makeWalkArea(campus.boundary.ring, [...columns, ...fittings.solids.map((ring) => [ring]), ...world.buildings.flatMap(({ polygons }) => polygons)])
})
const close = (ring) => [...ring, ring[0]]
const clear = (line) => line.slice(1).every((b, i) => { const a = line[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2); return Array.from({ length: n + 1 }, (_, k) => k / n).every((t) => fits(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) || assert.fail(`blocked near ${(a[0] + (b[0] - a[0]) * t).toFixed(1)}, ${(a[1] + (b[1] - a[1]) * t).toFixed(1)}`)) })

test('roofs that stand out over set-back walls cover them, and their columns stand under the edge', () => {
  const sheltered = world.buildings.filter(({ shelter }) => shelter)
  assert.ok(sheltered.length)
  for (const { id, shelter: { roof, columns }, polygons } of sheltered) {
    const [cx, cz] = [0, 1].map((k) => roof.reduce((sum, p) => sum + p[k], 0) / roof.length), edge = close(roof)
    // A hair towards the middle, because a wall may stand right on the edge of the roof.
    const under = ([x, z]) => [0.02, 0.05].some((d) => { const l = Math.hypot(x - cx, z - cz); return insideRing(x - (x - cx) / l * d, z - (z - cz) / l * d, edge) }) || roof.some(([a, b], i) => { const [c, d] = edge[i + 1], l = Math.hypot(c - a, d - b), t = ((x - a) * (c - a) + (z - b) * (d - b)) / l; return t > -0.1 && t < l + 0.1 && Math.abs((x - a) * (d - b) - (z - b) * (c - a)) / l < 0.12 })
    for (const p of polygons[0][0]) assert.ok(under(p), `${id}: a wall at ${p} is outside its roof`)
    for (const { at } of columns) for (const p of at) {
      assert.ok(insideRing(...p, edge), `${id}: the column at ${p} holds up nothing`)
      assert.ok(!insideRing(...p, polygons[0][0]), `${id}: the column at ${p} is inside the walls`)
      assert.ok(!fits(...p), `${id}: people walk through the column at ${p}`)
    }
  }
})

test('the entrance of the Administrative Block can be reached under the corner of its roof', () => {
  assert.ok(clear([[-54, 64.9], [-60, 63.5], [-65, 61.3], [-69, 60.5], [-72.6, 60]]), 'the way to the door is blocked')
  assert.ok(!fits(-74.5, 59.5) && !fits(-67.2, 64.7) && !fits(-55, 62.4), 'the wall, planter and low wall do not stop anyone')
  const height = (x, z) => Math.max(0.17, ...floors.filter(({ polygons }) => polygons.some(([ring]) => insideRing(x, z, ring))).map((f) => f.height)), way = Array.from({ length: 40 }, (_, i) => height(-66 - i * 0.17, 61.3 - i * 0.03))
  assert.ok(way.at(-1) > 0.6, 'the black steps do not lead up to the door')
  way.slice(1).forEach((y, i) => assert.ok(y >= way[i] - 1e-9 && y - way[i] < 0.2, 'a step is missing or too high'))
})
