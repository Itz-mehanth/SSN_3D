// The owner, who knows the hostels, 2026-12-26: no way from Gents 9 to Biomedical, a tiled walk from the gate towards the service block, benches where the T of paving is,
// plants and four benches under the open dome.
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
const tiles = campus.landscape.surfaces.filter((s) => s.kind === 'paving').flatMap((s) => s.polygons)
test('a_tiled_walk_leads_from_the_gate_past_the_hostel_towards_the_service_block', () => {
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
