import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { raise } from '../../apps/web/src/world/architecture.ts'
import { ladiesGate } from '../../apps/web/src/world/hostels.ts'
import { coachPlaces } from '../../apps/web/src/world/landmarks.ts'
import { openAirTheatre } from '../../apps/web/src/world/theatre.ts'
import { Mesher, Surf } from '../../apps/web/src/world/mesher.ts'

const read = (file) => readFile(new URL(`../../${file}`, import.meta.url)), json = async (file) => JSON.parse(await read(file))
const [world, campus, survey] = await Promise.all(['apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json', 'data/campus/orbit-survey.json'].map(json))
const inside = ([x, z], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > z) !== (ring[j][1] > z) && x < (ring[j][0] - ring[i][0]) * (z - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) hit = !hit; return hit }
const within = (p, polygons) => polygons.some(([outer, ...holes]) => inside(p, outer) && !holes.some((h) => inside(p, h)))
const middle = (ring) => [0, 1].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length)

test('no building stands on a sports court', () => {
  for (const area of campus.areas.filter((a) => a.category === 'pitch')) for (const b of world.buildings) assert.ok(!within(middle(b.polygons[0][0].slice(1)), area.polygons), `${b.id} stands on ${area.id}`)
})

test('no coach is parked inside a building or on the road', () => {
  for (const { x, z, yaw } of coachPlaces(world.busBay)) for (const along of [-5.5, 0, 5.5]) for (const out of [-1.25, 1.25]) {
    const p = [x + along * Math.cos(yaw) + out * Math.sin(yaw), z - along * Math.sin(yaw) + out * Math.cos(yaw)]
    assert.ok(!world.buildings.some((b) => within(p, b.polygons)) && !within(p, world.roads), `coach at ${p.map(Math.round)}`)
  }
})

test('no building wears a sloping clay roof but the photographed ladies gatehouse: every one is a flat terrace, red only where the coating is seen', () => {
  const red = world.buildings.filter((b) => b.roof === 'red')
  assert.ok(red.length >= 15 && world.buildings.every((b) => b.style !== 'tile' || b.roof))
  for (const b of world.buildings.filter((b) => b.roof)) { const m = new Mesher(); raise(b, m, new Mesher(), [], () => 0, true); const tiles = m.surf.flatMap((s, i) => s === Surf.tile ? [[m.position[i * 3], m.position[i * 3 + 2]]] : []), g = ladiesGate; assert.ok(tiles.every(([x, z]) => x > g.west - 1 && x < g.east + 1 && z > g.north - 1 && z < g.south + 1), `${b.id} has clay tiles`) }
})

test('every walk seen from orbit can be followed on paving from end to end, over every gap of trees', () => {
  const paved = [...world.paths, ...world.roads, ...campus.landscape.park.paths, ...campus.landscape.surfaces.filter((s) => ['paving', 'grooved', 'asphalt'].includes(s.kind)).flatMap((s) => s.polygons)]
  const [tx, tz] = campus.scenicSpots.find((s) => s.id === 'clock-tower').position
  // An earth lane has no paving to follow; boundaries.test.mjs follows its bare soil instead.
  for (const { id } of survey.walks.filter((w) => !world.amenities.lanes.includes(w.id))) {
    const line = campus.routes.find((r) => r.id === id).lines[0]
    for (let i = 1; i < line.length; i++) for (let t = 0.02; t < 1; t += 0.06) {
      const p = [0, 1].map((k) => line[i - 1][k] + (line[i][k] - line[i - 1][k]) * t)
      assert.ok(within(p, paved) || within(p, world.buildings.flatMap((b) => b.polygons)) || Math.hypot(p[0] - tx, p[1] - tz) < 39.7, `${id} breaks off at ${p.map(Math.round)}`)
    }
  }
})

test('every walk has the same pale stone tile, and red is kept for the ring round the tower', async () => {
  const source = String(await read('apps/web/src/world/world.tsx'))
  assert.match(source, /flat\(\[\.\.\.world\.paths, \.\.\.paved[^\n]*slabs/)
  assert.doesNotMatch(source, /park\.paths[^\n]*brick/)
})

test('the open-air stage looks north-west over its paving to the lawn, is drawn once, and no tree grows through it', async () => {
  const { stage, fan } = world.theatre, back = middle(stage.slice(1)), front = middle(fan.slice(1)), lawn = middle(survey.theatre.lawn)
  for (const to of [front, lawn]) assert.ok(to[0] < back[0] && to[1] < back[1], 'the audience is not north-west of the stage')
  assert.ok(!world.buildings.some((b) => within(middle(b.polygons[0][0].slice(1)), [[stage]])), 'a second building stands on the stage')
  // The mouth of the shell is open, the wall behind it is not.
  const solid = new Mesher(); openAirTheatre(world.theatre, { solid, glass: new Mesher(), signs: [], beds: [] })
  const at = Array.from({ length: solid.position.length / 3 }, (_, i) => solid.position.slice(i * 3, i * 3 + 3)), toward = ([x, , z]) => -(x - back[0]) - (z - back[1])
  const roof = (list) => Math.max(...list.map((p) => p[1])), front2 = roof(at.filter((p) => toward(p) > 4)), back2 = roof(at.filter((p) => toward(p) < -6)); assert.ok(front2 - back2 > 1, `the canopy does not open to the north-west: ${front2} in front, ${back2} behind`)
  const bin = await read('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(bin.buffer, bin.byteOffset, bin.length / 2)
  for (let i = 0; i < forest.length; i += 6) assert.ok(!within([forest[i] / 10, forest[i + 1] / 10], [[stage]]), 'a plant grows in the stage')
})
