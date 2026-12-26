import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { makeWalkArea } from '../../apps/web/src/drive-model.ts'
import * as near from '../../apps/web/src/world/locality.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const file = (path) => readFileSync(new URL(`../../${path}`, import.meta.url)), json = (path) => JSON.parse(file(path))
const l = json('data/campus/locality.json'), world = json('apps/web/public/world/phase-1/world.json'), campus = json('apps/web/public/world/phase-1/campus.json')
const inside = ([x, z], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) hit = !hit } return hit }
const corners = ([x, z, w, d, heading]) => { const a = -heading * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => [x + i * w / 2 * c + k * d / 2 * s, z - i * w / 2 * s + k * d / 2 * c]) }
const packed = file('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length))
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [] }), triangles = (...m) => m.reduce((n, q) => n + q.index.length / 3, 0)

test('every pylon stands on a mapped point of a mapped power line', () => {
  const all = near.pylons(l, 2400)
  assert.ok(all.length > 60)
  for (const p of all) assert.ok(l.power.find((w) => w.id === p.line).line.some((q) => Math.hypot(q[0] - p.at[0], q[1] - p.at[1]) < 3))
  assert.ok(l.power.every((w) => /^way\/\d+$/.test(w.id) && w.kv >= 110))
  // Three spots read off the public map by hand.
  for (const [x, z] of [[979, 599], [1103, 284], [870, 151]]) assert.ok(all.some((p) => Math.hypot(p.at[0] - x, p.at[1] - z) < 1.5), `no pylon near ${x}, ${z}`)
})
test('no pylon stands in a building, a house or a road', () => {
  for (const { at, kv } of near.pylons(l, 2400)) {
    const foot = kv < 150 ? 2.6 : 3.9
    for (const b of world.buildings) assert.ok(!b.polygons.some((p) => inside(at, p[0])), `pylon in ${b.id}`)
    for (const h of world.houses) if (Math.hypot(h[0] - at[0], h[1] - at[1]) < 60) assert.ok(!inside(at, corners(h)), `pylon ${at} in house ${h}`)
    for (const r of l.roads) assert.ok(near.nearest(at, r.line).d > r.half + foot, `pylon ${at} on ${r.id}`)
  }
})
test('cables hang below their arms and stay well clear of the ground', () => {
  const y = near.wires(l, 2400, 16).getAttribute('position').array.filter((_, i) => i % 3 === 1)
  assert.ok(Math.min(...y.slice(0, 1e5)) > 7.5 && Math.max(...y.slice(0, 1e5)) <= 39)
})
test('Rakki Cinemas fills its mapped outline and nothing else stands in it', () => {
  const s = sink(); near.cinema(l, s)
  const o = l.cinema.outline, xs = s.solid.position.filter((_, i) => i % 3 === 0), zs = s.solid.position.filter((_, i) => i % 3 === 2)
  assert.equal(l.cinema.id, 'way/1595477477')
  for (const [v, k] of [[xs, 0], [zs, 1]]) { const lo = Math.min(...o.map((p) => p[k])), hi = Math.max(...o.map((p) => p[k])); assert.ok(Math.abs(Math.min(...v) - lo) < 5 && Math.abs(Math.max(...v) - hi) < 5) }
  assert.ok(s.signs.some((w) => w.text === 'RAKKI'))
  for (const b of [l.cinema, ...l.flats]) for (const h of world.houses) assert.ok(!inside([h[0], h[1]], b.outline), `house ${h} inside ${b.id}`)
})
test('the divider keeps off the lanes and leaves the way out of the gate open', () => {
  const runs = near.divider(l); assert.ok(runs.length >= 2)
  for (const run of runs) for (const p of run) {
    assert.ok(p[1] <= l.opening[0] || p[1] >= l.opening[1])
    for (const r of l.roads) assert.ok(near.nearest(p, r.line).d > r.half - 1.2, `divider ${p} in a lane of ${r.id}`)
  }
})
test('no kerb crosses the highway in front of the gate', () => {
  for (const polygon of world.roads) for (const ring of polygon) for (let i = 1; i < ring.length; i++) for (const piece of near.offHighway(l, ring[i - 1], ring[i])) for (const t of [0.1, 0.5, 0.9]) {
    const p = piece[0].map((v, k) => v + (piece[1][k] - v) * t); for (const r of l.roads) assert.ok(near.nearest(p, r.line).d > r.half + 0.4)
  }
})
test('no house stands in the water of the salt pans', () => {
  assert.deepEqual(world.houses.filter((h) => inside(h, world.saltPans)), [])
})
test('both bus stops stand beside the highway, facing it', () => {
  for (const stop of l.busStops) {
    const r = l.roads.find((q) => q.id === (stop.side === 'east' ? 'way/829077056' : 'way/829077055')), s = sink(); near.busStop(l, stop, s)
    const d = near.nearest(stop.at, r.line).d; assert.ok(d - stop.depthM / 2 > r.half && d < 14, `${stop.name} is ${d} m from the road`)
    const [w] = s.signs; assert.equal(w.text, stop.name)
    const ahead = [w.position[0] + Math.sin(w.yaw) * 2, w.position[2] + Math.cos(w.yaw) * 2]; assert.ok(near.nearest(ahead, r.line).d < near.nearest([w.position[0], w.position[2]], r.line).d)
  }
})
test('a visitor can walk from the gate to both bus stops, and not through the divider or a house', () => {
  const { walk, solid } = near.roadside(l), fits = makeWalkArea(campus.boundary.ring, solid, [], walk), key = (x, z) => `${x},${z}`
  const seen = new Set(), queue = [[840, 74]]; assert.ok(fits(840, 74))
  while (queue.length) { const [x, z] = queue.pop(); for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = x + dx * 0.5, b = z + dz * 0.5; if (a < 825 || a > 930 || b < 40 || b > 160 || seen.has(key(a, b)) || !fits(a, b)) continue; seen.add(key(a, b)); queue.push([a, b]) } }
  for (const stop of l.busStops) assert.ok([...seen].some((k) => { const [x, z] = k.split(',').map(Number); return Math.hypot(x - stop.at[0], z - stop.at[1]) < 2 }), `${stop.name} cannot be reached`)
  for (const run of near.divider(l)) for (const [x, z] of run) if (z > 40 && z < 140) assert.ok(!fits(x, z))
  for (const h of world.houses) if (Math.hypot(h[0] - 870, h[1] - 100) < 60) for (const c of corners(h)) assert.ok(!walk.some((r) => inside(c, r)), `house ${h} stands on the verge`)
  assert.ok(!makeWalkArea(campus.boundary.ring, solid)(884, 122), 'only the listed ground outside the wall is open')
})
test('a_car_can_drive_out_of_the_main_gate_as_far_as_the_highway, and walkers are not held back at the wall line', async () => {
  const { makeDriveArea } = await import('../../apps/web/src/drive-model.ts'), fits = makeDriveArea(campus.boundary.ring, [], [], [near.forecourt])
  for (const [x, z] of [[812, 58], [826, 66], [840, 76], [858, 84], [868, 88]]) assert.ok(fits({ x, z, yaw: 1.2 }), `${x}, ${z}`)
  const source = readFileSync(new URL('../../apps/web/src/drive-scene.tsx', import.meta.url), 'utf8')
  assert.match(source, /furniture = makeWalkArea\(data\.boundary\.ring, shopFittings\.solids, \[\], \[\.\.\.verge\.walk/); assert.match(source, /\[forecourt\]\), \[data, shopFittings\]/)
})
test('no tree grows into a pylon, a bus stop, the cinema or the flats', () => {
  for (let i = 0; i < forest.length; i += 6) {
    const p = [forest[i] / 10, forest[i + 1] / 10]
    for (const b of [l.cinema, ...l.flats]) assert.ok(!inside(p, b.outline))
    for (const stop of l.busStops) assert.ok(Math.hypot(p[0] - stop.at[0], p[1] - stop.at[1]) > 9)
    for (const w of l.power) for (const q of w.line) assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) > 4.3)
  }
})
test('near houses get parapets, stair heads and tanks, and keep their mapped place and size', () => {
  const near_ = world.houses.filter((h) => near.housed(l, h)), parts = near.houseParts(l, world.houses, false)
  assert.ok(near_.length > 80 && parts.bodies.length >= near_.length && parts.tanks.length > near_.length * 0.4 && parts.boxes.length > near_.length * 6)
  for (const [x, z, w, d] of near_) assert.ok(parts.bodies.some((b) => Math.hypot(b[0] - x, b[2] - z) < 0.01 && b[3] === w && b[5] === d))
})
test('the neighbourhood stays within its triangle budget, and phones get a lighter one', () => {
  const cost = (low) => {
    const s = sink(); near.mast(l, s.solid); near.cinema(l, s, low); near.flats(l, s, low); near.shops(l, world.houses, s); for (const b of l.busStops) near.busStop(l, b, s, low)
    const p = near.houseParts(l, world.houses, low), stand = near.pylons(l, low ? 1300 : 2400).reduce((n, q) => n + near.pylon(q.kv, q.kv < 150 ? 3 : 6, low || q.d > 900).index.length / 3, 0)
    return triangles(s.solid, s.glass, near.dividerMesh(l)) + stand + (p.bodies.length + p.boxes.length) * 12 + p.tanks.length * 48
  }
  const full = cost(false), phone = cost(true); console.log(`locality ${full} triangles, phones ${phone}`)
  assert.ok(full < 130000, `${full}`); assert.ok(phone < 40000, `${phone}`)
})
test('estimates are labelled, and no telecom tower is invented', () => {
  for (const x of [l.mast, l.cinema, ...l.flats, ...l.busStops, ...l.shops]) assert.ok(x.estimated)
  assert.match(l.note, /No telecom tower is mapped/); assert.match(l.source.licence, /ODbL/)
  assert.ok(!/telecom|cell/i.test(Object.keys(l).join()))
})
