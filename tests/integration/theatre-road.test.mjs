// The car parking beside the CSE Annexe, the road that reaches it, and the fenced lawn of the open-air theatre. Read from pictures of 2022, 2023 and 2026.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { theatreSolids } from '../../apps/web/src/world/theatre.ts'

const json = async (file) => JSON.parse(await readFile(new URL(`../../${file}`, import.meta.url), 'utf8'))
const [world, campus] = await Promise.all([json('apps/web/public/world/phase-1/world.json'), json('apps/web/public/world/phase-1/campus.json')])
const raw = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const inside = ([x, z], ring) => ring.reduce((hit, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax ? !hit : hit }, false)
const yard = (id) => world.amenities.yards.find((y) => y.id === id), on = (p, id) => yard(id)?.polygons.some(([r]) => inside(p, r))

test('a_tarmac_road_runs_from_the_cse_parking_to_the_campus_road, along the theatre lawn', () => {
  assert.equal(yard('cse-road')?.kind, 'tarmac')
  for (const p of [[152, 39], [165, 42], [180, 45], [195, 44], [208, 43], [222, 44], [232, 44.5]]) assert.ok(on(p, 'cse-road'), `no road at ${p}`)
  for (let i = 0; i < forest.length; i += 6) { const p = [forest[i] / 10, forest[i + 1] / 10]; assert.ok(!on(p, 'cse-road') && !on(p, 'cse-parking'), `a plant stands in the way at ${p}`) }
})
test('cars reach the parking by that road; the short cut over the drain was a guess and is gone', () => {
  assert.ok(!campus.routes.some((r) => r.id === 'orbit/parking-link'))
})
test('cars stand on the parking and in the bays, clear of each other and of the way through', () => {
  const cars = world.amenities.cars.filter(([x, z]) => x > 148 && x < 235 && z > 15 && z < 55); assert.ok(cars.length >= 9)
  for (const [i, [x, z]] of cars.entries()) { assert.ok(on([x, z], 'cse-parking') || on([x, z], 'cse-road'), `${x}, ${z}`); for (const [u, v] of cars.slice(i + 1)) assert.ok(Math.hypot(u - x, v - z) > 2.2) }
})
test('the_theatre_lawn_is_fenced: hedge and wire on its north, west and south sides, and people cannot walk through', () => {
  const line = world.theatre.fence; assert.ok(line.length > 6)
  const solids = theatreSolids(world.theatre), hedge = world.species.indexOf('hedge')
  for (const p of [[190, 50.2], [170, 62], [165.5, 95], [175, 107.5]]) assert.ok(line.slice(1).some((b, i) => { const a = line[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t) < 1.6 }), `open at ${p}`)
  for (let i = 1; i < line.length; i++) assert.ok(solids.some(([r]) => inside([(line[i][0] + line[i - 1][0]) / 2, (line[i][1] + line[i - 1][1]) / 2], r)))
  let n = 0; for (let i = 0; i < forest.length; i += 6) if (forest[i + 5] === hedge && line.some((_, k) => k && Math.abs((line[k][0] - line[k - 1][0]) * (forest[i + 1] / 10 - line[k - 1][1]) - (line[k][1] - line[k - 1][1]) * (forest[i] / 10 - line[k - 1][0])) / Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]) < 0.6)) n++
  assert.ok(n > 80, `${n} hedge plants`)
})
