// Decisions for the gate, the coach yard and the car park, from the satellite picture of 2025-07-31 and a student's description.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { coachPlaces, mainGate } from '../../apps/web/src/world/landmarks.ts'
import { bikePlaces } from '../../apps/web/src/world/amenities.ts'
import { bayLines, canopyLamps, carLanes, footData, gateSolids, parkingWorks, southShed, vehicleLanes } from '../../apps/web/src/world/gate-works.ts'
import { Mesher, Surf } from '../../apps/web/src/world/mesher.ts'

const read = (file) => readFile(new URL(`../../${file}`, import.meta.url)), json = async (file) => JSON.parse(await read(file))
const [world, campus, extras, amenities] = await Promise.all(['apps/web/public/world/phase-1/world.json', 'apps/web/public/world/phase-1/campus.json', 'data/campus/world-extras.json', 'data/campus/amenities.json'].map(json))
const bin = await read('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(bin.buffer, bin.byteOffset, bin.byteLength / 2)
const plants = Array.from({ length: forest.length / 6 }, (_, i) => ({ x: forest[i * 6] / 10, z: forest[i * 6 + 1] / 10, crown: forest[i * 6 + 3] / 100 }))
const inside = ([x, z], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > z) !== (ring[j][1] > z) && x < (ring[j][0] - ring[i][0]) * (z - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) hit = !hit; return hit }
const within = (p, polygons) => polygons.some(([outer, ...holes]) => inside(p, outer) && !holes.some((h) => inside(p, h)))
const edge = ([x, z], ring) => Math.min(...ring.map((a, i) => { const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) }))
const corners = ({ x, z, yaw }, hw, hd) => [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => [x + a * Math.cos(yaw) + b * Math.sin(yaw), z - a * Math.sin(yaw) + b * Math.cos(yaw)])
const overlap = (a, b) => [a, b].every((q) => q.every((p, i) => { const r = q[(i + 1) % 4], n = [r[1] - p[1], p[0] - r[0]], span = (s) => { const v = s.map((c) => c[0] * n[0] + c[1] * n[1]); return [Math.min(...v), Math.max(...v)] }, [a0, a1] = span(a), [b0, b1] = span(b); return a0 < b1 && b0 < a1 }))
const lot = amenities.yards.find((y) => y.id === 'gate-parking').ring, yard = extras.soil.at(-2)
const cars = amenities.cars.filter(([x]) => x > 780).map(([x, z, yaw]) => ({ x, z, yaw })), bikes = amenities.bikes.filter((b) => b.from[0] > 780).flatMap(bikePlaces)
const gate = campus.scenicSpots.find((s) => s.id === 'main-entrance')
const local = ([x, z]) => { const dx = x - gate.position[0], dz = z - gate.position[1], c = Math.cos(gate.model.yaw), s = Math.sin(gate.model.yaw); return [dx * c - dz * s, dx * s + dz * c] }
const sink = () => ({ solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] })
const points = (m) => Array.from({ length: m.position.length / 3 }, (_, i) => m.position.slice(i * 3, i * 3 + 3))

test('only the drivers\' shed of the site plan stands by the coaches', () => {
  // Students said nothing stands there; the college's site plan and the picture of June 2026 both show it, and the plan decides.
  for (const list of [world.buildings, campus.buildings]) assert.ok(list.some((b) => b.id === 'way/765619670'))
  for (const b of world.buildings) if (b.id !== 'way/765619670') assert.ok(!b.polygons[0][0].some((p) => inside(p, yard) || edge(p, yard) < 6), b.id)
  // Nor beside the car park, where an old listing had a hut the picture does not show, nor twice where a shed is drawn by hand.
  const drawn = [...amenities.stalls, ...amenities.sheds].map((s) => s.ring)
  for (const [x, z] of world.houses) assert.ok(!(x > 770 && x < 905 && z > -130 && z < 60) && !drawn.some((r) => inside([x, z], r) || edge([x, z], r) < 3), `a house at ${x}, ${z}`)
})

test('the coach yard is bare red earth: no asphalt, no kerb, and nothing growing in it', () => {
  for (let z = -100; z < 18; z += 6) for (let x = 760; x < 825; x += 3) if (inside([x, z], yard)) assert.ok(!within([x, z], world.roads), `asphalt at ${x}, ${z}`)
  assert.deepEqual(plants.filter((p) => inside([p.x, p.z], yard)), [])
})

