import assert from 'node:assert/strict'
import { lowObstacles, plantObstacle } from '../../apps/web/src/low-obstacles.ts'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import clip from 'polygon-clipping'
import { makeWalkArea } from '../../apps/web/src/drive-model.ts'
import * as amenities from '../../apps/web/src/world/amenities.ts'
import { boundarySolids } from '../../apps/web/src/world/boundaries.ts'
import * as shops from '../../apps/web/src/world/shops.ts'
import * as utilities from '../../apps/web/src/world/utilities.ts'

const text = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'), json = (path) => JSON.parse(text(path))
const campus = json('apps/web/public/world/phase-1/campus.json'), world = json('apps/web/public/world/phase-1/world.json'), survey = json('data/campus/orbit-survey.json')
const spot = (id) => campus.scenicSpots.find((s) => s.id === id).position
const disc = ([x, z], r) => [Array.from({ length: 49 }, (_, i) => [x + r * Math.cos(i % 48 * Math.PI / 24), z + r * Math.sin(i % 48 * Math.PI / 24)])]
const segment = ([x, z], [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t) }
const inRing = ([x, z], ring) => { let hit = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, az] = ring[i], [bx, bz] = ring[j]; if (az > z !== bz > z && x < (bx - ax) * (z - az) / (bz - az) + ax) hit = !hit } return hit }
const within = (p, [outer, ...holes]) => inRing(p, outer) && !holes.some((h) => inRing(p, h))
const away = (p, polygons) => Math.min(Infinity, ...polygons.map((poly) => within(p, poly) ? 0 : Math.min(...poly.flatMap((r) => r.slice(1).map((b, i) => segment(p, r[i], b))))))
const box = ([x, z], [[outer]], pad) => polygons(outer).some(([a, b, c, d]) => x > a - pad && z > b - pad && x < c + pad && z < d + pad)
const polygons = (ring) => { const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]); return [[Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]] }
const near = (p, list, pad = 40) => list.filter((poly) => box(p, [poly], pad))
const band = (line, half) => line.slice(1).flatMap((b, i) => { const a = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * half, nz = (b[0] - a[0]) / l * half; return [[[[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz], [a[0] + nx, a[1] + nz]]], disc(b, half), disc(a, half)] })
const closed = (r) => r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r : [...r, r[0]]

const surfaces = campus.landscape.surfaces.filter((s) => ['paving', 'grooved', 'asphalt'].includes(s.kind)).flatMap((s) => s.polygons)
const earth = [...(world.amenities.unpaved ?? []), ...(world.amenities.lanes ?? [])].flatMap((id) => campus.routes.find((r) => r.id === id)?.lines.flatMap((l) => band(l, 2)) ?? [])
const paved = [...world.roads, ...world.paths, ...surfaces, ...campus.landscape.park.paths, ...(campus.dividedRoad?.sidewalk ?? []), ...world.amenities.yards.flatMap((y) => y.polygons), disc(spot('clock-tower'), 39.6), disc(spot('water-fountain'), 13.6), ...earth]
const walls = world.buildings.flatMap((b) => b.polygons)
/** What a walk may lead up to: a wall, a hostel gate or a playing court. */
const doors = [...walls, ...campus.areas.filter((a) => a.category === 'pitch').flatMap((a) => a.polygons)]
const allowed = new Map((survey.pathEnds ?? []).map((e) => [`${e.route} ${e.at.map(Math.round)}`, e]))
const ends = campus.routes.flatMap((r) => r.lines.flatMap((line) => [line[0], line.at(-1)].map((at) => ({ id: r.id, half: r.widthM / 2, cap: r.kind === 'road' && r.widthM <= 4 ? 0.8 : 0.3, at, line })))).filter((e, i, all) => !all.some((o, j) => j !== i && o.line === e.line && Math.hypot(o.at[0] - e.at[0], o.at[1] - e.at[1]) < 0.5))
/** How far an end is from the nearest thing that is not the walk itself. */
const loose = ({ at, half, cap, line }) => {
  const own = clip.union(...band(line, half + cap).filter((p) => box(at, [p], 60))), others = near(at, paved)
  const rest = others.length ? clip.difference(others, own) : []
  const routes = Math.min(Infinity, ...campus.routes.flatMap((r) => r.lines.filter((l) => l !== line).flatMap((l) => l.slice(1).map((b, i) => segment(at, l[i], b) - r.widthM / 2))))
  return { ground: Math.min(routes, away(at, rest)), wall: away(at, near(at, doors)) }
}

