import assert from 'node:assert/strict'
import test from 'node:test'
import { lerpAngle, sanitizeColor, sanitizeName, validateMovePayload } from '../../apps/web/src/multiplayer/types.ts'

test('validateMovePayload accepts valid walking and driving payloads and rejects malformed data', () => {
  const valid = validateMovePayload({
    id: 'user-1234',
    seq: 42,
    ts: Date.now(),
    x: 12.5,
    y: 0.45,
    z: -48.2,
    yaw: 1.57,
    speed: 4.1,
    mode: 'walk',
    state: 'run',
    airborne: false,
    seated: false,
    vehicle: { active: true, x: 10, y: 0.44, z: -50, yaw: 1.5, speed: 0, color: '#2f6b88' },
    appearance: { name: 'Mehanth', shirtColor: '#42677d', carColor: '#2f6b88' },
  })
  assert.ok(valid)
  assert.equal(valid.appearance.name, 'Mehanth')
  assert.equal(valid.vehicle?.active, true)

  assert.equal(validateMovePayload(null), null)
  assert.equal(validateMovePayload({ id: 'ab' }), null)
  assert.equal(validateMovePayload({ id: 'user-1234', seq: 1, ts: 1, x: Number.NaN, y: 0, z: 0, yaw: 0, speed: 0, mode: 'walk', state: 'idle' }), null)
  assert.equal(validateMovePayload({ id: 'user-1234', seq: 1, ts: 1, x: 99999, y: 0, z: 0, yaw: 0, speed: 0, mode: 'walk', state: 'idle' }), null)
  assert.equal(validateMovePayload({ id: 'user-1234', seq: 1, ts: 1, x: 0, y: 0, z: 0, yaw: 0, speed: 0, mode: 'fly', state: 'idle' }), null)
})

test('sanitizeName, sanitizeColor, and lerpAngle handle edge cases cleanly', () => {
  assert.equal(sanitizeName('<script>alert(1)</script>'), 'scriptalert1script')
  assert.equal(sanitizeName('x'), 'Explorer')
  assert.equal(sanitizeColor('#ff00aa', '#000000'), '#ff00aa')
  assert.equal(sanitizeColor('red', '#123456'), '#123456')

  const wrapped = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5)
  assert.ok(Math.abs(Math.abs(wrapped) - Math.PI) < 0.05)
})