test('the coach yard opens straight onto the avenue, with no lamp or lane paint in the coaches\' way', async () => {
  for (const p of [[780, 30], [783, 36]]) assert.ok(inside(p, yard), `${p}`)
  assert.deepEqual(world.amenities.unpaved, ['way/829077064'])
  const source = (await read('apps/web/src/world/world.tsx')).toString()
  assert.match(source, /const road = route\.kind === 'road' && !world\.amenities\.unpaved/); assert.match(source, /near\(x, z, earthWays\)/)
  const { planStreet } = await import('../../apps/web/src/world/furniture.ts'), rules = await json('data/campus/street-furniture.json')
  const { pieces } = planStreet({ data: campus, world, forest }, rules)
  assert.deepEqual(pieces.filter((p) => inside([p.x, p.z], yard) && !within([p.x, p.z], world.roads)).map((p) => `${p.kind} ${p.x.toFixed()} ${p.z.toFixed()}`), [])
})

test('some thirty coaches stand on the yard in two rows with a way through, clear of each other and of the trees', () => {
  const coaches = coachPlaces(world.busBay), boxes = coaches.map((c) => corners(c, 5.6, 1.3))
  assert.ok(coaches.length >= 28)
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b, k) => assert.ok(!overlap(a, b), `coaches ${i} and ${i + 1 + k}`)))
  for (const [i, box] of boxes.entries()) for (const p of box) assert.ok(inside(p, yard) || edge(p, yard) < 1.5, `coach ${i} at ${p.map(Math.round)}`)
  for (const c of coaches) assert.ok(!plants.some((p) => p.crown > 1.8 && corners(c, 5.9, 1.6).length && Math.hypot(p.x - c.x, p.z - c.z) < 6 && inside([p.x, p.z], corners(c, 5.9, 1.6))))
  const route = campus.routes.find((r) => r.id === 'way/829077064').lines[0]
  for (let i = 1; i < route.length; i++) for (let t = 0; t <= 1; t += 0.05) { const p = [0, 1].map((k) => route[i - 1][k] + (route[i][k] - route[i - 1][k]) * t); assert.ok(!boxes.some((b) => inside(p, b) || edge(p, b) < 0.9), `the way through is blocked at ${p.map(Math.round)}`) }
})

test('the car park is a proper one: marked bays, cars square in them, room to drive, and rows of two-wheelers', () => {
  const { bays } = amenities.parking
  assert.ok(bays.count >= 12 && cars.length >= 12 && bikes.length >= 36, `${bays.count} ${cars.length} ${bikes.length}`)
  assert.equal(bayLines(bays).length, bays.count + 1)
  for (const [a, b] of bayLines(bays)) for (const p of [a, b]) assert.ok(inside(p, lot) || edge(p, lot) < 0.3, `bay line at ${p}`)
  const boxes = cars.map((c) => corners(c, 0.9, 2.1)); // a car lies along its own z
  boxes.forEach((a, i) => { for (const p of a) assert.ok(inside(p, lot), `car ${i} off the paving at ${p.map(Math.round)}`); boxes.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b))) })
  for (const b of bikes) { assert.ok(inside([b.x, b.z], lot)); assert.ok(!boxes.some((c) => inside([b.x, b.z], c) || edge([b.x, b.z], c) < 0.4), 'a bike against a car') }
  assert.deepEqual(plants.filter((p) => inside([p.x, p.z], lot) && !amenities.parking.islands.some((r) => inside([p.x, p.z], r))), [])
  assert.ok(plants.filter((p) => p.crown > 2 && !inside([p.x, p.z], lot) && edge([p.x, p.z], lot) < 14).length >= 20, 'trees stand on both sides of it')
})

test('a car can turn off at the gate and drive into the car park without meeting a kerb, a wall or a tree', () => {
  const way = [[822, 56], [820, 46], [819.5, 38], [818.5, 30], [818.6, 24], [822.4, 13], [824.9, 2], [827.6, -9], [830, -19]], solids = gateSolids(world.amenities, gate.position, gate.model.yaw), lotNow = world.amenities.yards.find((y) => y.id === 'gate-parking').polygons
  for (let i = 1; i < way.length; i++) for (let t = 0; t < 1; t += 0.05) {
    const p = [0, 1].map((k) => way[i - 1][k] + (way[i][k] - way[i - 1][k]) * t)
    assert.ok(within(p, world.roads) || within(p, lotNow) || edge(p, lotNow[0][0]) < 0.4, `off the paving at ${p.map((v) => v.toFixed(1))}`)
    assert.ok(!solids.some((s) => inside(p, s[0]) || edge(p, s[0]) < 0.95) && !cars.some((c) => inside(p, corners(c, 1.8, 3))) && !plants.some((q) => Math.hypot(q.x - p[0], q.z - p[1]) < 1), `blocked at ${p.map((v) => v.toFixed(1))}`)
  }
})