test('no_path_ends_in_the_middle_of_nowhere', () => {
  const lost = []
  for (const end of ends) {
    if (allowed.has(`${end.id} ${end.at.map(Math.round)}`)) continue
    const { ground, wall } = loose(end)
    if (ground > end.half + end.cap + 0.05 && wall > end.half + 0.6) lost.push(`${end.id} at ${end.at.map((v) => v.toFixed(1))}: ${ground.toFixed(1)} m from other paving, ${wall.toFixed(1)} m from a building`)
  }
  assert.deepEqual(lost, [])
})

test('every end we leave open is a real one, with the evidence written down', () => {
  assert.ok(survey.pathEnds?.length)
  for (const e of survey.pathEnds) {
    assert.ok(ends.some((o) => o.id === e.route && Math.hypot(o.at[0] - e.at[0], o.at[1] - e.at[1]) < 1), `${e.route} has no end at ${e.at}`)
    assert.ok(e.evidence?.length > 30, `${e.route} has no evidence`)
  }
})

test('paths_meet_without_a_gap_or_a_step', () => {
  // Where a walk stops at other paving, the ground between is paved the whole way.
  const gaps = []
  for (const { id, at, line, half } of ends) {
    // An end that already lies on another way has met it.
    if (campus.routes.some((r) => r.lines.some((l) => l !== line && l.slice(1).some((b, i) => segment(at, l[i], b) < r.widthM / 2)))) continue
    const others = near(at, paved, 12), from = line[0] === at ? line[1] : line.at(-2), l = Math.hypot(at[0] - from[0], at[1] - from[1]) || 1, d = [(at[0] - from[0]) / l, (at[1] - from[1]) / l]
    const open = (t) => away([at[0] + d[0] * t, at[1] + d[1] * t], others) > 0.12 && away([at[0] + d[0] * t, at[1] + d[1] * t], near(at, walls, 12)) > 0.12
    const first = Array.from({ length: 25 }, (_, i) => i * 0.2).findIndex(open)
    if (first < 0) continue
    const again = Array.from({ length: 25 }, (_, i) => i * 0.2).findIndex((t, i) => i > first && !open(t))
    if (again > 0 && (again - first) * 0.2 > 0.25) gaps.push(`${id} at ${at.map((v) => v.toFixed(1))}: ${((again - first) * 0.2).toFixed(1)} m of grass, ${half}`)
  }
  assert.deepEqual(gaps, [])
  // Every flat surface lies within 4 cm of the others, less than a shoe notices.
  const drawn = text('apps/web/src/world/world.tsx').split('\n').filter((l) => !/lake|pans/.test(l)).join('\n') // nobody walks from a path onto the lake
  const heights = [...drawn.matchAll(/add\(flat\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*?, (0\.\d+)\)/g)].map((m) => +m[1]).filter((h) => h < 0.3)
  assert.ok(heights.length >= 6, `${heights}`)
  assert.ok(Math.max(...heights) - Math.min(...heights) <= 0.04, `${heights}`)
})

