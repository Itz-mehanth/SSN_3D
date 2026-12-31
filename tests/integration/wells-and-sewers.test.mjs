// The three open wells, the sewer that runs from every hostel to the roads, the laundry without inventions and the abandoned building beside it.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing } from '../../apps/web/src/world/architecture.ts'
import * as furniture from '../../apps/web/src/world/furniture.ts'
import * as hostels from '../../apps/web/src/world/hostels.ts'
import { Mesher, Surf } from '../../apps/web/src/world/mesher.ts'

const read = (file) => readFile(new URL(`../../${file}`, import.meta.url)), json = async (file) => JSON.parse(await read(file))
const [world, campus, rules, works] = await Promise.all(['apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json', 'data/campus/street-furniture.json', 'data/campus/utilities.json'].map(json))
const raw = await read('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const plan = furniture.planStreet({ data: campus, world, forest }, rules)
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const point = ([x, z], [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t) }
const place = (test) => campus.places.find((p) => test.test(p.name))

test('the_three_wells_can_be_picked: two by physics, one past the snu blocks, and each is an open ring of water', () => {
  assert.equal(works.wells.filter((w) => !w.grille).length, 3)
  const lab = place(/Physics Laboratory/).position, snu = place(/Academic Block 1/).position
  for (const n of [1, 2, 3]) {
    const p = campus.places.find((q) => q.name === `Well ${n}`); assert.ok(p, `Well ${n}`)
    const w = works.wells.find((q) => q.id === p.id); assert.ok(w && Math.hypot(w.at[0] - p.position[0], w.at[1] - p.position[1]) < 1 && /20\d\d/.test(w.source), `Well ${n}`)
  }
  const near = (at, reach) => works.wells.filter((w) => Math.hypot(w.at[0] - at[0], w.at[1] - at[1]) < reach).length
  assert.equal(near(lab, 75), 2); assert.equal(near(snu, 175), 1)
})
test('no_place_is_called_a_canal, and no channel rests on that misheard word', () => {
  assert.ok(!campus.places.some((p) => /canal/i.test(p.name)))
  for (const c of world.utilities.channels) assert.ok(!/student|canal/i.test(`${c.name} ${c.source}`), c.id)
})
test('every_hostel_has_a_sewer_chamber_whose_pipe_joins_the_main_line', () => {
  const chambers = plan.pieces.filter((p) => p.kind === 'chamber'), covers = plan.pieces.filter((p) => p.kind === 'manhole')
  for (const b of world.buildings.filter((q) => q.style === 'hostel')) {
    const own = chambers.filter((c) => c.id === `sewer:${b.id}`); assert.equal(own.length, 1, b.id)
    const c = own[0], ring = b.polygons[0][0], gap = Math.min(...ring.slice(1).map((q, i) => point([c.x, c.z], ring[i], q)))
    assert.ok(gap > 0.7 && gap < 3.2, `${b.id}: ${gap.toFixed(1)} m from its wall`)
    assert.ok(covers.some((m) => Math.hypot(m.x - c.main[0], m.z - c.main[1]) < 0.1), `${b.id} drains to nothing`)
  }
})
test('sewer_covers_lie_at_the_junctions_of_the_walks', () => {
  const covers = plan.pieces.filter((p) => p.kind === 'manhole'), at = furniture.junctions(campus.routes).filter(([x, z]) => !plan.ground.kept.inside(x, z)), served = at.filter((j) => covers.some((c) => Math.hypot(c.x - j[0], c.z - j[1]) < 9))
  assert.ok(at.length > 60, `${at.length} junctions`); assert.ok(served.length > at.length * 0.85, `${served.length} of ${at.length}`)
  for (const c of covers) assert.ok(plan.ground.hard(c.x, c.z), `${c.id} is not on paving`)
})
test('the_laundry_shows_only_what_was_seen: roof, lean-to, washing, and bundles on a bare floor', () => {
  const ring = world.buildings.find((b) => b.id === hostels.laundryId).polygons[0][0], s = sink(); hostels.laundry(ring, s, false)
  assert.equal(s.signs.length, 0, 'no picture shows a name board')
  assert.ok(!s.solid.surf.includes(Surf.glow)); assert.deepEqual(hostels.laundryGuesses.slice().sort(), ['doorway', 'heights', 'plain walls'])
})
test('the_abandoned_building_by_the_laundry_stands_in_ruin_where_the_picture_shows_it', () => {
  const b = world.buildings.find((q) => q.id === hostels.ruinId), ring = b.polygons[0][0]
  for (const [x, z] of [[348, 136], [345, 155], [355, 152]]) assert.ok(insideRing(x, z, ring), `${x},${z} is not part of it`)
  const laundry = campus.places.find((p) => p.id === hostels.laundryId).position, pin = place(/abandoned/i); assert.ok(pin && pin.id === b.id && Math.hypot(pin.position[0] - laundry[0], pin.position[1] - laundry[1]) < 45)
  const s = sink(); hostels.ruin(s, false); assert.equal(hostels.ruinHoles.length, 3); assert.equal(s.glass.index.length, 0, 'a ruin with whole windows')
  // Straight down through each hole nothing of the roof is met.
  const { position: p, index: t } = s.solid
  for (const [x, z] of hostels.ruinHoles) for (let i = 0; i < t.length; i += 3) {
    const v = [0, 1, 2].map((k) => [p[t[i + k] * 3], p[t[i + k] * 3 + 1], p[t[i + k] * 3 + 2]]); if (Math.min(...v.map((q) => q[1])) < 2.4) continue
    assert.ok(!insideRing(x, z, [...v, v[0]].map((q) => [q[0], q[2]])), `the roof covers the hole at ${x},${z}`)
  }
})
test('well_1_has_the_brick_rim_the_picture_shows, and well water lies still', async () => {
  const u = await import('../../apps/web/src/world/utilities.ts'), one = works.wells.find((w) => w.id === 'well/physics-west')
  assert.equal(one.rim, 'brick')
  const draw = (w) => { const s = sink(); const [pool] = u.wells([w], () => s); return { s, pool } }
  assert.ok(draw(one).s.solid.surf.filter((v) => v === Surf.brick).length > 200); assert.ok(!draw(works.wells[1]).s.solid.surf.includes(Surf.brick))
  // Water this deep in its ring is drawn with hardly a ripple.
  assert.ok(draw(one).pool.depth > 0.3)
  assert.match(await (await import('node:fs/promises')).readFile(new URL('../../apps/web/src/world/world.tsx', import.meta.url), 'utf8'), /waterMaterial\(assets\.water, this\.time, '#161d17', 0\.12\)/)
})
test('no_buildings_drain_or_apron_runs_out_onto_a_road_or_a_walk', async () => {
  const a = await import('../../apps/web/src/world/architecture.ts'), hard = (x, z) => plan.ground.hard(x, z), faults = []
  for (const b of world.buildings.filter((q) => q.style === 'hostel')) {
    const s = sink(); a.raise(b, s.solid, s.glass, [], (w) => w.length, false, hard)
    // Only the strip at the foot lies this low and faces up.
    const p = s.solid.position, n = s.solid.normal
    for (let i = 0; i < p.length; i += 12) if (n[i + 1] > 0.99 && Math.max(p[i + 1], p[i + 4], p[i + 7], p[i + 10]) < 0.29) {
      const x = (p[i] + p[i + 3] + p[i + 6] + p[i + 9]) / 4, z = (p[i + 2] + p[i + 5] + p[i + 8] + p[i + 11]) / 4
      if (hard(x, z)) faults.push(`${b.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`)
    }
  }
  assert.deepEqual(faults.slice(0, 5), [])
})
test('the_well_behind_the_sports_hall_is_covered_by_a_cage, stands clear of the hall and cannot be walked into', async () => {
  const u = await import('../../apps/web/src/world/utilities.ts'), covered = works.wells.filter((w) => w.grille); assert.equal(covered.length, 1)
  const [w] = covered, hall = world.buildings.find((b) => b.id === 'way/1435782880').polygons[0][0], s = sink(); assert.ok(Math.max(...[w.at[1] + w.radius + 0.35]) < Math.min(...hall.map((p) => p[1])))
  u.wells([w], () => s); const over = s.solid.position.filter((_, i) => i % 3 === 1).filter((y) => y > 1.1).length; assert.ok(over > 400, 'no bars over the water')
  assert.ok(u.utilitySolids({ channels: [], wells: [w] }).some(([r]) => r.length === 29 && Math.hypot(r[0][0] - w.at[0], r[0][1] - w.at[1]) < w.radius + 0.5)); assert.ok(!world.amenities.pergolas.some((p) => 'round' in p))
})
