import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { arriveNear, driveStarts, findDriveSpawn, makeDriveArea, makeRideHeight, stepDrive } from '../../apps/web/src/drive-model.ts'

const square = (x, z, size) => [[x, z], [x + size, z], [x + size, z + size], [x, z + size], [x, z]]
const boundary = square(-20, -20, 40)
const roads = [{ id: 'main', lines: [[[0, -18], [0, 18]]] }]

function simulate(state, steps, throttle, steering, brake, fits) {
  for (let i = 0; i < steps; i++) stepDrive(state, 0.05, throttle, steering, brake, fits)
}

test('steering leaves the mapped road and braking stops off-road', () => {
  const fits = makeDriveArea(boundary, [])
  const state = findDriveSpawn(roads, [0, -5], fits)
  assert.ok(state)
  simulate(state, 27, 1, 1, false, fits)
  assert.ok(state.x > 2 && state.yaw > 1)
  assert.equal(state.blocked, false)
  assert.ok(state.distance > 3)
  simulate(state, 15, 1, 0, true, fits)
  assert.equal(state.speed, 0)
})

test('building, tree and boundary checks constrain the car while reversing clears a collision', () => {
  const fits = makeDriveArea(boundary, [[square(-3, 3, 6)]], [[6, 0]])
  assert.equal(fits({ x: 5.1, z: 0, yaw: 0 }), false)
  assert.equal(fits({ x: 0, z: 19, yaw: 0 }), false)
  const state = findDriveSpawn(roads, [0, 4], fits)
  assert.ok(state && fits(state))
  // Start south of the obstacle to approach its wall in the forward direction.
  Object.assign(state, { x: 0, z: -4, yaw: 0 })
  simulate(state, 100, 1, 0, false, fits)
  assert.equal(state.blocked, true)
  assert.equal(state.speed, 0)
  assert.ok(state.z < 1.3)
  const stopped = state.z
  simulate(state, 15, -1, 0, false, fits)
  assert.ok(state.z < stopped)
  assert.equal(state.blocked, false)
})

test('hotspot placement skips blocked pavement and ride height matches the ground layers', () => {
  const fits = makeDriveArea(boundary, [[square(-3, -3, 6)]])
  assert.ok(findDriveSpawn(roads, [0, 0], fits))
  assert.equal(findDriveSpawn([{ id: 'blocked', lines: [[[0, -1], [0, 1]]] }], [0, 0], fits), undefined)
  const height = makeRideHeight([{ height: 0.19, polygons: [[square(-5, -5, 10)]] }],
    [{ lines: roads[0].lines, widthM: 4, height: 0.44 }])
  assert.equal(height(0, 0), 0.44)
  assert.equal(height(4, 0), 0.19)
  assert.equal(height(8, 0), 0)
  const dividedRoads = [{ id: 'divided', widthM: 16, lines: [[[-18, 0], [18, 0]]] }]
  const median = [[[-18, -0.65], [18, -0.65], [18, 0.65], [-18, 0.65], [-18, -0.65]]]
  const dividedFits = makeDriveArea(boundary, [median])
  const dividedSpawn = findDriveSpawn(dividedRoads, [0, -10], dividedFits)
  assert.ok(dividedSpawn && dividedFits(dividedSpawn))
  assert.ok(dividedSpawn.z < -1.5, 'divided road spawn should choose the closer unblocked carriageway')
})

test('starting places are spread along the road and never beyond something that blocks it', () => {
  const long = [{ id: 'long', lines: [[[0, -90], [0, 90]]] }], wide = square(-100, -100, 200)
  const open = makeDriveArea(wide, [])
  assert.equal(driveStarts(long, findDriveSpawn(long, [0, 0], open), open).length, 17)
  const walled = makeDriveArea(wide, [[[[-9, 20], [9, 20], [9, 21], [-9, 21], [-9, 20]]]])
  const starts = driveStarts(long, findDriveSpawn(long, [0, 0], walled), walled)
  assert.ok(starts.length > 5)
  for (const start of starts) {
    assert.ok(start.z < 20 - 8, `a car at ${start.z} has the wall right in front of it`)
    assert.ok(walled(start))
  }
})

test('people who pick the same place on foot arrive apart, on clear ground', () => {
  const fits = (x) => x > -0.5
  const spots = Array.from({ length: 200 }, () => arriveNear([0, 0], fits))
  assert.ok(spots.every(([x, z]) => fits(x) && Math.hypot(x, z) <= 2))
  assert.ok(new Set(spots.map(String)).size > 190)
  assert.deepEqual(arriveNear([0, 0], () => false), [0, 0])
})

test('on a divided road a car faces the way traffic runs on its side', () => {
  const roads = [{ id: 'divided', widthM: 16, lines: [[[-18, 0], [18, 0]]] }]
  const fits = makeDriveArea(boundary, [[[[-18, -0.65], [18, -0.65], [18, 0.65], [-18, 0.65], [-18, -0.65]]]])
  // Heading +x, left is -z. Keeping left means +x on the -z side and -x on the +z side.
  for (const [z, way] of [[-10, 1], [10, -1]]) {
    const spawn = findDriveSpawn(roads, [0, z], fits)
    assert.equal(Math.sign(spawn.z), Math.sign(z))
    assert.equal(Math.round(Math.sin(spawn.yaw)), way)
  }
})

test('no vehicle is left standing on a slab walk, such as the one past Rishabhs and the Metro Cafe', async () => {
  const campus = JSON.parse(await readFile(new URL('../../apps/web/public/world/phase-1/campus.json', import.meta.url), 'utf8')), slabs = campus.driveRoads.filter((r) => r.slab)
  assert.equal(new Set(slabs.map((r) => r.id)).size, 3)
  const beside = ([x, z], lines) => Math.min(...lines.flatMap((l) => l.slice(1).map(([bx, bz], i) => { const [ax, az] = l[i], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - x, az + dz * t - z) })))
  for (const { name, position } of campus.places) for (const { x, z } of [findDriveSpawn(campus.driveRoads, position, () => true)]) assert.ok(beside([x, z], slabs.flatMap((r) => r.lines)) > 2.4, `${name}: a car on the walk at ${x.toFixed(0)}, ${z.toFixed(0)}`)
})
