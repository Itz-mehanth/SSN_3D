import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as A from '../../apps/web/src/world/amenities.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const json = async (name) => JSON.parse(await readFile(new URL(`../../${name}`, import.meta.url)))
const world = await json('apps/web/public/world/phase-1/world.json'), campus = await json('apps/web/public/world/phase-1/campus.json'), a = world.amenities, source = await json('data/campus/amenities.json')
const raw = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const inside = ([x, z], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) hit = !hit } return hit }
const middle = (ring) => { const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2] }
const area = (id) => campus.areas.find((v) => v.id === id), far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1])

test('the volleyball court is beside the basketball court at SNU, and the hostels have their own ground and court', () => {
  const volley = area('orbit/volleyball'), ball = area('way/765612831'); assert.ok(volley && ball && area('orbit/hostel-ground') && area('way/765619667'))
  assert.ok(far(middle(volley.polygons[0][0]), middle(ball.polygons[0][0])) < 45)
})
test('courts are drawn at regulation size', () => {
  assert.deepEqual(A.courtSize, { basketball: [15, 28], tennis: [10.97, 23.77], volleyball: [9, 18] })
  for (const [sport, [w, l]] of Object.entries(A.courtSize)) for (const line of A.markings(sport)) for (const [x, z] of line) assert.ok(Math.abs(x) <= w / 2 + 0.01 && Math.abs(z) <= l / 2 + 0.01, sport)
})
test('no road is cut through a building at SNU', () => {
  const road = campus.routes.find((r) => r.id === 'way/826957670'); assert.ok(road)
  for (const line of road.lines) for (let i = 1; i < line.length; i++) for (let t = 0; t <= 1; t += 0.02) { const p = [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]; for (const b of world.buildings) for (const [ring] of b.polygons) assert.ok(!inside(p, ring), `${b.id} at ${p}`) }
})
test('no plant grows in a yard, on a court or through the temple', () => {
  const kept = [...a.yards.flatMap((y) => y.polygons), area('orbit/volleyball').polygons[0]]
  for (let i = 0; i < forest.length; i += 6) { const p = [forest[i] / 10, forest[i + 1] / 10]; for (const [ring, ...holes] of kept) assert.ok(!inside(p, ring) || holes.some((h) => inside(p, h)) || a.parking.islands.some((r) => inside(p, r)), `plant at ${p}`); assert.ok(far(p, [745, -12]) > 5, `plant in the temple at ${p}`) }
})
test('every place in the bar has a name, a group that exists and a position on the campus map', () => {
  const groups = new Set(campus.placeGroups.map((g) => g.id ?? g)), ids = campus.places.map((p) => p.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const p of campus.places) { assert.ok(p.name?.trim(), p.id); assert.ok(p.position.every(Number.isFinite), p.id); assert.ok(groups.has(p.group), `${p.id} ${p.group}`) }
})
test('invented_names_are_never_painted_on_a_shop: a stall without a known name has no sign', () => {
  for (const s of source.stalls) assert.ok(!/tea & snacks|snacks|tea stall/i.test(s.name ?? ''), `${s.id} carries an invented name`)
  const signs = []; A.stall({ ring: [[0, 0], [6, 0], [6, 5], [0, 5]], name: '', colour: '#336699', roof: '#888888', yaw: 0 }, { solid: new Mesher(), glass: new Mesher(), signs, beds: [] }, true)
  assert.equal(signs.length, 0)
})
test('guesses are labelled in the data', () => { assert.match(source.note, /estimate/i); for (const s of source.stalls) assert.ok(s.guess || s.source, `${s.id} says neither where it comes from nor that it is a guess`) })