test('paths over a channel have a cover', () => {
  for (const c of world.utilities.channels.filter((c) => !c.lid)) { // a lid is walked over anywhere
    const line = c.line.slice(1).map((b, i) => [c.line[i], b])
    for (const r of campus.routes) for (const l of r.lines) for (const [i, b] of l.slice(1).entries()) {
      const a = l[i]
      for (const [p, q] of line) {
        const dx = b[0] - a[0], dz = b[1] - a[1], ex = q[0] - p[0], ez = q[1] - p[1], det = dx * ez - dz * ex; if (!det) continue
        const t = ((p[0] - a[0]) * ez - (p[1] - a[1]) * ex) / det, u = ((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / det
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) assert.ok(c.covers.some((k) => k.routes.includes(r.id)), `${r.id} crosses ${c.id} with no cover`)
      }
    }
  }
})

// The cinema and the park are outside the wall: they are looked at, not walked to.
// The wells lie in the woods: pictures show trodden earth to them at most, never paving.
const places = campus.places.filter((p) => p.id !== 'main-entrance' && p.group !== 'near' && !p.id.startsWith('well/'))
const outline = (p) => {
  if (p.id === 'open-air-theatre') return [[closed(survey.theatre.lawn)]]
  const landmark = campus.scenicSpots.find((q) => q.id === p.id)?.outline; if (landmark) return landmark
  // A place in a courtyard belongs to the building round it.
  const own = [...world.buildings, ...campus.areas.filter((a) => a.category === 'pitch')].filter((b) => b.id === p.id || b.polygons.some(([outer]) => inRing(p.position, outer)))
  return own.flatMap((b) => b.polygons)
}
const gate = spot('main-entrance')
/** Flood over 1 m cells, from the main gate. */
const flood = (open) => {
  const [x0, z0, w, h] = [-860, -400, 1760, 850], seen = new Uint8Array(w * h), start = (Math.round(gate[1]) - z0) * w + Math.round(gate[0]) - x0
  const queue = []
  for (let r = 0; r < 12 && !queue.length; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (!queue.length && open(gate[0] + dx, gate[1] + dz)) { queue.push(start + dz * w + dx); seen[start + dz * w + dx] = 1 }
  for (let k = 0; k < queue.length; k++) for (const d of [1, -1, w, -w]) {
    const c = queue[k] + d
    if (c < 0 || c >= w * h || seen[c]) continue
    seen[c] = 2
    if (open(c % w + x0, Math.floor(c / w) + z0)) { seen[c] = 1; queue.push(c) }
  }
  return (x, z, reach) => { let best = Infinity; for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) { const cx = Math.round(x) + dx - x0, cz = Math.round(z) + dz - z0; if (cx >= 0 && cz >= 0 && cx < w && cz < h && seen[cz * w + cx] === 1) best = Math.min(best, Math.hypot(dx, dz)) } return best }
}
const rim = (p) => { const own = outline(p); return own.length ? own.flatMap(([ring]) => ring.slice(1).flatMap((b, i) => { const a = ring[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); return Array.from({ length: n }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]) })) : [p.position] }

test('every_named_place_can_be_reached_on_foot_from_the_main_gate', async () => {
  const packed = readFileSync(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length))
  const bushes = new Set(['hedge', 'croton', 'bougainvillea', 'flower', 'scrub', 'cycad'].map((n) => world.species.indexOf(n))), trunks = []
  for (let i = 0; i < forest.length; i += 6) if (!bushes.has(forest[i + 5])) trunks.push([forest[i] / 10, forest[i + 1] / 10])
  const solid = [...walls, ...campus.scenicSpots.flatMap((s) => (s.model?.collisions ?? (s.model ? [s.model.envelope] : [])).map((ring) => [ring])), ...boundarySolids(world.boundaries), ...shops.shopSolids(world.amenities.flagGround), ...amenities.amenitySolids(world.amenities), ...utilities.utilitySolids(world.utilities)].map((p) => p.map(closed))
  // Hedges, bushes and street furniture are solid too.
  const { planStreet, lowPieces } = await import('../../apps/web/src/world/furniture.ts'), low = lowPieces(planStreet({ data: campus, world, forest }, json('data/campus/street-furniture.json')).pieces)
  for (let i = 0; i < forest.length; i += 6) if (bushes.has(forest[i + 5])) low.push(plantObstacle(forest[i] / 10, forest[i + 1] / 10, forest[i + 2] / 100, forest[i + 3] / 100, world.species[forest[i + 5]] === 'scrub'))
  const walk = makeWalkArea(campus.boundary.ring, solid, trunks), hedges = lowObstacles(low), reach = flood((x, z) => walk(x, z) && hedges.clear(x, z)), shut = []
  for (const p of places) if (!rim(p).some(([x, z]) => reach(x, z, 3) <= 3) && reach(...p.position, 12) > 12) shut.push(`${p.id} ${p.name}`)
  assert.deepEqual(shut, [])
})

