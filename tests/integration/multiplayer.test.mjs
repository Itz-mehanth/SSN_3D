import assert from 'node:assert/strict'
import test from 'node:test'
import {
  lerpAngle,
  sanitizeColor,
  sanitizeName,
  validateChatPayload,
  validateDisplayName,
  validateEmotePayload,
  validateHornPayload,
  validateMovePayload,
} from '../../apps/web/src/multiplayer/types.ts'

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
    vehicle: { active: true, vehicleId: 'veh-1', x: 10, y: 0.44, z: -50, yaw: 1.5, speed: 0, color: '#2f6b88' },
    appearance: { name: 'Mehanth', avatar: 'kenney-medium', skin: 'adventurer', shirtColor: '#42677d', carColor: '#2f6b88', bio: 'CSE' },
  })
  assert.ok(valid)
  assert.equal(valid.appearance.name, 'Mehanth')
  assert.equal(valid.appearance.avatar, 'kenney-medium')
  assert.equal(valid.appearance.skin, 'adventurer')
  assert.equal(valid.vehicle?.active, true)

  assert.equal(validateMovePayload(null), null)
  assert.equal(validateMovePayload({ id: 'ab' }), null)
  assert.equal(validateMovePayload({ id: 'user-1234', seq: 1, ts: 1, x: Number.NaN, y: 0, z: 0, yaw: 0, speed: 0, mode: 'walk', state: 'idle' }), null)
  assert.equal(validateMovePayload({ id: 'user-1234', seq: 1, ts: 1, x: 99999, y: 0, z: 0, yaw: 0, speed: 0, mode: 'walk', state: 'idle' }), null)
  assert.equal(validateMovePayload({ id: 'user-1234', seq: 1, ts: 1, x: 0, y: 0, z: 0, yaw: 0, speed: 0, mode: 'fly', state: 'idle' }), null)
})

test('validateDisplayName prevents reserved names and invalid characters', () => {
  assert.deepEqual(validateDisplayName('Mehanth_01'), { ok: true, value: 'Mehanth_01' })
  assert.equal(validateDisplayName('a').ok, false)
  assert.equal(validateDisplayName('admin_real').ok, false)
  assert.equal(validateDisplayName('System').ok, false)
  assert.equal(validateDisplayName('<script>').ok, false)
})

test('validateChatPayload supports Tamil and English Unicode and enforces 160 char limit', () => {
  const tamil = validateChatPayload({
    id: 'msg-1234',
    senderId: 'user-1234',
    senderName: 'Karthik',
    text: 'வணக்கம்! Meet near Central Library',
    x: 12,
    z: 45,
    ts: Date.now(),
  })
  assert.ok(tamil)
  assert.equal(tamil.text, 'வணக்கம்! Meet near Central Library')

  assert.equal(
    validateChatPayload({ id: 'msg-1', senderId: 'user-1234', senderName: 'A', text: 'a'.repeat(161), x: 0, z: 0, ts: 1 }),
    null,
  )
  assert.equal(
    validateChatPayload({ id: 'msg-1', senderId: 'user-1234', senderName: 'A', text: '   ', x: 0, z: 0, ts: 1 }),
    null,
  )
})

test('validateEmotePayload and validateHornPayload enforce allowed values', () => {
  assert.ok(validateEmotePayload({ playerId: 'user-1234', emote: 'wave', seq: 1, startTime: Date.now(), durationMs: 2500 }))
  assert.equal(validateEmotePayload({ playerId: 'user-1234', emote: 'backflip', seq: 1, startTime: Date.now(), durationMs: 2500 }), null)
  assert.ok(validateHornPayload({ vehicleId: 'veh-1234', senderId: 'user-1234', ts: Date.now() }))
  assert.equal(validateHornPayload({ vehicleId: 'v', senderId: 'user-1234', ts: Date.now() }), null)
})

test('sanitizeName, sanitizeColor, and lerpAngle handle edge cases cleanly', () => {
  assert.equal(sanitizeName('<script>alert(1)</script>'), 'scriptalert1script')
  assert.equal(sanitizeName('x'), 'Explorer')
  assert.equal(sanitizeColor('#ff00aa', '#000000'), '#ff00aa')
  assert.equal(sanitizeColor('red', '#123456'), '#123456')

  const wrapped = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5)
  assert.ok(Math.abs(Math.abs(wrapped) - Math.PI) < 0.05)
})
