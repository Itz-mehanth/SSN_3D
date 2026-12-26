// The ground between the ladies' hostels, from the satellite picture of 2026-06-30; floors from the 2021 environmental clearance filing.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing } from '../../apps/web/src/world/architecture.ts'
import { hostels, ladiesGate } from '../../apps/web/src/world/hostels.ts'
import * as park from '../../apps/web/src/world/hostel-park.ts'
import { amenitySolids } from '../../apps/web/src/world/amenities.ts'
import { boundarySolids } from '../../apps/web/src/world/boundaries.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const file = (f) => readFile(new URL(`../../${f}`, import.meta.url)), json = async (f) => JSON.parse(await file(f))
const [world, campus] = await Promise.all(['world', 'campus'].map((n) => json(`apps/web/public/world/phase-1/${n}.json`)))
const raw = await file('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const over = (p, polys) => polys.some(([o, ...h]) => insideRing(...p, o) && !h.some((r) => insideRing(...p, r)))
const walks = campus.routes.filter((r) => /^orbit\/ladies-/.test(r.id)), at = (id) => walks.find((r) => r.id === id)?.lines[0]
const steps = (line, by = 0.5) => line.slice(1).flatMap((b, i) => { const a = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l / by); return Array.from({ length: n + 1 }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]) })

test('ways_run_between_the_ladies_hostels: the lane south of the long block, the back path, between the red blocks, and the west track', () => {
  // The way from the road to the dining hall, and the two from the road to Ashwin's, went on 2026-12-26: a student says the wall has one gate only.
  for (const id of ['ladies-east', 'ashwins-front']) assert.ok(!campus.routes.some((r) => r.id === `orbit/${id}`), id)
  for (const id of ['lane', 'back', 'middle', 'between', 'west']) assert.ok(at(`orbit/ladies-${id}`), id)
  for (const p of [[-80, -170.6], [-39, -200], [-61.4, -155], [-88.3, -155], [-162.5, -170], [-60.4, -124]]) assert.ok(over(p, [...world.paths, ...world.roads, ...world.paved]), `no way at ${p}`)
  const nets = walks.map((r) => r.lines[0]), joined = (a, b) => Math.min(...steps(a).flatMap((p) => [b[0], b.at(-1)].map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])))) < 2.6
  for (const id of ['back', 'middle', 'between']) assert.ok(joined(at('orbit/ladies-lane'), at(`orbit/ladies-${id}`)), `${id} does not meet the lane`)
})
test('no_way_between_the_ladies_hostels_runs_into_a_wall_or_a_tree', () => {
  const walls = [...world.buildings.flatMap((b) => b.polygons), ...boundarySolids(world.boundaries)]
  for (const r of walks) for (const p of steps(r.lines[0])) assert.ok(!over(p, walls), `${r.id} hits a wall at ${p.map((v) => v.toFixed(1))}`)
  for (let i = 0; i < forest.length; i += 6) { const p = [forest[i] / 10, forest[i + 1] / 10]; if (p[0] < -200 || p[0] > 50 || p[1] > -100 || p[1] < -250) continue; for (const r of walks) for (const q of r.lines[0].slice(1).map((b, k) => [r.lines[0][k], b])) { const [a, b] = q, dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz))); assert.ok(Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t) > r.widthM / 2 - 0.1, `a plant stands on ${r.id} at ${p}`) } }
})
test('the_ladies_hostels_are_walled_on_the_north, and so is the empty plot beside them', () => {
  const solid = boundarySolids(world.boundaries), hit = (a, b) => steps([a, b], 0.15).some((p) => over(p, solid))
  for (const [a, b] of [[[-130, -225], [-130, -250]], [[-70, -215], [-70, -235]], [[-25, -200], [-25, -225]], [[-20, -200], [-5, -200]], [[-25, -190], [-25, -175]], [[30, -176], [30, -200]]]) assert.ok(hit(a, b), `nothing between ${a} and ${b}`)
})
test('the_long_block_has_its_low_entrance_hall, and red courts lie by the gate and the dining hall', () => {
  const hall = world.buildings.find((b) => b.id === 'orbit/ladies-porch'); assert.ok(hall && hall.floors === 1 && over([-105, -178], hall.polygons))
  for (const p of [[-71, -129.5], [-48, -128.6], [-25, -131]]) assert.ok(world.amenities.yards.some((y) => over(p, y.polygons)), `no paving at ${p}`)
})
test('hostels_have_the_floors_the_government_filing_gives_them', () => {
  for (const id of ['way/765619662', 'way/765619661', 'way/765619660', 'relation/19682651', 'way/765619675', 'way/765619676', 'way/765619678', 'way/765619679', 'way/765619680']) assert.equal(hostels[id]?.floors ?? world.buildings.find((b) => b.id === id).floors, 4, id)
})
test('seats, lamps, bins, washing lines and boards stand between the hostels, clear of the ways and the walls', () => {
  const walls = [...world.buildings.flatMap((b) => b.polygons), ...boundarySolids(world.boundaries)]
  for (const d of [world.amenities.ladiesGround, world.amenities.gentsGround]) {
    const m = { solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] }; park.hostelGround(d, m, false); assert.ok(m.solid.index.length / 3 > 600 && m.solid.index.length / 3 < 14000)
    assert.ok(d.lamps.length >= 10 && d.seats.length >= 5 && d.washing.length && d.bins.length)
    for (const [x, z] of [...d.seats, ...d.lamps, ...d.bins, ...d.washing, d.board, ...d.cabin ? [d.cabin] : []]) { assert.ok(!over([x, z], walls), `in a wall at ${x},${z}`); assert.ok(!over([x, z], [...world.paths, ...world.roads]), `on a way at ${x},${z}`) }
  }
})
test('a_tree_stands_in_a_round_bed_in_the_square_between_the_gents_hostels', () => {
  const { at: [x, z], radius } = world.amenities.gentsGround.island; let hit = false
  for (let i = 0; i < forest.length; i += 6) if (Math.hypot(forest[i] / 10 - x, forest[i + 1] / 10 - z) < 0.3 && forest[i + 2] > 500) hit = true
  assert.ok(hit && radius > 1.5)
  for (let k = 0; k < 16; k++) assert.ok(!over([x + Math.cos(k * Math.PI / 8) * (radius + 0.3), z + Math.sin(k * Math.PI / 8) * (radius + 0.3)], world.roads), 'the bed reaches into the road')
  assert.ok(over([x, z], amenitySolids(world.amenities)), 'you can walk through it')
})
test('the_gate_stands_over_its_walk, and the walled plot is grass, not sand', async () => {
  assert.ok(Math.abs((ladiesGate.west + ladiesGate.east) / 2 - at('orbit/ladies-gate')[0][0]) < 0.8)
  const land = await json('data/campus/surroundings.json'); assert.ok(!land.sand.some((r) => insideRing(-25, -200, [...r, r[0]])))
})