test('every_named_place_has_paving_that_leads_back_to_the_main_gate', () => {
  const cells = new Uint8Array(1760 * 850 * 4)
  // Scanline fill at half a metre.
  for (const poly of paved) { const [[, b, , d]] = polygons(poly[0]); for (let z = Math.max(-399, Math.floor(b * 2) / 2); z <= Math.min(449, d); z += 0.5) {
    const cuts = poly.flatMap((ring) => ring.slice(1).flatMap((q, i) => { const p = ring[i]; return p[1] > z !== q[1] > z ? [p[0] + (z - p[1]) * (q[0] - p[0]) / (q[1] - p[1])] : [] })).sort((m, n) => m - n)
    for (let i = 0; i + 1 < cuts.length; i += 2) for (let k = Math.max(0, Math.ceil((cuts[i] + 860) * 2)); k <= Math.min(3519, (cuts[i + 1] + 860) * 2); k++) cells[(z + 400) * 2 * 3520 + k] = 1
  } }
  // A 1 m cell counts when any of its corners or middle is paved, so a joint never looks like a break.
  const open = (x, z) => { for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (cells[((z + 400) * 2 + dz) * 3520 + (x + 860) * 2 + dx]) return true; return false }
  const reach = flood((x, z) => open(Math.round(x), Math.round(z))), far = [], known = new Map((survey.offPaths ?? []).map((o) => [o.place, o]))
  // The ways inside the ladies' hostels are left out on purpose: docs/SAFETY.md.
  for (const p of places.filter((q) => !/Ladies/.test(q.name))) {
    const d = Math.min(...rim(p).map(([x, z]) => reach(x, z, 14)))
    if (d > 12 && !known.has(p.id)) far.push(`${p.id} ${p.name}: ${d === Infinity ? 'over 14' : d.toFixed(0)} m`)
  }
  for (const o of known.values()) assert.ok(o.evidence?.length > 30, `${o.place} has no evidence`)
  assert.deepEqual(far, [])
})

test('the_big_lot_is_even_pale_paving_without_blotches', () => {
  const body = text('apps/web/src/world/materials.ts').match(/export function yardMaterial[\s\S]*?\n}/)[0], code = body.replace(/\/\/.*$/gm, '')
  assert.doesNotMatch(code, /smoothstep\([^;]*(?:uAsphalt|\ba\.|\bb\.)/, 'a mask over the noise picture draws repeated dark patches')
  const tone = code.match(/base = vec3\(([^)]*)\)/)[1].split(',').map(Number)
  assert.ok(Math.min(...tone) >= 0.2 && tone[0] > tone[2], `${tone}: the pictures show pale, slightly warm paving`)
  const swing = [...code.matchAll(/\b[ab]\.[rgb] \* (\.\d+)/g)].reduce((s, m) => s + +m[1], 0)
  assert.ok(swing <= 0.1, `${swing} of the brightness is noise`)
})

test('an_earth_lane_has_no_street_lamps', async () => {
  const { planStreet } = await import('../../apps/web/src/world/furniture.ts')
  const packed = readFileSync(new URL('../../apps/web/public/world/phase-1/forest.bin', import.meta.url)), forest = new Int16Array(packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length))
  const { pieces } = planStreet({ data: campus, world, forest }, json('data/campus/street-furniture.json'))
  assert.deepEqual(pieces.filter((p) => p.kind === 'lamp' && world.amenities.unpaved.some((id) => p.id.startsWith(`lamp:${id}:`))).map((p) => p.id), [])
})
