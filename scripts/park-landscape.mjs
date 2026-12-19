import assert from 'node:assert/strict'
import polygonClipping from 'polygon-clipping'
import { clipPolygons, rounded } from './campus-geometry.mjs'
import { bufferLines, contains, distanceToLine, merge, roundPolygons } from './pilot-landscape.mjs'

const lerp = (a, b, t) => a.map((value, axis) => value + (b[axis] - value) * t)
const boundsFor = ([ring]) => [
  Math.min(...ring.map(([x]) => x)), Math.max(...ring.map(([x]) => x)),
  Math.min(...ring.map(([, z]) => z)), Math.max(...ring.map(([, z]) => z)),
]

export function buildParkLandscape({ data, landscape, scenicSpots, layout, species }) {
  const area = data.areas.find(({ id }) => id === layout.areaId)
  const tower = scenicSpots.find(({ id }) => id === layout.landmarkId)
  const promenade = data.routes.find(({ id }) => id === layout.promenadeId)
  const ringPaths = layout.perimeterPathIds.map((id) => data.routes.find((route) => route.id === id))
  assert.ok(area?.category === 'green' && tower && promenade?.lines.length === 1 && ringPaths.every(Boolean))
  const [north, junction, south] = promenade.lines[0]
  assert.equal(promenade.lines[0].length, 3)
  const crossSection = (along, across) => lerp(lerp(north, junction, along), lerp(south, junction, along), across)
  const medians = layout.medians.map(([start, end]) => {
    const ring = []
    const cap = Math.min(.018,(end-start)/4)
    for(let i=0;i<=12;i++){const a=Math.PI/2+Math.PI*i/12;ring.push(crossSection(start+cap+cap*Math.cos(a),.5+.18*Math.sin(a)))}
    for(let i=0;i<=12;i++){const a=-Math.PI/2+Math.PI*i/12;ring.push(crossSection(end-cap+cap*Math.cos(a),.5+.18*Math.sin(a)))}
    return [[...ring, ring[0]]]
  })
  const plaza = tower.model.envelope
  const mappedPaths = merge(ringPaths.map(({ lines, widthM }) => bufferLines(lines, widthM / 2)))
  const westernWalks = bufferLines(layout.estimatedPaths, 1.15)
  const eastWalk = polygonClipping.difference([[[north, junction, south, north]]], ...medians.map((polygon) => [polygon]))
  const roads = merge(data.routes.filter(({ kind }) => kind === 'road').map(({ lines, widthM }) => bufferLines(lines, widthM / 2 + 0.24)))
  const footprints = data.buildings.flatMap(({ polygons }) => polygons)
  const paved = clipPolygons(merge([mappedPaths, westernWalks, eastWalk]), area.polygons[0])
  const parkPaths = roundPolygons(polygonClipping.difference(paved, roads, [[plaza]], merge([footprints])))
  const parkLawn = polygonClipping.difference(area.polygons, parkPaths, roads, [[plaza]])
  const medianKerbs=polygonClipping.difference(merge(medians.map(p=>bufferLines([p[0]],.12))),roads,[[plaza]])
  const kerb=landscape.surfaces.find(s=>s.kind==='kerb')
  kerb.polygons=roundPolygons(merge([kerb.polygons,medianKerbs]))
  const paving = landscape.surfaces.find(({ kind }) => kind === 'paving')
  const lawn = landscape.surfaces.find(({ kind }) => kind === 'lawn')
  paving.polygons = roundPolygons(merge([paving.polygons, parkPaths]))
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
  const spacing = 8.7
  for (let x = west + spacing / 2; x < east; x += spacing) {
    for (let z = top + spacing / 2; z < bottom; z += spacing) {
      const position = [x + (random() - 0.5) * spacing * 0.76, z + (random() - 0.5) * spacing * 0.76]
      if (!parkLawn.some((polygon) => contains(position, polygon)) || nearBlocked(position, 1.55)) continue
      if (!medians.every((polygon) => !contains(position, polygon))) continue
      if ([...otherPlants, ...vegetation].some((plant) => Math.hypot(position[0] - plant.position[0], position[1] - plant.position[1]) < 4.8)) continue
      let pick = random() * total
      const { label } = treeSpecies.find(({ count }) => (pick -= count) <= 0)
      const palm = label.endsWith(' palm')
      add(position, palm ? 'palm' : 'broadleaf', palm ? 4.2 + 2 * random() : 7.8 + 5.3 * random(),
        palm ? 7 + 4 * random() : 7 + 5 * random(), label)
    }
  }
  for (const [start, end] of layout.medians) {
    for (let along = start + 0.034; along < end - 0.023; along += 0.04) {
      const position = crossSection(along, 0.5)
      if (!nearBlocked(position, 0.35)) add(position, 'shrub', 1.3 + 0.3 * random(), 0.85 + 0.4 * random(), 'Cycas')
    }
  }
  return {
    id: layout.id, areaId: area.id, zoneId: layout.zoneId, paths: parkPaths,
    name: 'Vama Sundari Park', position: rounded([(west + east) / 2, (top + bottom) / 2]),
    reference: 'https://www.ssn.edu.in/wp-content/uploads/2025/02/SSN-NAAC-SSR-2017.pdf#page=163',
    medians: roundPolygons(medians), estimatedPaths: layout.estimatedPaths,
    vegetation, confidence: 'reference-guided-estimate',
  }
}
