// The fronts drawn after photographs: School of Law, Administration Block and the auditorium.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { raise } from '../../apps/web/src/world/architecture.ts'
import { drawFronts, frontSolids, withFronts } from '../../apps/web/src/world/fronts.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'
import { walkSolids } from '../../apps/web/src/world/walk-fittings.ts'

const read = async (p) => JSON.parse(await readFile(new URL(`../../${p}`, import.meta.url), 'utf8'))
const fronts = await read('data/campus/fronts.json'), walks = await read('data/campus/walk-fittings.json'), campus = await read('apps/web/public/world/phase-1/campus.json'), world = await read('apps/web/public/world/phase-1/world.json')
const inRing = ([x, z], r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c }
const { solids, floors } = frontSolids(fronts), all = [...solids, ...walkSolids(walks).solids], law = world.buildings.find((b) => b.id === 'detected/b6e5042a-b200'), admin = world.buildings.find((b) => b.id === 'way/765612844')
const height = (p, layers = [...floors, ...walkSolids(walks).floors]) => Math.max(0.17, ...layers.filter((f) => f.polygons.some(([r]) => inRing(p, r))).map((f) => f.height))
const blocked = (p) => all.some(([r]) => inRing(p, r)) || world.buildings.some((b) => b.polygons.some(([r]) => inRing(p, r)))
const along = (a, b, n = 60) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n])
const near = (p, [a, b]) => { const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)); return Math.hypot(a[0] + t * (b[0] - a[0]) - p[0], a[1] + t * (b[1] - a[1]) - p[1]) }

test('both roofs stand out over their walls on columns that nobody can walk through', () => {
  for (const b of [law, admin]) {
    assert.ok(b.shelter, b.id); const { columns } = b.shelter; assert.ok(columns.flatMap((c) => c.at).length >= 4, b.id)
    for (const { at } of columns) for (const p of at) assert.ok(inRing(p, [...b.shelter.roof, b.shelter.roof[0]]) && solids.some(([r]) => inRing(p, r)), `${b.id}: a column at ${p}`)
    const solid = new Mesher(); raise(b, solid, new Mesher(), [], () => 0, true); assert.ok(Math.max(...solid.position.filter((_, i) => i % 3 === 1)) > 4.2)
  }
})
test('people can walk to both doors, one low step at a time', () => {
  for (const [from, to] of [[[178, -96], [181.75, -103.9]], [[-66, 60.2], [-72.6, 60.6]]]) {
    let last = height(from)
    for (const p of along(from, to)) { assert.ok(!blocked(p), `something stands in the way at ${p}`); const h = height(p); assert.ok(Math.abs(h - last) < 0.2, `a step of ${(h - last).toFixed(2)} m at ${p}`); last = h }
    assert.ok(last > 0.4, 'the door is at the ground')
  }
})
test('nothing at the auditorium stands on a road or a walk', () => {
  const lines = campus.routes.flatMap((r) => r.lines.flatMap((l) => l.slice(1).map((b, i) => [[l[i], b], r.widthM / 2])))
  for (const { id, at } of [...fronts.pylons, ...fronts.spheres]) for (const [line, half] of lines) assert.ok(near(at, line) > half + 0.3, `${id} stands on a way`)
})
test('no tree grows through a front, and the name of the law school stays free of plants', async () => {
  const bin = await readFile(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(bin.buffer, bin.byteOffset, bin.length / 2), beds = []
  const taken = [...fronts.terraces.map((t) => [...t.ring, t.ring[0]]), ...Object.values(fronts.shelters).map((s) => [...s.roof, s.roof[0]])]
  for (let i = 0; i < forest.length; i += 6) assert.ok(!taken.some((r) => inRing([forest[i] / 10, forest[i + 1] / 10], r)), `a plant at ${forest[i] / 10}, ${forest[i + 1] / 10}`)
  const solid = new Mesher(); drawFronts(fronts, () => ({ solid, glass: new Mesher(), signs: [], beds }), solid); assert.ok(beds.length > 20)
  for (const b of beds) assert.ok(!fronts.clear.some((r) => inRing([b.x, b.z], [...r, r[0]])), 'a plant hides the name')
})
test('the walker is given the solids and the floors of the fronts, and the drone their roofs', async () => {
  const found = withFronts({ fittings: { solids: [], floors: [] }, roofs: [] }, fronts)
  assert.equal(found.fittings.solids.length, solids.length); assert.equal(found.fittings.floors.length, floors.length); assert.equal(found.roofs.length, 2)
  assert.match(String(await readFile(new URL('../../apps/web/src/campus.tsx', import.meta.url))), /withFronts\(await worldObstacles\(/)
})
test('the Administrative Block carries its own name on the side by the entrance, and no other letters', async () => {
  const shelter = fronts.shelters['way/765612844']
  assert.deepEqual(shelter.name.lines, ['ADMINISTRATIVE BLOCK']); assert.ok(shelter.name.at[0] > -66 && shelter.name.at[1] > 52 && shelter.name.at[1] < 63)
  assert.ok(!JSON.stringify(shelter).includes('SSN')); assert.ok(shelter.name.y - shelter.name.height / 2 > shelter.under, 'the letters hang below the roof edge')
})
