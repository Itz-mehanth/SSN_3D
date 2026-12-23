import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, benchPlace, seating, seats, turnRate } from '../../apps/web/src/multiplayer/riding.ts'
import { validateMovePayload } from '../../apps/web/src/multiplayer/types.ts'

const riders = (...names) => names.map((id, i) => ({ id, since: 100 + i }))

test('seats go to whoever got in first, and every browser agrees on the order', () => {
  const people = riders('ann', 'bob', 'cat', 'dev')
  assert.deepEqual(seating(people, 'auto', {}), ['ann', 'bob', 'cat'])
  assert.deepEqual(seating([...people].reverse(), 'auto', {}), ['ann', 'bob', 'cat'])
  assert.deepEqual(seating([{ id: 'b', since: 5 }, { id: 'a', since: 5 }], 'racer', {}), ['a'], 'a tie is settled the same way everywhere')
  assert.equal(seating(Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, since: i })), 'bus', {}).length, seats.bus)
})

test('the driver decides who rides', () => {
  const people = riders('ann', 'bob', 'cat', 'dev')
  assert.deepEqual(seating(people, 'auto', { out: ['ann'] }), ['bob', 'cat', 'dev'], 'the freed seat goes to the next person')
  assert.deepEqual(seating(people, 'bus', { closed: true }), [])
})

test('the bench has a distinct place for each of its passengers', () => {
  for (const count of [1, 2, 3]) assert.equal(new Set(Array.from({ length: count }, (_, i) => benchPlace(i, count))).size, count)
})

const payload = (extra) => validateMovePayload({ id: 'driver-1', seq: 1, ts: 1, x: 0, y: 0, z: 0, yaw: 0, speed: 0, mode: 'drive', state: 'drive', vehicle: { active: true, vehicleId: 'ride-bus', x: 0, y: 0.2, z: 0, yaw: 0, speed: 0, color: '#2f6b88', ...extra?.vehicle }, appearance: {}, ...extra?.move })

test('riding messages are checked like everything else', () => {
  const clean = payload({ move: { riding: 'driver-2', ridingSince: 12 }, vehicle: { closed: true, out: ['someone', 5, null, 'x'.repeat(300), 'other'] } })
  assert.equal(clean.riding, 'driver-2')
  assert.equal(clean.vehicle.closed, true)
  assert.deepEqual(clean.vehicle.out, ['someone', 'other'])
  assert.equal(payload({ move: { riding: 'driver-1' } }).riding, null, 'nobody rides in their own car')
  assert.equal(payload({ move: { riding: { id: 1 } } }).riding, null)
  assert.equal(payload({ move: { riding: 'driver-2', ridingSince: 'now' } }).ridingSince, 1e15, 'a missing time never jumps the queue')
  assert.ok(payload({ vehicle: { out: Array.from({ length: 500 }, () => 'someone') } }).vehicle.out.length <= 6)
})

test('a vehicle follows the curve between two updates and moves once a frame', () => {
  const target = payload({ vehicle: { speed: 10 } }), rate = turnRate({ yaw: 0, ts: 0 }, { yaw: 0.2, ts: 200 })
  assert.ok(Math.abs(rate - 1) < 1e-9)
  assert.equal(turnRate({ yaw: 0, ts: 0 }, { yaw: 1, ts: 9000 }), 0, 'an old update says nothing about turning')
  const remote = { id: 'driver-1', lastSeenAt: 0, turn: rate, target, current: { x: 0, y: 0, z: 0, yaw: 0, speed: 0, carX: 0, carY: 0, carZ: 0, carYaw: 0, carSpeed: 0 } }
  for (let i = 1; i <= 30; i++) advance(remote, 1 / 60, i, i * 1000 / 60)
  assert.ok(remote.current.carZ > 3 && remote.current.carX > 0.3 && remote.current.carYaw > 0.2)
  const { carZ } = remote.current
  advance(remote, 1 / 60, 30, 600)
  assert.equal(remote.current.carZ, carZ)
})
