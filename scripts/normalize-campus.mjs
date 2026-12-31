import assert from 'node:assert/strict'
import { bufferLines, buildPilotLandscape, clearLandmarkPlanting, contains, distanceToLine, extendRoadsideLandscape, merge, roundPolygons } from './pilot-landscape.mjs'
import { buildParkLandscape } from './park-landscape.mjs'
import { buildCampusModels, publishCampusMesh, validateCampusMesh } from './campus-models.mjs'
import { compileScenicModel } from './campus-fountain.mjs'
import { compileScultaBuilding, compileScultaLandmark, generateCentralLibrarySculta, generateMetroCafeSculta, generateOsmBuildingSculta, libraryLanding } from './campus-buildings.mjs'
import { Box3 } from 'three'
import polygonClipping from 'polygon-clipping'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { root } from './sculta.mjs'
import {
  assertSimpleRing, clipLine, drawnLines, roadHalf, clipPolygons, equal, metricCrs, originEN, originWgs84,
  pointInRing, relationPolygons, rounded, signedArea, toLocal, toWgs84,
} from './campus-geometry.mjs'
import { readAmenities } from './read-amenities.mjs'

const source = join(root, 'data/campus')
const sourceBytes = await readFile(join(source, 'osm-snapshot.json'))
const snapshot = JSON.parse(sourceBytes)
const sources = JSON.parse(await readFile(join(source, 'sources.json'), 'utf8'))
const landscapeLayout = JSON.parse(await readFile(join(source, 'pilot-landscape.json'), 'utf8'))
const roadsideLayout = JSON.parse(await readFile(join(source, 'roadside-planting.json'), 'utf8'))
const parkLayout = JSON.parse(await readFile(join(source, 'park-landscape.json'), 'utf8'))
const survey = JSON.parse(await readFile(join(source, 'orbit-survey.json'), 'utf8')), amenities = await readAmenities(), { channels: drains } = JSON.parse(await readFile(join(source, 'utilities.json'), 'utf8'))
const evidenceDirectory = join(source, 'geo-evidence')
const { slabRoads } = JSON.parse(await readFile(join(source, 'orbit-survey.json'), 'utf8'))
const [pointEvidence, vegetationEvidence, featureIndex, speciesInventory] = await Promise.all([
  readFile(join(evidenceDirectory, 'reference-points.geojson'), 'utf8').then(JSON.parse),
  readFile(join(evidenceDirectory, 'vegetation-zones.json'), 'utf8').then(JSON.parse),
  readFile(join(evidenceDirectory, 'osm-feature-index.csv'), 'utf8'),
  readFile(join(evidenceDirectory, 'species-selected-zones.csv'), 'utf8'),
])
// Only the first three columns are used. They contain plain names, OSM types and IDs.
const identities = new Map(featureIndex.trim().split(/\r?\n/).slice(1).map((line) => {
  const [, name, type, id] = /^([^,]+),(node|way|relation),(\d+),/.exec(line)
  return [name, `${type}/${id}`]
}))
const inventoryTotals = vegetationEvidence.reported_category_totals
for (const [category, amount] of Object.entries(inventoryTotals)) {
  assert.equal(vegetationEvidence.zones.reduce((total, zone) => total + zone[category], 0), amount)
}
for (const zone of vegetationEvidence.zones) {
  assert.equal(Object.keys(inventoryTotals).filter((key) => key !== 'reported_total')
    .reduce((total, key) => total + zone[key], 0), zone.reported_total)
}
const species = speciesInventory.trim().split(/\r?\n/).slice(1).map((row) => {
  const [zoneId, label, count] = row.split(',')
  assert.ok(Number.isInteger(Number(count)) && Number(count) > 0, `Invalid planting inventory row: ${row}`)
  return { zoneId: Number(zoneId), label, count: Number(count) }
})
for (const zoneId of new Set([...roadsideLayout.corridors.map((corridor) => corridor.zoneId), parkLayout.zoneId])) {
  const zone = vegetationEvidence.zones.find(({ zone_id }) => zone_id === zoneId)
  assert.equal(species.filter((entry) => entry.zoneId === zoneId).reduce((sum, entry) => sum + entry.count, 0),
    zone.reported_total, `Planting inventory totals for zone ${zoneId}`)
}
assert.equal(snapshot.license, sources.osm.license)
assert.equal(snapshot.source, sources.osm.endpoint)
const idOf = ({ type, id }) => `${type}/${id}`
const elements = new Map(snapshot.elements.map((element) => [idOf(element), element]))
const lonLat = (node) => [node.lon, node.lat]
const wayCoordinates = (way) => way.nodes.map((id) => lonLat(elements.get(`node/${id}`)))
const wayGeometry = (way) => wayCoordinates(way).map(toLocal)

const campus = elements.get('way/128920944')
assert.equal(campus.tags.wikidata, 'Q7586280')
/** The mapped outline, which places everything that was planted by rule; the campus itself ends where the college's own plan says. */
const mappedRing = wayGeometry(campus).map(rounded)
const official = JSON.parse(await readFile(join(root, 'data/campus/official-boundary.json'), 'utf8'))
const boundaryRing = [...official.ring, official.ring[0]].map(rounded)
assertSimpleRing(mappedRing)
assertSimpleRing(boundaryRing)
assert.ok(pointInRing(toLocal(originWgs84), boundaryRing), 'Origin lies inside the candidate boundary')
const boundary = [boundaryRing]
/** Roads are kept as far as the highway before the main gate, a few metres past the wall. */
const roadLand = polygonClipping.union(boundary, [[[796, 40], [829, 53], [862, 68], [869.37, 67.21], [834.57, 100.14], [828, 96], [800, 82], [796, 40]]])[0]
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
    const lines = clipLine(wayGeometry(element), roadLand)
    if (lines.length) {
      const pedestrianCorridor = id === 'way/384463572'
      const footway = pedestrianCorridor || ['footway', 'path', 'steps', 'pedestrian', 'cycleway'].includes(tags.highway)
      routes.push({
        id, lines, kind: footway ? 'path' : 'road', highway: tags.highway,
        // Main campus avenue: two-way carriageway, provisional width from campus feedback.
        widthM: id === 'way/1220469457' ? 16 : pedestrianCorridor ? 6 : footway ? 1.7 : ['way/384463571', 'way/1220469457', 'way/1220469458'].includes(id) ? 8 : tags.highway === 'primary' ? 8 : 4,
        widthConfidence: 'estimated', access: pedestrianCorridor ? 'foot' : (tags.access ?? 'unknown'),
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
  if (amenities.removed?.[id]) continue
  const footprint = { id, polygons: clipped, confidence: 'osm-mapped' }
  // A mapped outline that no longer matches the roof seen from orbit is drawn again from the picture.
  const redrawn = amenities.redrawn[id]
  // One ring, or a list of them for a building in several parts.
  if (redrawn) Object.assign(footprint, { polygons: (Array.isArray(redrawn[0][0]) ? redrawn : [redrawn]).map((ring) => [[...ring, ring[0]]]), confidence: 'orbit-estimate' })
  // A good outline in the wrong place is moved whole, courts and all.
  const shift = amenities.shifted?.[id]?.by
  if (shift) Object.assign(footprint, { polygons: footprint.polygons.map((rings) => rings.map((ring) => ring.map(([x, z]) => [Math.round((x + shift[0]) * 1000) / 1000, Math.round((z + shift[1]) * 1000) / 1000]))), confidence: 'orbit-estimate' })
  if (category === 'building') buildings.push({ ...footprint, height: heightFor(tags) })
  else areas.push({ ...footprint, category })
}

for (const [id, ring] of Object.entries(amenities.areas)) areas.push({ id, polygons: [[[...ring, ring[0]]]], confidence: 'orbit-estimate', category: 'pitch' })
for (const route of routes) if (amenities.rerouted[route.id]) Object.assign(route, { lines: [amenities.rerouted[route.id]], widthConfidence: 'orbit-estimate' })
// Lanes the map calls footpaths, as wide as the pictures show them.
for (const route of routes) if (amenities.widths?.[route.id]) Object.assign(route, { widthM: amenities.widths[route.id], widthConfidence: 'orbit-estimate' })

const landmarks = sources.anchors.map(({ id, name, reference }) => {
  const node = elements.get(id)
  const position = rounded(toLocal(lonLat(node)))
  assert.ok(pointInRing(position, boundaryRing), `${name} lies outside the campus candidate`)
  return { id, name, position, lonLat: lonLat(node), confidence: 'osm-mapped', reference: sources.references[reference] }
})

const geoEvidence = {
  referencePoints: pointEvidence.features.map(({ geometry, properties }) => {
    const { name, osm_type, osm_id, source: reference, coordinate_source: coordinateSource } = properties
    const id = `${osm_type}/${osm_id}`
    assert.equal(id, identities.get(name))
    assert.ok(elements.has(id), `No mapped feature for ${name}`)
    assert.equal(geometry.type, 'Point')
    const position = rounded(toLocal(geometry.coordinates))
    assert.ok(pointInRing(position, boundaryRing), `${name} representative point is outside the campus`)
    return { id, name, position, reference, coordinateSource, confidence: 'representative-point' }
  }),
  vegetation: {
    date: vegetationEvidence.as_of, zoneCount: vegetationEvidence.zones.length,
    inventoryCount: inventoryTotals.reported_total, reference: vegetationEvidence.source,
  },
}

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

// Walks seen from orbit that OpenStreetMap does not have yet. An end that stops short under the trees is carried on to the road it points at.
{
  const segments = routes.filter(({ kind }) => kind === 'road').flatMap(({ lines }) => lines.flatMap((line) => line.slice(1).map((b, i) => [line[i], b])))
  const meet = (point) => {
    let best = null
    for (const [a, b] of segments) {
      const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)))
      const on = rounded([a[0] + dx * t, a[1] + dz * t]), far = Math.hypot(on[0] - point[0], on[1] - point[1])
      if (far > 0.5 && far < 15 && (!best || far < best.far)) best = { on, far }
    }
    return best ? [best.on] : []
  }
  for (const { id, widthM, line, park, free } of survey.walks) routes.push({
    id, lines: [free ? line : [...meet(line[0]), ...line, ...meet(line.at(-1))]], kind: 'path', highway: 'footway', widthM, widthConfidence: 'orbit-estimate', access: 'foot', ...(park && { park }),
  })
  for (const { id, widthM, line } of survey.roads) routes.push({ id, lines: [line], kind: 'road', highway: 'service', widthM, widthConfidence: 'orbit-estimate', access: 'unknown' })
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
    officialSource: 'data/campus/official-boundary.json',
    areaM2: Math.round(areaOf(boundary)), bounds: extents(boundaryRing), ring: boundaryRing, mapped: mappedRing },
  terrain: { status: 'flat-placeholder', elevationM: 0 },
  buildings, routes, areas, landmarks, pilot, geoEvidence,
  inventory: { outside: [...new Set(outside)].sort(), omitted, anchorChecks,
    gridNorthWgs84: toWgs84(gridNorthOffsetM), pilotRingWgs84: pilotRing.map(toWgs84) },
}

