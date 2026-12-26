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

test('low walls, hedges and boards stand round the front of the fountain garden, and the way in stays open', () => {
  const [x, z] = campus.scenicSpots.find(({ id }) => id === 'water-fountain').position, at = (dx, dz) => [x + dx, z + dz]
  assert.ok(clear([at(0, -25), at(0, -11), at(0, -8.5)]), 'the entry is blocked')
  assert.ok(clear([at(-2, -25), at(-8, -20), at(0, -15)]), 'the platform is blocked')
  for (const [dx, dz] of [[-20, -22.5], [20, -22.5], [10.4, -21], [2.35, -14.9], [-6.8, -16.9], [9.6, -20.8], [20, -21.7]]) assert.ok(!fits(...at(dx, dz)), `nothing stops people at ${dx}, ${dz}`)
  const { boards, terraces } = world.frontages, map = boards.find(({ shows }) => shows === 'map')
  assert.deepEqual(campus.landscape.mapBoard, map.at)
  assert.ok(fits(map.at[0], map.at[1] - 2.7), 'nobody can stand in front of the map')
  assert.ok(terraces.find(({ id }) => id === 'fountain-platform').rise < 0.3, 'the platform is too high to step onto')
  for (const board of boards) assert.ok([-1, 1].every((k) => !fits(board.at[0] + k * Math.cos(board.yaw) * board.width * 0.3, board.at[1] - k * Math.sin(board.yaw) * board.width * 0.3)), `${board.id}: people walk through its posts`)
})

test('the walk from the Administrative Block to Rishabhs climbs its steps and its ramp, and comes down again to the road', () => {
  const height = (x, z) => Math.max(0.17, ...floors.filter(({ polygons }) => polygons.some(([ring]) => insideRing(x, z, ring))).map((f) => f.height))
  const climb = (line, most) => { assert.ok(clear(line)); let last = height(...line[0]); for (let i = 1; i < line.length; i++) for (let t = 0; t <= 1; t += 0.02) { const now = height(...line[i - 1].map((v, k) => v + (line[i][k] - v) * t)); assert.ok(Math.abs(now - last) < most, `a jump of ${(now - last).toFixed(2)} m`); last = now } }
  climb([[-66.1, 70], [-69, 76.4], [-71.5, 80.6], [-74, 80.9], [-85.5, 82.05], [-88, 82.1]], 0.16)
  climb([[-64.8, 71.6], [-65.9, 74.3], [-67.4, 77.4], [-71, 80.6]], 0.08)
  assert.ok(!fits(-63.7, 73), 'people walk through the bin')
})
