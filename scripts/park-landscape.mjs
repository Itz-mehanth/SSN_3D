import assert from 'node:assert/strict'
import polygonClipping from 'polygon-clipping'
import { clipPolygons, rounded } from './campus-geometry.mjs'
import { bufferLines, contains, distanceToLine, merge, roundPolygons } from './pilot-landscape.mjs'

const lerp = (a, b, t) => a.map((value, axis) => value + (b[axis] - value) * t)
const boundsFor = ([ring]) => [
  Math.min(...ring.map(([x]) => x)), Math.max(...ring.map(([x]) => x)),
  Math.min(...ring.map(([, z]) => z)), Math.max(...ring.map(([, z]) => z)),
]

export function buildParkLandscape({ data, landscape, scenicSpots, layout, survey, species }) {
  const area = data.areas.find(({ id }) => id === layout.areaId)
  const tower = scenicSpots.find(({ id }) => id === layout.landmarkId)
  const promenade = data.routes.find(({ id }) => id === layout.promenadeId)
  const ringPaths = layout.perimeterPathIds.map((id) => data.routes.find((route) => route.id === id))
  assert.ok(area?.category === 'green' && tower && promenade?.lines.length === 1 && ringPaths.every(Boolean))
  const [north, junction, south] = promenade.lines[0]
  assert.equal(promenade.lines[0].length, 3)
  void junction
  const { promenade: avenue } = survey, closed = (ring) => [...ring, ring[0]]
  const medians = avenue.medians.map((ring) => [closed(ring)])
  // Each row of palms stands in a planted strip of its own.
  const beds = avenue.rows.map((row) => bufferLines([row], 1.1)).flat()
  // The red ring of the plaza is the round walk itself, so no second path is drawn over or beside it.
  const plaza = Array.from({ length: 97 }, (_, i) => rounded([tower.position[0] + 39.6 * Math.cos(i % 96 * Math.PI / 48), tower.position[1] + 39.6 * Math.sin(i % 96 * Math.PI / 48)]))
  const mappedPaths = merge(ringPaths.map(({ lines, widthM }) => bufferLines(lines, widthM / 2)))
  const walks = data.routes.filter(({ park }) => park), crossing = walks.filter(({ id }) => id.startsWith('orbit/cross-'))
  const seenWalks = merge(walks.map(({ lines, widthM }) => bufferLines(lines, widthM / 2)))
  const [cx, cz] = avenue.court.center, court = Array.from({ length: 49 }, (_, i) => rounded([cx + avenue.court.radius * Math.cos(i % 48 * Math.PI / 24), cz + avenue.court.radius * Math.sin(i % 48 * Math.PI / 24)]))
  const eastWalk = polygonClipping.difference(polygonClipping.union([closed(avenue.paving)], [court]), ...medians.map((polygon) => [polygon]), beds)
  const roads = merge(data.routes.filter(({ kind }) => kind === 'road').map(({ lines, widthM }) => bufferLines(lines, widthM / 2 + 0.24)))
  const footprints = data.buildings.flatMap(({ polygons }) => polygons)
  // The crossing behind the tower runs right out to the roads, past the mapped edge of the lawn.
  const paved = merge([clipPolygons(merge([polygonClipping.difference(mappedPaths, ...medians.map((polygon) => [polygon]), beds), eastWalk]), area.polygons[0]), seenWalks])
  const parkPaths = roundPolygons(polygonClipping.difference(paved, roads, [[plaza]], merge([footprints])))
  const parkLawn = polygonClipping.difference(area.polygons, parkPaths, roads, [[plaza]])
  const medianKerbs=polygonClipping.difference(merge(medians.map(p=>bufferLines([p[0]],.12))),roads,[[plaza]])
  const kerb=landscape.surfaces.find(s=>s.kind==='kerb')
  kerb.polygons=roundPolygons(merge([kerb.polygons,medianKerbs]))
  const paving = landscape.surfaces.find(({ kind }) => kind === 'paving')
  const lawn = landscape.surfaces.find(({ kind }) => kind === 'lawn')
  paving.polygons = roundPolygons(polygonClipping.difference(merge([paving.polygons, parkPaths]), [[plaza]]))
  lawn.polygons = roundPolygons(polygonClipping.difference(merge([lawn.polygons, parkLawn]), parkPaths, [[plaza]]))

  // Canopies can overhang walks. Trunks and low planting remain clear of paving.
  const blocked = [parkPaths, roads, tower.outline, footprints].flat().map((polygon) => ({ polygon, bounds: boundsFor(polygon) }))
  const nearBlocked = (position, margin) => blocked.some(({ polygon, bounds: [west, east, north, south] }) => {
    const [x, z] = position
    if (x < west - margin || x > east + margin || z < north - margin || z > south + margin) return false
    return contains(position, polygon) || polygon.some((ring) => distanceToLine(position, ring) < margin)
  })
  let state = layout.seed
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const inventory = species.filter(({ zoneId }) => zoneId === layout.zoneId)
  const treeSpecies = inventory.filter(({ label }) => label !== 'Cycas' && label !== 'Bottlebrush')
  const total = treeSpecies.reduce((count, entry) => count + entry.count, 0)
  assert.ok(total > 0)
  const [west, east, top, bottom] = boundsFor(area.polygons[0])
  const vegetation = []
  const otherPlants = [...landscape.vegetation, ...landscape.campusVegetation]
  const add = (position, kind, crownM, heightM, label) => vegetation.push({
    id: `${layout.id}-${vegetation.length + 1}`, position: rounded(position), kind,
    heightM: +heightM.toFixed(2), crownM: +crownM.toFixed(2), yaw: Math.round(random() * 360),
    baseY: 0.19, species: label, zoneId: layout.zoneId, confidence: 'procedural-estimate',
  })
  const glade = [[...layout.glade, layout.glade[0]]]
  const spacing = 6.4
  for (let x = west + spacing / 2; x < east; x += spacing) {
    for (let z = top + spacing / 2; z < bottom; z += spacing) {
      const position = [x + (random() - 0.5) * spacing * 0.76, z + (random() - 0.5) * spacing * 0.76]
      if (!parkLawn.some((polygon) => contains(position, polygon)) || nearBlocked(position, 1.55)) continue
      if (!medians.every((polygon) => !contains(position, polygon))) continue
      const young = contains(position, glade)
      if ([...otherPlants, ...vegetation].some((plant) => Math.hypot(position[0] - plant.position[0], position[1] - plant.position[1]) < (young ? 7.5 : 4))) continue
      let pick = random() * total
      const { label } = treeSpecies.find(({ count }) => (pick -= count) <= 0)
      // Palms belong in the beds round the tower and along the avenue, not scattered through the wood.
      if (label.endsWith(' palm')) continue
      if (young) { add(position, 'broadleaf', 2.4 + 0.9 * random(), 3.4 + 1.2 * random(), 'Pungan'); continue }
      const palm = false
      add(position, palm ? 'palm' : 'broadleaf', palm ? 4.2 + 2 * random() : 7.8 + 5.3 * random(),
        palm ? 7 + 4 * random() : 7 + 5 * random(), label)
    }
  }
  // Cycads down the middle of every median, wherever it is wide enough to hold one.
  for (const [ring] of medians) {
    const xs = ring.map(([x]) => x), from = Math.min(...xs), to = Math.max(...xs)
    for (let x = from + 2; x < to - 1.5; x += 4.6) {
      const hits = ring.slice(1).flatMap((b, i) => { const a = ring[i]; return (a[0] > x) !== (b[0] > x) ? [a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])] : [] })
      if (hits.length === 2 && Math.abs(hits[0] - hits[1]) > 1.2) add([x, (hits[0] + hits[1]) / 2], 'shrub', 1.3 + 0.3 * random(), 0.85 + 0.4 * random(), 'Cycas')
    }
  }
  for (const [a, b] of avenue.rows) {
    const count = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5.4)
    for (let i = 0; i < count; i++) add(lerp(a, b, (i + 0.5) / count), 'palm', 3.6 + 0.6 * random(), 5.4 + 1.6 * random(), 'Washingtonia palm')
  }
  // One low clipped hedge runs along both outer edges of the promenade; the plants touch, so it reads as a hedge and not as a row of cubes.
  const edges = [[avenue.paving.slice(0, 6), -1], [avenue.paving.slice(8).reverse(), 1]]
  for (const [edge, side] of edges) for (let i = 1; i < edge.length; i++) {
    const [a, b] = [edge[i - 1], edge[i]], dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz)
    for (let along = 2; along < length; along += 1.05) for (const out of [2.1]) {
      const position = [a[0] + dx * along / length - dz * side * out / length, a[1] + dz * along / length + dx * side * out / length]
      if (parkLawn.some((polygon) => contains(position, polygon)) && !nearBlocked(position, 0.8)) add(position, 'shrub', 1.25, 0.95, 'Clipped shrub')
    }
  }
  return {
    id: layout.id, areaId: area.id, zoneId: layout.zoneId, paths: parkPaths,
    name: 'Vama Sundari Park', position: rounded([(west + east) / 2, (top + bottom) / 2]),
    reference: 'https://www.ssn.edu.in/wp-content/uploads/2025/02/SSN-NAAC-SSR-2017.pdf#page=163',
    medians: roundPolygons(medians), estimatedPaths: crossing.map(({ lines }) => lines[0]), beds: roundPolygons(beds),
    vegetation, confidence: 'reference-guided-estimate',
  }
}
