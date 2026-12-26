import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { insideRing, raise, walls } from '../../apps/web/src/world/architecture.ts'
import { hostels, ladiesGate, link } from '../../apps/web/src/world/hostels.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const world = JSON.parse(await readFile(new URL('../../apps/web/public/world/phase-1/world.json', import.meta.url), 'utf8'))
const blocks = world.buildings.filter((b) => hostels[b.id])
const built = blocks.map((b) => Object.fromEntries([['near', false], ['far', true]].map(([key, simple]) => {
  const solid = new Mesher(), glass = new Mesher(), signs = []
  raise(b, solid, glass, signs, () => 0, simple)
  return [key, { b, solid, glass, signs, triangles: (solid.index.length + glass.index.length) / 3 }]
})))
const hit = (x, z) => world.buildings.some((b) => b.polygons.some((p) => insideRing(x, z, p[0]) && !p.slice(1).some((h) => insideRing(x, z, h))))

test('every hostel in the list stands on the map', () => assert.deepEqual(Object.keys(hostels).filter((id) => !world.buildings.some((b) => b.id === id)), []))

// Numbers from a student who lives there and the college site map: 5 has the two courts, 6 the many wings, 7 and 8 share one building.
test('gents hostels 1 to 8, 9A and 9B and the ladies hostels each carry their name once', () => {
  const names = built.flatMap(({ far }) => far.signs.map((s) => s.text))
  for (const n of ['1', '2', '3', '4', '5', '6', '7 & 8', '9A', '9B']) assert.equal(names.filter((t) => t === `GENTS HOSTEL - ${n}`).length, 1, `Gents Hostel ${n}`)
  for (const n of ['LADIES HOSTEL - 2', 'LADIES HOSTEL - 3', 'LADIES HOSTEL - 4', 'INTERNATIONAL HOSTEL']) assert.equal(names.filter((t) => t === n).length, 1, n)
  assert.ok(names.includes('LADIES HOSTEL')); assert.ok(!names.some((n) => /^PG/.test(n)))
})

test('a hostel doorway opens where it was marked, on to open ground, with no pipe across it', () => {
  for (const { near } of built) for (const door of hostels[near.b.id].doors) {
    const list = near.b.polygons.flatMap(walls), reach = (w) => { const s = Math.max(0, Math.min(w.length, (door.at[0] - w.a[0]) * w.u[0] + (door.at[1] - w.a[1]) * w.u[1])); return [Math.hypot(w.a[0] + w.u[0] * s - door.at[0], w.a[1] + w.u[1] * s - door.at[1]), s, w] }
    const [gap, s, w] = list.filter((q) => q.outer && q.length > 8).map(reach).sort((p, q) => p[0] - q[0])[0], label = `${near.b.id} ${door.text}`
    assert.ok(gap < 1, `${label} is ${gap.toFixed(1)} m from any wide wall`)
    assert.ok(!hit(w.a[0] + w.u[0] * s + w.n[0] * 4, w.a[1] + w.u[1] * s + w.n[1] * 4), `${label} opens into a building`)
    const p = near.solid.position
    for (let i = 0; i < p.length; i += 3) {
      if (p[i + 1] < 1.2 || p[i + 1] > 4) continue
      const dx = p[i] - w.a[0], dz = p[i + 2] - w.a[1], along = dx * w.u[0] + dz * w.u[1], out = dx * w.n[0] + dz * w.n[1]
      assert.ok(!(Math.abs(along - s) < 1.2 && out > 0.03 && out < 0.2), `${label}: something runs down across the glass`)
    }
  }
})

test('a hostel keeps its height and outline when its detail is swapped', () => {
  const size = ({ solid: { position: p } }) => { let y = 0, x0 = Infinity, x1 = -Infinity; for (let i = 0; i < p.length; i += 3) { y = Math.max(y, p[i + 1]); x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]) } return [y, x0, x1] }
  // Up close a tank also has a lid, 34 cm high.
  for (const { near, far } of built) size(near).forEach((v, i) => assert.ok(Math.abs(v - size(far)[i]) < 1, `${near.b.id}: ${size(near)} against ${size(far)}`))
})

