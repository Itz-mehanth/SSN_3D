// The owner, 2026-12-26: the power towers and the water should look real, the Humanities Block is Shiv Nadar's third block today, and heights must show on the model in AR.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as near from '../../apps/web/src/world/locality.ts'
import { waveTrains, waveSpeed } from '../../apps/web/src/world/water.ts'
import { mirrors, overWater } from '../../apps/web/src/world/puddles.ts'

const text = async (f) => (await readFile(new URL(`../../${f}`, import.meta.url))).toString(), json = async (f) => JSON.parse(await text(f))

test('a_power_tower_is_a_lattice_on_concrete_feet_that_runs_to_a_point, with strings of insulators', () => {
  for (const [kv, cables, high] of [[110, 3, 28], [220, 6, 39]]) {
    const { position: p, index } = near.pylon(kv, cables, false), at = Array.from({ length: p.length / 3 }, (_, i) => p.slice(i * 3, i * 3 + 3))
    const top = at.filter((q) => q[1] > high - 0.3), feet = at.filter((q) => q[1] < 0.8)
    assert.ok(Math.max(...top.map((q) => Math.hypot(q[0], q[2]))) < 0.35, `${kv} kV ends blunt`)
    assert.ok(Math.max(...at.map((q) => q[1])) < high + 0.6)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) assert.ok(feet.filter((q) => q[0] * sx > 1 && q[2] * sz > 1).length > 8, 'four feet')
    assert.ok(index.length / 3 > 1400 && index.length / 3 < 3600, `${index.length / 3} triangles`)
    assert.ok(near.pylon(kv, cables, true).index.length / 3 < 600)
  }
})
test('every_tower_people_can_come_close_to_is_the_full_one', async () => {
  assert.match(await text('apps/web/src/world/world.tsx'), /p\.d > NEAR_TOWERS/); assert.ok(near.NEAR_TOWERS >= 1100)
})
test('waves_travel_as_water_does: long ones faster than short ones, down the wind, and never all one way', () => {
  assert.ok(waveTrains.length >= 5); const by = [...waveTrains].sort((a, b) => a.length - b.length)
  by.slice(1).forEach((w, i) => assert.ok(waveSpeed(w.length) > waveSpeed(by[i].length)))
  for (const w of waveTrains) { assert.ok(Math.abs(waveSpeed(w.length) - Math.sqrt(9.81 * w.length / 2 / Math.PI)) < 1e-9); assert.ok(w.slope < 0.09, 'a lake, not a sea'); assert.ok(Math.abs(w.turn) < 1) }
  assert.ok(new Set(waveTrains.map((w) => Math.sign(w.turn))).size > 1)
})
test('the_lake_shows_what_stands_beside_it, and pays for it only near the water', async () => {
  const lake = [[0, 0], [100, 0], [100, 100], [0, 100]]
  assert.equal(overWater(lake, 50, 3, 50), true); assert.equal(overWater(lake, 160, 3, 50), true); assert.equal(overWater(lake, 900, 3, 50), false); assert.equal(overWater(lake, 50, 200, 50), false)
  assert.equal(mirrors(0, 50, true), true); assert.equal(mirrors(0, 50, false), false)
  assert.match(await text('apps/web/src/world/materials.ts'), /uMirrorAt \* vec4\(vWorld, 1\.\)[\s\S]*ssnFresnel/)
})
test('the_humanities_block_is_offered_as_snu_block_3, with its old name in brackets', async () => {
  const p = (await json('data/campus/places.json')).groups.flatMap((g) => g.places).find((q) => q.id === 'way/1435785701')
  assert.equal(p.short, 'SNU Block 3'); assert.match(p.name, /Block 3 \(Humanities\)$/)
})
test('heights_show_on_the_table_model: it is a metre wide and its buildings are drawn taller, and the page says so', async () => {
  const life = await json('apps/web/public/ar/life.json')
  assert.ok(life.size[0] > 1 && life.size[0] < 1.3, `${life.size[0]} m wide`); assert.ok(life.lift >= 2 && life.lift <= 3)
  assert.ok(13 * life.scale * life.lift > 0.014, 'a four-storey hostel stands at least 14 mm high')
  assert.match(await text('apps/web/ar/index.html'), /Heights are drawn/)
})
test('the_steel_of_a_tower_keeps_its_colour: it is copied before building empties the mesher', async () => {
  assert.match(await text('apps/web/src/world/world.tsx'), /const tones = new Float32Array\(m\.color\); return m\.build\(\)/)
})
