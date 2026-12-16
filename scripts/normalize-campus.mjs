import assert from 'node:assert/strict'
import { buildPilotLandscape } from './pilot-landscape.mjs'
import { buildCampusModels } from './campus-models.mjs'
import polygonClipping from 'polygon-clipping'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { root } from './sculta.mjs'
import {
  assertSimpleRing, clipLine, clipPolygons, equal, metricCrs, originEN, originWgs84,
  pointInRing, relationPolygons, rounded, signedArea, toLocal, toWgs84,
} from './campus-geometry.mjs'

const source = join(root, 'data/campus')
const sourceBytes = await readFile(join(source, 'osm-snapshot.json'))
const snapshot = JSON.parse(sourceBytes)
const sources = JSON.parse(await readFile(join(source, 'sources.json'), 'utf8'))
const landscapeLayout = JSON.parse(await readFile(join(source, 'pilot-landscape.json'), 'utf8'))
assert.equal(snapshot.license, sources.osm.license)
assert.equal(snapshot.source, sources.osm.endpoint)
const idOf = ({ type, id }) => `${type}/${id}`
const elements = new Map(snapshot.elements.map((element) => [idOf(element), element]))
const lonLat = (node) => [node.lon, node.lat]
const wayCoordinates = (way) => way.nodes.map((id) => lonLat(elements.get(`node/${id}`)))
const wayGeometry = (way) => wayCoordinates(way).map(toLocal)

const campus = elements.get('way/128920944')
assert.equal(campus.tags.wikidata, 'Q7586280')
const boundaryRing = wayGeometry(campus).map(rounded)
assertSimpleRing(boundaryRing)
assert.ok(pointInRing(toLocal(originWgs84), boundaryRing), 'Origin lies inside the candidate boundary')
const boundary = [boundaryRing]
const geographicRing = wayCoordinates(campus)
if (signedArea(geographicRing) < 0) geographicRing.reverse()

function extents(points) {
  return [0, 1].map((axis) => [
    Math.min(...points.map((point) => point[axis])),
    Math.max(...points.map((point) => point[axis])),
  ])
}

function areaOf(polygon) {
  const [outer, ...holes] = polygon
  return Math.abs(signedArea(outer)) - holes.reduce((sum, hole) => sum + Math.abs(signedArea(hole)), 0)
}

function centroidOf([ring]) {
  let x = 0
  let z = 0
  for (let index = 1; index < ring.length; index++) {
    const [ax, az] = ring[index - 1]
    const [bx, bz] = ring[index]
    const cross = ax * bz - bx * az
    x += (ax + bx) * cross
    z += (az + bz) * cross
  }
  const denominator = signedArea(ring) * 6
  return [x / denominator, z / denominator]
}

function positiveNumber(value, pattern) {
  if (typeof value !== 'string' || !pattern.test(value)) return undefined
  const number = Number.parseFloat(value)
  return Number.isFinite(number) && number > 0 ? number : undefined
}

function heightFor(tags) {
  const tagged = positiveNumber(tags.height, /^\d+(?:\.\d+)?(?:\s*m)?$/i)
  if (tagged) return { metres: tagged, confidence: 'osm-height' }
  const levels = positiveNumber(tags['building:levels'], /^\d+(?:\.\d+)?$/)
  if (levels) return { metres: Number((levels * 3.2).toFixed(2)), confidence: 'estimated-from-levels', levels }
  return { metres: 5, confidence: 'unknown' }
}

const areaMemberWays = new Set()
for (const element of elements.values()) {
  if (element.type === 'relation' && element.tags?.type === 'multipolygon' && element.tags.building) {
    for (const member of element.members) {
      if (member.type === 'way') areaMemberWays.add(member.ref)
    }
  }
}

