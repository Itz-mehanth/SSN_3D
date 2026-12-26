import assert from 'node:assert/strict'
import polygonClipping from 'polygon-clipping'
import { clipLine, clipPolygons, pointInRing, rounded } from './campus-geometry.mjs'

export const contains = (point, [outer, ...holes]) =>
  pointInRing(point, outer) && !holes.some((hole) => pointInRing(point, hole))

export function distanceToLine([x, z], line) {
  return Math.min(...line.slice(1).map(([bx, bz], index) => {
    const [ax, az] = line[index]
    const dx = bx - ax
    const dz = bz - az
    const lengthSquared = dx * dx + dz * dz
    const at = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSquared)) : 0
    return Math.hypot(x - ax - dx * at, z - az - dz * at)
  }))
}

export function bufferLines(lines, radius) {
  const parts = []
  for (const line of lines) {
    for (const [x, z] of line) {
      const disk = Array.from({ length: 12 }, (_, index) => {
        const angle = index * Math.PI / 6
        return rounded([x + radius * Math.cos(angle), z + radius * Math.sin(angle)])
      })
      parts.push([[...disk, disk[0]]])
    }
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1]
      const [bx, bz] = line[i]
      const length = Math.hypot(bx - ax, bz - az)
      if (length < 0.001) continue
      const dx = radius * (bz - az) / length
      const dz = radius * (ax - bx) / length
      const corners = [[ax + dx, az + dz], [bx + dx, bz + dz], [bx - dx, bz - dz], [ax - dx, az - dz]].map(rounded)
      parts.push([[...corners, corners[0]]])
    }
  }
  return parts.length ? polygonClipping.union(...parts) : []
}

export function merge(polygons) {
  const present = polygons.filter((part) => part.length)
  return present.length ? polygonClipping.union(...present) : []
}

export const roundPolygons = (polygons) => polygons.map((polygon) => polygon.map((ring) => ring.map(rounded)))

export function clearLandmarkPlanting(vegetation, scenicSpots) {
  const envelopes = scenicSpots.map(({ model }) => model.envelope)
  return vegetation.filter(({ position, crownM }) => !envelopes.some((ring) =>
    pointInRing(position, ring) || distanceToLine(position, ring) < crownM / 2))
}

function routeSlots(line, spacing) {
  const points = []
  let remaining = spacing / 2
  for (let index = 1; index < line.length; index++) {
    const [ax, az] = line[index - 1]
    const dx = line[index][0] - ax
    const dz = line[index][1] - az
    const length = Math.hypot(dx, dz)
    for (; remaining < length; remaining += spacing) {
      points.push({ center: [ax + dx * remaining / length, az + dz * remaining / length],
        normal: [-dz / length, dx / length] })
    }
    remaining -= length
  }
  return points
}

