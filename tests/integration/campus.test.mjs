import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import polygonClipping from 'polygon-clipping'
import { clipLine, clipPolygons, originWgs84, pointInRing, relationPolygons, signedArea, toLocal, toWgs84 } from '../../scripts/campus-geometry.mjs'
import { requireSuccess, root, runCli } from '../../scripts/sculta.mjs'
import { driveStarts, findDriveSpawn, makeDriveArea } from '../../apps/web/src/drive-model.ts'

function geodesicApproximation([aLon, aLat], [bLon, bLat]) {
  const radians = Math.PI / 180
  const lat = ((aLat + bLat) / 2) * radians
  return 6_371_008.8 * radians * Math.hypot((bLon - aLon) * Math.cos(lat), bLat - aLat)
}

test('UTM round trips preserve the campus origin and axis directions', () => {
  assert.deepEqual(toLocal(originWgs84), [0, 0])
  const [lon, lat] = originWgs84
  const east = toLocal([lon + 0.001, lat])
  const north = toLocal([lon, lat + 0.001])
  assert.ok(east[0] > 108 && east[0] < 110)
  assert.ok(north[1] < -110 && north[1] > -112)
  for (const point of [[0, 0], east, north, [865, -390]]) {
    const result = toLocal(toWgs84(point))
    assert.ok(Math.hypot(result[0] - point[0], result[1] - point[1]) < 0.001)
  }
})

test('campus geometry clipping preserves holes and separate line segments', () => {
  const outer = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]
  const hole = [[4, 4], [4, 6], [6, 6], [6, 4], [4, 4]]
  const pieces = [
    { type: 'way', role: 'outer', ring: outer.slice(0, 3) },
    { type: 'way', role: 'outer', ring: outer.slice(2).reverse() },
    { type: 'way', role: 'inner', ring: hole },
  ]
  const [boundary] = relationPolygons(pieces, (member) => member.ring)
  assert.deepEqual(clipLine([[-2, 5], [12, 5]], boundary), [
    [[0, 5], [4, 5]], [[6, 5], [10, 5]],
  ])
  const clipped = clipPolygons([[[[-2, -2], [12, -2], [12, 12], [-2, 12], [-2, -2]]]], boundary)
  assert.equal(clipped[0].length, 2)
  assert.equal(Math.abs(signedArea(clipped[0][0])) - Math.abs(signedArea(clipped[0][1])), 96)
})