const buildings = []
const routes = []
const areas = []
const outside = []
const omitted = []
for (const [id, element] of elements) {
  const tags = element.tags ?? {}
  if (id === 'way/128920944' || element.type === 'node') continue
  if (element.type === 'way' && tags.highway) {
    const lines = clipLine(wayGeometry(element), boundary)
    if (lines.length) {
      const footway = ['footway', 'path', 'steps', 'pedestrian', 'cycleway'].includes(tags.highway)
      routes.push({
        id, lines, kind: footway ? 'path' : 'road', highway: tags.highway,
        widthM: footway ? 1.7 : tags.highway === 'primary' ? 8 : 4,
        widthConfidence: 'estimated', access: tags.access ?? 'unknown',
      })
    } else outside.push(id)
  }
  const category = tags.building ? 'building'
    : tags.natural === 'water' ? 'water'
    : tags.leisure === 'pitch' ? 'pitch'
    : tags.landuse === 'grass' || tags.natural === 'wood' ? 'green' : undefined
  if (!category || (category === 'building' && element.type === 'way' && areaMemberWays.has(element.id))) continue
  let polygons
  if (element.type === 'way') {
    const ring = wayGeometry(element)
    if (ring.length < 4 || !equal(ring[0], ring.at(-1))) {
      omitted.push({ id, reason: 'Mapped area has an open or underspecified ring' })
      continue
    }
    polygons = [[ring]]
  } else {
    polygons = relationPolygons(element.members, (member) => wayGeometry(elements.get(`way/${member.ref}`)))
  }
  const clipped = clipPolygons(polygons, boundary).filter((polygon) => areaOf(polygon) > 0.05)
  if (!clipped.length) {
    outside.push(id)
    continue
  }
  const footprint = { id, polygons: clipped, confidence: 'osm-mapped' }
  if (category === 'building') buildings.push({ ...footprint, height: heightFor(tags) })
  else areas.push({ ...footprint, category })
}

const landmarks = sources.anchors.map(({ id, name, reference }) => {
  const node = elements.get(id)
  const position = rounded(toLocal(lonLat(node)))
  assert.ok(pointInRing(position, boundaryRing), `${name} lies outside the campus candidate`)
  return { id, name, position, lonLat: lonLat(node), confidence: 'osm-mapped', reference: sources.references[reference] }
})

const pilotBuilding = buildings.find(({ id }) => id === sources.pilot.id)
assert.ok(pilotBuilding, 'Candidate pilot building must be inside the campus')
const pilotCenter = rounded(centroidOf(pilotBuilding.polygons[0]))
const halfSize = sources.pilot.sizeM / 2
const pilotRing = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, z]) =>
  rounded([pilotCenter[0] + x * halfSize, pilotCenter[1] + z * halfSize]))
const pilotAreaInside = clipPolygons([[pilotRing]], boundary).reduce((sum, polygon) => sum + areaOf(polygon), 0)
assert.ok(Math.abs(pilotAreaInside - sources.pilot.sizeM ** 2) < 0.5, 'Candidate pilot square exceeds the campus boundary')
const pilot = {
  id: sources.pilot.id, name: sources.pilot.name, sizeM: sources.pilot.sizeM,
  center: pilotCenter, ring: pilotRing, status: 'candidate',
  reference: sources.references[sources.pilot.reference],
  routes: routes.filter(({ lines }) => lines.some((line) => clipLine(line, [pilotRing]).length))
    .map(({ id, kind, access }) => ({ id, kind, access })),
}

const gridNorthOffsetM = [0, -100]
const trueNorth = toLocal([originWgs84[0], originWgs84[1] + 0.001])
const trueNorthClockwiseDeg = Math.atan2(trueNorth[0], -trueNorth[1]) * 180 / Math.PI

