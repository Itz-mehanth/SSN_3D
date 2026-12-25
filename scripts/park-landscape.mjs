import assert from 'node:assert/strict'
import polygonClipping from 'polygon-clipping'
import { rounded } from './campus-geometry.mjs'
import { bufferLines, contains, distanceToLine, merge, roundPolygons } from './pilot-landscape.mjs'

const boundsFor = ([ring]) => [
  Math.min(...ring.map(([x]) => x)), Math.max(...ring.map(([x]) => x)),
  Math.min(...ring.map(([, z]) => z)), Math.max(...ring.map(([, z]) => z)),
]

export function buildParkLandscape({ data, landscape, scenicSpots, layout, species }) {
  const area = data.areas.find(({ id }) => id === layout.areaId)
  const tower = scenicSpots.find(({ id }) => id === layout.landmarkId)
  assert.ok(area?.category === 'green' && tower && layout.replacedRouteIds.every((id) => data.routes.some((route) => route.id === id)))
  // A planted strip with rounded ends, wider at one end than the other.
  const medians = layout.medians.map(({ from, to, widthM }) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]), ux = (to[0] - from[0]) / length, uz = (to[1] - from[1]) / length
    const cap = ([x, z], radius, turn) => Array.from({ length: 13 }, (_, i) => {
      const a = turn + Math.PI * i / 12, along = Math.cos(a) * radius, across = Math.sin(a) * radius
      return [x + ux * along - uz * across, z + uz * along + ux * across]
    })
    const ring = [...cap(to, widthM[1] / 2, -Math.PI / 2), ...cap(from, widthM[0] / 2, Math.PI / 2)]
    return [[...ring, ring[0]]]
  })
  const round = ([x, z], radius, steps) => { const ring = Array.from({ length: steps }, (_, i) => [x + radius * Math.cos(i * 2 * Math.PI / steps), z + radius * Math.sin(i * 2 * Math.PI / steps)]); return [...ring, ring[0]] }
  const plaza = round(tower.position, layout.plazaRadiusM, 72)
  const pits = layout.clippedTrees.map((position) => [round(position, 1.15, 10)])
  const walks = merge(layout.walks.filter(({ paved }) => paved !== false).map(({ lines, widthM }) => bufferLines(lines, widthM / 2)))
  const roads = merge(data.routes.filter(({ kind }) => kind === 'road').map(({ lines, widthM }) => bufferLines(lines, widthM / 2 + 0.24)))
  const footprints = data.buildings.flatMap(({ polygons }) => polygons)
  const parkPaths = roundPolygons(polygonClipping.difference(merge([walks, [[[...layout.promenade, layout.promenade[0]]]]]), medians, pits, roads, [[plaza]], merge([footprints])))
  const parkLawn = polygonClipping.difference(area.polygons, parkPaths, roads, [[plaza]])
  const medianKerbs=polygonClipping.difference(merge(medians.map(p=>bufferLines([p[0]],.12))),roads,[[plaza]])
  const kerb=landscape.surfaces.find(s=>s.kind==='kerb')
  const paving = landscape.surfaces.find(({ kind }) => kind === 'paving')
  const lawn = landscape.surfaces.find(({ kind }) => kind === 'lawn')
  // The mapped paths these walks replace were already laid as paving with kerbs. Lift them, wherever they reach.
  const lifted = bufferLines(data.routes.filter(({ id }) => layout.replacedRouteIds.includes(id)).flatMap(({ lines }) => lines), 3)
  const within = polygonClipping.intersection(merge([lifted]), area.polygons)
  kerb.polygons = roundPolygons(merge([polygonClipping.difference(kerb.polygons, within), medianKerbs]))
  paving.polygons = roundPolygons(merge([polygonClipping.difference(paving.polygons, within), parkPaths]))
  lawn.polygons = roundPolygons(polygonClipping.difference(merge([lawn.polygons, parkLawn]), parkPaths, [[plaza]]))

  // Nothing planted earlier may stand on the new walks, and the promenade and its forecourt stay open to the sky.
  const onWalk = ([x, z], margin) => parkPaths.some((polygon) => contains([x, z], polygon) || polygon.some((ring) => distanceToLine([x, z], ring) < margin))
  const openGround = [[...layout.promenade, layout.promenade[0]]]
  for (const key of ['vegetation', 'campusVegetation']) landscape[key] = landscape[key].filter(({ position }) => !onWalk(position, 0.8) && !contains(position, openGround) && distanceToLine(position, openGround[0]) > 3)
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
  const spacing = 8.7
  for (let x = west + spacing / 2; x < east; x += spacing) {
    for (let z = top + spacing / 2; z < bottom; z += spacing) {
      const position = [x + (random() - 0.5) * spacing * 0.76, z + (random() - 0.5) * spacing * 0.76]
      if (!parkLawn.some((polygon) => contains(position, polygon)) || nearBlocked(position, 1.55) || distanceToLine(position, openGround[0]) < 3.2) continue
      if (!medians.every((polygon) => !contains(position, polygon))) continue
      if ([...otherPlants, ...vegetation].some((plant) => Math.hypot(position[0] - plant.position[0], position[1] - plant.position[1]) < 4.8)) continue
      let pick = random() * total
      const { label } = treeSpecies.find(({ count }) => (pick -= count) <= 0)
      const palm = label.endsWith(' palm')
      add(position, palm ? 'palm' : 'broadleaf', palm ? 4.2 + 2 * random() : 7.8 + 5.3 * random(),
        palm ? 7 + 4 * random() : 7 + 5 * random(), label)
    }
  }
  // Low clipped planting along each strip, and round clipped trees in pits on both sides of the walk.
  for (const { from, to, widthM } of layout.medians) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    for (let along = 0.6; along < length - 0.6; along += 1.15) {
      const t = along / length, half = (widthM[0] + (widthM[1] - widthM[0]) * t) / 2 - 0.55, rows = Math.max(1, Math.round(half * 2 / 1.5))
      for (let row = 0; row < rows; row++) {
        const across = rows === 1 ? 0 : -half + 2 * half * row / (rows - 1)
        add([from[0] + (to[0] - from[0]) * t - (to[1] - from[1]) / length * across, from[1] + (to[1] - from[1]) * t + (to[0] - from[0]) / length * across], 'shrub', 1.15 + 0.25 * random(), 0.5 + 0.15 * random(), 'Median hedge')
      }
    }
  }
  for (const position of layout.clippedTrees) add(position, 'broadleaf', 3.2 + 0.4 * random(), 3 + 0.4 * random(), 'Clipped tree')
  return {
    id: layout.id, areaId: area.id, zoneId: layout.zoneId, paths: parkPaths,
    name: 'Vama Sundari Park', position: rounded([(west + east) / 2, (top + bottom) / 2]),
    reference: 'https://www.ssn.edu.in/wp-content/uploads/2025/02/SSN-NAAC-SSR-2017.pdf#page=163',
    medians: roundPolygons(medians), walks: layout.walks, replacedRouteIds: layout.replacedRouteIds,
    vegetation, confidence: 'reference-guided-estimate',
  }
}
