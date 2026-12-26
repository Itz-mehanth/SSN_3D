// The owner, who knows the hostels, 2026-12-26: no way from Gents 9 to Biomedical, a tiled walk from the gate towards the animal house, benches where the T of paving is,
// plants and four benches under the open dome, and an office shed with finger readers beside the parking near the gate.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Mesher } from '../../apps/web/src/world/mesher.ts'
import * as nine from '../../apps/web/src/world/gents-nine.ts'
import { furnish } from '../../apps/web/src/world/seating.ts'

const json = async (f) => JSON.parse(await readFile(new URL(`../../${f}`, import.meta.url), 'utf8')), world = await json('apps/web/public/world/phase-1/world.json'), campus = await json('apps/web/public/world/phase-1/campus.json')
const inRing = ([x, z], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
const over = (p, polys) => polys.some((q) => inRing(p, q[0]) && !q.slice(1).some((h) => inRing(p, h)))
const seg = ([x, z], a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) }
const raw = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const solid = world.buildings.filter((b) => b.id !== 'shed/gents-office').flatMap((b) => b.polygons), fences = world.boundaries.lines.filter((l) => l.compound === 'gents'), { gentsNine: g } = world.amenities

test('there_is_no_way_from_the_boys_hostels_to_biomedical', () => {
  assert.ok(!campus.routes.some((r) => r.id === 'orbit/biomedical-gate')); assert.ok(!world.amenities.hostelPark.gate)
  assert.ok(!fences.some((l) => l.gateNames?.some((n) => /biomedical/i.test(n)))); assert.ok(fences.every((l) => l.gates.every(([x, z]) => !(x < 260 && z > 300))))
})
test('the_hostel_fence_keeps_its_distance_from_every_building, but beside gents 2 it stands a foot from the wall', () => {
  let least = Infinity
  for (const { id, line } of fences) for (const b of world.buildings) for (const [ring] of b.polygons) for (const p of ring) for (let i = 1; i < line.length; i++) { const d = seg(p, line[i - 1], line[i]); if (b.id === 'way/765619662') least = Math.min(least, d); else assert.ok(d > (p[1] > 285 ? 5 : 1.5), `${id} passes ${d.toFixed(1)} m from ${b.id} at ${p}`) }
  assert.ok(least > 0.2 && least < 0.45, `${least} m from Gents 2`)
})
test('greenery_grows_along_the_fence_beside_gents_2, on the side people walk', () => {
  const fence = fences.find((l) => l.id === 'gents/west-fence').line, green = []
  for (let i = 0; i < forest.length; i += 6) { const p = [forest[i] / 10, forest[i + 1] / 10]; if (p[1] > 92 && p[1] < 107 && p[0] > 238 && p[0] < 240.4 && world.species[forest[i + 5]] === 'hedge') green.push(p) }
  assert.ok(green.length > 10, `${green.length}`); assert.ok(Math.min(...green.map((p) => Math.min(...fence.slice(1).map((b, i) => seg(p, fence[i], b))))) > 0.4)
})
test('the_small_gate_by_the_pg_mess_stands_ten_to_fifteen_metres_in_from_the_road', () => {
  const l = fences.find((q) => q.id === 'gents/west-fence'), g = l.gates[l.gateNames.indexOf('PG mess gate')], [walk] = campus.routes.find((r) => r.id === 'way/525641241').lines
  assert.ok(walk.slice(1).some((b, i) => seg(g, walk[i], b) < 0.4), 'not on the walk'); const from = Math.hypot(g[0] - 235.4, g[1] - 166.7); assert.ok(from >= 10 && from <= 15, `${from} m`); assert.ok(g[2] < 4, 'a small gate')
})
const tiles = campus.landscape.surfaces.filter((s) => s.kind === 'paving').flatMap((s) => s.polygons)
test('a_tiled_walk_leads_from_the_gate_past_the_hostel_towards_the_animal_house', () => {
  for (const p of [[239.5, 294], [239.5, 300], [239.5, 330], [239.5, 355], [243, 373], [252, 382.5], [262, 391.8], [285, 394.5], [306, 392]]) assert.ok(over(p, tiles), `no paving at ${p}`)
})
test('benches_stand_by_the_T_of_paving, solid, to sit on, and clear of the walk', () => {
  assert.ok(g.benches.length >= 2); const f = furnish({ parkBenches: g.benches })
  assert.equal(f.seats.length, g.benches.length * 2); assert.equal(f.solids.length, g.benches.length)
  for (const [x, z] of g.benches) { assert.ok(Math.hypot(x - 254.7, z - 299.5) < 13); assert.ok(!over([x, z], solid)); for (const id of ['orbit/south-block-stem', 'orbit/south-block-link']) { const r = campus.routes.find((q) => q.id === id), [l] = r.lines; for (let i = 1; i < l.length; i++) assert.ok(seg([x, z], l[i - 1], l[i]) > r.widthM / 2 + 0.3, `${x}, ${z} blocks ${id}`) } }
})
test('under_the_open_dome_are_plants_and_four_benches, one on each side', () => {
  const [x, z] = g.garden.at; assert.equal(g.garden.benches.length, 4)
  const sides = g.garden.benches.map(([a, b]) => Math.abs(a - x) > Math.abs(b - z) ? Math.sign(a - x) + 'x' : Math.sign(b - z) + 'z'); assert.equal(new Set(sides).size, 4)
  const s = { solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] }; nine.garden(g.garden, s, false); assert.ok(s.beds.length >= 10 && s.solid.index.length > 0)
  for (const b of s.beds) assert.ok(Math.hypot((b.x - x) / g.garden.bed[0], (b.z - z) / g.garden.bed[1]) <= 1.01)
})
test('the_office_by_the_parking_has_a_finger_reader_for_in_and_one_for_out', () => {
  const shed = world.amenities.sheds.find((s) => s.id === 'gents-office'); assert.ok(shed); const s = { solid: new Mesher(), signs: [] }; nine.office(shed.ring, s)
  assert.deepEqual(s.signs.map((q) => q.text).sort(), ['IN', 'OFFICE', 'OUT']); assert.ok(s.solid.index.length / 3 > 150)
  for (const c of [...shed.ring, ...g.cars.map((c) => c.slice(0, 2))]) assert.ok(!over(c, solid) && !over(c, world.roads), `${c}`)
  assert.ok(campus.places.some((p) => p.id === 'shed/gents-office')); assert.ok(world.boundaries.lines.some((l) => l.id === 'gents-office/fence' && l.height < 1.4))
})
