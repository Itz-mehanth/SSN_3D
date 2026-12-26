// A student: the water channel beside the avenue has a lid. People walk on it, from the main gate inwards, and its water joins the pond outside the gate.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing } from '../../apps/web/src/world/architecture.ts'
import * as utilities from '../../apps/web/src/world/utilities.ts'
const json = async (f) => JSON.parse(await readFile(new URL(`../../${f}`, import.meta.url)))
const [world, campus] = await Promise.all(['world', 'campus'].map((n) => json(`apps/web/public/world/phase-1/${n}.json`)))
const over = (p, polys) => polys.some(([o, ...h]) => insideRing(...p, o) && !h.some((r) => insideRing(...p, r)))
const drain = world.utilities.channels.find((c) => c.id === 'channel/avenue'), side = campus.dividedRoad.sidewalk

test('the_avenue_drain_is_closed_and_nobody_can_fall_in', () => {
  assert.equal(drain.lid, true); assert.deepEqual(utilities.openSpans(drain), [])
  assert.ok(!utilities.utilitySolids(world.utilities).some(([r]) => drain.line.some((p) => insideRing(...p, r))))
})
test('its_lid_is_the_pavement, from the main gate to the tower park, broken only by roads', () => {
  const end = utilities.channelLength(drain), last = drain.line.at(-1); assert.ok(Math.hypot(last[0] - 775, last[1] - 50) < 4, `ends at ${last}`); assert.ok(drain.line[0][0] < 24)
  for (let s = 0.5; s < end; s += 1) { const { x, z } = utilities.along(drain.line, s); assert.ok(over([x, z], side) || over([x, z], world.roads), `no lid at ${x.toFixed(1)}, ${z.toFixed(1)}`) }
  const lid = drain.covers.reduce((n, k) => n + k.to - k.from, 0); assert.ok(lid > end * 0.93, `${lid} of ${end}`)
})
test('there_is_no_second_brick_pavement_beside_the_lid', () => {
  for (const [ring] of side) for (const [x, z] of ring) if (x > 26) { let near = 9; for (let s = 0; s <= utilities.channelLength(drain); s += 0.5) { const p = utilities.along(drain.line, s); near = Math.min(near, Math.hypot(p.x - x, p.z - z)) } assert.ok(near < drain.half + 0.5, `pavement at ${x}, ${z}, ${near} m from the drain`) }
})
test('the_water_comes_out_at_the_pond_outside_the_gate', () => {
  const { at, face, pond, estimated } = world.utilities.outlet, ring = world.amenities.roadsideWater.find((w) => w.id === pond).ring
  assert.ok(estimated.length > 20 && at[0] > 850); assert.ok(insideRing(at[0] + face[0] * 1.6, at[1] + face[1] * 1.6, ring), 'the mouth does not face the water')
})
test('the_lid_shows_cast_slabs, with no brick surface drawn over them', async () => {
  const text = await readFile(new URL('../../apps/web/src/world/world.tsx', import.meta.url), 'utf8'); assert.match(text, /dividedRoad\?\.brick \?\? \[\]\)\], 0\.205\), brick/)
  assert.ok(campus.dividedRoad.brick.length); for (let s = 12; s < utilities.channelLength(drain); s += 2) { const { x, z } = utilities.along(drain.line, s); assert.ok(!over([x, z], campus.dividedRoad.brick), `brick on the lid at ${x}, ${z}`) }
})
test('from afar the lid and the long walls cost little', async () => {
  const { Mesher } = await import('../../apps/web/src/world/mesher.ts'), { drawBoundaries } = await import('../../apps/web/src/world/boundaries.ts'), m = new Mesher(), w = new Mesher(), n = (q) => q.index.length / 3
  utilities.channelEdges(drain, () => ({ solid: m }), true); assert.ok(n(m) < 160, `${n(m)}`)
  drawBoundaries({ ...world.boundaries, lines: world.boundaries.lines.filter((l) => l.compound), screens: [], slabs: [] }, () => ({ solid: w, near: { solid: w }, signs: [], beds: [] }), true); assert.ok(n(w) < 9500, `${n(w)}`)
})
test('a_walker_can_go_the_whole_length_of_the_lid, and step onto it from the road', async () => {
  const { makeWalkArea } = await import('../../apps/web/src/drive-model.ts'), { groundHeights } = await import('../../apps/web/src/world/footing.ts'), { boundarySolids } = await import('../../apps/web/src/world/boundaries.ts')
  const forest = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), cells = new Int16Array(forest.buffer.slice(forest.byteOffset, forest.byteOffset + forest.byteLength)), bushes = new Set(['hedge', 'croton', 'bougainvillea', 'flower', 'scrub', 'cycad'].map((n) => world.species.indexOf(n))), trunks = []
  for (let i = 0; i < cells.length; i += 6) if (!bushes.has(cells[i + 5])) trunks.push([cells[i] / 10, cells[i + 1] / 10])
  assert.ok(trunks.length > 1000, `${trunks.length} trunks read`)
  const fits = makeWalkArea(campus.boundary.ring, [...campus.dividedRoad.median, ...campus.buildings.flatMap((b) => b.polygons), ...(campus.solid ?? []), ...utilities.utilitySolids(world.utilities), ...boundarySolids(world.boundaries).map((p) => p)], trunks), { ride: height } = groundHeights(campus)
  for (let s = 1; s < utilities.channelLength(drain) - 1; s += 0.5) { const { x, z } = utilities.along(drain.line, s); assert.ok(fits(x, z), `blocked at ${x.toFixed(1)}, ${z.toFixed(1)}`) }
  for (let z = -3; z < 5; z += 0.2) { assert.ok(fits(60, z), `blocked at 60, ${z}`); assert.ok(Math.abs(height(60, z + 0.2) - height(60, z)) < 0.35, `a step too high at 60, ${z}`) }
})