const anchorChecks = landmarks.flatMap((anchor, index) => landmarks.slice(index + 1).map((other) => ({
  from: anchor.id, to: other.id,
  gridDistanceM: Math.round(Math.hypot(anchor.position[0] - other.position[0], anchor.position[1] - other.position[1]) * 10) / 10,
})))
const metadata = {
  schemaVersion: 1,
  datasetId: 'ssn-campus-osm-phase-1',
  source: { ...sources.osm, capturedAt: snapshot.capturedAt, snapshotSha256: createHash('sha256').update(sourceBytes).digest('hex') },
  coordinates: { source: 'EPSG:4326', metric: metricCrs, units: 'm', originWgs84, originENH: [...originEN, 0],
    axes: { east: '+X', up: '+Y', gridNorth: '-Z' }, trueNorthClockwiseDeg },
  boundary: { status: 'candidate', sourceId: 'way/128920944', sourceVersion: campus.version,
    areaM2: Math.round(areaOf(boundary)), bounds: extents(boundaryRing), ring: boundaryRing },
  terrain: { status: 'flat-placeholder', elevationM: 0 },
  buildings, routes, areas, landmarks, pilot,
  inventory: { outside: [...new Set(outside)].sort(), omitted, anchorChecks,
    gridNorthWgs84: toWgs84(gridNorthOffsetM), pilotRingWgs84: pilotRing.map(toWgs84) },
}

const boundaryGeoJSON = {
  type: 'Feature',
  id: 'way/128920944',
  properties: { status: 'candidate', version: campus.version, attribution: sources.osm.attribution,
    license: sources.osm.license, capturedAt: snapshot.capturedAt, areaM2: metadata.boundary.areaM2 },
  geometry: { type: 'Polygon', coordinates: [geographicRing] },
}
const landscape = buildPilotLandscape({ data: metadata, layout: landscapeLayout })
const campusModels = await buildCampusModels(buildings, routes)
const roadGround = polygonClipping.difference(boundary, ...buildings.map(({ polygons }) => polygons))
const driveRoads = routes.filter(({ kind }) => kind === 'road').map(({ id, lines }) => ({
  id, lines: lines.flatMap((line) => roadGround.flatMap((polygon) => clipLine(line, polygon))),
})).filter(({ lines }) => lines.length)
assert.ok(driveRoads.some(({ id }) => id === 'way/384463571'), 'CDC drive spawn road is missing')

const outputs = [
  ...campusModels,
  [join(root, 'data/normalized/campus-boundary.geojson'), `${JSON.stringify(boundaryGeoJSON)}\n`],
  [join(root, 'apps/web/public/world/phase-1/campus.json'), `${JSON.stringify({ ...metadata, landscape, driveRoads })}\n`],
]
const check = process.argv[2] === '--check'
assert.ok(process.argv.length === 2 || (process.argv.length === 3 && check), 'Usage: node scripts/normalize-campus.mjs [--check]')
for (const [file, content] of outputs) {
  if (check) {
    if (typeof content === 'string') assert.equal(await readFile(file, 'utf8'), content, `Regenerate ${file}`)
    else assert.ok((await readFile(file)).equals(content), `Regenerate ${file}`)
    continue
  }
  await mkdir(dirname(file), { recursive: true })
  const temp = `${file}.${randomUUID()}.tmp`
  try {
    await writeFile(temp, content)
    await rename(temp, file)
  } finally {
    await rm(temp, { force: true })
  }
}
console.log(`${check ? 'Verified' : 'Normalized'} ${buildings.length} footprints, ${routes.length} roads and paths, ${areas.length} areas, ${landmarks.length} named map anchors and a ${pilot.sizeM} m candidate pilot.`)
console.log(`Candidate boundary: ${metadata.boundary.areaM2} m². ${metadata.inventory.outside.length} source features outside the boundary; ${omitted.length} omitted for geometry issues.`)
console.log(`Pilot landscape: ${landscape.routeIds.length} route centerlines, ${landscape.vegetation.length} reference-guided plantings.`)
console.log(`Campus exteriors: ${campusModels.length} supplied GLBs fitted to mapped footprints.`)
