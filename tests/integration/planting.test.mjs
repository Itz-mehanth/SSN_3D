import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import { clockTower, plazaRadius, walkRadius, walkTile } from '../../apps/web/src/world/landmarks.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'
import { buildSpecies, speciesModels } from '../../apps/web/src/world/tree-models.ts'

const read = (name) => readFile(new URL(`../../${name}`, import.meta.url))
const plain = async (name) => (await read(name)).toString().replace(/\r/g, '')
const forestSource = await plain('apps/web/src/world/forest.ts')
/** These files need a browser or a bundler to load whole, so one function is lifted out and run here. */
const lift = (source, name, given = {}) => {
  const from = source.search(new RegExp(`export function ${name}[(<]`))
  assert.ok(from >= 0, `${name} is missing`)
  return new Function(...Object.keys(given), `${stripTypeScriptTypes(source.slice(from, source.indexOf('\n}', from) + 2)).replace('export ', '')}; return ${name}`)(...Object.values(given))
}
const world = JSON.parse(await read('apps/web/public/world/phase-1/world.json')), raw = await read('apps/web/public/world/phase-1/forest.bin')
const forest = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
const bushes = Object.entries(speciesModels).filter(([, s]) => s.shrub || s.hedge)

/** Leaf triangles only, in metres; bark sits in the first two cells of the atlas's bottom row. */
function leaves(name, detail, figure = 'position') {
  const { height, crown } = speciesModels[name], g = buildSpecies(name, detail), p = g.getAttribute(figure), uv = g.getAttribute('uv'), index = g.index.array, out = []
  for (let i = 0; i < index.length; i += 3) {
    if (uv.getY(index[i]) < 0.25 && uv.getX(index[i]) < 0.5) continue
    out.push([0, 1, 2].map((k) => [p.getX(index[i + k]) * crown, p.getY(index[i + k]) * height, p.getZ(index[i + k]) * crown]))
  }
  return out
}

test('a clipped hedge has a level top, upright sides and no gap at its ends', () => {
  const { height: H, crown: C, hedge: { depth } } = speciesModels.hedge
  for (const detail of [0, 1]) for (const figure of ['position', 'shapeB', 'shapeC']) {
    const points = leaves('hedge', detail, figure).flat(), span = (k) => [Math.min(...points.map((p) => p[k])), Math.max(...points.map((p) => p[k]))]
    const [x0, x1] = span(0), [z0, z1] = span(2), all = Math.max(-z0, z1)
    assert.ok(x0 < -C * 0.48 && x1 > C * 0.48, `${figure} ${detail}: lengths of hedge would not meet`)
    // The sides are as far out near the foot as they are higher up: a box, not a ball.
    const low = Math.max(...points.filter((p) => p[1] < H * 0.3).map((p) => Math.abs(p[2])))
    assert.ok(low > all * 0.8, `${figure} ${detail}: the foot is drawn in like a ball`)
    assert.ok(all < C * depth * 0.72, `${figure} ${detail}: leaves stick out past the sides`)
    // From end to end the top stays level: within a hand's width up close, two from further off, where one card covers half a metre.
    const tops = [-0.35, 0, 0.35].map((x) => Math.max(...points.filter((p) => Math.abs(p[0] - x * C) < 0.17).map((p) => p[1])))
    assert.ok(Math.max(...tops) - Math.min(...tops) < (detail ? 0.2 : 0.12), `${figure} ${detail}: top runs ${tops.map((t) => t.toFixed(2))}`)
  }
})

test('every plant comes in three different figures built from the same cards', () => {
  for (const [name, { palm }] of Object.entries(speciesModels)) for (const detail of [0, 1]) {
    const g = buildSpecies(name, detail), a = g.getAttribute('position')
    for (const key of ['shapeB', 'shapeC', 'normalB', 'normalC']) assert.equal(g.getAttribute(key).count, a.count, `${name} ${key}`)
    if (palm) continue
    const b = g.getAttribute('shapeB'), c = g.getAttribute('shapeC'), moved = (p, q) => Array.from({ length: p.count }, (_, i) => Math.hypot(p.getX(i) - q.getX(i), p.getY(i) - q.getY(i), p.getZ(i) - q.getZ(i))).reduce((s, d) => s + d) / p.count
    const least = speciesModels[name].hedge ? 0.004 : 0.06
    for (const d of [moved(a, b), moved(a, c), moved(b, c)]) assert.ok(d > least, `${name} ${detail}: two figures are nearly the same (${d.toFixed(3)})`)
  }
})

