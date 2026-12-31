import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { build } from 'vite'
import { bodyClip, facingFrom, insideRing, makeWalkArea, stepToSeat, stepWalk, wantsUp, wayToSeat } from '../../apps/web/src/drive-model.ts'
import { lap } from '../../apps/web/src/outfits.ts'
import { furnish } from '../../apps/web/src/world/seating.ts'
import { root } from '../../scripts/sculta.mjs'

let campus, world, fittings, walkFits, drawn
before(async () => {
  const read = async (file) => JSON.parse(await readFile(join(root, 'apps/web/public/world/phase-1', file), 'utf8'))
  ;[campus, world] = await Promise.all([read('campus.json'), read('world.json')])
  const cafe = campus.scenicSpots.find((s) => s.id === 'metro-cafe'), temple = campus.scenicSpots.find((s) => s.id === 'vinayakar-temple')
  const court = world.buildings.find((b) => b.style === 'food').polygons[0][0], [store] = world.amenities.shopfronts, benches = world.amenities.towerBenches.at
  const spot = (id) => campus.scenicSpots.find((s) => s.id === id).position
  fittings = furnish({ cafe: cafe.position, court, snow: world.buildings.find((b) => b.style === 'kiosk').polygons[0][0], store, benches, parkBenches: world.amenities.gentsNine.benches, tower: spot('clock-tower'), library: spot('central-library') })
  // The real drawing code, so the test sees exactly what visitors see.
  const load = async (file) => {
    const { output } = (await build({ configFile: false, logLevel: 'silent', build: { write: false, minify: false, lib: { entry: join(root, 'apps/web/src/world', file), formats: ['es'] } } }))[0]
    return import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)
  }
  const [landmarks, shops, { Mesher }, { amenitySolids }] = await Promise.all(['landmarks.ts', 'shops.ts', 'mesher.ts', 'amenities.ts'].map(load))
  const walls = makeWalkArea(campus.boundary.ring, [
    ...world.buildings.filter((b) => b.id !== store.id && b.style !== 'food').flatMap((b) => b.polygons), landmarks.courtRoom(court), shops.shopRoom(store.ring), ...amenitySolids(world.amenities),
    ...campus.scenicSpots.flatMap(({ model }) => (model.collisions ?? [model.envelope]).map((ring) => [ring])),
  ])
  const furniture = makeWalkArea(campus.boundary.ring, fittings.solids)
  walkFits = (x, z) => walls(x, z) && furniture(x, z)
  const middle = (ring) => { const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2] }
  drawn = [['metro-cafe', cafe.position, (s) => landmarks.metroCafe(cafe.position, s)], ['rishabh', middle(court), (s) => landmarks.foodCourt(court, s)], ['snow-cube', [-103, 91], (s) => landmarks.kiosk(world.buildings.find((b) => b.style === 'kiosk').polygons[0][0], s)], ['vinayakar-temple', temple.position, (s) => landmarks.vinayakarTemple(temple.position, s)]].map(([id, position, draw]) => {
    const solid = new Mesher(), beds = []
    draw({ solid, glass: new Mesher(), signs: [], beds })
    const point = (i) => solid.position.slice(i * 3, i * 3 + 3), triangles = []
    for (let i = 0; i < solid.index.length; i += 3) triangles.push({ at: solid.index.slice(i, i + 3).map(point), color: solid.color.slice(solid.index[i] * 3, solid.index[i] * 3 + 3), up: solid.normal[solid.index[i] * 3 + 1] > 0.99 })
    return { id, position, triangles, beds }
  })
})

test('nobody can walk into anything drawn at body height at the cafe and shops', () => {
  for (const { id, triangles } of drawn) {
    // Knee to head. Floors are below this, roofs and boards above it.
    const open = triangles.flatMap(({ at }) => at).filter(([x, y, z]) => y > 0.8 && y < 1.7 && walkFits(x, z))
    assert.equal(open.length, 0, `${id}: people can stand inside something at ${open[0]?.map((v) => v.toFixed(2))}. Add it to seating.ts.`)
  }
})

test('walking at furniture from any side stops outside it', () => {
  for (const [ring] of fittings.solids) {
    const cx = ring.slice(1).reduce((s, [x]) => s + x, 0) / (ring.length - 1), cz = ring.slice(1).reduce((s, [, z]) => s + z, 0) / (ring.length - 1)
    for (let k = 0; k < 12; k++) {
      const a = k * Math.PI / 6, walker = { x: cx - Math.sin(a) * 2.4, z: cz - Math.cos(a) * 2.4, yaw: a, speed: 0 }
      if (!walkFits(walker.x, walker.z)) continue
      for (let i = 0; i < 150; i++) { stepWalk(walker, 0.033, 1, 0, a, true, walkFits); assert.ok(!insideRing(walker.x, walker.z, ring)) }
    }
  }
})

