// Places a student pointed out as wrong or missing, held against the map.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { coachPlaces, foodCourt, kiosk, metroCafe } from '../../apps/web/src/world/landmarks.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const json = async (file) => JSON.parse(await readFile(new URL(`../../${file}`, import.meta.url), 'utf8'))
const [world, campus] = await Promise.all([json('apps/web/public/world/phase-1/world.json'), json('apps/web/public/world/phase-1/campus.json')])
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const inside = ([x, z], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > z) !== (ring[j][1] > z) && x < (ring[j][0] - ring[i][0]) * (z - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) hit = !hit; return hit }
const within = (p, polygons) => polygons.some(([outer, ...holes]) => inside(p, outer) && !holes.some((h) => inside(p, h)))

test('parked coaches never overlap, as they did when each was parked nose to tail', () => {
  const clash = (list) => list.slice(1).filter((b, i) => { const a = list[i], c = Math.cos(a.yaw), s = Math.sin(a.yaw), dx = b.x - a.x, dz = b.z - a.z; return Math.abs(dx * c - dz * s) < 11 && Math.abs(dx * s + dz * c) < 2.6 }).length
  const places = coachPlaces(world.busBay)
  assert.equal(clash(places), 0)
  assert.ok(clash(places.map((p) => ({ ...p, yaw: world.busBay.yaw + Math.PI / 2 - 1.5 }))) > 15, 'the check no longer knows the old mistake')
})

test('the cafe faces the road beside it', () => {
  const cafe = campus.scenicSpots.find((s) => s.id === 'metro-cafe'), s = sink()
  metroCafe(cafe.position, s)
  const [sign] = s.signs, look = [Math.sin(sign.yaw), Math.cos(sign.yaw)]
  const step = (d) => [sign.position[0] + look[0] * d, sign.position[2] + look[1] * d]
  assert.ok(Array.from({ length: 20 }, (_, d) => step(d)).some((p) => within(p, world.roads)), 'no road within 20 m of the front')
})

const middle = (b) => { const ring = b.polygons[0][0].slice(1); return [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length) }

test('Metro Cafe, Rishabh and Snow Cube stand in that order going north, all beside the slab lane', () => {
  const named = (name) => middle(world.buildings.find((b) => b.name === name)), cafe = campus.scenicSpots.find((s) => s.id === 'metro-cafe').position
  const [rishabh, snow] = [named('RISHABH FOOD COURT'), named('SNOW CUBE')], s = sink()
  assert.ok(cafe[1] > rishabh[1] + 20 && rishabh[1] > snow[1] + 6, 'the three are out of order')
  for (const [x] of [cafe, rishabh, snow]) assert.ok(x < -98 && x > -112)
  kiosk(world.buildings.find((b) => b.name === 'SNOW CUBE').polygons[0][0], s)
  assert.equal(s.signs[0].text, 'SNOW CUBE'); assert.ok(Math.sin(s.signs[0].yaw) > 0.99)
})

test('the ways past the food places are pale slabs, not asphalt, and can still be driven', () => {
  for (const p of [[-89.6, 140], [-89.9, 100], [-200, 80.8], [-200, 176.8]]) assert.ok(within(p, world.slabRoads) && within(p, world.roads), `${p}`)
  assert.ok(!within([-10, -9], world.slabRoads))
})

test('every department, hostel, mess and ground can be picked, and each group is offered on the first screen', async () => {
  const ids = campus.places.map((p) => p.id), names = campus.places.map((p) => p.name)
  assert.equal(new Set(ids).size, ids.length); assert.equal(new Set(names).size, names.length)
  const [minX, maxX] = campus.boundary.bounds[0]
  // Only the group for the neighbourhood holds places outside the wall.
  for (const p of campus.places) assert.ok(p.short && p.group && p.position.every(Number.isFinite) && (p.group === 'near' || p.position[0] > minX - 30 && p.position[0] < maxX + 30), p.id)
  // A building with its name on the wall must be on the list, under its own id or its map point.
  const listed = campus.places.map((p) => p.position)
  for (const b of world.buildings.filter((b) => b.name)) { const c = middle(b); assert.ok(ids.includes(b.id) || listed.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < 32), `${b.name} cannot be picked`) }
  const { readFile } = await import('node:fs/promises'), landing = await readFile(new URL('../../apps/web/src/landing.tsx', import.meta.url), 'utf8')
  assert.match(landing, /groups\.map/)
})

test('Rishabh food court stands next to Metro Cafe', () => {
  const court = world.buildings.find((b) => b.name === 'RISHABH FOOD COURT'), cafe = campus.scenicSpots.find((s) => s.id === 'metro-cafe').position, s = sink()
  assert.ok(court?.estimated && Math.min(...court.polygons[0][0].map((p) => Math.hypot(p[0] - cafe[0], p[1] - cafe[1]))) < 30)
  foodCourt(court.polygons[0][0], s)
  assert.equal(s.signs[0].text, court.name)
  // Its roof is blue sheet, as the picture from orbit shows.
  const m = s.solid, top = Math.max(...m.position.filter((_, i) => i % 3 === 1)); let blue = 0
  for (let i = 0; i < m.position.length; i += 3) if (m.position[i + 1] > 2.9 && m.normal[i + 1] > 0.9 && m.color[i + 2] > m.color[i] * 1.3) blue++
  assert.ok(top < 5.5 && blue >= 8, `${blue} roof corners are blue`)
  assert.ok(Math.sin(s.signs[0].yaw) > 0.99)
})

test('the long straight way past the library meets a road at both ends and is wide open there', () => {
  const [a, b] = campus.routes.find((r) => r.id === 'way/384463572').lines[0], l = Math.hypot(b[0] - a[0], b[1] - a[1])
  assert.ok(l > 320)
  for (const [p, q] of [[a, b], [b, a]]) {
    assert.ok(within([p[0] - (q[0] - p[0]) / l, p[1] - (q[1] - p[1]) / l], world.roads) || within(p, world.roads))
    assert.ok(!campus.landscape.campusVegetation.some((v) => v.area === 'cse-walk' && v.kind === 'shrub' && Math.hypot(v.position[0] - p[0], v.position[1] - p[1]) < 10), 'a hedge closes the mouth')
  }
})

test('the walks behind the tower cross and run out to the roads: four arms, no dead ends', () => {
  const [one, two] = campus.landscape.park.estimatedPaths
  const meet = one.find((p) => two.some((q) => q[0] === p[0] && q[1] === p[1]))
  assert.ok(meet && Math.hypot(meet[0] + 47, meet[1] + 73.4) < 1.5, 'the two walks do not meet where the satellite picture shows them meeting')
  for (const end of [one[0], one.at(-1), two[0], two.at(-1)]) assert.ok(within(end, world.roads), `${end} is not on a road`)
})