test('near plants, their shadows and the far pictures choose the same figure', () => {
  assert.match(forestSource, /foliageDepthMaterial[\s\S]*?shapeOf\('position', 'shapeB', 'shapeC'\)/)
  assert.match(forestSource, /float base = [^;]*plantShape\(plant\.xy\)/)
  assert.match(forestSource, /plantShape\(instanceMatrix\[3\]\.xz\)/)
})

test('bougainvillea shows green leaves between its bracts and is not a ball', () => {
  const uv = buildSpecies('bougainvillea', 0).getAttribute('uv'), green = Array.from({ length: uv.count }, (_, i) => uv.getY(i) > 0.75 || uv.getY(i) < 0.5).filter(Boolean).length
  assert.ok(green / uv.count > 0.15, 'nothing but flowers')
  for (const figure of ['position', 'shapeB', 'shapeC']) {
    // How far the outline reaches in each of 12 directions: canes make it uneven.
    const reach = new Array(12).fill(0)
    for (const [x, , z] of leaves('bougainvillea', 0, figure).flat()) { const k = Math.floor((Math.atan2(z, x) / Math.PI / 2 + 0.5) * 11.999); reach[k] = Math.max(reach[k], Math.hypot(x, z)) }
    assert.ok(Math.max(...reach) / Math.min(...reach) > 1.12, `${figure}: outline is a circle`)
  }
})

test('hedge plants in a row turn along the row, so they join into one run', () => {
  const runs = lift(forestSource, 'hedgeRuns')
  for (const [dx, dz] of [[7, 0], [0, 7], [5, 5]]) {
    const yaw = runs(Array.from({ length: 9 }, (_, i) => [i * dx, i * dz, 70, 95, 1234, 0]).flat(), 0)
    assert.equal(yaw.size, 9)
    // A plant's own x axis points to (cos yaw, -sin yaw).
    for (const a of yaw.values()) assert.ok(Math.abs(Math.cos(a) * dz + Math.sin(a) * dx) / Math.hypot(dx, dz) < 0.01)
  }
  const species = world.species.indexOf('hedge'), total = Array.from({ length: forest.length / 6 }, (_, i) => i * 6).filter((i) => forest[i + 5] === species && forest[i + 2] !== 135).length // the avenue's round shrubs, 1.35 m, stand singly
  assert.ok(runs(forest, species).size / total > 0.95, 'most campus hedges stand in rows')
})

test('flowers under the avenue cycads stay inside the strip between them', () => {
  const names = [...world.species, 'bedding'], rows = lift(forestSource, 'underCycads')(forest, names), cycad = names.indexOf('cycad'), at = []
  for (let i = 0; i < forest.length; i += 6) if (forest[i + 5] === cycad) at.push([forest[i], forest[i + 1]])
  assert.ok(rows.length / 6 > 60 && rows.length / 6 < 260, `${rows.length / 6} plants`)
  for (let i = 0; i < rows.length; i += 6) {
    const off = Math.min(...at.flatMap(([x, z], k) => at.slice(k + 1).filter(([u, v]) => Math.hypot(u - x, v - z) < 90).map(([u, v]) => {
      const l = Math.hypot(u - x, v - z), t = ((rows[i] - x) * (u - x) + (rows[i + 1] - z) * (v - z)) / l / l
      return t < 0 || t > 1 ? 99 : Math.abs((rows[i] - x) * (v - z) - (rows[i + 1] - z) * (u - x)) / l
    })))
    assert.ok(off < 2.5, `a flower stands ${off / 10} m off the middle of the strip`)
  }
})

/** The clock tower's beds, from the builder itself. */
const towerBeds = () => { const beds = []; clockTower([0, 0], { solid: new Mesher(), glass: new Mesher(), signs: [], beds }); return beds }

// The shape of the tower's plaza and hedge walls is held by clock-tower.test.mjs.
test('the clock tower is one garden, apart from the fountain, so its beds are drawn once per plant', () => {
  const gardens = lift(forestSource, 'gardens'), tower = towerBeds().map((b) => ({ ...b, x: b.x + 33.7, z: b.z - 59.9 }))
  assert.equal(gardens(tower).length, 1)
  assert.equal(gardens([...tower, { x: -28, z: 58 }, { x: -20, z: 50 }]).length, 2)
  assert.ok(new Set(tower.map((b) => b.species)).size <= 5, 'every further species costs a draw')
})

test('a full set of detailed plants falls back to the simple model, never to a flat picture close by', () => assert.match(forestSource, /if \(level === 0 && counts\[0\]\[s\] >= .*\) level = 1/))

