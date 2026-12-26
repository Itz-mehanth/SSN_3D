// What a student who lives there corrected on 26 December 2026, checked against the college's own site map (Self Study Report 2017, page 163) and the satellite picture of 2026-06-30.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing } from '../../apps/web/src/world/architecture.ts'
import { hostels, atriumRoof } from '../../apps/web/src/world/hostels.ts'
import { court, courtFloor } from '../../apps/web/src/world/amenities.ts'
import * as park from '../../apps/web/src/world/hostel-park.ts'
import * as gate from '../../apps/web/src/world/gate-works.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const file = (f) => readFile(new URL(`../../${f}`, import.meta.url)), json = async (f) => JSON.parse(await file(f))
const [world, campus, places] = await Promise.all(['apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json', 'data/campus/places.json'].map(json))
const raw = await file('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), plants = []
for (let i = 0; i < forest.length; i += 6) plants.push({ x: forest[i] / 10, z: forest[i + 1] / 10, h: forest[i + 2] / 100 })
const all = places.groups.flatMap((g) => g.places), sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const route = (id) => campus.routes.find((r) => r.id === id), seg = ([x, z], [a, b], [c, d]) => { const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); return Math.hypot(x - a - (c - a) * t, z - b - (d - b) * t) }
const near = (p, line) => Math.min(...line.slice(1).map((b, i) => seg(p, line[i], b))), over = (p, polys) => polys.some(([o, ...h]) => insideRing(...p, o) && !h.some((r) => insideRing(...p, r)))

