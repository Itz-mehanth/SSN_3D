// The School of Management as its own photographs and the 2025/2026 satellite pictures show it: one tall white storey round a wooded court, with covered walks on round pillars.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing } from '../../apps/web/src/world/architecture.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'
import * as management from '../../apps/web/src/world/management.ts'

const read = (file) => readFile(new URL(`../../${file}`, import.meta.url)), json = async (file) => JSON.parse(await read(file))
const [world, extras, places] = await Promise.all(['apps/web/public/world/phase-1/world.json', 'data/campus/world-extras.json', 'data/campus/places.json'].map(json))
const raw = await read('apps/web/public/world/phase-1/forest.bin'), bin = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const trees = Array.from({ length: bin.length / 6 }, (_, i) => ({ x: bin[i * 6] / 10, z: bin[i * 6 + 1] / 10, h: bin[i * 6 + 2] / 100, crown: bin[i * 6 + 3] / 100 }))
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const within = (t, [x0, z0, x1, z1]) => t.x > x0 && t.x < x1 && t.z > z0 && t.z < z1

test('the_court_of_management_is_a_grove_not_a_mown_lawn', () => {
  const court = trees.filter((t) => t.h > 7 && within(t, [303, -118, 337, -78]))
  assert.ok(court.length >= 30, `${court.length} tall trees in the court`)
  assert.ok(court.filter((t) => t.crown < t.h * 0.62).length > court.length * 0.8, 'the photographs show tall slender trees')
  assert.ok(!extras.lawns.some((ring) => insideRing(320, -100, [...ring, ring[0]])), 'a guessed lawn still covers the court')
  const west = trees.filter((t) => t.h > 4 && within(t, [232, -160, 262, -66])); assert.ok(west.length >= 15, `${west.length} trees to the west`)
})
test('management_is_one_tall_storey_with_covered_walks_on_pillars', () => {
  for (const id of management.managementIds) { const b = world.buildings.find((q) => q.id === id); assert.ok(b, id); assert.equal(b.floors, 1, id) }
  const s = sink(); management.drawManagement(world.buildings, s, false)
  const ys = s.solid.position.filter((_, i) => i % 3 === 1), top = Math.max(...ys)
  assert.ok(top > 4.4 && top < 6.2, `highest point ${top}`)
  assert.ok(management.pillars().length > 30)
  for (const [x, z] of management.pillars()) assert.ok(!world.buildings.some((b) => b.polygons.some(([r]) => insideRing(x, z, r))), `a pillar inside a wall at ${x},${z}`)
  const light = sink(); management.drawManagement(world.buildings, light, true); assert.ok(light.solid.index.length < s.solid.index.length)
})
test('you_can_walk_under_the_covered_walks_of_management', () => {
  for (const [x0, z0, x1, z1] of management.covered) for (const t of [0.15, 0.5, 0.85]) { const x = x0 + (x1 - x0) * (x1 - x0 > z1 - z0 ? t : 0.5), z = z0 + (z1 - z0) * (x1 - x0 > z1 - z0 ? 0.5 : t); assert.ok(!world.buildings.some((b) => b.polygons.some(([r]) => insideRing(x, z, r))), `${x},${z} is inside a building`) }
})
test('the_bank_in_the_management_block_is_on_the_map_as_told_and_not_lettered_on_a_wall', () => {
  const bank = places.groups.flatMap((g) => g.places).find((p) => /Tamilnad Mercantile Bank/.test(p.name)); assert.ok(bank)
  assert.ok(world.buildings.some((b) => management.managementIds.includes(b.id) && b.polygons.some(([r]) => insideRing(...bank.at, r))))
  const s = sink(); management.drawManagement(world.buildings, s, false); assert.ok(!s.signs.some((q) => /bank/i.test(q.text)))
})
