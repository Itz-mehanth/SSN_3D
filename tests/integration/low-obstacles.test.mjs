// Hedges, bushes, bollards and benches are solid to people and bicycles, and never trap anyone or close a way.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { lowObstacles, plantObstacle } from '../../apps/web/src/low-obstacles.ts'
import { lowPieces, planStreet } from '../../apps/web/src/world/furniture.ts'
import { stepWalk } from '../../apps/web/src/drive-model.ts'
import { Roads } from '../../apps/web/src/life/roads.ts'
import { footData } from '../../apps/web/src/world/gate-works.ts'

const file = (path) => readFileSync(new URL(`../../${path}`, import.meta.url)), json = (path) => JSON.parse(file(path))
const data = json('apps/web/public/world/phase-1/campus.json'), world = json('apps/web/public/world/phase-1/world.json')
const packed = file('apps/web/public/world/phase-1/forest.bin'), forest = new Int16Array(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length))
const { pieces } = planStreet({ data, world, forest }, json('data/campus/street-furniture.json'))
const bushes = ['hedge', 'croton', 'bougainvillea', 'flower', 'scrub', 'cycad'], plants = []
for (let i = 0; i < forest.length; i += 6) { const kind = world.species[forest[i + 5]]; if (bushes.includes(kind) && Math.abs(forest[i]) < 9000 && Math.abs(forest[i + 1]) < 4600) plants.push(plantObstacle(forest[i] / 10, forest[i + 1] / 10, forest[i + 2] / 100, forest[i + 3] / 100, kind === 'scrub')) }
const things = [...plants, ...lowPieces(pieces)], low = lowObstacles(things)
const walkInto = (area, start, yaw, seconds, feet = 0) => { const w = { ...start, yaw, speed: 0 }; for (let t = 0; t < seconds; t += 1 / 60) stepWalk(w, 1 / 60, 1, 0, yaw, false, (x, z) => area.step(x, z, w, feet)); return w }

test('nobody walks through a hedge or a bollard, but a jump clears both', () => {
  const row = lowObstacles(Array.from({ length: 20 }, (_, i) => plantObstacle(i * 0.9 - 9, 0, 1.05, 1.15, false)))
  assert.ok(walkInto(row, { x: 0.2, z: -3 }, 0, 6).z < -0.6); assert.ok(walkInto(row, { x: 0.2, z: -3 }, 0, 6, 0.7).z > 3)
  const post = lowObstacles([{ x: 0, z: 0, yaw: 0, half: [0.1, 0.1], height: 0.9 }]); assert.ok(walkInto(post, { x: 0, z: -2 }, 0, 4).z < -0.3)
  const tall = lowObstacles([{ x: 0, z: 0, yaw: 0, half: [2, 0.2], height: 2 }]); assert.ok(walkInto(tall, { x: 0, z: -2 }, 0, 4, 0.8).z < -0.3, 'a notice board can be jumped')
})
test('whoever lands in a hedge can walk out of it', () => {
  const row = lowObstacles(Array.from({ length: 20 }, (_, i) => plantObstacle(i * 0.9 - 9, 0, 1.05, 1.15, false)))
  for (const x of [0, 0.2, 0.45]) for (const z of [0.05, 0.3]) assert.ok(walkInto(row, { x, z }, 0, 3).z > 1, `stuck at ${x}, ${z}`)
})
test('hedges and street furniture leave every walk and road open along its middle', () => {
  const shut = []
  for (const r of data.routes) for (const line of r.lines) line.slice(1).forEach(([bx, bz], i) => {
    const [ax, az] = line[i], l = Math.hypot(bx - ax, bz - az), reach = Math.min(0.9, r.widthM / 2 - 0.3)
    for (let s = 0; s < l; s += 0.5) { const x = ax + (bx - ax) * s / l, z = az + (bz - az) * s / l, nx = -(bz - az) / l, nz = (bx - ax) / l; if (![0, -reach, reach, -reach / 2, reach / 2].some((o) => low.clear(x + nx * o, z + nz * o))) shut.push(`${r.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`) }
  })
  assert.deepEqual(shut, [])
})
test('people strolling along a walk keep to its paving, clear of the hedge beside it', () => {
  const paths = new Roads(footData(data), ['road', 'path']); let steps = 0, inHedge = 0
  paths.nodes.forEach((a) => a.links.forEach((k) => {
    if (!k.walk || k.width < 3.5 || k.length < 4) return
    const b = paths.nodes[k.to], out = k.width / 2 - 0.9, nx = (b.z - a.z) / k.length, nz = -(b.x - a.x) / k.length
    for (let s = 1; s < k.length - 1; s++) { steps++; if (!low.clear(a.x + (b.x - a.x) * s / k.length + nx * out, a.z + (b.z - a.z) * s / k.length + nz * out)) inHedge++ }
  }))
  assert.ok(steps > 500 && inHedge / steps < 0.02, `${inHedge} of ${steps}`)
})
test('the low wall of the big lot runs the whole length of the lawn, with grass right behind it', () => {
  const inside = ([x, z], ring) => ring.reduce((hit, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax ? !hit : hit }, false)
  const grass = data.landscape.surfaces.filter((s) => s.kind === 'lawn').flatMap((s) => s.polygons), end = world.amenities.edges.find((e) => e.id === 'lot-wall-east').line.at(-1)
  assert.ok(end[0] > -3)
  for (const x of [-60, -50, -45, -19, -12, -8, -4, -2]) assert.ok(grass.some(([r]) => inside([x, 35.1], r)), `paving behind the wall at ${x}`)
})
