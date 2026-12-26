// The fountain, the walk to the office and Metro, the big lot's edges and the sand ground beside it. Read from the pictures of 2022 and 2026.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { amenitySolids } from '../../apps/web/src/world/amenities.ts'

const text = (file) => readFile(new URL(`../../${file}`, import.meta.url), 'utf8'), json = async (file) => JSON.parse(await text(file))
const [world, campus] = await Promise.all([json('apps/web/public/world/phase-1/world.json'), json('apps/web/public/world/phase-1/campus.json')])
const raw = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const inside = ([x, z], ring) => ring.reduce((hit, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax ? !hit : hit }, false)
const near = ([x, z], line) => Math.min(...line.slice(1).map((b, i) => { const a = line[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) }))
const plants = Array.from({ length: forest.length / 6 }, (_, i) => ({ at: [forest[i * 6] / 10, forest[i * 6 + 1] / 10], species: world.species[forest[i * 6 + 5]] }))

test('the_fountain_stands_where_the_picture_shows_it, in line with both of its walks', () => {
  const [x, z] = campus.scenicSpots.find((s) => s.id === 'water-fountain').position
  assert.ok(Math.hypot(x + 31.5, z - 63.7) < 1, `${x}, ${z}`)
})
test('the_walk_to_metro_goes_straight_to_the_office_then_turns: west, south, west, never on a slant across the lawn', () => {
  const [line] = campus.routes.find((r) => r.id === 'orbit/west-cross').lines
  for (const p of [[-50, 63.7], [-60, 63.8], [-69.4, 72], [-80, 80]]) assert.ok(near(p, line) < 1.2, `the walk misses ${p}`)
  assert.ok(world.amenities.yards.find((y) => y.id === 'office-apron').polygons.some(([r]) => inside([-63.5, 65], r)), 'no round paving at the office corner')
})
test('that_walk_has_clipped_hedges_on_both_sides', () => {
  const hedge = plants.filter((p) => p.species === 'hedge')
  for (const z of [61, 66.4]) assert.ok(hedge.filter((p) => p.at[0] < -45 && p.at[0] > -60 && Math.abs(p.at[1] - z) < 0.8).length > 10, `no hedge along ${z}`)
})
test('no_tree_stands_in_the_middle_of_the_sand_ground_beside_the_lot', () => {
  const ring = [[-103, -46], [-96, -33], [-88, -19], [-79, -15.5], [-67.5, -18], [-67.5, 18], [-80, 12.5], [-94, 15.5], [-102, 14], [-105.5, 4], [-106, -8]]
  assert.deepEqual(plants.filter((p) => inside(p.at, ring)), [])
})
test('the_lot_has_its_low_wall_towards_the_fountain_and_its_fence_towards_the_sand, open where people walk through', () => {
  const { edges } = world.amenities, wall = edges.filter((e) => e.kind === 'wall'), solids = amenitySolids(world.amenities)
  assert.ok(wall.some((e) => near([-55, 34.7], e.line) < 0.5) && wall.some((e) => near([-15, 34.7], e.line) < 0.5)); assert.ok(edges.some((e) => e.kind === 'wire' && near([-65.6, 5], e.line) < 0.5))
  assert.ok(solids.some(([r]) => inside([-55, 34.7], r)), 'people walk through the wall'); assert.ok(!solids.some(([r]) => inside([-32, 41], r)), 'the way to the fountain is shut')
})
test('far_trees_do_not_turn_with_the_camera: they are pictured from six sides and shown from the side you stand on', async () => {
  const code = await text('apps/web/src/world/forest.ts')
  assert.ok(+code.match(/export const AZIMUTHS = (\d+)/)[1] >= 6); assert.match(code, /atan\(toward\.z, toward\.x\) \+ turn/); assert.doesNotMatch(code, /mirror = fract/)
  const size = +code.match(/balanced: \{[^}]*impostorSize: (\d+)/)[1], cells = world.species.length * 6 * 3 * 3 + 54; assert.ok(cells * size * size * 4 < 100e6, 'too much graphics memory')
})
test('the_big_lot_is_one_even_floor_of_its_own, not lumped in with the walks that join it, and its paint stops at the wall', async () => {
  assert.ok(world.lot.some(([r]) => inside([-30, 10], r)) && !world.paved.some(([r]) => inside([-30, 10], r)))
  const extras = await json('data/campus/world-extras.json'); assert.ok(extras.plaza.every(([, z]) => z <= 34.7), 'grey ground shows on the lawn')
})
test('the_lawn_between_the_lot_and_the_fountain_has_bushes_and_palms_only, no spreading trees', () => {
  const tall = Array.from({ length: forest.length / 6 }, (_, i) => i * 6).filter((i) => forest[i + 2] > 300 && !['date', 'coconut', 'fan', 'areca'].includes(world.species[forest[i + 5]]))
  assert.deepEqual(tall.map((i) => [forest[i] / 10, forest[i + 1] / 10]).filter((p) => inside(p, [[-64, 36], [-10, 36], [-10, 39], [8, 39], [8, 60], [-64, 60]])), [])
})
