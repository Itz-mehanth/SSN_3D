import assert from 'node:assert/strict'
import polygonClipping from 'polygon-clipping'
import { clipLine, clipPolygons, pointInRing, rounded } from './campus-geometry.mjs'

const contains = (point, [outer, ...holes]) =>
  pointInRing(point, outer) && !holes.some((hole) => pointInRing(point, hole))

function distanceToLine([x, z], line) {
  return Math.min(...line.slice(1).map(([bx, bz], index) => {
    const [ax, az] = line[index]
    const dx = bx - ax
    const dz = bz - az
    const lengthSquared = dx * dx + dz * dz
    const at = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSquared)) : 0
    return Math.hypot(x - ax - dx * at, z - az - dz * at)
  }))
}

function bufferLines(lines, radius) {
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

function merge(polygons) {
  const present = polygons.filter((part) => part.length)
  return present.length ? polygonClipping.union(...present) : []
}

const roundPolygons = (polygons) => polygons.map((polygon) => polygon.map((ring) => ring.map(rounded)))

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
    return points.map(([x, z, heightM, crownM, yaw], index) => {
      const position = [x, z]
      const tree = { id: `${id}-${index + 1}`, kind, area, position, heightM, crownM, yaw }
      const radius = crownM / 2
      assert.ok(green.polygons.some((polygon) => contains(position, polygon)), `${tree.id} outside its mapped green area`)
      for (const rings of buildingPolygons) {
        assert.ok(!contains(position, rings) && rings.every((ring) => distanceToLine(position, ring) > radius),
          `${tree.id} crown overlaps a building footprint`)
      }
      for (const route of corridors) {
        const clearance = route.widthM / 2 + (route.kind === 'road' ? 0.24 : 0) + radius
        assert.ok(route.lines.every((line) => distanceToLine(position, line) > clearance),
          `${tree.id} crown overlaps ${route.id}`)
      }
      return tree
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
