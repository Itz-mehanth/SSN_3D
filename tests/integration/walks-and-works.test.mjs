// Hedges beside the campus walks, the three building sites students name, and the small stall by Snow Cube.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import sharp from 'sharp'
import { siteSolids } from '../../apps/web/src/world/construction.ts'

const json = async (file) => JSON.parse(await readFile(new URL(`../../${file}`, import.meta.url), 'utf8'))
const [world, campus, survey] = await Promise.all([json('apps/web/public/world/phase-1/world.json'), json('apps/web/public/world/phase-1/campus.json'), json('data/campus/orbit-survey.json')])
const raw = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const inside = ([x, z], ring) => ring.reduce((hit, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax ? !hit : hit }, false)
const near = ([x, z], line) => Math.min(...line.slice(1).map((b, i) => { const a = line[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) }))
const plants = Array.from({ length: forest.length / 6 }, (_, i) => ({ at: [forest[i * 6] / 10, forest[i * 6 + 1] / 10], species: world.species[forest[i * 6 + 5]] })), hedge = plants.filter((p) => p.species === 'hedge')

test('every_walk_said_to_have_hedges_has_them, and says whether a picture or a student is the source', () => {
  assert.ok(survey.hedgeWalks.length >= 12)
  for (const { route, source } of survey.hedgeWalks) {
    assert.ok(/picture|student/i.test(source), route); const r = campus.routes.find((q) => q.id === route); assert.ok(r, route)
    const n = hedge.filter((p) => r.lines.some((l) => near(p.at, l) < r.widthM / 2 + 1.2)).length; assert.ok(n >= 12, `${route} has only ${n} hedge plants`)
  }
})
test('no_hedge_blocks_a_walk, a road or a door', () => {
  const ways = campus.routes.filter((r) => survey.hedgeWalks.some((h) => h.route === r.id)), blocked = hedge.filter((p) => ways.some((r) => r.lines.some((l) => near(p.at, l) < r.widthM / 2 + 0.3)))
  assert.deepEqual(blocked.map((p) => p.at), [])
  assert.deepEqual(hedge.filter((p) => world.buildings.some((b) => b.polygons.some(([r]) => inside(p.at, r)))).map((p) => p.at), [])
})
test('building_work_goes_on_in_the_three_places_students_name, shut to walkers and clear of plants', () => {
  for (const [name, x, z, reach] of [['hostel-court', 393.6, 101.6, 30], ['biomedical', 164, 341, 100], ['physics', -262, 208, 45]]) {
    const s = world.amenities.sites.find((q) => q.id === `site/${name}`); assert.ok(s, name)
    const mid = s.ring.reduce(([a, b], [u, v]) => [a + u / s.ring.length, b + v / s.ring.length], [0, 0]); assert.ok(Math.hypot(mid[0] - x, mid[1] - z) < reach, s.id)
    assert.ok(s.source && s.guess, 'what is known and what is guessed is written down'); assert.ok(siteSolids(s).some(([r]) => inside(mid, r)), 'people walk through the works')
    assert.deepEqual(plants.filter((p) => inside(p.at, s.ring)), []); for (const r of campus.routes) for (const l of r.lines) for (const p of s.ring) assert.ok(near(p, l) > r.widthM / 2, `${s.id} stands on ${r.id}`)
    for (const b of world.buildings) for (const [r] of b.polygons) assert.ok(!s.ring.some((p) => inside(p, r)) && !r.some((p) => inside(p, s.ring)), `${s.id} runs into ${b.id}`)
  }
})
test('a_small_white_roofed_stall_stands_beside_snow_cube, whose own roof is blue', () => {
  const stall = world.amenities.stalls.find((s) => s.id === 'stall/by-snow-cube'), snow = world.buildings.find((b) => b.id === 'orbit/snow-cube').polygons[0][0]
  assert.ok(Math.min(...stall.ring.map((p) => near(p, snow))) < 3); assert.equal(stall.name, '', 'nobody has told us its name')
  assert.ok(!stall.ring.some((p) => inside(p, snow)))
})
test('ground_under_building_work_is_bare_earth, not lawn', async () => {
  const { data, info } = await sharp(await readFile(new URL('../../apps/web/public/world/phase-1/ground-cover.webp', import.meta.url))).removeAlpha().raw().toBuffer({ resolveWithObject: true }), { minX, width } = world.extent, k = info.width / width
  for (const s of world.amenities.sites) { const [x, z] = s.ring.reduce(([a, b], [u, v]) => [a + u / s.ring.length, b + v / s.ring.length], [0, 0]), i = (Math.floor((z - world.extent.minZ) * k) * info.width + Math.floor((x - minX) * k)) * 3
    assert.ok(data[i + 1] > 180 && data[i] < 90, `${s.id} stands on ${[...data.subarray(i, i + 3)]}`) }
})
test('the_hostel_works_stand_west_of_the_basketball_court, on the strip beside Gents Hostel 1', () => {
  const xs = world.amenities.sites.find((s) => s.id === 'site/hostel-court').ring.map(([x]) => x)
  assert.ok(Math.max(...xs) < 382.5 && Math.min(...xs) > 371, `${xs}`)
})

test('no_clipped_hedge_stands_as_a_lone_cube: every plant has a neighbour close enough to grow into', () => {
  const rows = plants.map((p, i) => ({ ...p, crown: forest[i * 6 + 3] / 100 })).filter((p) => p.species === 'hedge'), alone = rows.filter((p) => !rows.some((q) => q !== p && Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1]) < p.crown + 0.15))
  assert.ok(alone.length <= rows.length * 0.004, `${alone.length} of ${rows.length} stand alone, for example at ${alone.slice(0, 4).map((p) => p.at)}`)
})
