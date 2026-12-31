import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { insideRing, makeWalkArea } from '../../apps/web/src/drive-model.ts'
import { Wayfinder, progress } from '../../apps/web/src/wayfinding/finder.ts'

const ring = (west, north, east, south) => [[west, north], [east, north], [east, south], [west, south], [west, north]]

test('a route goes round a wall, not through it', () => {
  const fits = makeWalkArea(ring(-50, -50, 50, 50), [[ring(-1, -30, 1, 30)]])
  const finder = new Wayfinder([[-50, 50], [-50, 50]], fits, [], 2)
  const route = finder.route([-20, 0], [20, 0])
  assert.equal(route.reached, true)
  assert.ok(route.length > 60, 'it has to pass an end of the wall')
  for (let i = 1; i < route.points.length; i++) for (let t = 0; t <= 1; t += 0.02) {
    const [ax, az] = route.points[i - 1], [bx, bz] = route.points[i]
    assert.ok(fits(ax + (bx - ax) * t, az + (bz - az) * t))
  }
  assert.ok(progress(route.points, -20, 0).left > 60)
})

test('a route keeps to a path when the way round is short', () => {
  const path = [[-20, 0], [-20, 8], [20, 8], [20, 0]]
  const finder = new Wayfinder([[-50, 50], [-50, 50]], () => true, [{ line: path, width: 2, cost: 1 }], 3)
  assert.ok(finder.route([-20, 0], [20, 0]).points.some(([, z]) => z >= 6))
})

test('the quicker ground test answers as the outline itself does', () => {
  const data = JSON.parse(readFileSync(new URL('../../apps/web/public/world/phase-1/campus.json', import.meta.url)))
  const outline = data.boundary.ring, fits = makeWalkArea(outline, [])
  const near = (x, z) => outline.some(([ax, az], i) => {
    if (!i) { return false }
    const [px, pz] = outline[i - 1], dx = ax - px, dz = az - pz, t = Math.max(0, Math.min(1, ((x - px) * dx + (z - pz) * dz) / (dx * dx + dz * dz || 1)))
    return Math.hypot(x - px - dx * t, z - pz - dz * t) < 0.32
  })
  const check = (x, z) => assert.equal(fits(x, z), insideRing(x, z, outline) && !near(x, z), `${x}, ${z}`)
  for (let i = 0; i < 4000; i++) check(-1420 + (i * 37.73) % 2590, -610 + (i * 11.19) % 1050)
  for (const [x, z] of outline) for (const d of [-0.5, -0.2, 0.2, 0.5]) { check(x + d, z); check(x, z + d) }
})

test('the tour takes in every place in the list but the ladies\' hostels and staff homes, each with a recorded line', () => {
  const data = JSON.parse(readFileSync(new URL('../../apps/web/public/world/phase-1/campus.json', import.meta.url)))
  const stops = readFileSync(new URL('../../apps/web/src/tour/stops.ts', import.meta.url), 'utf8')
  const recorded = JSON.parse(readFileSync(new URL('../../apps/web/src/voice-lines.json', import.meta.url)))
  const plan = [...stops.matchAll(/\{ place: '([^']+)', line: '([^']+)' \}/g)].map((m) => ({ place: m[1], line: m[2] }))
  assert.deepEqual(plan.map((stop) => stop.place).sort(), [...data.places.filter((place) => !/ladies hostel|staff quarters/i.test(place.name)), data.landscape.park].map((place) => place.id).sort())
  for (const { line } of plan) {
    assert.ok(recorded.some((clip) => clip.id === `nila-${line}-1`), line)
    assert.ok(existsSync(new URL(`../../apps/web/public/voices/nila-${line}-1.mp3`, import.meta.url)), line)
  }
})