test('every hostel terrace carries its black water tanks', () => {
  for (const { near } of built.filter(({ near }) => !hostels[near.b.id].sheet)) { const c = near.solid.color; let dark = 0; for (let i = 0; i < c.length; i += 3) if (c[i] < 0.012 && near.solid.position[i + 1] > 9.5) dark++; assert.ok(dark > 100, `${near.b.id} has no tanks`) }
})

test('hostels stay inside their share of triangles', () => {
  const sum = (key) => built.reduce((s, b) => s + b[key].triangles, 0)
  assert.ok(sum('near') < 340000, `near ${sum('near')}`); assert.ok(sum('far') < 80000, `far ${sum('far')}`)
})

test('the ladies gatehouse and the covered way of Gents Hostel 1 stand clear of every wall', () => {
  for (let x = ladiesGate.west; x <= ladiesGate.east; x += 1) for (let z = ladiesGate.north; z <= ladiesGate.south; z += 1) assert.ok(!hit(x, z), `gatehouse meets a building at ${x}, ${z}`)
  assert.ok(!hit((link.west + link.east) / 2, link.north) && !hit((link.west + link.east) / 2, link.south))
})
// The owner, 2026-12-26, correcting an earlier word that they face each other: 9A faces west, 9B faces Gents Hostels 7 and 8, which stand to the east.
test('gents_9A_opens_to_the_west_and_9B_towards_gents_7_and_8, each with a paved way to its door', async () => {
  const id = 'orbit/south-block', { doors } = hostels[id], b = blocks.find((q) => q.id === id); assert.deepEqual(doors.map((d) => d.text), ['GENTS HOSTEL - 9A', 'GENTS HOSTEL - 9B'])
  const [a, c] = doors.map((d) => b.polygons.flatMap(walls).filter((w) => w.outer && w.length > 8).map((w) => { const s = Math.max(0, Math.min(w.length, (d.at[0] - w.a[0]) * w.u[0] + (d.at[1] - w.a[1]) * w.u[1])), p = [w.a[0] + w.u[0] * s, w.a[1] + w.u[1] * s]; return { n: w.n, p, off: Math.hypot(p[0] - d.at[0], p[1] - d.at[1]) } }).sort((p, q) => p.off - q.off)[0])
  assert.ok(a.off < 0.5 && c.off < 0.5); assert.ok(a.n[0] < -0.95, '9A does not face west'); assert.ok(c.n[0] > 0.95, '9B does not face Gents 7 and 8')
  for (let x = c.p[0] + 0.5; x < 326; x += 0.5) assert.ok(!hit(x, c.p[1]), `something stands between 9B and Gents 7 and 8 at ${x}`)
  assert.equal(hostels[id].stairFront, false, 'a stair front of dark glass looks like one more entrance')
  const campus = JSON.parse(await readFile(new URL('../../apps/web/public/world/phase-1/campus.json', import.meta.url), 'utf8')), ends = campus.routes.filter((r) => r.kind === 'path').flatMap((r) => r.lines.flatMap((l) => [l[0], l.at(-1)]))
  for (const { p } of [a, c]) assert.ok(ends.some((e) => Math.hypot(e[0] - p[0], e[1] - p[1]) < 3.5), `no path to the door at ${p}`)
  assert.ok(!campus.routes.some((r) => ['orbit/south-block-front', 'orbit/south-block-doors'].includes(r.id)), 'a path to a wall with no door')
})
test('gents_hostel_9_has_floors_0_to_7_and_then_the_terrace', () => { const b = world.buildings.find((q) => q.id === 'orbit/south-block'); assert.equal(b.floors, 8) })
