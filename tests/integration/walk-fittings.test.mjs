import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { walkSolids, walkFittings } from '../../apps/web/src/world/walk-fittings.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const root = new URL('../../', import.meta.url), read = async (file) => JSON.parse(await readFile(new URL(file, root), 'utf8'))
const data = await read('data/campus/walk-fittings.json'), campus = await read('apps/web/public/world/phase-1/campus.json'), amenities = await read('data/campus/amenities.json')
const inside = ([x, z], ring) => ring.reduce((hit, [bx, bz], i) => { const [ax, az] = ring[(i + ring.length - 1) % ring.length]; return (az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az) ? !hit : hit }, false)
const { solids, floors } = walkSolids(data), height = (p) => Math.max(0.2, ...floors.filter(({ polygons }) => polygons.some(([ring]) => inside(p, ring))).map((f) => f.height)), blocked = (p) => solids.some(([ring]) => inside(p, ring))

test('the walk to Rishabh climbs by steps or by ramp, and nothing stands in either way', () => {
  for (const x of [-70.2, -68.2]) {
    let before = height([x, 71])
    for (let z = 71; z <= 79.5; z += 0.1) { const now = height([x, z]); assert.ok(Math.abs(now - before) < 0.18, `a step of ${now - before} at ${x}, ${z}`); assert.ok(!blocked([x, z]), `blocked at ${x}, ${z}`); before = now }
    assert.ok(Math.abs(before - 0.62) < 0.01)
  }
  let before = height([-69, 79.7])
  for (let x = -69; x > -88; x -= 0.1) { const now = height([x, 79.75]); assert.ok(Math.abs(now - before) < 0.06, 'the slope has a step in it'); assert.ok(!blocked([x, 79.75])); before = now }
  assert.equal(before, 0.2)
})
test('the steps lie on the mapped walk', () => {
  const walk = campus.routes.find((r) => r.id === 'orbit/west-cross').lines[0]
  for (const { ring } of data.terraces) for (const [x, z] of ring) assert.ok(walk.slice(1).some((b, i) => { const a = walk[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < 2.6 }), `${x}, ${z}`)
})
test('the map board faces the open lot from behind the low wall, near enough to read', () => {
  const board = data.boards.find((b) => b.shows === 'map'), wall = amenities.edges.find((e) => e.id === 'lot-wall-east').line
  assert.ok(board.at[1] > wall.at(-1)[1] + 1 && board.at[1] < wall.at(-1)[1] + 3 && Math.cos(board.yaw) < -0.99)
  assert.ok(board.low + 0.17 > 0.55 + 0.4, 'the wall hides its foot')
})
test('everything is drawn, and stays light', () => {
  const solid = new Mesher(), glass = new Mesher(), beds = []
  walkFittings(data, () => ({ solid, glass, beds, signs: [] }))
  const triangles = solid.build().index.count / 3
  assert.ok(triangles > 200 && triangles < 1500, `${triangles} triangles`); assert.ok(beds.length > 15)
})
