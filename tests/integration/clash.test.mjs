import assert from 'node:assert/strict'
import test from 'node:test'
import { DOWN_S, judge, pushShare, readBlow, Stamina, tumble } from '../../apps/web/src/multiplayer/clash.ts'
import { validateMovePayload } from '../../apps/web/src/multiplayer/types.ts'

const me = (more) => ({ x: 0, z: 0, onFoot: true, car: { x: 40, z: 0, ride: 'hatch' }, ...more })
const walker = (more) => ({ x: 1, z: 0, mode: 'walk', bike: false, down: false, riding: false, car: { x: 30, z: 30, ride: 'hatch' }, ...more })
const driver = (more) => ({ x: 3, z: 0, mode: 'drive', bike: false, down: false, riding: false, car: { x: 3, z: 0, ride: 'hatch' }, ...more })
const blow = (kind, vx = 2, vz = 0) => ({ n: 1, to: 'me-00', kind, vx, vz })

test('a punch only lands from close by, on foot, between two people standing up', () => {
  assert.ok(judge(blow('punch'), walker(), me()))
  assert.equal(judge(blow('punch'), walker({ x: 9 }), me()), null, 'too far')
  assert.equal(judge(blow('punch'), driver({ x: 1 }), me()), null, 'from a car')
  assert.equal(judge(blow('punch'), walker({ down: true }), me()), null, 'lying down')
  assert.equal(judge(blow('punch'), walker({ riding: true }), me()), null, 'from the back seat')
  assert.equal(judge(blow('punch'), walker(), me({ onFoot: false })), null, 'we are in a car')
})

test('being run over needs a vehicle that is really there', () => {
  assert.ok(judge(blow('run', 9), driver(), me()))
  assert.equal(judge(blow('run', 9), driver({ car: { x: 200, z: 0, ride: 'hatch' } }), me()), null, 'the car is across the campus')
  assert.equal(judge(blow('run', 9), walker(), me()), null, 'someone on foot runs nobody over')
  assert.equal(judge(blow('run', 9), driver(), me({ onFoot: false })), null)
  assert.ok(judge(blow('crash', 9), driver({ car: { x: 37, z: 0, ride: 'bus' } }), me()), 'a parked car can be hit while its owner is away')
  assert.equal(judge(blow('crash', 9), driver(), me()), null)
})

test('nobody can be thrown harder than the vehicle could drive', () => {
  const far = judge(blow('run', 39, 5), driver(), me())
  assert.ok(Math.hypot(far.vx, far.vz) <= 13 * 1.15 + 1e-9)
  const punch = judge(blow('punch', 39), walker(), me())
  assert.ok(Math.hypot(punch.vx, punch.vz) <= 2.6 + 1e-9)
})

test('junk blows are dropped', () => {
  for (const raw of [null, 1, 'x', {}, { n: 1, to: 'me-00', kind: 'laser', vx: 1, vz: 1 }, { n: 1, to: 'me-00', kind: 'punch', vx: 1e9, vz: 0 }, { n: 1, to: 'me-00', kind: 'punch', vx: NaN, vz: 0 }, { n: '1', to: 'me-00', kind: 'punch', vx: 1, vz: 0 }]) assert.equal(readBlow(raw), null)
  const move = validateMovePayload({ id: 'user-1', seq: 1, ts: 1, x: 0, y: 0, z: 0, yaw: 0, speed: 0, mode: 'walk', state: 'idle', appearance: {}, hit: { kind: 'x' }, bike: { id: 'tank' }, punch: 'many', down: 'yes' })
  assert.deepEqual([move.hit, move.bike, move.punch, move.down], [null, null, 0, false])
})

test('stamina: safe on arrival, down after four punches, safe again after getting up', () => {
  const s = new Stamina()
  assert.ok(s.protected)
  s.step(7); assert.ok(!s.protected)
  const downs = [1, 2, 3, 4].map(() => { const d = s.take('punch', 2.6); s.step(0.5); return d })
  assert.deepEqual(downs, [false, false, false, true])
  s.stoodUp(); assert.ok(s.protected && s.value === 100)
  s.step(4); assert.ok(s.take('run', 9), 'a car at speed is enough by itself')
  const t = new Stamina(0); t.take('punch', 2.6)
  for (let i = 0; i < 100; i++) t.step(0.1)
  assert.equal(t.value, 100)
})

test('a bus shoves a car, and a car hardly moves a bus', () => {
  assert.ok(pushShare('bus', 'hatch') > 1 && pushShare('hatch', 'bus') < 0.3)
  assert.ok(Math.abs(tumble(1, true).tilt + Math.PI / 2) < 1e-9 && Math.abs(tumble(DOWN_S, true).tilt) < 1e-9)
})

test('the fullest movement message still fits in a signed envelope', async () => {
  const { Signer, readEnvelope } = await import('../../apps/web/src/multiplayer/identity.ts')
  const id = '12345678-1234-1234-1234-123456789abc', n = -1023.456, signer = await Signer.load(id)
  const message = { x: n, y: n, z: n, yaw: n, speed: n, bike: { id: 'motorcycle', lean: -0.52, steer: -0.46, crank: 6.28 }, mode: 'drive', state: 'drive', airborne: false, seated: false, vehicle: { active: true, x: n, y: n, z: n, yaw: n, speed: n, color: '#2f6b88', vehicleId: 'ride-hatch', closed: true, out: Array(6).fill(id) }, riding: id, ridingSince: 1798047705488, peace: true, punch: 99999, hurt: 99999, down: true, hit: { n: 1798047705488, to: id, kind: 'punch', vx: -12.34, vz: -12.34 }, seq: 1798047705488, ts: 1798047705488, e: 'move', r: 20, v: 1798047705488 }
  assert.ok(readEnvelope(await signer.seal(id, message)), `${JSON.stringify(message).length} characters`)
})