const boundaryGeoJSON = {
  type: 'Feature',
  id: 'way/128920944',
  properties: { status: 'candidate', version: campus.version, attribution: sources.osm.attribution,
    license: sources.osm.license, capturedAt: snapshot.capturedAt, areaM2: Math.round(areaOf([mappedRing])) },
  geometry: { type: 'Polygon', coordinates: [geographicRing] },
}
const landscape = buildPilotLandscape({ data: metadata, layout: landscapeLayout })
const campusModels = await buildCampusModels(buildings, routes, identities)
// Reference-reconstructed Sculta buildings from verified OSM footprints & aerial solar references.
for (const spec of [
  { id: 'way/1435780741', slug: 'cse-block', label: 'Computer Science and Engineering', spine: true, solar: true },
  { id: 'way/1435780742', slug: 'it-block', label: 'Information Technology', spine: true, solar: true },
  { id: 'way/1435780743', slug: 'cse-annexure', label: 'CSE Annexure Block', spine: true, solar: true },
  { id: 'relation/19682650', slug: 'civil-eee-block', label: 'Civil and EEE Block', spine: false, solar: true },
  { id: 'relation/19682651', slug: 'academic-north-1', label: 'Angular Academic Block 1', spine: false, solar: true },
  { id: 'relation/19682652', slug: 'academic-north-2', label: 'Angular Academic Block 2', spine: false, solar: true },
  { id: 'way/765619680', slug: 'mini-auditorium', label: 'Mini Auditorium', spine: true, solar: false },
  { id: 'way/765619660', slug: 'gents-hostel-4', label: 'Gents Hostel 4', spine: false, solar: false },
  { id: 'way/765619662', slug: 'gents-hostel-2', label: 'Gents Hostel 2', spine: false, solar: false, roofMat: 'terracotta_roof', roofColor: '(0.64,0.3,0.23)' },
  { id: 'way/1435780745', slug: 'ug-mess', label: 'UG Mess', spine: false, solar: false },
  { id: 'way/1435780747', slug: 'international-hostel', label: 'International Hostel', spine: false, solar: false },
  { id: 'way/1435780749', slug: 'pg-mess', label: 'PG Mess', spine: false, solar: false },
  { id: 'relation/19682615', slug: 'gents-hostel-5', label: 'Gents Hostel 5', spine: false, solar: false },
  { id: 'relation/19682616', slug: 'gents-hostel-1', label: 'Gents Hostel 1', spine: false, solar: false },
  { id: 'relation/19682648', slug: 'gents-hostel-6', label: 'Gents Hostel 6', spine: false, solar: false },
]) {
  const building = buildings.find(({ id }) => id === spec.id)
  assert.ok(building, `Missing building ${spec.id}`)
  const { center, scultaSource } = generateOsmBuildingSculta(spec.slug.replace(/-/g, '_'), building.polygons, building.height.metres, spec)
  const { file, sha256, artifact } = await compileScultaBuilding(spec.slug, scultaSource)
  campusModels.push(artifact)
  building.model = {
    label: spec.label, file, sha256, center: rounded(center), yaw: 0, pivot: [0, 0, 0], scale: [1, 1, 1],
    envelope: building.polygons[0][0],
    collisions: building.polygons.flat(),
    omit: [], confidence: 'provisional-fit',
  }
}
const placements = JSON.parse(await readFile(join(source, 'landmark-placements.json'), 'utf8'))
const scenicSpots = []
const scenicAssets = []
for (const { id, name, anchor, outline, approachId, approachSetbackM, position, radiusM, reference } of placements) {
  const anchorIndex = buildings.findIndex(({ id }) => id === (outline ?? anchor))
  assert.ok(anchorIndex >= 0, `Missing map anchor for ${name}`)
  const feature = buildings[anchorIndex]
  if (outline) buildings.splice(anchorIndex, 1)
  let center = rounded(centroidOf(feature.polygons[0]))
  if (approachId) {
    const approach = routes.find(({ id, kind }) => id === approachId && kind === 'path')
    assert.ok(approach?.lines.length === 1 && approach.lines[0].length >= 2, `Missing approach for ${name}`)
    const [line] = approach.lines
    const distanceToAnchor = ([x, z]) => Math.hypot(x - center[0], z - center[1])
    const [previous, end] = distanceToAnchor(line.at(-1)) <= distanceToAnchor(line[0])
      ? line.slice(-2) : [line[1], line[0]]
    const length = Math.hypot(end[0] - previous[0], end[1] - previous[1])
    assert.ok(length > 0 && approachSetbackM > 0)
    center = position ?? rounded(end.map((coordinate, axis) => coordinate + (coordinate - previous[axis]) * approachSetbackM / length))
    const inGreenSpace = areas.filter(({ category }) => category === 'green').some(({ polygons }) =>
      polygons.some(([outer, ...holes]) => pointInRing(center, outer) && !holes.some((hole) => pointInRing(center, hole))))
    assert.ok(inGreenSpace, `Approach extension misses mapped green space for ${name}`)
  }
  const envelope = Array.from({ length: 24 }, (_, index) => {
    const angle = index * 2 * Math.PI / 24
    return rounded([center[0] + radiusM * Math.cos(angle), center[1] + radiusM * Math.sin(angle)])
  })
  envelope.push(envelope[0])
  assert.ok(envelope.every((point) => pointInRing(point, outline ? feature.polygons[0][0] : boundaryRing)), name)
  assert.ok(!scenicSpots.some((spot) => clipPolygons([[spot.model.envelope]], [envelope]).length), `${name} overlaps a landmark`)
  assert.ok(!buildings.some(({ polygons }) => clipPolygons(polygons, [envelope]).length), `${name} overlaps a building`)
  assert.ok(!routes.some(({ kind, lines }) => kind === 'road' && lines.some((line) => clipLine(line, [envelope]).length)),
    `${name} overlaps a road centreline`)

  const assetName = `ssn-${id}-sculta.glb`
  const bytes = await compileScenicModel(id)
  const scene = await validateCampusMesh(bytes, assetName)
  const bounds = new Box3().setFromObject(scene, true)
  assert.ok(bounds.min.x < -18 && bounds.max.x > 18 && bounds.max.y > (outline ? 15 : 3), name)
  const { file, sha256, artifact } = publishCampusMesh(bytes, assetName)
  scenicAssets.push(artifact)
  scenicSpots.push({
    id, name, position: center, reference, sourceId: feature.id, approachId,
    confidence: 'provisional-placement', outline: outline ? feature.polygons : [[envelope]],
    model: { label: name, file, sha256, center, yaw: 0, pivot: [0, 0, 0],
      scale: [1, 1, 1], envelope, omit: [], engine: 'Sculta 0.4.7' },
  })
  console.log(`Sculta ${name}: ${bytes.length} bytes, SHA-256 ${sha256}.`)
}
// The entrance spans the road: its visual envelope is not a solid obstacle.
{
  const gate = elements.get('node/5147015173')
  const outside = elements.get('node/3877526792')
  assert.equal(gate.tags.name, 'Main Gate')
  const center = rounded(toLocal(lonLat(gate)))
  const approach = toLocal(lonLat(outside))
  const yaw = Math.atan2(approach[0]-center[0], approach[1]-center[1])
  const transform = ([x,z]) => rounded([center[0]+x*Math.cos(yaw)+z*Math.sin(yaw),center[1]-x*Math.sin(yaw)+z*Math.cos(yaw)])
  const rect = (x1,z1,x2,z2) => [[x1,z1],[x2,z1],[x2,z2],[x1,z2],[x1,z1]].map(transform)
  const envelope = rect(-33,-31,33,31)
  // Approximate solid footprints from the original model source; canopy lanes stay open.
  const collisions = [rect(-7,-4,7,1),rect(-6.8,5.9,6.8,13.5),
    ...[-17,17].flatMap(x=>[rect(x-.65,1.4-.65,x+.65,1.4+.65),rect(x-.65,-3.8-.65,x+.65,-3.8+.65)])]
  const assetName = 'ssn-main-entrance.glb'
  const bytes = await readFile(join(root,'assets/supplied-campus',assetName))
  await validateCampusMesh(bytes,assetName)
  const {file,sha256,artifact} = publishCampusMesh(bytes,assetName)
  scenicAssets.push(artifact)
  // The gate stands on the road itself, so people start on the approach outside it.
  scenicSpots.push({id:'main-entrance',name:'Main Entrance',position:center,driveEntry:transform([0,33]),
    reference:'https://www.openstreetmap.org/node/5147015173',sourceId:'node/5147015173',
    confidence:'provisional-placement',outline:[[envelope]],
    model:{label:'Main Entrance',file,sha256,center,yaw,pivot:[0,0,0],scale:[1,1,1],envelope,collisions,
      omit:['architecture__ground','architecture__asphalt','landscape__ground'],engine:'supplied GLB'}})
}
// Central Library (modeled from May 2018 entrance photo and aerial roof reference).
{
  const center = [21, 100]
  const rect = (x1, z1, x2, z2) => [[x1, z1], [x2, z1], [x2, z2], [x1, z2], [x1, z1]].map(([x, z]) => rounded([center[0] + x, center[1] + z]))
  for (const placeholderId of ['way/765619688', 'way/765619689']) {
    const idx = buildings.findIndex(({ id }) => id === placeholderId)
    if (idx >= 0) buildings.splice(idx, 1)
  }
  const envelope = rect(-21.2, -21.2, 21.2, 21.2)
  const collisions = [
    rect(-21.0, -10.0, -1.0, 5.0),
    rect(-1.0, -13.0, 21.0, 21.0),
  ]
  const { file, sha256, artifact } = await compileScultaBuilding('central-library', generateCentralLibrarySculta())
  scenicAssets.push(artifact)
  scenicSpots.push({
    id: 'central-library', name: 'Central Library', position: center,
    reference: 'May 2018 entrance photo & aerial roof reference', sourceId: 'way/765619688',
    confidence: 'provisional-placement', outline: [[envelope]],
    model: {
      label: 'Central Library', file, sha256, center, yaw: 0, pivot: [0, 0, 0],
      scale: [1, 1, 1], envelope, collisions, omit: [], engine: 'Sculta 0.4.7',
    },
  })
}
// Metro Cafe / Brew Lounge (modeled from ground-level photo and satellite pin Q52W+92F).
{
  // The pale roof at the end of the straight walk, first seen in 2023. A map listing puts Rishabh under the blue roof north of it.
  const center = [-104, 134.5]
  const rect = (x1, z1, x2, z2) => [[x1, z1], [x2, z1], [x2, z2], [x1, z2], [x1, z1]].map(([x, z]) => rounded([center[0] + x, center[1] + z]))
  // Turned a quarter: its front looks east, at the road where the straight walk begins.
  const envelope = rect(-8, -3.7, 5.6, 4.8)
  const collisions = [rect(-7.9, -3.65, 0.45, 4.75)]
  const { file, sha256, artifact } = await compileScultaBuilding('metro-cafe', generateMetroCafeSculta())
  scenicAssets.push(artifact)
  scenicSpots.push({
    id: 'metro-cafe', name: 'Metro Cafe', position: center,
    reference: 'Q52W+92F ground-level photo & satellite pin', sourceId: 'way/384463572',
    confidence: 'provisional-placement', outline: [[envelope]],
    model: {
      label: 'Metro Cafe', file, sha256, center, yaw: Math.PI / 2, pivot: [0, 0, 0],
      scale: [1, 1, 1], envelope, collisions, omit: [], engine: 'Sculta 0.4.7',
    },
  })
}
// Shiva Gnana Valampuri Vinayakar Temple (near Main Gate, east-facing; provisional placement & estimated dimensions).
const templeCenter = [745, -12]
const templePath = [[753.9, 12.1], [755.0, 2.0], [754.9, -12.0], [753.6, -12.0]]
{
  const center = templeCenter
  const rect = (x1, z1, x2, z2) => [[x1, z1], [x2, z1], [x2, z2], [x1, z2], [x1, z1]].map(([x, z]) => rounded([center[0] + x, center[1] + z]))
  // Full 360-deg pradakshina circumambulation perimeter around the elevated terrace.
  const envelope = rect(-7.4, -5.3, 9.2, 5.3)
  assert.ok(envelope.every((point) => pointInRing(point, boundaryRing)), 'Vinayakar Temple outside boundary')
  assert.ok(!scenicSpots.some((spot) => clipPolygons([[spot.model.envelope]], [envelope]).length), 'Vinayakar Temple overlaps a landmark')
  assert.ok(!buildings.some(({ polygons }) => clipPolygons(polygons, [envelope]).length), 'Vinayakar Temple overlaps a building')
  assert.ok(!routes.some(({ kind, lines }) => kind === 'road' && lines.some((line) => clipLine(line, [envelope]).length)), 'Vinayakar Temple overlaps a road centreline')
  // Sanctum core + 4 freestanding mandapam pillars stay solid while the pradakshina loop, east steps, and mandapam stay walkable.
  const pillar = (px, pz) => rect(px - 0.30, pz - 0.30, px + 0.30, pz + 0.30)
  const collisions = [
    rect(-4.65, -2.45, 0.25, 2.45),
    pillar(5.80, -2.15), pillar(5.80, 2.15), pillar(1.10, -2.15), pillar(1.10, 2.15),
  ]
  const { bytes, file, sha256, artifact } = await compileScultaLandmark('vinayakar-temple')
  scenicAssets.push(artifact)
  scenicSpots.push({
    id: 'vinayakar-temple', name: 'Vinayakar Temple', position: center,
    reference: 'references/catalog/vinayakar-temple.md', sourceId: 'estimated/vinayakar-temple',
    confidence: 'provisional-placement', outline: [[envelope]],
    walkEntry: { position: rounded([center[0] + 8.3, center[1]]), yaw: -Math.PI / 2 },
    model: {
      label: 'Vinayakar Temple', file, sha256, center, yaw: 0, pivot: [0, 0, 0],
      scale: [1, 1, 1], envelope, collisions, omit: [], engine: 'Sculta 0.4.7',
    },
  })
  console.log(`Sculta Vinayakar Temple: ${bytes.length} bytes, SHA-256 ${sha256}.`)
}
landscape.vegetation = clearLandmarkPlanting(landscape.vegetation, scenicSpots)
landscape.campusVegetation = extendRoadsideLandscape({ data: metadata, landscape, scenicSpots, layout: roadsideLayout, species })
landscape.park = buildParkLandscape({ data: metadata, landscape, scenicSpots, layout: parkLayout, survey, species })
// Align the CDC frontage with the fountain's existing cardinal approach.
{
  const cdc=buildings.find(b=>b.id==='way/1435780748')?.model
  const fountain=scenicSpots.find(p=>p.id==='water-fountain')
  if(cdc&&fountain){
    const [fx,fz]=fountain.position
    const dx=cdc.center[0]-fx,dz=cdc.center[1]-fz
    const axis=Math.abs(dx)>Math.abs(dz)?0:1
    const side=1-axis
    const shift=fountain.position[side]-cdc.center[side]
    cdc.center[side]+=shift
    cdc.envelope=cdc.envelope.map(p=>p.map((v,i)=>v+(i===side?shift:0)))
    const direction=Math.sign(cdc.center[axis]-fountain.position[axis])
    const edge=direction>0?Math.min(...cdc.envelope.map(p=>p[axis])):Math.max(...cdc.envelope.map(p=>p[axis]))
    const start=fountain.position[axis]+direction*13
    const end=edge
    const point=(t,o)=>axis===0?[t,fz+o]:[fx+o,t]
    const rect=(a,b,l,r)=>{const ring=[point(a,l),point(b,l),point(b,r),point(a,r)];return [[...ring,ring[0]]]}
    if((end-start)*direction>1){
      const path=rect(start,end,-2.1,2.1)
      landscape.cdcPergola={start:point(start,0),end:point(end,0),widthM:4.2}
      fountain.walkEntry = {
        position: rounded(point(start + direction * 5, 0)),
        yaw: axis === 0 ? -direction * Math.PI / 2 : direction > 0 ? Math.PI : 0,
      }
      const paving=landscape.surfaces.find(s=>s.kind==='paving')
      const radius=Math.min(4.5,Math.abs(end-start)*.3)
      const arc=Array.from({length:33},(_,i)=>{const angle=Math.PI*i/32;return point(end-direction*radius*Math.sin(angle),radius*Math.cos(angle))})
      const landing=[[...arc,arc[0]]]
      landscape.cdcLandingRadius=radius
      paving.polygons=polygonClipping.union(paving.polygons,path,landing)
      const outsideLanding=p=>!pointInRing(p.position,landing[0])
      landscape.vegetation=landscape.vegetation.filter(outsideLanding)
      landscape.campusVegetation=landscape.campusVegetation.filter(outsideLanding)
      const grass=landscape.surfaces.find(s=>s.kind==='lawn')
      const left=direction*(axis===0?-1:1)
      grass.polygons=polygonClipping.difference(polygonClipping.union(grass.polygons,rect(start,end,Math.min(-1.2,left*13),Math.max(1.2,left*13))),paving.polygons,...buildings.map(b=>b.polygons))
      for(let t=2;t<Math.abs(end-start)-radius;t+=.7)for(const o of [-2.6,2.6]){
        landscape.vegetation.push({id:'cdc-approach-'+t+'-'+o,kind:'shrub',area:'cdc-approach',position:point(start+direction*t,o),heightM:.65,crownM:.8,yaw:0})
      }
    }
  }
}
// Forecourt traced approximately from the user-marked December 19 landscape view.
{
  const ring = [[80.19548,12.75243],[80.19570,12.75234],[80.19612,12.75220],[80.19612,12.751871],[80.1955378,12.751871],[80.19548,12.75198],[80.19548,12.75243]].map(p=>rounded(toLocal(p)))
  const protectedAreas = [...buildings.map(b=>b.polygons), ...scenicSpots.map(s=>s.outline)]
  const road = landscape.surfaces.find(s=>s.kind==='asphalt')
  const paving = landscape.surfaces.find(s=>s.kind==='paving')
  const grass = landscape.surfaces.find(s=>s.kind==='lawn')
  const forecourt = polygonClipping.difference(polygonClipping.intersection([[ring]], [boundaryRing]), ...protectedAreas, ...(road?.polygons?.length?[road.polygons]:[]))
  if(forecourt.length && paving && grass){
    paving.polygons=polygonClipping.union(paving.polygons,forecourt)
    grass.polygons=polygonClipping.difference(grass.polygons,forecourt)
    const inside=p=>forecourt.some(([outer,...holes])=>pointInRing(p.position,outer)&&!holes.some(h=>pointInRing(p.position,h)))
    landscape.vegetation=landscape.vegetation.filter(p=>!inside(p))
    if(Array.isArray(landscape.campusVegetation))landscape.campusVegetation=landscape.campusVegetation.filter(p=>!inside(p))
  }
}
// Upper-floor CDC photo: open lawn to the right of the entrance axis,
// with three prominent feather-leaf palms. Positions are reference estimates.
{
  const cdc=buildings.find(b=>b.id==='way/1435780748')?.model
  const fountain=scenicSpots.find(p=>p.id==='water-fountain')
  const grass=landscape.surfaces.find(s=>s.kind==='lawn')
  if(cdc&&fountain&&grass){
    const [fx,fz]=fountain.position
    const dx=cdc.center[0]-fx,dz=cdc.center[1]-fz
    const axis=Math.abs(dx)>Math.abs(dz)?0:1
    const direction=Math.sign(axis===0?dx:dz)
    const right=direction*(axis===0?1:-1)
    const edge=direction>0?Math.min(...cdc.envelope.map(p=>p[axis])):Math.max(...cdc.envelope.map(p=>p[axis]))
    const length=(edge-fountain.position[axis])*direction-13.6
    const point=(t,o)=>rounded(axis===0?[fx+direction*(13.6+t),fz+right*o]:[fx+right*o,fz+direction*(13.6+t)])
    const inGrass=p=>grass.polygons.some(([outer,...holes])=>pointInRing(p,outer)&&!holes.some(h=>pointInRing(p,h)))
    if(length>8){
      const ring=[point(1,3),point(length-1,3),point(length-1,18),point(1,18),point(1,3)]
      const inside=p=>pointInRing(p.position,ring)&&inGrass(p.position)
      landscape.vegetation=landscape.vegetation.filter(p=>!inside(p))
      landscape.campusVegetation=landscape.campusVegetation.filter(p=>!inside(p))
      for(const [i,t,o,h,w] of [[0,.22,8,7.5,5.4],[1,.52,12,8.5,6],[2,.8,7,9,6.2]]){
        const position=point(length*t,o)
        if(inGrass(position))landscape.vegetation.push({id:'cdc-photo-palm-'+i,kind:'palm',species:'Phoenix dactylifera',area:'cdc-photo-lawn',position,heightM:h,crownM:w,yaw:i*73})
      }
      for(let t=1;t<length-1;t+=.8){
        const position=point(t,2)
        if(inGrass(position)&&!landscape.vegetation.some(p=>Math.hypot(p.position[0]-position[0],p.position[1]-position[1])<.65))
          landscape.vegetation.push({id:'cdc-photo-hedge-'+t.toFixed(1),kind:'shrub',area:'cdc-photo-lawn',position,heightM:.65,crownM:1,yaw:0})
      }
    }
  }
}
// Opposite the forecourt: extend the fountain entrance to the southern road.
{
  const f=scenicSpots.find(p=>p.id==='water-fountain')
  const approach=routes.find(r=>r.id==='way/529921193')
  const paving=landscape.surfaces.find(s=>s.kind==='paving')
  const grass=landscape.surfaces.find(s=>s.kind==='lawn')
  if(f&&approach&&paving&&grass){
    const [x,z]=f.position
    const points=approach.lines.flat().sort((a,b)=>Math.hypot(a[0]-x,a[1]-z)-Math.hypot(b[0]-x,b[1]-z))
    const near=points[0]
    const axis=Math.abs(near[0]-x)>Math.abs(near[1]-z)?0:1
    const dir=-Math.sign(near[axis]-f.position[axis])
    const point=(t,o)=>rounded(axis===0?[x+dir*t,z+o]:[x+o,z+dir*t])
    const hits=[]
    for(const r of routes.filter(r=>r.kind==='road'||r.id==='way/384463572'))for(const l of r.lines)for(let i=1;i<l.length;i++){
      const a=l[i-1],b=l[i],side=1-axis,d=b[side]-a[side]
      if(Math.abs(d)<1e-6)continue
      const u=(f.position[side]-a[side])/d
      if(u<0||u>1)continue
      const t=(a[axis]+u*(b[axis]-a[axis])-f.position[axis])*dir
      if(t>16&&t<160)hits.push(t-r.widthM/2)
    }
    const end=Math.min(...hits)
    assert.ok(Number.isFinite(end)&&end>16,'Opposite fountain approach must intersect a mapped road')
    if(near&&dir&&Number.isFinite(end)&&end>16){
      const rect=(a,b,l,r)=>{const ring=[point(a,l),point(b,l),point(b,r),point(a,r)];return [[...ring,ring[0]]]}
      const path=rect(13,end,-1.5,1.5)
      paving.polygons=polygonClipping.union(paving.polygons,path)
      grass.polygons=polygonClipping.difference(grass.polygons,path)
      const kerb=landscape.surfaces.find(s=>s.kind==='kerb')
      if(kerb)kerb.polygons=polygonClipping.union(kerb.polygons,rect(14,end,-1.62,-1.5),rect(14,end,1.5,1.62))
      const clear=p=>{const t=(p.position[axis]-f.position[axis])*dir;return !(t>12&&t<end+1&&Math.abs(p.position[1-axis]-f.position[1-axis])<4)}
      landscape.vegetation=landscape.vegetation.filter(clear)
      landscape.campusVegetation=landscape.campusVegetation.filter(clear)
      for(let t=14.5;t<end-1;t+=.48)for(const o of [-1.92,1.92,-2.75,2.75])landscape.vegetation.push({id:'fountain-south-hedge-'+t.toFixed(2)+'-'+o,kind:'shrub',position:point(t,o),heightM:Math.abs(o)<2?.42:.92,crownM:Math.abs(o)<2?.65:1.05,yaw:0})
      landscape.fountainSouthPath={start:point(14,0),end:point(end,0),widthM:3}
      const inGrass=p=>grass.polygons.some(([outer,...holes])=>pointInRing(p,outer)&&!holes.some(h=>pointInRing(p,h)))
      for(const side of [-1,1])for(let i=0;i<3;i++){
        const t=16+(end-19)*(i+.5)/3
        const position=point(t,side*(6+(i%2)*3))
        if(!inGrass(position)||![[1,0],[-1,0],[0,1],[0,-1]].every(([a,b])=>inGrass([position[0]+a,position[1]+b])))continue
        const all=[...landscape.vegetation,...landscape.campusVegetation]
        if(all.some(p=>p.kind!=='palm'&&Math.hypot(p.position[0]-position[0],p.position[1]-position[1])<4))continue
        const keep=p=>p.kind!=='palm'||Math.hypot(p.position[0]-position[0],p.position[1]-position[1])>5
        landscape.vegetation=landscape.vegetation.filter(keep)
        landscape.campusVegetation=landscape.campusVegetation.filter(keep)
        landscape.vegetation.push({id:'fountain-date-palm-'+side+'-'+i,kind:'palm',species:'Phoenix dactylifera',position,heightM:8+i*.7,crownM:5.5+i*.35,yaw:i*79+side*20})
      }
    }
  }
}
// User-confirmed cross section: 0.61 m median, 1 m south verge, 1.5 m sidewalk.
const dividedRoad = { median: [], verge: [], sidewalk: [], trees: [] }
const mainIds = new Set(['way/384463571','way/1220469457'])
const junctions = routes.filter(r=>r.kind==='road'&&!mainIds.has(r.id)).flatMap(r=>r.lines.flatMap(l=>[l[0],l.at(-1)]))
for (const route of routes.filter(r=>mainIds.has(r.id))) for (const line of route.lines) {
  for(let i=1;i<line.length;i++){
    const [ax,az]=line[i-1], [bx,bz]=line[i], len=Math.hypot(bx-ax,bz-az)
    if(len<1)continue
    const ux=(bx-ax)/len,uz=(bz-az)/len
    const sign=ux>=0?1:-1, nx=-uz*sign,nz=ux*sign
    const point=(t,o)=>rounded([ax+ux*t+nx*o,az+uz*t+nz*o])
    const strip=(a,b,l,r)=>{const ring=[point(a,l),point(b,l),point(b,r),point(a,r)];return [[...ring,ring[0]]]}
    const edge=route.widthM/2
    dividedRoad.verge.push(strip(0,len,edge,edge+1))
    dividedRoad.sidewalk.push(strip(0,len,edge+1,edge+2.5))
    // The strips of two straight pieces gape at a bend; a wedge closes them.
    if(i+1<line.length){
      const [cx,cz]=line[i+1],on=Math.hypot(cx-bx,cz-bz),vx=(cx-bx)/on,vz=(cz-bz)/on,turned=vx>=0?1:-1
      const next=o=>rounded([bx-vz*turned*o,bz+vx*turned*o])
      if(on>=1&&turned===sign)dividedRoad.sidewalk.push([[point(len,edge+1),point(len,edge+2.5),next(edge+2.5),next(edge+1),point(len,edge+1)]])
    }
    // The south branch around Vama Sundari Park is an undivided carriageway.
    // Preserve the roadside verge and sidewalk, but omit its median and trees.
    if(route.id==='way/384463571')continue
    // Leave gaps near intersecting roads and route ends.
    const cuts=[[0,i===1?5:0],[len-(i===line.length-1?5:0),len]]
    for(const [x,z] of junctions){
      const t=(x-ax)*ux+(z-az)*uz, offset=Math.abs((x-ax)*nx+(z-az)*nz)
      if(offset<12&&t>-6&&t<len+6)cuts.push([Math.max(0,t-5),Math.min(len,t+5)])
    }
    cuts.sort((a,b)=>a[0]-b[0])
    let start=0
    for(const [a,b] of [...cuts,[len,len]]){
      if(a-start>1){
        dividedRoad.median.push(strip(start,a,-.65,.65))
        for(let t=start+4;t<a-2;t+=12)landscape.campusVegetation.push({id:'median-date-palm-'+i+'-'+t,kind:'palm',position:point(t,0),heightM:6.5,crownM:4.5,yaw:t*17,baseY:.59})
        for(let t=start+.4;t<a-.3;t+=.55)landscape.campusVegetation.push({id:'median-shrub-'+i+'-'+t,kind:'shrub',position:point(t,0),heightM:.38,crownM:.65,yaw:t*19,baseY:.59})
      }
      start=Math.max(start,b)
    }
  }
}
// Where the drain beside the avenue has a lid, the lid is the pavement.
const lids=drains.filter(c=>c.lid),lidded=lids.map(({line,half})=>bufferLines([line],half))
if(lids.length){
  const from=lids[0].line[1][0],east=[[[from,-80],[900,-80],[900,120],[from,120],[from,-80]]]
  const over=routes.filter(r=>r.kind==='road'&&!mainIds.has(r.id)).map(r=>bufferLines(r.lines,r.widthM/2+.6))
  dividedRoad.brick=polygonClipping.difference(polygonClipping.union(...dividedRoad.sidewalk),[east],...lidded)
  dividedRoad.sidewalk=polygonClipping.union(dividedRoad.brick,polygonClipping.difference(polygonClipping.union(...lidded),...over))
}
for(const key of ['median','verge','sidewalk']) dividedRoad[key]=dividedRoad[key].length?polygonClipping.union(...dividedRoad[key]):[]
// Aerial-photo-inspired mature canopy infill near existing roadside planting.
// Conservative estimates: preserve mapped areas, the CDC pilot and all corridors.
{
  const existing=[...landscape.campusVegetation,...landscape.vegetation,...landscape.park.vegetation]
  const seeds=landscape.campusVegetation.filter(p=>p.kind==='broadleaf')
  const obstacles=[...buildings.flatMap(b=>[...b.polygons,...(b.model?.envelope?[[b.model.envelope]]:[])]),...areas.flatMap(a=>a.polygons??[]),...scenicSpots.flatMap(p=>p.outline),...landscape.surfaces.filter(s=>s.kind!=='lawn').flatMap(s=>s.polygons),...dividedRoad.sidewalk,...dividedRoad.median]
  const segments=routes.flatMap(r=>r.lines.flatMap(l=>l.slice(1).map((b,i)=>[l[i],b,r.widthM/2+2])))
  const distance=(p,a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz,t=d?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/d)):0;return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dz)}
  const inside=(p,poly)=>pointInRing(p,poly[0])&&!poly.slice(1).some(h=>pointInRing(p,h))
  let state=19316
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
  const added=[]
  for(const seed of seeds){
    if(added.length>=650)break
    for(let j=0;j<3;j++){
      const angle=random()*Math.PI*2,offset=7+random()*13,crownM=7+random()*4
      const p=rounded([seed.position[0]+Math.cos(angle)*offset,seed.position[1]+Math.sin(angle)*offset])
      if(!inside(p,[mappedRing])||pointInRing(p,landscape.contextRing))continue
      if(obstacles.some(poly=>inside(p,poly)||poly.some(r=>r.slice(1).some((b,i)=>distance(p,r[i],b)<crownM*.45))))continue
      if(segments.some(([a,b,w])=>distance(p,a,b)<w+crownM*.45))continue
      if([...existing,...added].some(t=>Math.hypot(t.position[0]-p[0],t.position[1]-p[1])<Math.max(4,(t.crownM+crownM)*.32)))continue
      added.push({id:'aerial-canopy-'+added.length,kind:'broadleaf',position:p,heightM:8+random()*6,crownM,yaw:random()*360,confidence:'aerial-pattern-estimate'})
    }
  }
  // Fill interior academic green belts, not only existing roadside seed clusters.
  const protectedPolys=[...buildings.flatMap(b=>[...b.polygons,...(b.model?.envelope?[[b.model.envelope]]:[])]),...areas.filter(a=>a.category==='pitch'||a.category==='water').flatMap(a=>a.polygons??[]),...scenicSpots.flatMap(p=>p.outline),...landscape.surfaces.flatMap(s=>s.polygons),...landscape.park.paths,...dividedRoad.sidewalk,...dividedRoad.median]
  const cell=8,grid=new Map()
  const key=(x,z)=>x+','+z
  const insert=p=>{const k=key(Math.floor(p.position[0]/cell),Math.floor(p.position[1]/cell));if(!grid.has(k))grid.set(k,[]);grid.get(k).push(p)}
  for(const p of [...existing,...added])insert(p)
  const bounds=extents(mappedRing)
  const infill=[]
  for(let z=bounds[0][1];z<bounds[1][1]&&infill.length<2400;z+=7.5)for(let x=bounds[0][0];x<bounds[1][0]&&infill.length<2400;x+=7.5){
    const p=rounded([x+(random()-.5)*5,z+(random()-.5)*5])
    const crownM=9+random()*5
    if(!inside(p,[mappedRing])||pointInRing(p,landscape.contextRing))continue
    if(protectedPolys.some(poly=>inside(p,poly)||poly.some(r=>r.slice(1).some((b,i)=>distance(p,r[i],b)<2.5))))continue
    if(segments.some(([a,b,w])=>distance(p,a,b)<w+2.2))continue
    const gx=Math.floor(p[0]/cell),gz=Math.floor(p[1]/cell)
    const nearby=[]
    for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++)nearby.push(...(grid.get(key(gx+dx,gz+dz))??[]))
    if(!nearby.some(t=>t.kind==='broadleaf'&&Math.hypot(t.position[0]-p[0],t.position[1]-p[1])<23))continue
    if(nearby.some(t=>Math.hypot(t.position[0]-p[0],t.position[1]-p[1])<Math.max(4.5,(t.crownM+crownM)*.28)))continue
    const plant={id:'academic-canopy-'+infill.length,kind:'broadleaf',position:p,heightM:9+random()*7,crownM,yaw:random()*360,confidence:'aerial-pattern-estimate'}
    infill.push(plant);insert(plant)
  }
  landscape.campusVegetation.push(...added,...infill)
}
// Reference-confirmed CSE pedestrian corridor, full mapped centerline.
{
  const route=routes.find(r=>r.id==='way/384463572')
  if(route){
    const library = scenicSpots.find(({ id }) => id === 'central-library')
    assert.ok(library, 'Missing library placement for its corridor approach')
    const [libraryX,libraryZ] = library.position
    const turnoutX = libraryX + libraryLanding.x
    const libraryFront = libraryZ + libraryLanding.south
    const west = libraryX + libraryLanding.x - libraryLanding.width/2
    const east = west + libraryLanding.width
    const landing = [[west,libraryFront],[east,libraryFront],[east,libraryZ+libraryLanding.north],
      [west,libraryZ+libraryLanding.north],[west,libraryFront]].map(rounded)
    landscape.walkLandings = [{ id:'central-library-entry', height:0.17+libraryLanding.top, polygons:[[landing]] }]
    const corridor = bufferLines(route.lines, route.widthM/2)
    const crossings = route.lines.flatMap(line => line.slice(1).flatMap(([bx,bz], index) => {
      const [ax,az] = line[index]
      return (ax <= turnoutX && turnoutX <= bx || bx <= turnoutX && turnoutX <= ax) && bx !== ax
        ? [az + (bz-az)*(turnoutX-ax)/(bx-ax)] : []
    })).filter(z => z > libraryFront)
    assert.ok(crossings.length, 'Library entrance should connect to the mapped CSE corridor')
    const junctionZ = Math.min(...crossings)
    library.walkEntry = { position: rounded([turnoutX,junctionZ]), yaw: Math.PI }
    const halfWidth = libraryLanding.approachWidth/2
    const turnout = [[[turnoutX-halfWidth,libraryFront],[turnoutX+halfWidth,libraryFront],
      [turnoutX+halfWidth,junctionZ],[turnoutX-halfWidth,junctionZ],[turnoutX-halfWidth,libraryFront]].map(rounded)]
    // An end of the walk that lies on a road stops at the kerb. Where it lies on a slab walk of the same height it runs into it, but not out on the far side.
    const half = route.widthM/2+0.5, endRoads = []
    for (const line of route.lines) for (const [end,next] of [[line[0],line[1]],[line.at(-1),line.at(-2)]]) {
      const along = Math.hypot(next[0]-end[0],next[1]-end[1]), ux = (next[0]-end[0])/along, uz = (next[1]-end[1])/along
      const at = (t,side) => rounded([end[0]+ux*t-uz*side,end[1]+uz*t+ux*side]), block = (from,to) => [[[at(from,-half),at(to,-half),at(to,half),at(from,half),at(from,-half)]]]
      for (const { id, lines, widthM } of routes.filter(({kind,lines,widthM}) => kind === 'road' && lines.some(l => distanceToLine(end,l) < widthM/2))) {
        const slab = slabRoads.ids.includes(id)
        endRoads.push(slab ? block(-12,-slabRoads.widthM/2) : polygonClipping.intersection(bufferLines(lines,widthM/2+(widthM <= 4 ? 0.75 : 0)),block(-12,12)))
      }
    }
    const walk = roundPolygons(polygonClipping.difference(
      polygonClipping.intersection(merge([corridor,[turnout]]),boundary),
      ...buildings.map(({ polygons }) => polygons), ...endRoads,
    ))
    const pavingPolys=landscape.surfaces.find(s=>s.kind==='paving')?.polygons??[]
    const inAny=(pos,polys)=>polys.some(([outer,...holes])=>pointInRing(pos,outer)&&!holes.some(h=>pointInRing(pos,h)))
    const nearOtherRoute=(pos,pad)=>routes.some(r=>r.id!==route.id&&r.lines.some(l=>l.slice(1).some((v,j)=>{const u=l[j],x=v[0]-u[0],z=v[1]-u[1],f=Math.max(0,Math.min(1,((pos[0]-u[0])*x+(pos[1]-u[1])*z)/(x*x+z*z||1)));return Math.hypot(pos[0]-u[0]-f*x,pos[1]-u[1]-f*z)<r.widthM/2+pad})))
    for(const line of route.lines)for(let i=1;i<line.length;i++){
      const p=line[i-1],q=line[i],dx=q[0]-p[0],dz=q[1]-p[1],len=Math.hypot(dx,dz)
      if(len<.01)continue
      const point=(t,o)=>[p[0]+dx*t/len-dz*o/len,p[1]+dz*t/len+dx*o/len]
      // Open at both ends, where it meets the roads, and every 30 m, where the benches are.
      for(let t=11;t<len-11;t+=.65)for(const side of [-1,1]){
        if((t+(side>0?15:0))%30<2.6)continue
        const pos=point(t,side*(route.widthM/2+.65))
        if(!pointInRing(pos,boundaryRing)||buildings.some(b=>inAny(pos,b.polygons))||scenicSpots.some(s=>inAny(pos,s.outline)))continue
        if(inAny(pos,pavingPolys)||nearOtherRoute(pos,1.5))continue
        if(landscape.campusVegetation.some(v=>Math.hypot(v.position[0]-pos[0],v.position[1]-pos[1])<.55))continue
        landscape.campusVegetation.push({id:'cse-walk-hedge-'+i+'-'+t.toFixed(2)+'-'+side,kind:'shrub',area:'cse-walk',position:rounded(pos),heightM:.46,crownM:.82,yaw:0})
      }
      for(let t=8;t<len-8;t+=6.8)for(const side of [-1,1]){
        const offset=5.6+((Math.floor(t)+side)&1)*.7
        const pos=point(t,side*offset)
        if(!pointInRing(pos,boundaryRing)||buildings.some(b=>inAny(pos,b.polygons))||scenicSpots.some(s=>inAny(pos,s.outline)))continue
        if(inAny(pos,pavingPolys)||nearOtherRoute(pos,2.8))continue
        if(landscape.campusVegetation.some(v=>v.kind!=='shrub'&&Math.hypot(v.position[0]-pos[0],v.position[1]-pos[1])<4.6))continue
        if(landscape.vegetation.some(v=>v.kind!=='shrub'&&Math.hypot(v.position[0]-pos[0],v.position[1]-pos[1])<4.6))continue
        landscape.campusVegetation.push({id:'cse-walk-tree-'+i+'-'+t.toFixed(1)+'-'+side,kind:'broadleaf',area:'cse-walk',position:rounded(pos),heightM:9.5+(Math.floor(t*3+side)%4),crownM:7.2+(Math.floor(t+side)%3)*.9,yaw:(Math.round(t*37+side*90)%360+360)%360,confidence:'aerial-pattern-estimate'})
      }
    }
    // Older paving under the ends of the walk stops in the same places.
    for(const surface of landscape.surfaces) surface.polygons=polygonClipping.difference(surface.polygons,walk,...(surface.kind==='paving'?endRoads:[]))
    landscape.surfaces.push({kind:'grooved',polygons:walk})
    const roadCrossings = merge(routes.filter(({kind}) => kind === 'road')
      .map(({lines,widthM}) => bufferLines(lines,widthM/2)))
    landscape.pedestrianOnly = roundPolygons(polygonClipping.difference(walk,roadCrossings))
    for (const key of ['vegetation','campusVegetation']) {
      landscape[key] = landscape[key].filter(plant => !walk.some(polygon =>
        contains(plant.position,polygon) || polygon.some(ring => distanceToLine(plant.position,ring) <
          (plant.kind === 'shrub' ? plant.crownM/2 : 0.4))))
    }
    const neighbors = [...landscape.vegetation,...landscape.campusVegetation]
    for (const side of [-1,1]) {
      for (let i=0, z=libraryFront+1.2; z<junctionZ-3.1; i++, z=libraryFront+1.2+i*0.72) {
        const position = rounded([turnoutX+side*(halfWidth+0.55),z])
        if (neighbors.some(plant => Math.hypot(plant.position[0]-position[0],plant.position[1]-position[1]) < 0.7)) continue
        landscape.vegetation.push({ id:`library-approach-hedge-${side}-${i}`, kind:'shrub', area:'central-library',
          position, heightM:0.43, crownM:0.86, yaw:side*12, confidence:'ground-reference-estimate' })
      }
    }
    const [p0,p1]=route.lines[0]
    const dx=p1[0]-p0[0],dz=p1[1]-p0[1],len=Math.hypot(dx,dz)||1
    const pt=(t,o)=>rounded([p0[0]+dx*t/len-dz*o/len,p0[1]+dz*t/len+dx*o/len])
    const yaw=-Math.atan2(dz,dx)
    landscape.corridorProps={
      signs:[
        {id:'sign-library',label:'LIBRARY',position:rounded([turnoutX+2.45,junctionZ-2.85]),yaw},
        {id:'sign-seminar-hall',label:'CENTRAL SEMINAR HALL',position:pt(122,3.25),yaw:yaw+Math.PI},
      ],
      benches:[
        {id:'bench-corridor-1',position:pt(116,3.45),yaw:yaw+Math.PI},
        {id:'bench-corridor-2',position:pt(132,3.45),yaw:yaw+Math.PI},
      ],
    }
  }
}
// Paving seen from orbit in front of a building.
for (const { ring } of survey.forecourts) {
  const paving = landscape.surfaces.find(({ kind }) => kind === 'paving')
  paving.polygons = roundPolygons(polygonClipping.union(paving.polygons, polygonClipping.difference([[...ring, ring[0]]], ...buildings.map(({ polygons }) => polygons))))
}
// Lawn that runs right up to a wall, where the mapped paving stops short of it.
{
  const strips = survey.lawnEdges.map(({ ring }) => [[...ring, ring[0]]]), paving = landscape.surfaces.find(({ kind }) => kind === 'paving'), grass = landscape.surfaces.find(({ kind }) => kind === 'lawn')
  paving.polygons = roundPolygons(polygonClipping.difference(paving.polygons, ...strips)); grass.polygons = roundPolygons(polygonClipping.union(grass.polygons, ...strips))
}
// The planted island in the forecourt: lawn, with a dark line of trees along the road.
{
  const islands = survey.islands.map((ring) => [[...ring, ring[0]]]), paving = landscape.surfaces.find(({ kind }) => kind === 'paving'), grass = landscape.surfaces.find(({ kind }) => kind === 'lawn')
  paving.polygons = roundPolygons(polygonClipping.difference(paving.polygons, ...islands)); grass.polygons = roundPolygons(polygonClipping.union(grass.polygons, ...islands))
  landscape.islands = islands
  for (const [i, x] of [-52, -45, -38, -31].entries()) landscape.campusVegetation.push({ id: `forecourt-island-${i}`, area: 'forecourt-island', kind: 'broadleaf', species: 'Pungan', position: [x, -10.5 + i % 2 * 1.4], heightM: 6 + i % 2, crownM: 6.4, yaw: i * 80, confidence: 'orbit-estimate' })
}
// Vinayakar Temple walkable terrace, 3 east steps, 360-deg pradakshina loop, and narrow road-to-temple footpath.
{
  const [tx, tz] = templeCenter
  // Each polygon entry in walkLandings is Polygon[] = [ [ [ [x, z], ... ] ] ] (4-level nesting).
  const poly = (x1, z1, x2, z2) => [[[[x1, z1], [x2, z1], [x2, z2], [x1, z2], [x1, z1]].map(([dx, dz]) => rounded([tx + dx, tz + dz]))]]
  const pathPoly = roundPolygons(bufferLines([templePath], 0.7))
  const pradakshina = poly(-7.4, -5.3, 9.2, 5.3)
  landscape.walkLandings = [
    ...(landscape.walkLandings ?? []),
    { id: 'vinayakar-temple-pradakshina', height: 0.225, polygons: [...pradakshina, ...pathPoly] },
    { id: 'vinayakar-temple-step-1', height: 0.36, polygons: poly(7.53, -1.9, 7.95, 1.9) },
    { id: 'vinayakar-temple-step-2', height: 0.48, polygons: poly(7.13, -1.9, 7.55, 1.9) },
    { id: 'vinayakar-temple-terrace', height: 0.62, polygons: poly(-5.4, -3.3, 7.15, 3.3) },
  ]
  for (const landing of landscape.walkLandings) {
    assert.ok(landing.polygons.every((p) => Array.isArray(p[0]?.[0]) && typeof p[0][0][0] === 'number'),
      `${landing.id} polygons must be Polygon[]`)
  }
  const roadCrossings = merge(routes.filter(({ kind }) => kind === 'road').map(({ lines, widthM }) => bufferLines(lines, widthM / 2)))
  const templePedestrian = roundPolygons(polygonClipping.difference(merge([pradakshina, pathPoly]), roadCrossings))
  landscape.pedestrianOnly = roundPolygons(merge([landscape.pedestrianOnly ?? [], templePedestrian]))
  // Clear or relocate any roadside/aerial canopy plants that overlap the pradakshina path or approach footpath.
  const clearPath = (pos, pad) => templePath.slice(1).some((b, i) => {
    const a = templePath[i], dx = b[0] - a[0], dz = b[1] - a[1], d = dx * dx + dz * dz
    const f = d ? Math.max(0, Math.min(1, ((pos[0] - a[0]) * dx + (pos[1] - a[1]) * dz) / d)) : 0
    return Math.hypot(pos[0] - a[0] - f * dx, pos[1] - a[1] - f * dz) < pad
  })
  const clearPrad = ([px, pz], pad) => px > tx - 7.4 - pad && px < tx + 9.2 + pad && pz > tz - 5.3 - pad && pz < tz + 5.3 + pad
  const nextCampus = []
  for (const plant of landscape.campusVegetation) {
    if (plant.id.startsWith('median-')) { nextCampus.push(plant); continue }
    const pad = plant.kind === 'shrub' ? plant.crownM / 2 + 0.6 : plant.crownM * 0.48 + 1.8
    if (!clearPrad(plant.position, pad) && !clearPath(plant.position, pad)) { nextCampus.push(plant); continue }
    // Move displaced shade trees aside from the pathway so the approach stays clear while preserving nearby shade.
    const sideShift = plant.position[0] >= tx + 3 ? [plant.position[0] + 7.5, plant.position[1]] : [plant.position[0] - 7.5, plant.position[1]]
    const moved = rounded(sideShift)
    if (!clearPrad(moved, pad) && !clearPath(moved, pad) && pointInRing(moved, boundaryRing)
      && !buildings.some(b => b.polygons.some(poly => contains(moved, poly)))
      && !routes.some(r => r.lines.some(l => distanceToLine(moved, l) < r.widthM / 2 + pad))) {
      nextCampus.push({ ...plant, position: moved })
    }
  }
  landscape.campusVegetation = nextCampus
}
// No pavement, brick or kerb lies on a carriageway: each stops at the edge of the road as it is drawn.
{
  const paved = routes.filter(({ id, kind }) => kind === 'road' && !amenities.unpaved?.includes(id)), half = (route) => roadHalf(route, slabRoads)
  const carriageway = merge(paved.map((route) => bufferLines(drawnLines(route, paved, half), half(route) + 0.09)))
  const size = ([outer, ...holes]) => Math.abs(signedArea(outer)) - holes.reduce((sum, hole) => sum + Math.abs(signedArea(hole)), 0)
  const cut = (polygons) => roundPolygons(polygonClipping.difference(polygons, carriageway).filter((polygon) => size(polygon) > 0.4))
  for (const key of ['brick', 'sidewalk']) if (dividedRoad[key]?.length) dividedRoad[key] = cut(dividedRoad[key])
  landscape.park.paths = cut(landscape.park.paths)
  for (const surface of landscape.surfaces) if (surface.kind === 'paving' || surface.kind === 'kerb') surface.polygons = cut(surface.polygons)
}
const lawn = landscape.surfaces.find(({ kind }) => kind === 'lawn')
const hardSurfaces = merge([
  ...landscape.surfaces.filter(({kind}) => kind !== 'lawn').map(({polygons}) => polygons),
  ...scenicSpots.map(({outline}) => outline), landscape.park.paths, landscape.park.medians,
  dividedRoad.sidewalk, dividedRoad.median, ...areas.filter(({category}) => category !== 'green').map(({polygons}) => polygons),
])
lawn.polygons = roundPolygons(polygonClipping.difference(lawn.polygons,hardSurfaces))
landscape.grassPolygons = lawn.polygons
// R006 and R054 show palms and low planting at the glazed entrance. Limit
// the estimated cluster to soft ground on either side of the open landing.
if (landscape.cdcPergola) {
  const {start,end} = landscape.cdcPergola
  const length = Math.hypot(end[0]-start[0],end[1]-start[1])
  const ux = (end[0]-start[0])/length, uz = (end[1]-start[1])/length
  const occupants = [...landscape.vegetation,...landscape.campusVegetation]
  const exclusion = [...hardSurfaces,...buildings.flatMap(({ polygons }) => polygons)]
  for (const side of [-1,1]) {
    const beds = [
      {kind:'palm', setback:2.5, offset:6.1, heightM:3.6, crownM:3.15},
      {kind:'palm', setback:5.3, offset:5.0, heightM:2.8, crownM:2.6},
      {kind:'shrub', setback:3.7, offset:4.4, heightM:1.12, crownM:1.22},
      {kind:'shrub', setback:4.6, offset:3.9, heightM:0.79, crownM:1.06},
      {kind:'shrub', setback:2.5, offset:7.25, heightM:0.84, crownM:1.12},
    ]
    beds.forEach(({ kind, setback, offset, heightM, crownM }, index) => {
      const position = rounded([end[0]-ux*setback-uz*offset*side,end[1]-uz*setback+ux*offset*side])
      if (!pointInRing(position,boundaryRing) || exclusion.some(polygon => contains(position,polygon))) return
      if (occupants.some(plant => Math.hypot(plant.position[0]-position[0],plant.position[1]-position[1]) < 0.75)) return
      const plant = { id:`cdc-entry-${side}-${index}`, area:'cdc-entry', kind, position, heightM, crownM,
        yaw:37*index*side, confidence:'ground-reference-estimate' }
      occupants.push(plant)
      landscape.vegetation.push(plant)
    })
  }
}
const roadGround = polygonClipping.difference([roadLand], ...buildings.map(({ polygons }) => polygons))
const driveRoads = routes.filter(({ kind }) => kind === 'road').map(({ id, lines, widthM }) => ({
  id, widthM, ...(slabRoads.ids.includes(id) && { slab: true }), lines: lines.flatMap((line) => roadGround.flatMap((polygon) => clipLine(line, polygon))),
})).filter(({ lines }) => lines.length)
assert.ok(driveRoads.some(({ id }) => id === 'way/384463571'), 'CDC drive spawn road is missing')

