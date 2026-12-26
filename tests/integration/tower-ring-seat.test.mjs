// The project owner, 2026-12-26: round the red walk at the clock tower runs a low circular slab to sit on, open where the paths come in. Two drone photographs show it, with ends that curve out along each path.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing } from '../../apps/web/src/world/architecture.ts'
import { clockTower, ringOpenings, ringSeat, ringSeats, ringSolids, walkRadius } from '../../apps/web/src/world/clock-tower.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'
import { furnish } from '../../apps/web/src/world/seating.ts'
const read = (f) => readFile(new URL(`../../${f}`, import.meta.url)), json = async (f) => JSON.parse(await read(f))
const [world, campus, raw] = await Promise.all([json('apps/web/public/world/phase-1/world.json'), json('apps/web/public/world/phase-1/campus.json'), read('apps/web/public/world/phase-1/forest.bin')])
const at = campus.scenicSpots.find((s) => s.id === 'clock-tower').position, solids = ringSolids(at), rad = Math.PI / 180
const on = (r, d) => [at[0] + Math.cos(d * rad) * r, at[1] + Math.sin(d * rad) * r], blocked = (p) => solids.some(([ring]) => insideRing(...p, ring)), over = (p, polys) => polys.some(([o, ...h]) => insideRing(...p, o) && !h.some((r) => insideRing(...p, r)))
const middle = (ringSeat.r0 + ringSeat.r1) / 2, open = (d) => ringOpenings.some(([a, b]) => d > a && d < b)

test('a_slab_to_sit_on_runs_round_the_red_walk, and nothing but the paths breaks it', () => {
  assert.ok(ringSeat.r0 >= walkRadius && ringSeat.r0 < walkRadius + 0.1, 'it stands at the edge of the red tiles'); assert.ok(ringSeat.r1 - ringSeat.r0 > 0.38 && ringSeat.r1 - ringSeat.r0 < 0.7)
  let closed = 0; for (let d = -180; d < 180; d += 0.5) if (blocked(on(middle, d))) closed++; else assert.ok(ringOpenings.some(([a, b]) => d > a - 2.5 && d < b + 2.5), `a hole at ${d}`)
  assert.ok(closed / 720 > 0.7, `${closed / 720}`)
})
test('every_path_reaches_the_red_walk_through_an_opening_in_the_slab', () => {
  const paving = [...campus.landscape.park.paths, ...world.paths]; let crossed = 0
  for (const r of [41, 41.6]) for (let d = -180; d < 180; d += 0.25) if (over(on(r, d), paving)) { crossed++; assert.ok(!blocked(on(r, d)), `the slab stands on a path at ${d}`); assert.ok(!blocked(on(middle, d)), `the slab shuts a path at ${d}`) }
  assert.ok(crossed > 200); assert.equal(ringOpenings.length, 5)
  for (const [a, b] of ringOpenings) assert.ok(over(on(41, (a + b) / 2), paving), `an opening at ${(a + b) / 2} with no path`)
})
test('people_can_sit_all_along_the_slab, facing the tower with the red tiles before them, and cannot walk through it', () => {
  const seats = ringSeats(at), f = furnish({ tower: at }); assert.ok(seats.length > 90, `${seats.length}`); assert.deepEqual(f.seats, seats); assert.deepEqual(f.solids, solids)
  for (const s of seats) { assert.ok(blocked([s.x, s.z]), 'a seat in the air'); assert.ok(Math.abs(s.y - ringSeat.top) < 0.01); const step = [s.x + Math.sin(s.yaw) * 0.9, s.z + Math.cos(s.yaw) * 0.9], r = Math.hypot(step[0] - at[0], step[1] - at[1]); assert.ok(r < walkRadius && !blocked(step), 'faces away from the tower') }
})
test('the_slab_is_drawn_at_sitting_height_and_nothing_grows_through_it', () => {
  const sink = { solid: new Mesher(), glass: new Mesher(), beds: [] }; clockTower(at, sink); const p = sink.solid.build().attributes.position; let top = 0, n = 0
  for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) - at[0], p.getZ(i) - at[1]) > walkRadius + 0.01) { top = Math.max(top, p.getY(i)); n++ }
  assert.ok(n > 500 && Math.abs(top - ringSeat.top) < 0.02); assert.ok(ringSeat.top - 0.23 > 0.36 && ringSeat.top - 0.23 < 0.52)
  const forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)); for (let i = 0; i < forest.length; i += 6) assert.ok(!blocked([forest[i] / 10, forest[i + 1] / 10]))
})
test('the_red_tiles_reach_the_slab: no grey paving lies over the red walk', () => {
  const grey = [...world.paths, ...world.paved, ...campus.landscape.park.paths, ...campus.landscape.surfaces.filter((s) => s.kind === 'paving').flatMap((s) => s.polygons)]
  for (const r of [33, 36, 37.5, 39, 39.5]) for (let d = -180; d < 180; d++) assert.ok(!over(on(r, d), grey), `grey paving ${r} m out at ${d}`)
})
