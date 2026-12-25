import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { build } from 'vite'
import { insideRing, makeWalkArea, stepWalk } from '../../apps/web/src/drive-model.ts'
import { furnish, shops } from '../../apps/web/src/world/shops.ts'
import { root } from '../../scripts/sculta.mjs'

let campus, world, spots, fittings, walkFits, drawn
before(async () => {
  const read = async (file) => JSON.parse(await readFile(join(root, 'apps/web/public/world/phase-1', file), 'utf8'))
  ;[campus, world] = await Promise.all([read('campus.json'), read('world.json')])
  spots = campus.scenicSpots.filter(({ id }) => shops[id])
  fittings = furnish(spots)
  const walls = makeWalkArea(campus.boundary.ring, [...world.buildings.flatMap((b) => b.polygons), ...campus.scenicSpots.flatMap(({ model }) => (model.collisions ?? [model.envelope]).map((ring) => [ring]))])
  const furniture = makeWalkArea(campus.boundary.ring, fittings.solids)
  walkFits = (x, z) => walls(x, z) && furniture(x, z)
  // The real drawing code, so the test sees exactly what visitors see.
  const load = async (file) => {
    const { output } = (await build({ configFile: false, logLevel: 'silent', build: { write: false, minify: false, lib: { entry: join(root, 'apps/web/src/world', file), formats: ['es'] } } }))[0]
    return import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)
  }
  const [landmarks, { Mesher }] = await Promise.all([load('landmarks.ts'), load('mesher.ts')])
  const draw = { 'metro-cafe': landmarks.metroCafe, 'rishabh-food-court': landmarks.rishabhFoodCourt, 'ashwins-store': landmarks.ashwinsStore }
  drawn = spots.map(({ id, position, model }) => {
    assert.ok(draw[id], `${id} is in shops.ts, so this test needs to know what draws it`)
    const solid = new Mesher()
    landmarks.turned(position, model.yaw, { solid, glass: new Mesher(), signs: [], beds: [] }, draw[id])
    const point = (i) => solid.position.slice(i * 3, i * 3 + 3), triangles = []
    for (let i = 0; i < solid.index.length; i += 3) triangles.push({ at: solid.index.slice(i, i + 3).map(point), color: solid.color.slice(solid.index[i] * 3, solid.index[i] * 3 + 3), up: solid.normal[solid.index[i] * 3 + 1] > 0.99 })
    return { id, position, triangles }
  })
})

test('nobody can walk into anything drawn at body height at the cafe and shops', () => {
  assert.equal(spots.length, Object.keys(shops).length)
  for (const { id, triangles } of drawn) {
    // Knee to head. Floors are below this, roofs and boards above it.
    const open = triangles.flatMap(({ at }) => at).filter(([x, y, z]) => y > 0.4 && y < 1.7 && walkFits(x, z))
    assert.equal(open.length, 0, `${id}: people can stand inside something at ${open[0]?.map((v) => v.toFixed(2))}. Add it to shops.ts.`)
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
  assert.equal(fittings.seats.length, 32)
  const reach = (x, z, r) => Array.from({ length: 36 }, (_, i) => i * Math.PI / 18).some((a) => walkFits(x + Math.sin(a) * r, z + Math.cos(a) * r))
  for (const seat of fittings.seats) assert.ok(reach(seat.x, seat.z, 0.9), `no way to the seat at ${seat.x.toFixed(1)}, ${seat.z.toFixed(1)}`)
  assert.deepEqual(fittings.staff.map(({ name }) => name), ['Shiva Anna', 'Anna'])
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
