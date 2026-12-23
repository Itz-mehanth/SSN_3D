import test from 'node:test'
import assert from 'node:assert/strict'
import { markOf, readInvite, sentBy } from '../../apps/web/src/multiplayer/invite.ts'

const day = 86_400_000, now = 20_000 * day + 5000, me = '3f0c1a52-7a10-4c55-9f0e-2b8a4f1d9c77'

test('an invite is a room and a mark, and anything else is ignored', async () => {
  const mark = await markOf(me, now)
  assert.deepEqual(readInvite(`?meet=4-${mark}&debug`, 20), { room: 4, mark })
  for (const bad of ['', '?meet=', '?meet=0-0123456789', '?meet=21-0123456789', '?meet=4-01234', '?meet=4-0123456789a', '?meet=4-<script>12', `?meet=${me}`]) assert.equal(readInvite(bad, 20), null, bad)
})

test('it finds whoever sent it, today and tomorrow and not after', async () => {
  const invite = { room: 1, mark: await markOf(me, now) }
  assert.equal(await sentBy(invite, me, now), true)
  assert.equal(await sentBy(invite, me, now + day), true)
  assert.equal(await sentBy(invite, me, now + 2 * day), false)
  assert.equal(await sentBy(invite, me.replace('3f', '3e'), now), false)
  assert.ok(!me.replaceAll('-', '').includes(invite.mark), 'the id is not in the link')
})
