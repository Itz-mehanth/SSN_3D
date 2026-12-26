// The college's own papers, filed for its environmental clearance. The owner, 2026-12-26: they are the source of truth.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing, raise } from '../../apps/web/src/world/architecture.ts'
import { mainGate } from '../../apps/web/src/world/landmarks.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const json = async (f) => JSON.parse(await readFile(new URL(`../../${f}`, import.meta.url)))
const [papers, world, campus, amenities, places] = await Promise.all(['data/campus/official-papers.json', 'apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json', 'data/campus/amenities.json', 'data/campus/places.json'].map(json))
const shut = (r) => [...r, r[0]]
const drawn = new Map(world.buildings.map((b) => [b.id, b])), sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const build = (b, simple = false) => { const s = sink(); raise({ ...b, roofwork: undefined }, s.solid, s.glass, s.signs, (w) => w.length, simple); return s }
const top = (m) => m.position.reduce((h, v, i) => i % 3 === 1 ? Math.max(h, v) : h, 0)

test('every building has the floors and the height the papers give', () => {
  for (const [id, { floors, heightM, stilt, wing }] of Object.entries(papers.buildings)) {
    const b = drawn.get(id); assert.ok(b, `${id} is not drawn`); assert.equal(b.floors, floors, id); assert.equal(b.heightM, heightM, id); assert.equal(!!b.stilt, !!stilt, id)
    if (wing) assert.equal(drawn.get(wing.id)?.floors, wing.floors, wing.id)
  }
  // The papers stop at ten levels, Staff Block C.
  assert.ok(world.buildings.every((b) => b.floors <= 10))
})
test('a given height is the height of the walls, whatever the style', () => {
  for (const [id, { heightM }] of Object.entries(papers.buildings)) if (heightM && drawn.get(id).style !== 'auditorium') {
    const b = drawn.get(id), low = top(build({ ...b, heightM }).solid), high = top(build({ ...b, heightM: heightM + 1 }).solid)
    assert.ok(Math.abs(high - low - 1) < 0.05, `${id} does not follow its height`); assert.ok(low > heightM && low < heightM + 6.5, `${id}: ${low} for ${heightM}`)
  }
})
test('the staff blocks stand on open pillars, with no wall in the lowest level', () => {
  for (const id of ['way/1441886124', 'orbit/staff-slab', 'orbit/staff-block-c']) {
    const b = drawn.get(id), area = (m) => { let n = 0; for (let i = 0; i < m.index.length; i += 3) { const p = [0, 1, 2].map((k) => m.position.slice(m.index[i + k] * 3, m.index[i + k] * 3 + 3)); if (p.every((q) => q[1] > 0.6 && q[1] < 2.6)) n++ } return n }
    assert.ok(area(build(b).glass) === 0, `${id} has windows among its pillars`)
  }
})
test('what is only planned is not drawn, and no floor is added before it is built', () => {
  for (const { what, ring, keepFloors, today = [] } of papers.onlyPlanned) {
    if (ring) for (const b of world.buildings) if (!today.includes(b.id)) assert.ok(!b.polygons[0][0].some((p) => insideRing(...p, shut(ring))), `${what}: ${b.id}`)
    for (const [id, n] of Object.entries(keepFloors ?? {})) assert.equal(drawn.get(id).floors, n, id)
  }
})
test('what is being built in 2026 stands as a bare frame behind its fence', () => {
  for (const { id } of papers.beingBuilt) { const s = world.amenities.sites.find((q) => q.id === id); assert.ok(s?.frames?.length, id); for (const { ring } of s.frames) for (const p of ring) assert.ok(insideRing(...p, shut(s.ring)), `${id} sticks out at ${p}`) }
})
test('the main gate reads SHIV NADAR UNIVERSITY, as in the street photograph of May 2026', () => {
  const s = sink(); mainGate([0, 0], 0, s); const names = s.signs.map((q) => q.text)
  assert.ok(names.includes('SHIV NADAR UNIVERSITY')); assert.ok(!names.includes('SSN INSTITUTIONS'))
})
test('the places the papers name can be found by name', () => {
  const all = places.groups.flatMap((g) => g.places), has = (id, name) => assert.ok(all.some((p) => p.id === id && name.test(p.name ?? p.short)), `${id} ${name}`)
  has('water-works', /sewage/i); has('way/1435782883', /primary substation/i); has('way/765619666', /secondary substation/i); has('way/765612854', /animal house/i); has('way/765619670', /drivers/i); has('detected/b5977c39-476c', /sports store/i); has('way/765619674', /ladies hostel 6/i)
})
test('the roads on the plan that the picture confirms are there', () => {
  const near = (p) => campus.routes.some((r) => r.kind === 'road' && r.lines.some((l) => l.slice(1).some((b, i) => { const a = l[i], x = b[0] - a[0], z = b[1] - a[1], q = x * x + z * z, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * z) / q)); return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - z * t) < 5 })))
  for (const [what, ...points] of [['the rear road', [-1000, 164], [-1150, 206], [-1240, 259], [-1340, 246]], ['the west leg beside Shiv Nadar', [-457, -60]], ['the north link of the staff houses', [588, -362], [615, -347]]]) for (const p of points) assert.ok(near(p), `${what} at ${p}`)
})
test('a running track goes round the football field, and nothing grows on it', async () => {
  const { track } = amenities; assert.ok(track.lanes === 8 && track.outer.length > 40 && track.inner.length > 40)
  for (const p of track.inner) assert.ok(insideRing(...p, shut(track.outer))); const raw = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), f = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
  for (let i = 0; i < f.length; i += 6) { const p = [f[i] / 10, f[i + 1] / 10]; assert.ok(!insideRing(...p, shut(track.outer)), `a plant on the track at ${p}`) }
})
