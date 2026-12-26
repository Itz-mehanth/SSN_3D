// Walls, fences and hedges beside buildings: only where a picture shows one, never across a way, and solid to walk into.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import sharp from 'sharp'
import { insideRing } from '../../apps/web/src/world/architecture.ts'
import * as boundaries from '../../apps/web/src/world/boundaries.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const read = (file) => readFile(new URL(`../../${file}`, import.meta.url)), json = async (file) => JSON.parse(await read(file))
const [source, world, campus, places] = await Promise.all(['data/campus/boundaries.json', 'apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json', 'data/campus/places.json'].map(json))
const raw = await read('apps/web/public/world/phase-1/forest.bin'), bin = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const all = [...source.lines, ...source.screens, ...source.slabs, ...source.wallNames]
const point = ([x, z], [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t) }
const walk = (line, step = 0.5) => line.slice(1).flatMap((b, i) => { const a = line[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step); return Array.from({ length: n + 1 }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]) })
const box = (id) => { const r = world.buildings.find((b) => b.id === id).polygons.flatMap((p) => p[0]); return [0, 1].flatMap((k) => [Math.min(...r.map((p) => p[k])), Math.max(...r.map((p) => p[k]))]) }
const solids = boundaries.boundarySolids(world.boundaries)

test('every_wall_fence_and_hedge_has_a_dated_picture_behind_it, and says what was guessed', () => {
  assert.equal(new Set(all.map((b) => b.id)).size, all.length)
  for (const b of all) {
    assert.ok(b.evidence.length && b.evidence.every((e) => e.what.length > 12 && e.source && /20\d\d/.test(e.date)), `${b.id} has no evidence`)
    assert.ok(['proven', 'likely'].includes(b.certainty) && b.estimated.length, b.id)
    assert.ok(b.beside === 'water-works' || b.compound === 'campus' || world.amenities.yards.some((q) => q.id === b.beside) || world.buildings.some((q) => q.id === b.beside), `${b.id} stands beside nothing we draw`)
  }
})
test('no_road_or_walk_runs_into_a_wall', () => {
  const hit = []
  for (const r of campus.routes) for (const l of r.lines) for (const p of walk(l)) for (const ring of solids.map((s) => s[0])) {
    const gap = insideRing(...p, ring) ? 0 : Math.min(...ring.slice(1).map((b, i) => point(p, ring[i], b)))
    if (gap < r.widthM / 2 + (r.kind === 'road' ? 0.75 : 0)) hit.push(`${r.id} at ${p.map(Math.round)}`)
  }
  for (const h of source.lines.filter((b) => b.kind === 'hedge')) for (const p of walk(h.line)) for (const r of campus.routes) for (const l of r.lines) for (const [i, b] of l.slice(1).entries()) if (point(p, l[i], b) < r.widthM / 2 + 0.3) hit.push(`${h.id} on ${r.id} at ${p.map(Math.round)}`)
  assert.deepEqual([...new Set(hit)], [])
})
test('no_wall_stands_in_a_building_or_under_a_tree', () => {
  const hit = [], names = world.species, bushes = new Set(['hedge', 'croton', 'bougainvillea', 'flower', 'scrub', 'cycad'].map((n) => names.indexOf(n)))
  for (const [ring] of solids) for (const p of walk(ring)) for (const b of world.buildings) if (b.polygons.some(([o, ...holes]) => insideRing(...p, o) && !holes.some((h) => insideRing(...p, h)))) hit.push(`${b.id} at ${p.map(Math.round)}`)
  for (let i = 0; i < bin.length; i += 6) { const p = [bin[i] / 10, bin[i + 1] / 10]; if (!bushes.has(bin[i + 5]) && solids.some(([ring]) => insideRing(...p, ring) || ring.slice(1).some((b, k) => point(p, ring[k], b) < 0.35))) hit.push(`tree at ${p}`) }
  assert.deepEqual([...new Set(hit)], [])
})
test('you_cannot_walk_through_a_wall_but_you_can_through_its_gate', () => {
  const shut = (x, z) => solids.some(([ring]) => insideRing(x, z, ring)), s = source.screens[0], z = s.line[0][1]
  for (const o of s.openings) assert.equal(shut((o.from + o.to) / 2, z), o.shut, `${o.from}`)
  assert.ok(shut(333, z) && shut(234.5, -130) && shut(488.9, 145))
})
test('one_shared_function_draws_them_all_with_few_triangles', () => {
  const s = sink(); boundaries.drawBoundaries(world.boundaries, () => s)
  // Raised again the same day: the wall of the submitted plan is two kilometres longer.
  // Raised from 7500 on 2026-12-26: about seven kilometres of high wall round the campus and the hostels came in, a pier for every six to eight metres.
  const triangles = s.solid.index.length / 3; assert.ok(triangles > 300 && triangles < 31000, `${triangles}`)
  for (const text of ['SSN SCHOOL OF MANAGEMENT', 'SHIV NADAR | SCHOOL OF LAW', 'CHEMICAL ENGINEERING']) assert.ok(s.signs.some((q) => q.text === text), text)
  assert.ok(s.beds.filter((b) => b.species === 'hedge').length > 60)
})
test('management_is_white_and_enters_through_its_lettered_wall, with a walk through the gate', () => {
  for (const id of ['detected/839d9c63-9773', 'detected/87ffd612-c553', 'detected/e54c42df-0cbd', 'orbit/management-south-west', 'orbit/management-link']) { const b = world.buildings.find((q) => q.id === id); assert.equal(b.style, 'plain', id); assert.ok(b.roof, id) }
  const s = source.screens[0], gate = s.openings.find((o) => o.columns), z = s.line[0][1]
  assert.ok(campus.routes.some((r) => r.lines.some((l) => l.slice(1).some((b, i) => { const a = l[i], t = (z - a[1]) / (b[1] - a[1]), x = a[0] + (b[0] - a[0]) * t; return t >= 0 && t <= 1 && x > gate.from + 1 && x < gate.to - 1 }))), 'no walk through the gate')
})
test('the_school_of_law_is_two_storeys_in_front_and_four_behind', () => {
  const floors = (id) => world.buildings.find((b) => b.id === id).floors
  assert.equal(floors('detected/b6e5042a-b200'), 2); assert.equal(floors('orbit/law-main'), 4)
})
test('academic_block_1_is_the_south_one_and_block_2_the_north_one', () => {
  const name = (id) => world.buildings.find((b) => b.id === id).name
  assert.equal(name('way/1435782882'), 'ACADEMIC BLOCK 1'); assert.equal(name('estimate/snu-twin'), 'ACADEMIC BLOCK 2')
  assert.ok(places.groups.flatMap((g) => g.places).some((p) => p.id === 'estimate/snu-twin'))
})
test('the_two_long_blocks_stand_on_their_roofs: moved together, with a walk to each door, and chemical engineering is named', () => {
  assert.ok(Math.abs(box('relation/19682649')[0] - 107.7) < 1 && Math.abs(box('relation/19682650')[0] + 26.7) < 1)
  const at = places.groups.flatMap((g) => g.places).find((p) => p.name === 'Chemical Engineering')?.at
  assert.ok(at && world.buildings.find((b) => b.id === 'relation/19682649').polygons.some(([r]) => insideRing(...at, r)), 'Chemical Engineering is not on the map')
  assert.ok(campus.routes.some((r) => r.id === 'orbit/chemical-front'))
  assert.equal(world.buildings.find((b) => b.id === 'relation/19682649').floors, 4)
})
test('both_lanes_by_the_water_plant_are_drawn_as_wide_as_they_are_and_join_the_way_from_the_mess', () => {
  const lane = campus.routes.find((r) => r.id === 'way/1065854075'), west = campus.routes.find((r) => r.id === 'orbit/water-lane'), feed = campus.routes.find((r) => r.id === 'way/1065854074')
  assert.ok(lane.widthM >= 3.5 && feed.widthM >= 3.5, 'a lane for lorries is drawn as a footpath'); assert.ok(west, 'the west lane is missing')
  const meets = (p, l) => l.slice(1).some((b, i) => point(p, l[i], b) < 0.5)
  assert.ok(meets(feed.lines[0][0], lane.lines[0]) && meets(west.lines[0][0], lane.lines[0]))
})
test('the_lanes_by_the_water_plant_have_no_benches, bins or lamps', async () => {
  const { planStreet } = await import('../../apps/web/src/world/furniture.ts'), { pieces } = planStreet({ data: campus, world, forest: bin }, await json('data/campus/street-furniture.json'))
  assert.deepEqual(pieces.filter((p) => world.amenities.lanes?.some((id) => p.id.includes(`${id}:`)) || /^(bench|bins|lamp).*(1065854074|1065854075|water-lane)/.test(p.id)).map((p) => p.id), [])
})
test('the_lanes_by_the_water_plant_are_bare_earth, as the pictures show, not laid paving', async () => {
  const lane = campus.routes.find((r) => r.id === 'orbit/water-lane').lines[0]
  const { data, info } = await sharp(await read('apps/web/public/world/phase-1/ground-cover.webp')).raw().toBuffer({ resolveWithObject: true }), { minX, minZ, width } = world.extent, k = info.width / width
  for (const [x, z] of walk(lane, 3).slice(2, -2)) { const i = (Math.round((z - minZ) * k) * info.width + Math.round((x - minX) * k)) * info.channels; assert.ok(data[i + 1] > 170 && data[i] < 90, `grass on the lane at ${x}, ${z}: ${data.slice(i, i + 3)}`) }
  for (const p of walk(lane)) assert.ok(!world.paths.some(([r]) => insideRing(...p, r)), `paved at ${p}`)
})