export function extendRoadsideLandscape({ data, landscape, scenicSpots, layout, species }) {
  let state = layout.seed
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const campusVegetation = []
  const existingPlants = [...landscape.vegetation]
  const obstaclePolygons = [
    ...data.buildings.flatMap(({ polygons, model }) => model ? [...polygons, [model.envelope]] : polygons),
    ...scenicSpots.flatMap(({ outline }) => outline),
    ...data.areas.filter(({ category }) => category !== 'green').flatMap(({ polygons }) => polygons),
  ]
  const routeLines = data.routes.flatMap(({ widthM, lines }) => lines.map((line) => ({ widthM, line })))
  const lawn = landscape.surfaces.find(({ kind }) => kind === 'lawn')
  const vergeAreas = []
  for (const { id, zoneId, routeIds, bounds, spacingM, setbackM, depthBands = id === 'main-road' ? 3 : 1, bandSpacingM = 8.5 } of layout.corridors) {
    const candidates = species.filter((entry) => entry.zoneId === zoneId && entry.label !== 'Bougainvillea')
    const inventoryCount = candidates.reduce((sum, entry) => sum + entry.count, 0)
    assert.ok(inventoryCount, `Missing tree species for inventory zone ${zoneId}`)
    const clipBounds = bounds && [[bounds[0][0], bounds[1][0]], [bounds[0][1], bounds[1][0]],
      [bounds[0][1], bounds[1][1]], [bounds[0][0], bounds[1][1]], [bounds[0][0], bounds[1][0]]]
    for (const routeId of routeIds) {
      const route = data.routes.find(({ id }) => id === routeId)
      assert.ok(route && (route.kind === 'road' || route.id === 'way/384463572'), `Missing roadside planting route ${routeId}`)
      const lines = clipBounds ? route.lines.flatMap((line) => clipLine(line, [clipBounds])) : route.lines
      vergeAreas.push(bufferLines(lines, route.widthM / 2 + 2.1))
      const slots = lines.flatMap((line) => routeSlots(line, spacingM))
      for (const [index, { center, normal }] of slots.entries()) {
        for (const side of Array.from({ length: depthBands }, (_, i) => [-(i + 1), i + 1]).flat()) {
          let pick = random() * inventoryCount
          const entry = candidates.find(({ count }) => (pick -= count) <= 0)
          const kind = entry.label.endsWith(' palm') ? 'palm' : 'broadleaf'
          const smallPalm = entry.label === 'Areca palm'
          const crownM = kind === 'palm' ? (smallPalm ? 2.8 : 4.3) + random() * 1.2 : 6 + random() * 4.1
          const heightM = kind === 'palm' ? (smallPalm ? 4.4 : 7.8) + random() * 3 : 6.8 + random() * 4.8
          const offset = setbackM + (Math.abs(side) - 1) * bandSpacingM + random() * 4.1
          const drift = (random() - 0.5) * spacingM * 0.46
          const position = rounded([center[0] + normal[0] * offset * Math.sign(side) - normal[1] * drift,
            center[1] + normal[1] * offset * Math.sign(side) + normal[0] * drift])
          const yaw = Math.round(random() * 360)
          const radius = crownM / 2
          if (!pointInRing(position, data.boundary.ring) || distanceToLine(position, data.boundary.ring) < radius) continue
          if (obstaclePolygons.some((polygon) => contains(position, polygon)
            || polygon.some((ring) => distanceToLine(position, ring) < radius + 0.7))) continue
          if (routeLines.some(({ widthM, line }) => distanceToLine(position, line) < widthM / 2 + radius + 0.5)) continue
          if (existingPlants.some((plant) => Math.hypot(position[0] - plant.position[0], position[1] - plant.position[1])
            < (plant.crownM / 2 + radius) * 0.88)) continue
          const plant = {
            id: `${id}-${routeId.slice(4)}-${index + 1}-${side < 0 ? 'left' : 'right'}-${Math.abs(side)}`,
            kind, position, heightM: +heightM.toFixed(2), crownM: +crownM.toFixed(2), yaw,
            routeId, zoneId, species: entry.label, confidence: id === 'main-road' ? 'satellite-pattern-estimate' : 'procedural-estimate',
          }
          campusVegetation.push(plant)
          existingPlants.push(plant)
        }
      }
    }
  }
  // Conservative supplementary canopy along mapped internal service corridors.
  // Route-based estimates only: no claim of surveyed stems or species identity.
  const supplementalRoutes = new Set([
    'way/384463569', 'way/384463570', 'way/384463572',
    'way/525641238', 'way/525641239', 'way/525641240',
    'way/765619655', 'way/765619656', 'way/826957670',
    'way/826987760', 'way/829195969', 'way/829195976', 'way/829195983',
  ])
  for (const route of data.routes.filter(r => r.kind === 'road' && supplementalRoutes.has(r.id))) {
    for (const [lineIndex, line] of route.lines.entries()) {
      for (const [index, { center, normal }] of routeSlots(line, 9).entries()) {
        for (const side of [-1, 1]) {
          const crownM = 5.5 + random() * 3
          const radius = crownM / 2
          const offset = route.widthM / 2 + radius + 1.5 + random() * 2
          const position = rounded([center[0] + normal[0] * offset * side, center[1] + normal[1] * offset * side])
          if (!pointInRing(position, data.boundary.ring) || distanceToLine(position, data.boundary.ring) < radius) continue
          if (obstaclePolygons.some(p => contains(position, p) || p.some(r => distanceToLine(position, r) < radius + 1))) continue
          if (routeLines.some(({widthM,line}) => distanceToLine(position,line) < widthM/2 + radius + 0.5)) continue
          if (existingPlants.some(p => Math.hypot(position[0]-p.position[0],position[1]-p.position[1]) < (p.crownM/2+radius)*0.9)) continue
          const plant = { id: `internal-verge-${route.id.slice(4)}-${lineIndex}-${index}-${side}`,
            kind: 'broadleaf', position, crownM: +crownM.toFixed(2), heightM: +(6+random()*4).toFixed(2),
            yaw: Math.round(random()*360), routeId: route.id, confidence: 'route-based-estimate' }
          campusVegetation.push(plant)
          existingPlants.push(plant)
        }
      }
    }
  }
  // Satellite reference shows wooded margins around the cricket and football fields.
  // These are perimeter-based canopy estimates, not individually surveyed trees.
  for (const area of data.areas.filter(a => ['way/765612824', 'way/765612827'].includes(a.id))) {
    for (const [polygonIndex, polygon] of area.polygons.entries()) {
      for (const [index, { center, normal }] of routeSlots(polygon[0], 7.5).entries()) {
        for (const side of [-1, 1]) {
          const position = rounded([center[0] + normal[0] * 6 * side, center[1] + normal[1] * 6 * side])
          const crownM = 7 + random() * 3
          const radius = crownM / 2
          if (!pointInRing(position, data.boundary.ring) || distanceToLine(position, data.boundary.ring) < radius) continue
          if (obstaclePolygons.some(p => contains(position, p) || p.some(r => distanceToLine(position, r) < radius + 0.7))) continue
          if (routeLines.some(({widthM,line}) => distanceToLine(position,line) < widthM/2 + radius + 0.5)) continue
          if (existingPlants.some(p => Math.hypot(position[0]-p.position[0],position[1]-p.position[1]) < (p.crownM/2+radius)*0.78)) continue
          const plant = { id: `sports-margin-${area.id.slice(4)}-${polygonIndex}-${index}-${side}`,
            kind: 'broadleaf', position, crownM: +crownM.toFixed(2), heightM: +(7+random()*4).toFixed(2),
            yaw: Math.round(random()*360), confidence: 'satellite-pattern-estimate' }
          campusVegetation.push(plant)
          existingPlants.push(plant)
        }
      }
    }
  }
  const mappedRoads = merge(data.routes.map(({ lines, widthM, kind }) =>
    bufferLines(lines, widthM / 2 + (kind === 'road' ? 0.24 : 0))))
  const verges = polygonClipping.difference(merge(vergeAreas), mappedRoads, merge([obstaclePolygons]))
  lawn.polygons = roundPolygons(merge([lawn.polygons, clipPolygons(verges, [data.boundary.ring])]))
  const greenPolygons = data.areas.filter(({ category }) => category === 'green').flatMap(({ polygons }) => polygons)
  for (const plant of campusVegetation) {
    plant.baseY = lawn.polygons.some((polygon) => contains(plant.position, polygon)) ? 0.19
      : greenPolygons.some((polygon) => contains(plant.position, polygon)) ? 0.16 : 0
  }
  return campusVegetation
}

