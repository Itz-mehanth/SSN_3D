// The west and centre of campus: every building is accounted for, proven names are on the map, and corrected outlines stay corrected.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const json = async (file) => JSON.parse(await readFile(new URL(`../../${file}`, import.meta.url), 'utf8'))
const register = (name) => json(`data/campus/building-register/${name}.json`)
const [world, campus, mine, hostels, northEast] = await Promise.all([json('apps/web/public/world/phase-1/world.json'), json('apps/web/public/world/phase-1/campus.json'), register('west-centre'), register('hostels'), register('north-east')])
const entry = (id) => mine.buildings.find((b) => b.id === id), drawn = (id) => world.buildings.find((b) => b.id === id)
const inside = ([x, z], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > z) !== (ring[j][1] > z) && x < (ring[j][0] - ring[i][0]) * (z - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) hit = !hit; return hit }
const covers = (id, p) => { const b = drawn(id); assert.ok(b, `${id} is not drawn`); return b.polygons.some(([ring]) => inside(p, ring)) }

test('every_building_is_in_a_register: none on campus is left without a line saying what it is', () => {
  const known = new Set([mine, hostels, northEast].flatMap((r) => r.buildings.map((b) => b.id)))
  assert.deepEqual(world.buildings.map((b) => b.id).filter((id) => !/^(stall|shed)\//.test(id) && !known.has(id)), [])
})
test('each entry shows its evidence, and one without a name asks a question instead of inventing one', () => {
  assert.equal(new Set(mine.buildings.map((b) => b.id)).size, mine.buildings.length)
  for (const b of mine.buildings) {
    assert.ok(b.kind && b.note && ['proven', 'likely', 'unknown'].includes(b.certainty) && ['keep', 'reshape', 'remove', 'rename'].includes(b.action), b.id)
    assert.ok(b.evidence.length && b.evidence.every((e) => e.what && e.source && e.date), `${b.id} has no evidence`)
    if (b.name === null) assert.ok(b.question?.endsWith('?'), `${b.id} has neither a name nor a question`)
    if (b.name) assert.notEqual(b.certainty, 'unknown', b.id)
  }
})
test('a proven or likely name can be picked from the list of places', () => {
  for (const b of mine.buildings.filter((b) => b.name)) {
    const ring = drawn(b.id).polygons[0][0], place = campus.places.find((p) => p.id === b.id) ?? campus.places.find((p) => b.place === p.id && inside(p.position, ring) || Math.hypot(p.position[0] - ring[0][0], p.position[1] - ring[0][1]) < 60)
    assert.ok(place, `${b.name} (${b.id}) is not among the places`)
  }
})
test('the_incubation_centre_stands_beside_the_physics_laboratory, both just south of the mini auditorium', () => {
  const at = (name) => campus.places.find((p) => p.name === name)?.position, [i, p, m] = ['Incubation Centre', 'Chemistry and Physics Laboratory', 'Mini Auditorium'].map(at)
  assert.ok(i && p && m); assert.ok(Math.hypot(i[0] - p[0], i[1] - p[1]) < 70); assert.ok(p[1] > m[1] + 40 && i[1] > m[1] + 40)
  assert.equal(drawn('way/765612836').name, 'INCUBATION CENTRE')
})
test('removed_buildings_stay_gone', () => {
  const gone = mine.buildings.filter((b) => b.action === 'remove'); assert.ok(gone.length)
  for (const b of gone) assert.ok(!drawn(b.id), `${b.id} is back`)
})
test('the_mini_auditorium_is_the_east_hall, the first one met on the way in, beside the incubation centre', () => {
  assert.equal(drawn('way/765612838').name, 'MINI AUDITORIUM'); assert.ok(!drawn('way/765612837').name); assert.equal(entry('way/765619686').name, 'Main Canteen')
})
test('roofs seen from orbit are covered by the outlines drawn again', () => {
  for (const [id, on, off] of [
    ['way/1435785701', [[-385, 73], [-356, 105]], [[-392, 80]]], ['way/1435782880', [[-207, -125], [-248, -118]], [[-248, -104]]], ['orbit/sports-annexe', [[-248, -104], [-206, -112]], []],
    ['way/1435782881', [[-471, -50], [-486, -33]], [[-478, -62]]], ['way/765612836', [[-210, 203], [-218, 196]], [[-207, 210]]],
    ['way/1435782883', [[-370, 168], [-352, 168]], []], ['detected/68d26901-c4d9', [[-68, 346], [-48, 352]], [[-41, 358]]],
    ['detected/e8eae677-4904', [[-185, -163], [-180, -156]], []], ['detected/113c896f-5fb2', [[77, 112], [87, 120]], [[82, 123.5]]], ['detected/b02e3119-5e89', [[120, 112], [131, 120]], [[127, 123.5]]],
  ]) { for (const p of on) assert.ok(covers(id, p), `${id} misses the roof at ${p}`); for (const p of off) assert.ok(!covers(id, p), `${id} covers bare ground at ${p}`) }
})
test('the_central_blocks_stand_where_their_roofs_are_seen: CSE, IT, the Annexe and CDC, in pictures of 2022, 2023 and 2026', () => {
  // The mapped outlines lay 5 to 9 m too far north-west, while their neighbours fitted the same pictures within 2.5 m.
  for (const [id, roof, open] of [
    ['way/1435780748', [[42, 70], [44, 45], [14, 70], [18, 64]], [[7, 60], [25, 71]]],
    ['way/1435780742', [[99, 55], [80, 44], [62, 105], [99, 79]], [[56.5, 80], [97, 90], [64, 66]]],
    ['way/1435780741', [[145, 78], [126, 44], [145, 105], [108, 55]], [[103.4, 79], [142, 90], [110, 66]]],
    ['way/1435780743', [[143, 33], [64, 21], [103, 42], [135, 20]], [[54, 28], [80, 21], [60, 17]]],
  ]) { for (const p of roof) assert.ok(covers(id, p), `${id} misses its roof at ${p}`); for (const p of open) assert.ok(!covers(id, p), `${id} covers open ground at ${p}`) }
})
test('the_walks_between_the_departments_keep_clear_of_the_walls', () => {
  const near = ([x, z], ring) => Math.min(...ring.slice(1).map((b, i) => { const a = ring[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) }))
  const walks = campus.routes.filter((r) => /^orbit\/(dept-|cdc-edge|hostel-inner)/.test(r.id)); assert.equal(walks.length, 4)
  // A student, 2026-12-26: there is no path beside CSE from the open-air theatre to the road; the site map of 2017 draws none.
  assert.ok(!campus.routes.some((r) => r.id === 'orbit/dept-east'), 'the guessed path east of CSE is back')
  // A visitor, 2026-12-28: the line between the library and Academic Block 2 is a drain.
  assert.ok(!campus.routes.some((r) => r.id === 'orbit/dept-west'), 'the drain beside the library is a path again')
  for (const r of walks) for (const line of r.lines) for (let i = 1; i < line.length; i++) for (let t = 0; t <= 1; t += 0.05) {
    const p = [0, 1].map((k) => line[i - 1][k] + (line[i][k] - line[i - 1][k]) * t)
    for (const b of world.buildings) for (const [ring] of b.polygons) assert.ok(!inside(p, ring) && near(p, ring) > r.widthM / 2 - 0.05, `${r.id} runs into ${b.id} at ${p.map((v) => v.toFixed(1))}`)
  }
})