test('leaves against the sun let light through', () => assert.match(forestSource, /float through = pow\(max\(dot\(normalize\(-vViewPosition\), sunView\)/))

test('planting stays light', async () => {
  const triangles = (name, detail) => buildSpecies(name, detail).index.count / 3
  for (const [name] of bushes) { assert.ok(triangles(name, 0) <= 460, `${name}: ${triangles(name, 0)} up close`); assert.ok(triangles(name, 1) <= 90, `${name}: ${triangles(name, 1)} further off`) }
  assert.ok(triangles('hedge', 0) <= 130, 'hedges are the most numerous plant near a visitor')
  const kilobytes = async (n) => (await stat(new URL(`../../apps/web/public/world-art/${n}.webp`, import.meta.url))).size / 1024
  assert.ok(await kilobytes('foliage') < 1.15 * 1024); assert.ok(await kilobytes('foliage-1k') < 560)
})

/** Trees with a crown, in metres, and the park they stand in or out of. */
const campus = JSON.parse(await read('apps/web/public/world/phase-1/campus.json')), park = campus.areas.find((a) => a.id === campus.landscape.park.areaId)
const inRing = ([x, z], r) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit; return hit }
const edge = ([x, z], r) => Math.min(...r.map((b, i) => { const a = r[(i || r.length) - 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) }))
const crowned = ['rain', 'neem', 'pungan', 'peltophorum', 'gulmohar', 'alstonia'], trees = []
for (let i = 0; i < forest.length; i += 6) { const species = world.species[forest[i + 5]]; if (crowned.includes(species)) trees.push({ x: forest[i] / 10, z: forest[i + 1] / 10, height: forest[i + 2] / 100, crown: forest[i + 3] / 100, species }) }
// The planted campus: the open land the plan adds round it stays scrub.
const own = trees.filter((t) => inRing([t.x, t.z], campus.boundary.mapped)), lawn = own.filter((t) => park.polygons.some(([r]) => inRing([t.x, t.z], r) && edge([t.x, t.z], r) > 12)), wood = own.filter((t) => !park.polygons.some(([r]) => inRing([t.x, t.z], r)))
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1]
/** True distance to the nearest other tree, also for one that stands alone. */
const nearest = (list) => list.map((t, i) => { let best = Infinity; for (let j = 0; j < list.length; j++) if (j !== i && Math.abs(list[j].x - t.x) < best) best = Math.min(best, Math.hypot(list[j].x - t.x, list[j].z - t.z)); return best })

test('a flowering tree is rare on campus', () => {
  const share = own.filter((t) => t.species === 'peltophorum' || t.species === 'gulmohar').length / own.length
  assert.ok(share > 0.002 && share < 0.025, `${(share * 100).toFixed(1)} % of crowns are yellow or red`)
})

test('trees grow into each other in stands, large beside small', () => {
  const crowns = wood.map((t) => t.crown).sort((a, b) => a - b), at = (f) => crowns[Math.floor(f * crowns.length)]
  assert.ok(at(0.9) / at(0.1) > 2.6, `crowns run only from ${at(0.1)} to ${at(0.9)} m`)
  const joined = wood.filter((t) => wood.some((o) => o !== t && Math.hypot(o.x - t.x, o.z - t.z) < (o.crown + t.crown) * 0.38)).length / wood.length
  assert.ok(joined > 0.75, `${(joined * 100).toFixed(0)} % of crowns run into a neighbour`)
})

test('beyond the wall trees stand in lines and copses, not in an even scatter', () => {
  const out = trees.filter((t) => !inRing([t.x, t.z], campus.boundary.ring) && Math.hypot(t.x / 1750, t.z / 1350) < 0.8), gaps = nearest(out), mean = gaps.reduce((a, b) => a + b, 0) / gaps.length
  // Clark and Evans: 1 is a random scatter, more is a grid, less is clumps.
  const ratio = mean / (0.5 / Math.sqrt(out.length / (Math.PI * 1750 * 1350 * 0.64)))
  assert.ok(ratio < 0.62, `spacing ratio ${ratio.toFixed(2)}`)
  // Palms too: they are the palest crowns out there, so an even scatter of them shows first.
  const palms = []
  for (let i = 0; i < forest.length; i += 6) { const p = { x: forest[i] / 10, z: forest[i + 1] / 10 }; if (world.species[forest[i + 5]] === 'coconut' && !inRing([p.x, p.z], campus.boundary.ring) && Math.hypot(p.x / 1750, p.z / 1350) < 0.8) palms.push(p) }
  const apart = nearest(palms), palmRatio = apart.reduce((a, b) => a + Math.min(b, 60), 0) / apart.length / (0.5 / Math.sqrt(palms.length / (Math.PI * 1750 * 1350 * 0.64)))
  assert.ok(palms.length > 100 && palmRatio < 0.5, `${palms.length} palms, spacing ratio ${palmRatio.toFixed(2)}`)
})