test('every seat can be reached and every shopkeeper can be greeted', () => {
  // Six cafe tables with four chairs, three black tables with four places, and two places on each marble bench and each red bench. The rest is the slab round the tower's red walk.
  const slab = fittings.seats.length - 24 - 12 - (world.amenities.towerBenches.at.length + world.amenities.gentsNine.benches.length) * 2
  assert.ok(slab > 40, `${slab} places on the slab`)
  const reach = (x, z, r) => Array.from({ length: 36 }, (_, i) => i * Math.PI / 18).some((a) => walkFits(x + Math.sin(a) * r, z + Math.cos(a) * r))
  for (const seat of fittings.seats) assert.ok(reach(seat.x, seat.z, 0.9), `no way to the seat at ${seat.x.toFixed(1)}, ${seat.z.toFixed(1)}`)
  // One at Rishabhs, two at Ashwins.
  assert.deepEqual(fittings.staff.map(({ name }) => name), ['Anna', 'Anna', 'Anna'])
  for (const who of fittings.staff) assert.ok(reach(who.x, who.z, 2.4), `${who.name} is out of reach`)
})

test('no two floors at the shops share a height, which would flicker', () => {
  const holds = ([a, b, c], x, z) => { const side = (p, q) => (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]), s = [side(a, b), side(b, c), side(c, a)]; return s.every((v) => v > 1e-6) || s.every((v) => v < -1e-6) }
  const area = ([a, b, c]) => Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2
  for (const { id, position: [cx, cz], triangles } of drawn) {
    const flat = triangles.filter(({ at, up }) => up && Math.max(...at.map(([, y]) => y)) - Math.min(...at.map(([, y]) => y)) < 0.001 && area(at) > 0.4)
    for (let x = cx - 12.03; x < cx + 12; x += 0.31) for (let z = cz - 12.07; z < cz + 12; z += 0.31) {
      const here = flat.filter(({ at }) => holds(at, x, z)).sort((a, b) => a.at[0][1] - b.at[0][1])
      for (let i = 1; i < here.length; i++) assert.ok(here[i].at[0][1] - here[i - 1].at[0][1] > 0.015 || here[i].color.every((v, k) => Math.abs(v - here[i - 1].color[k]) < 1e-6), `${id}: two surfaces ${((here[i].at[0][1] - here[i - 1].at[0][1]) * 100).toFixed(1)} cm apart at height ${here[i].at[0][1].toFixed(2)}`)
    }
  }
})

test('each shop and the temple stands on campus once, not twice', () => {
  const ids = campus.scenicSpots.map((s) => s.id)
  for (const id of ['rishabh-food-court', 'ashwins-store']) assert.ok(!ids.includes(id), `${id} already stands there as a building`)
  assert.equal(world.amenities.temple, undefined, 'the small guessed shrine was replaced by the detailed temple')
  for (const name of [/temple/i, /rishabh/i, /ashwin/i, /metro cafe/i]) assert.equal(campus.places.filter((p) => name.test(p.name)).length, 1, `${name} is on the map once`)
})

test('no lone bush at the temple is a clipped cube, and its path meets the paving', () => {
  const { beds, triangles } = drawn.find((d) => d.id === 'vinayakar-temple')
  assert.ok(beds.length > 5 && beds.every((b) => b.species !== 'hedge'))
  // The paving round the temple ends at x = 754.2; the path runs along that edge without a strip of grass between.
  const edge = Math.min(...triangles.flatMap(({ at }) => at).filter(([x, y, z]) => x > 754.21 && y < 0.2 && z > -7 && z < -5).map(([x]) => x))
  assert.ok(edge < 754.35, `a gap of ${((edge - 754.2) * 100).toFixed(0)} cm`)
})