test('the pinned map builds with scale-consistent anchors, inventory and a contained 100 m pilot', async () => {
  const command = 'scripts/normalize-campus.mjs'
  // Each invocation compiles the cold Sculta exteriors and landmarks.
  // On Windows the full compile can exceed four minutes.
  const buildTimeout = { timeout: 480_000 }
  requireSuccess(runCli(command, [], buildTimeout), command)
  requireSuccess(runCli(command, ['--check'], buildTimeout), `${command} --check`)
  const geojson = JSON.parse(await readFile(join(root, 'data/normalized/campus-boundary.geojson'), 'utf8'))
  const data = JSON.parse(await readFile(join(root, 'apps/web/public/world/phase-1/campus.json'), 'utf8'))
  assert.equal(geojson.id, 'way/128920944')
  assert.equal(geojson.properties.status, 'candidate')
  assert.ok(signedArea(geojson.geometry.coordinates[0]) > 0)
  assert.ok(data.buildings.length > 0 && data.routes.length > 0 && data.areas.length > 0)
  assert.equal(data.inventory.omitted.length, 0)
  const ids = [...data.buildings, ...data.routes, ...data.areas].map(({ id }) => id)
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(data.landmarks.length, 3)
  for (const check of data.inventory.anchorChecks) {
    const a = data.landmarks.find(({ id }) => id === check.from)
    const b = data.landmarks.find(({ id }) => id === check.to)
    assert.ok(pointInRing(a.position, data.boundary.ring) && pointInRing(b.position, data.boundary.ring))
    assert.ok(Math.abs(geodesicApproximation(a.lonLat, b.lonLat) - check.gridDistanceM) < 2)
  }
  assert.ok(data.pilot.ring.every((point) => pointInRing(point, data.boundary.ring)))
  assert.ok(Math.abs(Math.abs(signedArea(data.pilot.ring)) - 10_000) < 0.01)
  for (const route of data.pilot.routes) {
    const source = data.routes.find(({ id }) => id === route.id)
    assert.ok(source.lines.some((line) => clipLine(line, [data.pilot.ring]).length))
    assert.equal(route.access, source.access)
  }
  const landscape = data.landscape
  assert.equal(landscape.pilotId, data.pilot.id)
  assert.deepEqual(landscape.surfaces.map(({ kind }) => kind), ['asphalt', 'paving', 'kerb', 'lawn', 'grooved'])
  assert.ok(landscape.surfaces.every(({ polygons }) => polygons.length > 0))
  assert.ok(landscape.routeIds.every((id) => data.routes.some((route) => route.id === id)))
  assert.equal(data.routes.find(({ id }) => id === 'way/384463572')?.kind, 'path')
  assert.ok(!data.driveRoads.some(({ id }) => id === 'way/384463572'))
  assert.deepEqual([...new Set(landscape.vegetation.map(({ kind }) => kind))].sort(), ['broadleaf', 'palm', 'shrub'])
  assert.equal(new Set(landscape.vegetation.map(({ id }) => id)).size, landscape.vegetation.length)
  const roadsideTrees = landscape.campusVegetation.filter(({ zoneId }) => zoneId !== undefined)
  assert.ok(roadsideTrees.length >= 90 && roadsideTrees.length <= 500)
  assert.deepEqual([...new Set(roadsideTrees.map(({ zoneId }) => zoneId))].sort((a, b) => a - b), [2, 17])
  assert.deepEqual([...new Set(roadsideTrees.map(({ kind }) => kind))].sort(), ['broadleaf', 'palm'])
  assert.equal(new Set(roadsideTrees.map(({ id }) => id)).size, roadsideTrees.length)
  for (const { position, kind, routeId, species, confidence, baseY } of roadsideTrees) {
    assert.ok(confidence === 'procedural-estimate' || confidence === 'satellite-pattern-estimate')
    assert.ok(pointInRing(position, data.boundary.ring))
    assert.ok(data.routes.some(({ id, kind }) => id === routeId && (kind === 'road' || id === 'way/384463572')))
    assert.ok(species && species !== 'Bougainvillea')
    assert.equal(kind === 'palm', species.endsWith(' palm'))
    assert.ok([0, 0.16, 0.19].includes(baseY))
  }
  const models = data.buildings.filter(({ model }) => model).map(({ model }) => model)
  assert.ok(models.length >= 8)
  for (const model of models) {
    assert.equal(model.confidence, 'provisional-fit')
    assert.ok(model.scale.every((value) => Number.isFinite(value) && value > 0))
    assert.ok(model.envelope.every((point) => pointInRing(point, data.boundary.ring)))
    const glb = await readFile(join(root, 'apps/web/public/world/campus-models', model.file))
    assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  }
  assert.deepEqual(data.geoEvidence.referencePoints.map(({ id }) => id), ['way/128920944', 'way/1435780742', 'way/1435780741'])
  assert.equal(data.geoEvidence.vegetation.zoneCount, 45)
  assert.equal(data.geoEvidence.vegetation.inventoryCount, 19316)
  const [waterFountain, clockTower] = data.scenicSpots
  assert.equal(waterFountain.id, 'water-fountain')
  assert.equal(waterFountain.sourceId, data.pilot.id)
  const approach = data.routes.find(({ id }) => id === waterFountain.approachId)
  assert.equal(approach.kind, 'path')
  const approachEnd = approach.lines[0].at(-1)
  assert.ok(Math.abs(waterFountain.position[0] - approachEnd[0]) < 1)
  assert.ok(waterFountain.position[1] > approachEnd[1])
  assert.ok(waterFountain.position[0] < data.pilot.center[0] - 40)
  assert.ok(Math.abs(waterFountain.position[1] - data.pilot.center[1]) < 12)
  const contains = (point, [outer, ...holes]) =>
    pointInRing(point, outer) && !holes.some((hole) => pointInRing(point, hole))
  const corridor = data.routes.find(({ id }) => id === 'way/384463572')
  const grooved = landscape.surfaces.find(({ kind }) => kind === 'grooved').polygons
  for (const line of corridor.lines) {
    for (let i=1; i<line.length; i++) {
      const [ax,az] = line[i-1], [bx,bz] = line[i]
      const steps = Math.ceil(Math.hypot(bx-ax,bz-az))
      for (let j=1; j<steps; j++) {
        const point = [ax + (bx-ax)*j/steps, az + (bz-az)*j/steps]
        // Both ends lie on a road. The walk stops at its kerb, 2.75 m from the middle.
        if (Math.min(j, steps-j) * Math.hypot(bx-ax,bz-az) / steps < 3) {
          assert.ok(!grooved.some(polygon => contains(point,polygon)) || Math.min(j, steps-j) > 2, `Walk left on the road at ${point}`)
          continue
        }
        assert.ok(grooved.some(polygon => contains(point,polygon)), `Corridor gap at ${point}`)
        assert.ok(!landscape.grassPolygons.some(polygon => contains(point,polygon)), `Grass on corridor at ${point}`)
      }
    }
  }
  assert.equal(landscape.walkMouths.length, 3)
  // The first two belong to this walk, the third to the one from the fountain.
  for (const [[ax,az],[bx,bz]] of landscape.walkMouths.slice(0, 2)) {
    assert.ok(Math.hypot(bx-ax,bz-az) > corridor.widthM + 3, 'the walk should widen where it meets the road')
    // Just off the kerb, the paving reaches almost to both ends of the dropped kerb and never crosses it.
    const inward = Math.sign(70-ax), covered = [0.08,0.5,0.92].map(t => grooved.some(polygon => contains([ax+(bx-ax)*t+inward*0.05, az+(bz-az)*t],polygon)))
    assert.deepEqual(covered, [true,true,true])
    assert.ok(![...grooved, ...landscape.surfaces.find(({ kind }) => kind === 'paving').polygons].some(polygon => contains([(ax+bx)/2-inward*0.1,(az+bz)/2],polygon)))
  }
  const libraryLanding = landscape.walkLandings.find(({ id }) => id === 'central-library-entry')
  const library = data.scenicSpots.find(({ id }) => id === 'central-library')
  const [west,east] = libraryLanding.polygons[0][0].slice(0,2)
  const centerX = (west[0]+east[0])/2
  const [entryX,entryZ] = library.walkEntry.position
  assert.ok(Math.abs(entryX-centerX) < 0.001)
  for (let z=west[1]+0.01; z<entryZ; z+=0.5) {
    assert.ok(grooved.some(polygon => contains([centerX,z],polygon)), `Library approach gap at ${z}`)
  }
  assert.ok(landscape.pedestrianOnly.some(polygon => contains([centerX,(west[1]+entryZ)/2],polygon)))
  const libraryHedges = landscape.vegetation.filter(({ id }) => id.startsWith('library-approach-hedge-'))
  assert.ok(libraryHedges.some(({ position }) => position[0] < centerX))
  assert.ok(libraryHedges.some(({ position }) => position[0] > centerX))
  assert.ok(![...landscape.vegetation,...landscape.campusVegetation].some(({position}) =>
    grooved.some(polygon => contains(position,polygon))))
  const { park } = landscape
  const parkOutline = data.areas.find(({ id }) => id === park.areaId).polygons
  assert.equal(park.zoneId, 45)
  assert.equal(park.medians.length, 2)
  assert.ok(park.paths.length >= 2 && park.walks.length === 8)
  assert.ok(!data.routes.some(({ id }) => park.replacedRouteIds.includes(id)), 'The schematic park paths are drawn under the new walks')
  assert.ok(park.vegetation.length >= 130 && park.vegetation.length <= 380)
  assert.ok(park.vegetation.some(({ kind }) => kind === 'shrub'))
  assert.equal(new Set(park.vegetation.map(({ id }) => id)).size, park.vegetation.length)
  for (const plant of park.vegetation) {
    assert.ok(parkOutline.some((polygon) => contains(plant.position, polygon)))
    assert.ok(!park.paths.some((polygon) => contains(plant.position, polygon)))
    assert.ok(!clockTower.outline.some((polygon) => contains(plant.position, polygon)))
    if (plant.kind === 'shrub') assert.ok(park.medians.some((polygon) => contains(plant.position, polygon)))
  }
  assert.ok(!landscape.grassPolygons.some((polygon) => contains(waterFountain.position, polygon)))
  assert.ok(!landscape.vegetation.some(({ position }) => contains(position, waterFountain.outline[0])))
  assert.equal(clockTower.id, 'clock-tower')
  assert.equal(clockTower.sourceId, 'way/765659607')
  assert.ok(!data.buildings.some(({ id }) => id === clockTower.sourceId))
  assert.ok(!pointInRing(waterFountain.position, clockTower.outline[0][0]))
  for (const spot of data.scenicSpots) {
    assert.ok(spot.model.engine === 'Sculta 0.4.7' || (spot.id === 'main-entrance' && spot.model.engine === 'supplied GLB'))
    assert.ok(pointInRing(spot.position, spot.outline[0][0]))
    const glb = await readFile(join(root, 'apps/web/public/world/campus-models', spot.model.file))
    assert.equal(createHash('sha256').update(glb).digest('hex'), spot.model.sha256)
  }
})

