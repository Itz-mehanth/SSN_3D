import assert from 'node:assert/strict'
import test from 'node:test'
import {
  lerpAngle,
  sanitizeColor,
  sanitizeName,
  validateChatPayload,
  validateDisplayName,
  validateEmotePayload,
  validateMovePayload,
} from '../../apps/web/src/multiplayer/types.ts'
import { Directory, Signer, genuine, importPublicKey, readEnvelope } from '../../apps/web/src/multiplayer/identity.ts'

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

test('validateEmotePayload enforces allowed values', () => {
  assert.ok(validateEmotePayload({ playerId: 'user-1234', emote: 'wave', seq: 1, startTime: Date.now(), durationMs: 2500 }))
  assert.equal(validateEmotePayload({ playerId: 'user-1234', emote: 'backflip', seq: 1, startTime: Date.now(), durationMs: 2500 }), null)
})

test('sanitizeName, sanitizeColor, and lerpAngle handle edge cases cleanly', () => {
  assert.equal(sanitizeName('<script>alert(1)</script>'), 'scriptalert1script')
  assert.equal(sanitizeName('x'), 'Explorer')
  assert.equal(sanitizeColor('#ff00aa', '#000000'), '#ff00aa')
  assert.equal(sanitizeColor('red', '#123456'), '#123456')

  const wrapped = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5)
  assert.ok(Math.abs(Math.abs(wrapped) - Math.PI) < 0.05)
})

test('names cannot pass for staff, and chat loses hidden and direction-changing characters', () => {
  for (const name of ['SSN Official', 'Ad.min', 'campus security', 'Moderator_1', 'H.O.D']) assert.equal(validateDisplayName(name).ok, false, name)
  for (const name of ['Vishnu.K', 'Modesto', 'Explorer-4821']) assert.equal(validateDisplayName(name).ok, true, name)
  const chat = validateChatPayload({ id: 'line-1', senderId: 'user-1234', senderName: 'Karthik', text: 'see\u202Eyou\u200B  there', x: 0, z: 0, ts: 1 })
  assert.equal(chat.text, 'seeyou there')
})

test('a signed message only counts from the person who signed it', async () => {
  const [me, other] = ['0f8fad5b-d9cb-469f-a165-70867728950e', '7c9e6679-7425-40de-944b-e07fc1f90ae7']
  const [mine, theirs] = [await Signer.load(me), await Signer.load(other)]
  assert.match(mine.publicKey, /^[A-Za-z0-9_-]{87}$/)
  const key = await importPublicKey(mine.publicKey), sealed = await mine.seal(me, { x: 1, e: 'move', r: 1 })
  assert.ok(readEnvelope(sealed))
  assert.equal(await genuine(key, sealed), true)
  assert.equal(await genuine(key, { ...sealed, b: sealed.b.replace('1', '2') }), false, 'changed on the way')
  assert.equal(await genuine(key, await theirs.seal(me, { x: 1, e: 'move', r: 1 })), false, 'signed by someone else')
  for (const bad of [null, 'x', {}, { ...sealed, i: 'admin' }, { ...sealed, s: 'short' }, { ...sealed, b: 'x'.repeat(5000) }, { ...sealed, b: {} }]) assert.equal(readEnvelope(bad), null)
})

test('the directory looks people up in batches and does not keep asking', async () => {
  const signer = await Signer.load('0f8fad5b-d9cb-469f-a165-70867728950e'), calls = [], changed = []
  const id = '7c9e6679-7425-40de-944b-e07fc1f90ae7', ghost = '16fd2706-8baf-433b-82eb-8c7fada847da'
  const client = { rpc: async (name, args) => { calls.push(args.p_ids); return { data: [{ id, display_name: 'Priya<img>', signing_key: signer.publicKey, rev: 5, skin: 'nope', accent_color: 'red' }] } } }
  const directory = new Directory(() => client, (who) => changed.push(who))
  directory.ask(id); directory.ask(ghost); directory.ask(id)
  await new Promise((r) => setTimeout(r, 500))
  directory.ask(ghost); directory.ask(id, 99)
  await new Promise((r) => setTimeout(r, 500))
  assert.deepEqual(calls, [[id, ghost]])
  assert.deepEqual(changed, [id])
  assert.equal(directory.get(id).appearance.name, 'Priyaimg')
  assert.equal(directory.get(id).appearance.skin, 'skater-masculine')
  directory.clear()
})