test('every place where the crowd gathers is on the map', async () => {
  const code = await readFile(join(root, 'apps/web/src/life/crowd-model.ts'), 'utf8'), ids = code.match(/for \(const id of \[(.*?)\]\)/)[1].match(/[^', ]+/g)
  const known = new Set([...campus.scenicSpots, ...campus.landmarks, ...campus.geoEvidence.referencePoints, ...campus.places].map((p) => p.id))
  assert.ok(ids.length > 8)
  assert.deepEqual(ids.filter((id) => !known.has(id)), [])
})

test('walking up to a chair with the key still held does not throw people straight off it', () => {
  const sat = { t: 0, rested: false }
  assert.equal(wantsUp(sat, true), false)
  sat.t = 1
  assert.equal(wantsUp(sat, true), false, 'still the push that brought them here')
  assert.equal(wantsUp(sat, false), false)
  assert.equal(wantsUp(sat, true), true, 'a new push stands them up')
  assert.equal(wantsUp({ t: 0, rested: true }, true), true, 'or stops them on the way to the chair')
  assert.equal(wantsUp({ t: 0.5, rested: true }, true), false, 'but not halfway down')
})

test('people walk round to a chair or bench before they sit, from wherever they were standing', () => {
  let tried = 0; const cramped = new Set()
  for (const place of fittings.seats) for (let k = 0; k < 24; k++) {
    const a = k * Math.PI / 12, from = { x: place.x + Math.sin(a) * 0.95, z: place.z + Math.cos(a) * 0.95 }, seat = facingFrom(place, from)
    if (!walkFits(from.x, from.z)) continue
    const way = wayToSeat(from, seat, walkFits), walker = { ...from, yaw: a + Math.PI, speed: 0 }, sat = { way, seat }
    tried++
    assert.ok(way.length, `no way round to the seat at ${seat.x.toFixed(1)}, ${seat.z.toFixed(1)}`)
    let steps = 0, last = walker.yaw
    while (!stepToSeat(walker, sat, 1 / 60)) {
      assert.ok(walkFits(walker.x, walker.z), 'walks through something on the way')
      assert.ok(Math.abs(walker.yaw - last) < 0.25, 'turns in one jump'); last = walker.yaw
      assert.ok(++steps < 240, 'takes over four seconds')
    }
    // Beside or in front of the seat rather than behind its back, and facing the way it does.
    const dx = walker.x - seat.x, dz = walker.z - seat.z
    assert.equal(walker.yaw, seat.yaw); assert.ok(Math.hypot(dx, dz) < 1.12)
    if (dx * Math.sin(seat.yaw) + dz * Math.cos(seat.yaw) < 0.2) cramped.add(place)
  }
  assert.ok(tried > 1500)
  assert.ok(cramped.size <= 2, `${cramped.size} seats can only be reached from behind`)
})

test('a bench without a back is sat on from the side people come from, and a chair is not', () => {
  const bench = { x: 0, z: 0, yaw: 0, backless: true }
  assert.equal(facingFrom(bench, { x: 0.3, z: 0.7 }).yaw, 0); assert.equal(facingFrom(bench, { x: 0.3, z: -0.7 }).yaw, Math.PI)
  assert.equal(facingFrom({ x: 0, z: 0, yaw: 0 }, { x: 0, z: -0.7 }).yaw, 0)
})

test('someone on a chair keeps a calm back, and a rider leans to the handlebar', () => {
  assert.equal(bodyClip({ ride: { id: 'chair' }, seated: true, speed: 0 }, false, false), 'idle')
  assert.equal(bodyClip({ ride: { id: 'chair' }, speed: 2 }, false, false), 'idle', 'already calm on the way down')
  assert.equal(bodyClip({ ride: { id: 'bicycle' }, seated: true, speed: 0 }, false, false), 'crouch')
  assert.equal(bodyClip({ seated: true, speed: 0 }, false, false), 'crouch')
  assert.equal(bodyClip({ speed: 0 }, true, false), 'crouch')
  assert.deepEqual([bodyClip({ airborne: true, speed: 3 }, false, true), bodyClip({ speed: 3 }, false, true), bodyClip({ speed: 1 }, false, false), bodyClip({ speed: 0 }, false, false)], ['jump', 'run', 'walk', 'idle'])
})

test('a long skirt or coat lies over the lap instead of hanging through the chair', () => {
  // The cone the cloth is made from, waist at the top. The seat is about 23 cm below the waist and ends 13 cm in front of it.
  const ring = Array.from({ length: 24 }, (_, i) => i * Math.PI / 12), standing = []
  for (let d = 0; d <= 0.5; d += 0.05) for (const a of ring) standing.push(Math.sin(a) * (0.18 + d * 0.2), -d, Math.cos(a) * (0.155 + d * 0.2))
  const seated = lap(standing)
  assert.equal(seated.length, standing.length)
  for (let i = 0; i < seated.length; i += 3) {
    assert.ok(Number.isFinite(seated[i] + seated[i + 1] + seated[i + 2]))
    if (seated[i + 2] < 0.05) assert.ok(seated[i + 1] > -0.27, `cloth ${(-seated[i + 1]).toFixed(2)} m down, inside the seat`)
  }
  const hem = seated.slice(-72).filter((_, i) => i % 3 === 2)
  assert.ok(Math.min(...hem) > 0.13, `the hem hangs ${Math.min(...hem).toFixed(2)} m out, inside the edge of the seat`)
})