test('crowns seen from the air are broken masses, not balls lit alike', () => {
  assert.match(forestSource, /float relief = /, 'far pictures hold no light and dark of their own')
  assert.match(forestSource, /plantTint\(plant\.xy\)/); assert.match(forestSource, /plantTint\(root\.xz\)/)
  // Each figure is wider one way than the other, and its outline runs in and out.
  for (const name of ['rain', 'neem', 'pungan']) for (const figure of ['position', 'shapeB', 'shapeC']) {
    const reach = new Array(16).fill(0)
    for (const t of leaves(name, 0, figure)) { const x = (t[0][0] + t[1][0] + t[2][0]) / 3, z = (t[0][2] + t[1][2] + t[2][2]) / 3, k = Math.floor((Math.atan2(z, x) / Math.PI / 2 + 0.5) * 15.999); reach[k] = Math.max(reach[k], Math.hypot(x, z)) }
    assert.ok(Math.min(...reach) / Math.max(...reach) < 0.72, `${name} ${figure} is round: ${(Math.min(...reach) / Math.max(...reach)).toFixed(2)}`)
  }
})

test('no tree trunk stands on a road, a path or in a wall', async () => {
  const { Ground } = await import('../../apps/web/src/world/furniture.ts'), ground = new Ground({ data: campus, world, forest })
  for (const t of trees) assert.ok(!ground.hard(t.x, t.z) && ground.building.clear(t.x, t.z, 0), `${t.species} at ${t.x}, ${t.z}`)
})

test('the park is a wood with one lawn: trees close in along its roads, only saplings stand in the glade, nothing pink', async () => {
  const layout = JSON.parse(await read('data/campus/park-landscape.json')), campus = JSON.parse(await read('apps/web/public/world/phase-1/campus.json'))
  const inside = ([x, z], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i][1] > z) !== (ring[j][1] > z) && x < (ring[j][0] - ring[i][0]) * (z - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) hit = !hit; return hit }
  const park = campus.areas.find((a) => a.id === layout.areaId).polygons[0][0], [tx, tz] = campus.scenicSpots.find((s) => s.id === 'clock-tower').position, names = world.species
  const plants = Array.from({ length: forest.length / 6 }, (_, i) => ({ x: forest[i * 6] / 10, z: forest[i * 6 + 1] / 10, height: forest[i * 6 + 2] / 100, crown: forest[i * 6 + 3] / 100, kind: names[forest[i * 6 + 5]] })).filter((p) => inside([p.x, p.z], park))
  assert.equal(plants.filter((p) => ['bougainvillea', 'gulmohar', 'peltophorum'].includes(p.kind)).length, 0)
  for (const p of plants) assert.ok(Math.hypot(p.x - tx, p.z - tz) > 39.7, 'a plant grows through the plaza')
  const trees = plants.filter((p) => ['rain', 'neem', 'pungan', 'peltophorum', 'gulmohar', 'alstonia'].includes(p.kind)), glade = trees.filter((p) => inside([p.x, p.z], layout.glade)), wood = trees.filter((p) => !inside([p.x, p.z], layout.glade))
  assert.ok(glade.length > 3 && glade.every((p) => p.crown < 5 && p.height < 8.5))
  const area = (ring) => Math.abs(ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0) / 2)
  const shade = wood.reduce((s, p) => s + Math.PI * p.crown ** 2 / 4, 0) / (area(park) - area(layout.glade) - Math.PI * 39.7 ** 2)
  assert.ok(shade > 0.75, `the wood covers only ${shade.toFixed(2)} of its ground`)
})

test('the plaza fills the circle OpenStreetMap maps, and no second ring path is drawn round it', async () => {
  const campus = JSON.parse(await read('apps/web/public/world/phase-1/campus.json')), [tx, tz] = campus.scenicSpots.find((s) => s.id === 'clock-tower').position
  const ring = campus.routes.find((r) => r.id === 'way/765659606').lines[0]
  for (const [x, z] of ring) { const d = Math.hypot(x - tx, z - tz); assert.ok(d > plazaRadius && d < walkRadius, `the mapped walk is ${d.toFixed(1)} m out`) }
  for (const polygons of [world.paths, campus.landscape.park.paths]) for (const [outer] of polygons) for (const [x, z] of outer) assert.ok(Math.hypot(x - tx, z - tz) > 39.4)
})

test('the round walk is soft brick pink, as measured from the pictures, not signal red', () => {
  const [r, g, b] = walkTile
  assert.ok(g / r > 0.45 && g / r < 0.62 && b / r > 0.36 && b / r < 0.56, `linear ${[g / r, b / r].map((v) => v.toFixed(2))}`)
})
