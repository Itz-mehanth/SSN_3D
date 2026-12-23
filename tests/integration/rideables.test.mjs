import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { requireSuccess, runCli } from '../../scripts/sculta.mjs'
import {
  findRideableParking, followMotorcycleGround, makeRideable, rideableProfiles, setRideableOccupied, stepRideable, vehicleFootprint,
} from '../../apps/web/src/rideables.ts'

const origin = { x: 0, z: 0, yaw: 0 }
const clear = () => true
const run = (rideable, throttle, steering = 0, brake = false, fits = clear, frames = 80) => {
  for (let i = 0; i < frames; i++) stepRideable(rideable, 0.05, throttle, steering, brake, fits)
}

test('bicycle pedals, leans and brakes without a motor, and can be walked backwards', () => {
  const bicycle = makeRideable('bicycle', origin)
  run(bicycle, 1)
  assert.equal(bicycle.distance, 0)
  setRideableOccupied(bicycle, true)
  run(bicycle, 1, 0.45)
  assert.ok(bicycle.speed > 3)
  assert.ok(bicycle.steer > 0 && bicycle.lean < -0.05)
  assert.ok(bicycle.wheelAngle > 0 && bicycle.crankAngle > 0)
  assert.equal(bicycle.rpm, 0)
  run(bicycle, 0, 0, true)
  const { x, z, yaw } = bicycle
  run(bicycle, -1)
  assert.equal(bicycle.speed, -rideableProfiles.bicycle.reverse)
  assert.ok((bicycle.x - x) * Math.sin(yaw) + (bicycle.z - z) * Math.cos(yaw) < -3, 'it moved back')
  run(bicycle, 0)
  assert.equal(bicycle.speed, 0)
})

test('a bike that has run into something can back out and ride on', () => {
  for (const id of ['bicycle', 'motorcycle']) {
    const bike = makeRideable(id, origin), wall = pose => pose.z < 5
    setRideableOccupied(bike, true)
    run(bike, 1, 0, false, wall)
    assert.ok(bike.blocked && bike.speed === 0)
    run(bike, -1, 0, false, wall, 60)
    assert.ok(bike.z < 3 && bike.speed < 0)
    run(bike, 1, 1, false, wall, 20)
    assert.ok(bike.speed > 0 && !bike.blocked)
    // Covered by something that wasn't there before, it creeps out instead of being trapped.
    const covered = pose => pose.z > 40
    run(bike, -1, 0, false, covered, 60)
    assert.ok(bike.speed < 0 && !bike.blocked)
  }
})

test('motorcycle ignition and braking are independent of the bicycle location', () => {
  const bicycle = makeRideable('bicycle', origin)
  const motorcycle = makeRideable('motorcycle', { ...origin, x: 4 })
  setRideableOccupied(bicycle, true)
  run(bicycle, 1)
  setRideableOccupied(bicycle, false)
  const parked = { ...bicycle }
  setRideableOccupied(motorcycle, true)
  run(motorcycle, 1)
  assert.ok(motorcycle.speed > rideableProfiles.bicycle.speedLimit)
  assert.ok(motorcycle.rpm > 3500)
  assert.deepEqual(bicycle, parked)
  followMotorcycleGround(motorcycle, 0.05, (_,z) => z < motorcycle.z ? 0.41 : 0.51)
  assert.ok(Math.abs(motorcycle.suspensionHeight-0.46)<1e-6)
  assert.ok(motorcycle.pitch < 0)
  motorcycle.ignition = false
  run(motorcycle, 0, 0, false, clear, 30)
  assert.ok(motorcycle.rpm < 5)
  assert.ok(motorcycle.speed > 0)
  run(motorcycle, 1, 0, true)
  assert.equal(motorcycle.speed, 0)
})

test('rideables respect hit tests and align parking to clear paved surfaces', () => {
  const parked = findRideableParking(origin, (x,z) => x > 3 && x < 12 && Math.abs(z) < 20,
    (x,z) => x + z > 0, (x,z) => z < 10)
  assert.deepEqual(parked.map(vehicle => vehicle.id), ['bicycle', 'motorcycle'])
  for (const vehicle of parked) {
    const { length, width } = rideableProfiles[vehicle.id]
    assert.ok(vehicleFootprint(vehicle, width, length, (x,z) => x > 3 && x < 12 && x+z > 0))
    const z = vehicle.z
    setRideableOccupied(vehicle, true)
    run(vehicle, 1, 0, false, pose => pose.z < z + 1)
    assert.equal(vehicle.blocked, true)
    assert.ok(vehicle.z < z + 1)
  }
})

test('built models declare independent wheels, steering and pedal groups', async () => {
  requireSuccess(runCli('scripts/build-rideables.mjs', []), 'build rideable models')
  for (const id of ['bicycle', 'motorcycle']) {
    const url = new URL(`../../apps/web/public/world/vehicles/${rideableProfiles[id].model}`, import.meta.url)
    const bytes = await readFile(url)
    const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
    const byName = Object.fromEntries(gltf.nodes.map((node,i) => [node.name,i]))
    assert.ok(gltf.nodes[byName.front].children.includes(byName.wheel), id)
    assert.ok(gltf.nodes[byName.rear].children.length > 2, id)
    if (id === 'bicycle') assert.ok(gltf.nodes[byName.crank].children.includes(byName.pedals))
  }
})