export function buildPilotLandscape({ data, layout }) {
  assert.equal(data.pilot.id, layout.pilotId)
  const context = [layout.contextRing]
  const contextInside = clipPolygons([context], [data.boundary.ring])
  assert.ok(contextInside.length, 'Landscape context misses the campus candidate')
  const buildingPolygons = data.buildings.flatMap(({ polygons }) => clipPolygons(polygons, context))
  const mappedGreens = data.areas.filter(({ category }) => category === 'green')
    .map((area) => ({ ...area, polygons: clipPolygons(area.polygons, context) }))
    .filter(({ polygons }) => polygons.length)

  const corridors = data.routes.map((route) => ({
    ...route,
    lines: route.lines.flatMap((line) => clipLine(line, context)),
  })).filter(({ lines }) => lines.length)
  const roadBuffers = (curb) => merge(corridors.filter(({ kind }) => kind === 'road')
    .map(({ lines, widthM }) => bufferLines(lines, widthM / 2 + curb)))
  const road = roadBuffers(0)
  const shoulder = roadBuffers(0.24)
  const paths = merge(corridors.filter(({ kind }) => kind === 'path')
    .map(({ lines, widthM }) => bufferLines(lines, widthM / 2)))
  const exclusions = merge([buildingPolygons])
  const asphalt = polygonClipping.difference(road, exclusions)
  const paving = polygonClipping.difference(paths, shoulder, exclusions)
  const kerbs = polygonClipping.difference(shoulder, road, paths, exclusions)
  const verge = clipPolygons(polygonClipping.difference(roadBuffers(1.55), shoulder, paths, exclusions), context)
  const surfaces = [
    { kind: 'asphalt', polygons: clipPolygons(asphalt, context) },
    { kind: 'paving', polygons: clipPolygons(paving, context) },
    { kind: 'kerb', polygons: clipPolygons(kerbs, context) },
    { kind: 'lawn', polygons: roundPolygons(polygonClipping.difference(
      merge([...mappedGreens.map(({ polygons }) => polygons), verge]), shoulder, paths, exclusions,
    )) },
  ]

  const vegetation = layout.planting.flatMap(({ id, area, kind, points }) => {
    const green = mappedGreens.find(({ id }) => id === area)
    assert.ok(green, `Missing mapped planting area ${area}`)
    return points.flatMap(([x, z, heightM, crownM, yaw], index) => {
      const position = [x, z]
      const tree = { id: `${id}-${index + 1}`, kind, area, position, heightM, crownM, yaw }
      const radius = crownM / 2
      assert.ok(green.polygons.some((polygon) => contains(position, polygon)), `${tree.id} outside its mapped green area`)
      for (const rings of buildingPolygons) {
        assert.ok(!contains(position, rings) && rings.every((ring) => distanceToLine(position, ring) > radius),
          `${tree.id} crown overlaps a building footprint`)
      }
      // These plants were placed by estimate, so one in the way of a walk seen from orbit gives way to it.
      if (corridors.some((route) => route.id.startsWith('orbit/') && route.lines.some((line) => distanceToLine(position, line) < route.widthM / 2 + radius))) return []
      for (const route of corridors) {
        const clearance = route.widthM / 2 + (route.kind === 'road' ? 0.24 : 0) + radius
        assert.ok(route.lines.every((line) => distanceToLine(position, line) > clearance),
          `${tree.id} crown overlaps ${route.id}`)
      }
      return [tree]
    })
  })
  return {
    id: layout.id,
    pilotId: layout.pilotId,
    contextRing: layout.contextRing,
    references: layout.references,
    confidence: { routes: 'osm-mapped', surfaces: 'estimated', vegetation: 'photo-reference-estimated' },
    surfaces,
    vegetation,
    routeIds: corridors.map(({ id }) => id),
  }
}