test('the_gents_hostels_are_numbered_1_to_9_and_none_is_called_pg', () => {
  const of = { 'relation/19682616': '1', 'way/765619662': '2', 'way/765619661': '3', 'way/765619660': '4', 'relation/19682648': '5', 'relation/19682615': '6' }
  for (const [id, n] of Object.entries(of)) { assert.equal(all.find((p) => p.id === id)?.name, `Gents Hostel ${n}`); for (const d of hostels[id].doors) assert.equal(d.text, `GENTS HOSTEL - ${n}`) }
  assert.match(all.find((p) => p.id === 'way/1435780747').name, /^Gents Hostel 7 and 8/); assert.match(all.find((p) => p.id === 'orbit/south-block').name, /^Gents Hostel 9/)
  assert.ok(!all.some((p) => /PG Hostel/i.test(p.name + p.short))); assert.ok(!world.buildings.some((b) => /PG HOSTEL/i.test(b.name ?? ''))); assert.ok(!Object.values(hostels).some((h) => h.doors.some((d) => /^PG/.test(d.text))))
  assert.ok(all.some((p) => p.name === 'PG Mess') && all.some((p) => p.name === 'UG Mess'), 'both messes stay')
})
test('an_inside_way_runs_between_gents_4_and_the_park_and_along_the_front_of_gents_5', () => {
  const [line] = route('orbit/hostel-inner').lines
  for (const p of [[338.5, 200], [360, 233]]) assert.ok(near(p, line) < 2.5, `${p}`)
  assert.ok(near([395.6, 233.2], line) < 0.5 && near([338.5, 164.2], line) < 0.5)
})
test('gents_5_has_a_park_in_front: a lamp in the middle of a round lawn, poles, red seats that face it, and trees round an open east side', () => {
  const p = world.amenities.hostelPark, [cx, cz] = p.circle.at; assert.deepEqual(p.centreLamp, p.circle.at)
  assert.ok(p.seats.length >= 6 && p.lamps.length >= 4 && p.rods.length >= 1)
  for (const [x, z, yaw] of p.seats) assert.ok(Math.sin(yaw) * (cx - x) + Math.cos(yaw) * (cz - z) > 0, `the seat at ${x},${z} turns its back on the lamp`)
  const s = sink(); park.hostelPark(p, s, false); assert.ok(s.solid.index.length / 3 > 300 && s.solid.index.length / 3 < 9000)
  assert.ok(Math.max(...s.solid.position.filter((_, i) => i % 3 === 1)) > 8, 'the rods stand above the lamps')
  for (const [x, z] of [...p.seats, ...p.lamps, ...p.rods]) { assert.ok(!world.buildings.some((b) => over([x, z], b.polygons)), `in a wall at ${x},${z}`); assert.ok(!over([x, z], world.roads) && !over([x, z], world.paths), `on a way at ${x},${z}`) }
  assert.deepEqual(plants.filter((q) => q.x > 377 && q.x < 389 && q.z > 196 && q.z < 217 && q.h > 3), [], 'the east side is open')
  const tall = (x0, x1, z0, z1) => plants.filter((q) => q.h > 4 && q.x > x0 && q.x < x1 && q.z > z0 && q.z < z1).length
  assert.ok(tall(343, 376, 189, 204) >= 5, `${tall(343, 376, 189, 204)} trees north-west`); assert.ok(tall(343, 391, 218, 232) >= 7, `${tall(343, 391, 218, 232)} trees south`)
})
test('the_dome_over_gents_9_is_cut_open_at_the_top, and rain falls through it to a drained floor', () => {
  const a = hostels['orbit/south-block'].atrium, m = new Mesher(), top = 24; atriumRoof(m, a, top, false); const P = m.position, r = []
  for (let i = 0; i < P.length; i += 3) r.push([Math.hypot((P[i] - a.at[0]) / a.eye[0], (P[i + 2] - a.at[1]) / a.eye[1]), P[i + 1]])
  const [, , ...none] = [0, 0, ...r.filter(([k, y]) => k < 0.97 && y > 1)]; assert.deepEqual(none, [], 'nothing closes the opening')
  for (let i = 0; i < m.index.length; i += 3) { const t = [0, 1, 2].map((k) => m.index[i + k] * 3); if (Math.min(...t.map((k) => P[k + 1])) < 2) continue; assert.ok(!(insideRing(a.at[0], a.at[1], [...t, t[0]].map((k) => [P[k], P[k + 2]]))), 'a face hangs across it') }
  const shell = r.filter(([, y]) => y > top + 2); assert.ok(Math.max(...shell.map(([, y]) => y)) > top + 4 && new Set(shell.map(([, y]) => y.toFixed(1))).size > 5, 'it curves up to the rim')
  const court = world.buildings.find((b) => b.id === 'orbit/south-block').polygons[0]; assert.ok(court[1] && insideRing(...a.at, court[1]), 'the block is open under it')
  assert.ok(r.some(([k, y]) => k < 0.5 && y < 0.4), 'there is a floor below')
})
test('the_hostel_basketball_court_has_its_painted_floor, a fence with a way in, and braced hoops', () => {
  const f = world.boundaries.lines.find((l) => l.id === 'hostel-court/fence'); assert.ok(f && f.kind === 'fence' && f.height > 3)
  const gap = Math.hypot(f.line[0][0] - f.line.at(-1)[0], f.line[0][1] - f.line.at(-1)[1]); assert.ok(gap > 1.8 && gap < 4)
  const tones = courtFloor('basketball', true).map((q) => q.tone); for (const t of ['end', 'arc', 'key', 'dot']) assert.ok(tones.includes(t), t)
  for (const { outer } of courtFloor('basketball', true)) for (const [x, z] of outer) assert.ok(Math.abs(x) < 7.6 && Math.abs(z) < 14.1)
  const m = new Mesher(); court('basketball', [0, 0], m, false, 0, true); assert.ok(m.index.length / 3 > 700 && m.index.length / 3 < 6000)
})
test('the_way_from_the_departments_follows_the_cdc_to_the_pole_and_nothing_crosses_that_ground', () => {
  assert.ok(!route('orbit/dept-north') && !route('orbit/shops-link'))
  const [line] = route('orbit/cdc-edge').lines, pole = world.amenities.flagGround.flagpole.at
  assert.ok(near([44, 39.7], line) < 0.5 && Math.hypot(line.at(-1)[0] - pole[0], line.at(-1)[1] - pole[1]) < 4)
  for (const p of [[8, 25], [16, 24], [43, 15], [42, 4], [0, 20]]) assert.ok(!over(p, world.paths), `paving at ${p}`)
})
test('the_bank_is_in_the_left_wing_of_management', () => { const b = all.find((p) => p.id === 'mercantile-bank'); assert.ok(b.at[0] < 312, `${b.at}`) })
test('the_biometric_entry_stands_in_the_car_park_and_not_beside_the_gate', () => {
  const { sheds } = world.amenities, bio = sheds.find((s) => s.as === 'entry'), long = sheds.find((s) => s.id === 'gate-long-shed'), c = [0, 1].map((k) => bio.ring.reduce((q, p) => q + p[k], 0) / 4)
  assert.equal(bio.id, 'biometric-shed'); assert.ok(c[0] > 822 && c[0] < 838 && c[1] < 25 && c[1] > -35, `${c}`); assert.equal(long.as, 'shops')
  const s = sink(); gate.southShed(long, s.solid, s.signs); assert.ok(!s.signs.some((q) => /BIOMETRIC/.test(q.text)))
  assert.ok(!campus.routes.some((r) => /^orbit\/biometric-(walk|from|strip)/.test(r.id)), 'the invented pavements are gone')
  assert.ok(all.find((p) => p.name === 'Biometric Entry').id === 'shed/biometric-shed')
})
test('water_lies_beside_the_highway_in_front_of_the_car_park, clear of the road', () => {
  const w = world.amenities.roadsideWater; assert.ok(w.length >= 3)
  for (const { ring } of w) for (const p of ring) assert.ok(!over(p, world.roads), `${p}`)
  assert.ok(w.some(({ ring }) => insideRing(923, -45, [...ring, ring[0]])) && w.some(({ ring }) => insideRing(900, 12, [...ring, ring[0]])))
  assert.deepEqual(plants.filter((q) => w.some(({ ring }) => insideRing(q.x, q.z, [...ring, ring[0]]))), [])
})
test('the_land_south_of_the_gate_is_thick_scrub_and_the_field_by_the_car_park_is_bare', () => {
  const count = (x0, x1, z0, z1) => plants.filter((q) => q.x > x0 && q.x < x1 && q.z > z0 && q.z < z1).length / ((x1 - x0) * (z1 - z0)) * 1000
  assert.ok(count(680, 780, 100, 135) > 14, `${count(680, 780, 100, 135)}`); assert.ok(count(812, 830, 130, 155) > 14); assert.ok(count(848, 880, 0, 40) < 1)
})
test('what_stands_outside_the_ug_mess_is_against_its_walls_and_off_the_road', () => {
  const [ring] = world.buildings.find((b) => b.id === 'way/1435780745').polygons[0], s = sink(); park.messFront(world.amenities.hostelPark.mess, s, false)
  const P = s.solid.position; let far = 0, road = 0
  for (let i = 0; i < P.length; i += 3) { const p = [P[i], P[i + 2]]; if (P[i + 1] < 1.9) far = Math.max(far, near(p, ring)); if (over(p, world.roads)) road++ }
  assert.ok(far < 4, `something stands ${far.toFixed(1)} m out`); assert.equal(road, 0, 'on the road')
  for (const w of park.messRows(world.amenities.hostelPark.mess)) assert.ok(near(w, ring) < 0.5, `${w} is past the end of the wall`)
})
test('nothing_grows_in_the_court_under_the_dome, and the courts are painted concrete, not paving blocks', async () => {
  const hole = world.buildings.find((b) => b.id === 'orbit/south-block').polygons[0][1]
  assert.deepEqual(plants.filter((q) => insideRing(q.x, q.z, hole)), [])
  const source = (await file('apps/web/src/world/world.tsx')).toString(); assert.ok(!/pavingMaterial\([^)]*'court-/.test(source)); assert.match(source, /courtMaterial\(/)
})
test('the_white_edge_round_the_dome_reaches_its_corners', () => {
  const a = hostels['orbit/south-block'].atrium, m = new Mesher(); atriumRoof(m, a, 24, false); const P = m.position
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = a.at[0] + sx * (a.size[0] / 2 - 0.3), z = a.at[1] + sz * (a.size[1] / 2 - 0.3); let hit = false
    for (let i = 0; i < m.index.length; i += 3) { const t = [0, 1, 2].map((k) => m.index[i + k] * 3); if (t.every((k) => Math.abs(P[k + 1] - 25.02) < 0.01) && insideRing(x, z, [...t, t[0]].map((k) => [P[k], P[k + 2]]))) hit = true }
    assert.ok(hit, `a hole at the corner ${x.toFixed(1)}, ${z.toFixed(1)}`) }
})
test('the_dome_seen_from_afar_is_light', () => {
  const a = hostels['orbit/south-block'].atrium, count = (simple) => { const m = new Mesher(); atriumRoof(m, a, 24, simple); return m.index.length / 3 }
  assert.ok(count(true) < 520, `${count(true)}`); assert.ok(count(false) > count(true) * 3)
})
