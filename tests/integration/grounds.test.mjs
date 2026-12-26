// The south side by Gents Hostel 1: one open ground, the concrete works, the electric yard and the empty flats past the wall; and three outlines on the ladies' side.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing as closedRing } from '../../apps/web/src/world/architecture.ts'
import * as near from '../../apps/web/src/world/locality.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'
import * as utilities from '../../apps/web/src/world/utilities.ts'

const read = (file) => readFile(new URL(`../../${file}`, import.meta.url)), json = async (file) => JSON.parse(await read(file))
const [world, campus, amenities, locality] = await Promise.all(['apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json', 'data/campus/amenities.json', 'data/campus/locality.json'].map(json))
const raw = await read('apps/web/public/world/phase-1/forest.bin'), bin = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const plants = []; for (let i = 0; i < bin.length; i += 6) plants.push([bin[i] / 10, bin[i + 1] / 10])
const insideRing = (x, z, ring) => closedRing(x, z, [...ring, ring[0]])
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const points = (m) => Array.from({ length: m.position.length / 3 }, (_, i) => m.position.slice(i * 3, i * 3 + 3))
const box = (id) => { const r = world.buildings.find((b) => b.id === id).polygons.flatMap((p) => p[0]); return [0, 1].flatMap((k) => [Math.min(...r.map((p) => p[k])), Math.max(...r.map((p) => p[k]))]) }

test('the_ground_by_gents_hostel_1_is_one_ground: bare earth from end to end and not a plant in it', () => {
  const rings = amenities.soil.filter((r) => insideRing(270, 40, r) || insideRing(370, 45, r))
  assert.equal(rings.length, 1, 'it is still drawn as two grounds')
  for (let x = 252; x <= 400; x += 4) assert.ok(insideRing(x, 42, rings[0]), `the ground breaks off at x ${x}`)
  assert.deepEqual(plants.filter(([x, z]) => insideRing(x, z, rings[0])), [])
})
test('the_basketball_courts_are_clear_of_plants', () => {
  const court = campus.areas.find((a) => a.id === 'way/765619667').polygons[0][0]
  assert.deepEqual(plants.filter(([x, z]) => insideRing(x, z, court)), [])
})
test('new_concrete_works_stand_where_the_newest_picture_shows_them: open chambers, spoil, no trees, and what was guessed', async () => {
  const c = amenities.construction; assert.ok(c, 'no building works')
  assert.match(c.source, /2025/); assert.match(c.source, /2026/); assert.ok(c.estimated.length >= 2); assert.match(c.ask, /\?$/)
  const { works, worksSolids } = await import('../../apps/web/src/world/construction.ts'), s = sink(); works(c, s)
  const p = points(s.solid), top = Math.max(...p.map((q) => q[1]))
  assert.ok(top > 1.2 && top < 5 && s.solid.index.length / 3 < 9000, `${top}`)
  for (const [x, , z] of p) assert.ok(x > 530 && x < 570 && z > 115 && z < 165, `drawn away from the picture at ${x}, ${z}`)
  assert.equal(s.glass.index.length + s.signs.length, 0); assert.ok(s.solid.normal.every((v, i) => i % 3 !== 1 || v > -0.01), 'a heap is turned inside out')
  const shut = (x, z) => worksSolids(c).some(([r]) => insideRing(x, z, r)); assert.ok(shut(544, 148) && shut(552, 148) && !shut(530.5, 148))
  assert.deepEqual(plants.filter(([x, z]) => insideRing(x, z, c.ring)), [])
  assert.equal(world.amenities.construction.id, c.id, 'the works never reach the browser')
})
test('the_electric_yard_has_the_two_white_sets_of_the_2026_picture, and nothing stands in anything else', () => {
  const y = world.utilities.yard; assert.equal(y.containers?.length, 2); assert.match(y.source, /2026/)
  const units = [...y.containers, ...y.cabinets, ...y.transformers, ...y.generators]
  for (const [i, a] of units.entries()) for (const b of units.slice(i + 1)) assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1], `${a} stands in ${b}`)
  const s = sink(); utilities.electricYard(y, s); const [x0, z0, x1, z1] = y.containers[0]
  assert.ok(points(s.solid).some(([x, h, z]) => h > 2.4 && h < 3.6 && x > x0 && x < x1 && z >= z0 && z <= z1), 'no set is drawn')
})
test('the_empty_flats_stand_outside_the_wall: tall, no glass, no light, nobody named, and seen from Gents Hostel 1', () => {
  const e = locality.empty; assert.ok(e, 'the empty flats are missing'); assert.equal(e.name, null); assert.match(e.ask, /\?$/); assert.ok(e.estimated.length >= 3 && /2026/.test(e.source))
  const s = sink(); near.emptyFlats(locality, s); const p = points(s.solid), top = Math.max(...p.map((q) => q[1]))
  assert.equal(s.glass.index.length + s.signs.length, 0, 'an empty shell has no panes to light up')
  assert.ok(top > 28 && top < 50, `${top}`); assert.ok(s.solid.index.length / 3 < 40000, `${s.solid.index.length / 3}`)
  const far = sink(); near.emptyFlats(locality, far, true); assert.ok(far.solid.index.length < s.solid.index.length / 2)
  for (const { ring } of e.wings) {
    for (const q of ring) assert.ok(!insideRing(...q, campus.boundary.ring), `inside the wall at ${q}`)
    assert.deepEqual(plants.filter(([x, z]) => insideRing(x, z, ring)), []); assert.deepEqual(world.houses.filter(([x, z]) => insideRing(x, z, ring)), [])
  }
  // From the hostel roof the eye goes over every campus roof between.
  const [, ex, , ez] = box('relation/19682616'), eye = [ex, 17, ez], aim = [595, top - 3, 175]
  for (const b of world.buildings) for (let t = 0.02; t < 0.95; t += 0.004) { const x = eye[0] + (aim[0] - eye[0]) * t, z = eye[2] + (aim[2] - eye[2]) * t, y = eye[1] + (aim[1] - eye[1]) * t; if (y < b.floors * 3.75 + 1) assert.ok(!b.polygons.some(([r]) => insideRing(x, z, r)) || b.id === 'relation/19682616', `${b.id} hides it`) }
})
test('three_ladies_side_outlines_sit_on_their_roofs: moved as far as the pictures ask, courts and all', () => {
  for (const [id, west, south] of [['relation/19682651', -164.2, -173.7], ['relation/19682652', -158, -141.1], ['way/765619674', 160.2, -164.3]]) {
    const [x0, , , z1] = box(id); assert.ok(Math.abs(x0 - west) < 1 && Math.abs(z1 - south) < 1, `${id} at ${x0}, ${z1}`); assert.ok(amenities.shifted[id].why.length > 40)
  }
  assert.equal(world.buildings.find((b) => b.id === 'relation/19682651').polygons[0].length, 3, 'its two courts went missing')
})
