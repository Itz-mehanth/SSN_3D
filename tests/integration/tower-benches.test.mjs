// A student: on the paved way before the clock tower stand plain solid benches, three blocks joined into one bar with a thin black marble slab on top; two people sit astride and face each other.
import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing } from '../../apps/web/src/world/architecture.ts'
import { benchSize, benchSolids, marbleBench } from '../../apps/web/src/world/tower-benches.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'
const json = async (f) => JSON.parse(await readFile(new URL(`../../${f}`, import.meta.url)))
const [world, amenities] = await Promise.all(['apps/web/public/world/phase-1/world.json', 'data/campus/amenities.json'].map(json))
const over = (p, polys) => polys.some(([o, ...h]) => insideRing(...p, o) && !h.some((r) => insideRing(...p, r)))

test('marble_benches_stand_on_the_paved_way_before_the_clock_tower, whole and off the road', () => {
  const { at, source, guess } = amenities.towerBenches; assert.ok(at.length >= 6 && source.length > 20 && guess.length > 20 && !amenities.towerTables)
  for (const [x, z, yaw] of at) {
    for (const s of [-1, 0, 1]) for (const t of [-1, 1]) { const lx = s * benchSize.long / 2, lz = t * benchSize.wide / 2, p = [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)]; assert.ok(over(p, [...world.paths, ...world.paved]), `${p} hangs over the edge`) }
    assert.ok(Math.hypot(x - 33.7, z + 59.9) > 41 && !over([x, z], world.roads)); assert.ok(over([x, z], benchSolids(at)), 'you can walk through it')
  }
})
test('a_bench_is_a_solid_bar_of_three_blocks_with_a_thin_black_top_and_no_back', () => {
  const m = new Mesher(); marbleBench(m, [0, 0, 0], false); const P = m.position, y = P.filter((_, i) => i % 3 === 1), top = Math.max(...y) - 0.17
  assert.ok(top > 0.42 && top < 0.52, `seat at ${top}`); assert.ok(benchSize.long > 3 * benchSize.wide - 0.4 && benchSize.wide > 0.38 && benchSize.wide < 0.6, 'wide enough to sit astride')
  assert.ok(benchSize.slab < 0.06); assert.ok(m.index.length / 3 < 400)
})
test('the_round_tables_nobody_has_seen_are_gone', async () => { await assert.rejects(access(new URL('../../apps/web/src/world/tower-tables.ts', import.meta.url))) })
test('the_long_grass_beds_before_the_tower_have_round_ends', async () => {
  const survey = await json('data/campus/orbit-survey.json')
  for (const ring of survey.promenade.medians.slice(0, 2)) for (let i = 0; i < ring.length; i++) {
    const a = ring[(i || ring.length) - 1], b = ring[i], c = ring[(i + 1) % ring.length]; if (Math.max(b[0], a[0], c[0]) > 160) continue
    const turn = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))); assert.ok(turn < 0.4, `a corner at ${b}`)
  }
})
test('the_clinic_in_biomedical_is_on_the_map', async () => {
  const campus = await json('apps/web/public/world/phase-1/campus.json'), clinic = campus.places.find((p) => p.id === 'clinic'), home = campus.buildings.find((b) => b.id === 'relation/19682649')
  assert.ok(clinic && over(clinic.position, home.polygons))
})