/** The biometric shed in the car park: middle, direction from the campus end to the road end, and what blocks a walker in it. */
const shed = amenities.sheds.find((s) => s.id === 'biometric-shed'), ends = [[shed.ring[0], shed.ring[3]], [shed.ring[1], shed.ring[2]]].map(([p, q]) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])
const steps = (line, step = 0.25) => line.slice(1).flatMap((b, i) => { const a = line[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step); return Array.from({ length: n + 1 }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]) })
const blocks = () => gateSolids(world.amenities, gate.position, gate.model.yaw)
const walk = (id) => { const r = campus.routes.find((r) => r.id === id); assert.ok(r, `no walk ${id}`); return r.lines[0] }

test('the_biometric_shed_has_readers_in_lanes_and_both_ends_open', () => {
  assert.equal(shed.as, 'entry'); assert.match(shed.guess, /estimate/, 'its look inside has not been seen')
  const s = sink(); southShed(shed, s.solid, s.signs)
  const all = points(s.solid)
  assert.ok(s.solid.surf.includes(Surf.glow) && all.some(([x, y, z]) => y > 1.2 && y < 1.8 && inside([x, z], shed.ring)), 'readers with lit screens')
  assert.equal(s.signs.filter((q) => /BIOMETRIC ENTRY/.test(q.text)).length, 2, 'a sign at each end')
  // The ribs of the roof are joined: upright strips close every step, so no sky shows through from the side.
  const n3 = s.solid.normal, upright = points(s.solid).filter(([, y], i) => y > 2.7 && Math.abs(n3[i * 3 + 1]) < 0.1 && Math.abs(n3[i * 3] * (ends[1][0] - ends[0][0]) + n3[i * 3 + 2] * (ends[1][1] - ends[0][1])) > 0.95 * Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]))
  assert.ok(upright.length > 25 * 4, `${upright.length} points in the steps between ribs`)
  // Two people side by side go straight through, half a metre either side of the middle.
  const [a, b] = ends, l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]
  for (const side of [-0.55, 0.55]) for (const p of steps([a, b])) { const q = [p[0] + n[0] * side, p[1] + n[1] * side]; assert.ok(!blocks().some((s) => inside(q, s[0]) || edge(q, s[0]) < 0.3), `shut at ${q.map((v) => v.toFixed(1))}`) }
  // But nobody walks round the readers inside the shed.
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], reach = []; let across = 0
  for (let d = -1.7; d <= 1.7; d += 0.05) { const shut = steps([[mid[0] - (b[0] - a[0]) * 0.4, mid[1] - (b[1] - a[1]) * 0.4], b], 0.1).some((p) => blocks().some((s) => inside([p[0] + n[0] * d, p[1] + n[1] * d], s[0]))); if (!shut) { across += 0.05; reach.push(d) } }
  assert.ok(across < 2.2 && reach.every((d) => Math.abs(d) < 1.2), `open for ${across.toFixed(1)} m`)
})

test('the_biometric_shed_opens_on_the_car_park_side_and_touches_no_wall_plant_or_road', () => {
  const house = [[...shed.ring, shed.ring[0]]], mid = [0, 1].map((k) => shed.ring.reduce((q, p) => q + p[k], 0) / 4)
  assert.ok(edge(mid, lot) < 5, 'it is by the car park'); for (const p of shed.ring) assert.ok(!within(p, world.roads))
  assert.ok(!plants.some((q) => within([q.x, q.z], [house])), 'a plant inside')
})

test('the_main_gate_is_for_vehicles_one_lane_in_and_one_out_and_no_walk_goes_through_it', async () => {
  assert.ok(carLanes.in < -8 && carLanes.out > 8, 'driving on the left, the way in is the south side')
  const s = { ...sink(), paint: new Mesher() }; vehicleLanes([0, 0], 0, s)
  assert.deepEqual(points(s.solid).filter(([x, y]) => y > 0.6 && y < 5 && Math.abs(x) > 8.6 && Math.abs(x) < 15.5), [], 'nothing hangs in a car lane')
  for (const text of ['IN', 'OUT']) assert.ok(s.signs.some((q) => q.text === text && Math.sign(q.position[0]) === Math.sign(carLanes[text.toLowerCase()])), text)
  assert.ok(!points(s.solid).some(([x, y, z]) => x > 22 && y > 1.8 && Math.abs(z) < 3), 'the old walk-in canopy by the car park is gone')
  assert.ok(!amenities.yards.some((y) => y.id === 'gate-lanes'))
  for (const r of campus.routes.filter((r) => r.kind === 'path')) for (const line of r.lines) for (const p of steps(line, 0.5)) { const [x, z] = local(p); assert.ok(!(Math.abs(x) < 18.5 && Math.abs(z) < 10), `${r.id} goes through the gate at ${p.map(Math.round)}`) }
  // Which way students go on from the shed is not known, so the road through the gate stays open to walkers.
  const { Roads } = await import('../../apps/web/src/life/roads.ts'), paths = new Roads(footData(campus), ['road', 'path'])
  assert.ok(paths.nodes.some((n) => n.links.length && Math.hypot(n.x - 801.173, n.z - 53.134) < 6))
  assert.match((await read('apps/web/src/life/campus-life.tsx')).toString(), /new Roads\(footData\(data\), \['road', 'path'\]\)/)
})