test('footpaths stop at paved areas, so the two never flicker at the same height', async () => {
  const command = 'scripts/build-world.mjs'
  requireSuccess(runCli(command, [], { timeout: 120_000 }), command)
  const read = async (file) => JSON.parse(await readFile(join(root, 'apps/web/public/world/phase-1', file), 'utf8'))
  const [campus, world] = [await read('campus.json'), await read('world.json')]
  const paving = campus.landscape.surfaces.find(({ kind }) => kind === 'paving').polygons
  const area = (rings) => rings.reduce((sum, ring, i) => sum + (i ? -1 : 1) * Math.abs(signedArea(ring)), 0)
  // The fountain path crosses the car park, so the source data must still overlap for this check to mean anything.
  const fountainPath = campus.routes.find(({ id }) => id === 'way/529921193')
  assert.ok(paving.some((polygon) => fountainPath.lines.some((line) => clipLine(line, polygon).length)))
  assert.ok(world.paths.length > 0)
  // Saved corners are rounded to a centimetre, which leaves slivers along the shared edges.
  const largest = Math.max(0, ...polygonClipping.intersection(world.paths, paving).map(area))
  assert.ok(largest < 1, `${largest.toFixed(1)} m2 of footpath lies on paving`)
})

test('Metro Cafe, Rishabh and Ashwins stand on free ground and face the right way', async () => {
  const read = async (file) => JSON.parse(await readFile(join(root, 'apps/web/public/world/phase-1', file), 'utf8'))
  const [campus, world] = [await read('campus.json'), await read('world.json')]
  for (const id of ['metro-cafe', 'rishabh-food-court', 'ashwins-store']) {
    const spot = campus.scenicSpots.find((s) => s.id === id)
    assert.equal(spot.confidence, 'provisional-placement')
    assert.ok(pointInRing(spot.position, campus.boundary.ring))
    const others = campus.scenicSpots.filter((s) => s.id !== id).flatMap((s) => s.outline)
    for (const taken of [world.roads, world.paths, world.buildings.flatMap((b) => b.polygons), others]) {
      assert.equal(polygonClipping.intersection(spot.outline, taken).length, 0, `${id} overlaps something`)
    }
  }
  // Metro Cafe faces straight down the CSE walk, and the other two face their roads.
  const spot = (id) => campus.scenicSpots.find((s) => s.id === id)
  const walk = campus.routes.find(({ id }) => id === 'way/384463572').lines[0]
  assert.ok(Math.abs(spot('metro-cafe').position[1] - walk[0][1]) < 0.2)
  for (const id of ['metro-cafe', 'rishabh-food-court', 'ashwins-store']) assert.equal(spot(id).model.yaw, Math.PI / 2)
})