// Places to pick: a landmark, a scenic spot, a mapped outline, an outline seen from orbit, or a stated point.
const catalogue = JSON.parse(await readFile(join(source, 'places.json'), 'utf8')), seen = JSON.parse(await readFile(join(source, 'mapped-around.json'), 'utf8')).inside
const centre = (ring) => { const [[x0, x1], [z0, z1]] = extents(ring); return rounded([(x0 + x1) / 2, (z0 + z1) / 2]) }
const places = catalogue.groups.flatMap(({ id: group, places }) => places.map(({ id, short, name, at, also }) => {
  const known = [...metadata.landmarks, ...scenicSpots].find((p) => p.id === id), shape = [...buildings, ...metadata.areas].find((b) => b.id === id)
  const ring = shape?.polygons[0][0] ?? survey.outlines[id] ?? survey.buildings.find((b) => b.id === id)?.outer ?? seen.find((b) => b.id === id)?.outer
  const position = known?.position ?? at ?? (ring && centre(ring))
  assert.ok(position && (name ?? known?.name), `${id} is not on the map`)
  const reference = known?.reference ?? (/^(way|relation|node)\//.test(id) ? `https://www.openstreetmap.org/${id}` : 'Seen from orbit; see docs/DATA-PROVENANCE.md')
  return { id, group, short, ...(also && { also }), name: name ?? known.name, position, reference, ...(known?.walkEntry && { walkEntry: known.walkEntry }) }
}))
const placeGroups = catalogue.groups.map(({ id, name }) => ({ id, name }))

const outputs = [
  ...campusModels,
  ...scenicAssets,
  [join(root, 'data/normalized/campus-boundary.geojson'), `${JSON.stringify(boundaryGeoJSON)}\n`],
  [join(root, 'apps/web/public/world/phase-1/campus.json'), `${JSON.stringify({ ...metadata, landscape, driveRoads, scenicSpots, dividedRoad, places, placeGroups })}\n`],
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
console.log(`Campus landscaping: ${landscape.campusVegetation.length} inventory-guided estimated trees.`)
console.log(`Vama Sundari Park: ${landscape.park.vegetation.length} estimated plantings and ${landscape.park.medians.length} approach medians.`)
console.log(`Campus exteriors: ${campusModels.length} supplied GLBs fitted to mapped footprints.`)