test('the_biometric_entry_is_a_place_by_name_and_what_is_unknown_beside_it_stays_plain', async () => {
  const place = campus.places.find((p) => p.name === 'Biometric Entry'); assert.ok(place && inside(place.position, shed.ring))
  const register = await json('data/campus/building-register/north-east.json'), of = (id) => register.buildings.find((b) => b.id === id)
  assert.equal(of('shed/biometric-shed').name, 'Biometric Entry'); assert.equal(of('shed/gate-long-shed').name, null); assert.match(of('shed/gate-long-shed').question, /\?$/)
  // Four pictures from 2022 to 2025 show the same white roof, so it is no tent; and no tank shows on the block south of it.
  assert.deepEqual(amenities.sheds.filter((s) => /gate-(white|tank)/.test(s.id)).map((s) => s.as), ['room', 'block'])
  for (const id of ['shed/gate-white', 'shed/gate-tank']) { assert.equal(of(id).name, null); assert.match(of(id).question, /\?$/); assert.doesNotMatch(of(id).kind, /tent|pump/); assert.ok(of(id).evidence.length >= 4) }
})

test('the way out to the highway has round shoulders, not a straight-edged wedge, and the name walls stand off it', () => {
  const [ring] = extras.aprons
  ring.forEach((b, i) => { const a = ring.at(i - 1), c = ring[(i + 1) % ring.length]; if (Math.min(a[0], b[0], c[0]) < 845) return
    const turn = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))) * 180 / Math.PI
    if (b[0] < 870) assert.ok(turn < 50, `a ${turn.toFixed(0)} degree corner at ${b}`) })
  for (const { from, to } of amenities.walls) for (let t = 0; t <= 1; t += 0.1) { const p = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]; assert.ok(!within(p, world.roads) && edge(p, ring) > 0.9, `wall at ${p.map(Math.round)}`) }
})

test('paint on the road is drawn over it from any distance, not buried in it', async () => {
  const s = { ...sink(), paint: new Mesher() }; mainGate([0, 0], 0, s)
  assert.ok(s.paint.position.length > 30 * 12, 'zebra bars and paving go to the painted layer')
  assert.ok(!points(s.solid).some(([x, , z]) => z > 17 && z < 21 && Math.abs(x) < 9), 'the zebra is still in the plain mesh')
  assert.match((await read('apps/web/src/world/world.tsx')).toString(), /paintMaterial/)
  const bars = points((() => { const t = { ...sink(), paint: new Mesher() }; mainGate(gate.position, gate.model.yaw, t); return t.paint })()).map(([x, , z]) => [x, z]).filter((q) => local(q)[1] > 17)
  assert.ok(bars.length > 80); for (const q of bars) assert.ok(within(q, world.roads), `a zebra bar runs over the kerb at ${q.map(Math.round)}`)
  for (const [x, z] of amenities.barricades) assert.ok(local([x, z])[1] < 16.8, 'a crowd barrier stands on the zebra')
})

test('no shop by the gate wears a name nobody gave it, and what stands south of it is more than a box', () => {
  assert.equal(amenities.stalls.find((s) => s.id === 'stall/gate-blue').name, '')
  assert.ok(!JSON.stringify(amenities.stalls).includes('TEA & SNACKS'))
  for (const s of amenities.sheds.filter((s) => s.ring[0][0] > 780)) { const m = new Mesher(); southShed(s, m, []); assert.ok(m.position.length / 12 > 40, s.id) }
})

test('the gate and the car park are lit at night', () => {
  const lamps = [...canopyLamps(gate.position, gate.model.yaw).map((l) => [l.x, l.z]), ...amenities.parking.lamps, ...amenities.gateLamps]
  for (const p of [[0, 0], [12, 0], [-12, 0]]) assert.ok(lamps.some((l) => { const [x, z] = local(l); return Math.hypot(x - p[0], z - p[1]) < 10 }), `dark at ${p}`)
  for (const c of cars) assert.ok(lamps.some(([x, z]) => Math.hypot(x - c.x, z - c.z) < 22), `a car in the dark at ${c.x}, ${c.z}`)
})

test('the car park costs little: every fitting together stays under forty thousand triangles', () => {
  const s = { ...sink(), paint: new Mesher() }; parkingWorks(world.amenities, s); vehicleLanes(gate.position, gate.model.yaw, s)
  assert.ok((s.solid.index?.length ?? s.solid.position.length / 2) / 3 < 40000)
  assert.ok(s.signs.some((q) => q.text === 'PARKING')); assert.ok(local(amenities.parking.sign.at)[1] > 5)
})