test('choosing the main gate starts people outside it, facing in, with room to drive', async () => {
  const data = JSON.parse(await readFile(join(root, 'apps/web/public/world/phase-1/campus.json'), 'utf8'))
  const gate = data.scenicSpots.find(({ id }) => id === 'main-entrance')
  const fits = makeDriveArea(data.boundary.ring, [
    ...data.buildings.flatMap(({ polygons }) => polygons),
    ...data.scenicSpots.flatMap(({ model }) => (model.collisions ?? [model.envelope]).map((ring) => [ring])),
  ])
  const starts = driveStarts(data.driveRoads, findDriveSpawn(data.driveRoads, gate.driveEntry ?? gate.position, fits), fits)
  assert.ok(starts.length >= 3)
  const outward = [Math.sin(gate.model.yaw), Math.cos(gate.model.yaw)]
  for (const { x, z, yaw } of starts) {
    const away = (x - gate.position[0]) * outward[0] + (z - gate.position[1]) * outward[1]
    assert.ok(away > 15 && away < 60, `starts ${away.toFixed(0)} m outside the gate`)
    assert.ok(Math.sin(yaw) * outward[0] + Math.cos(yaw) * outward[1] < -0.7, 'faces the gate')
    for (let ahead = -8; ahead <= 8; ahead += 2) assert.ok(fits({ x: x + Math.sin(yaw) * ahead, z: z + Math.cos(yaw) * ahead, yaw }), 'has room to drive off, and for the camera')
  }
})
