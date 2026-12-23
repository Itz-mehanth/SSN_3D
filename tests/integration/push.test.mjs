import assert from 'node:assert/strict'
import { createDecipheriv, createECDH, createHmac, createPublicKey, generateKeyPairSync, randomBytes, verify } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { ownPage } from '../../apps/web/src/share.ts'

// The function runs on Supabase, so its two globals are stood in for here.
let handle
globalThis.Deno = { env: { get: (name) => ({ SUPABASE_URL: 'https://example.test', SUPABASE_SECRET_KEYS: '{"default":"test"}' })[name] }, serve: (handler) => { handle = handler } }
const { seal, pass } = await import('../../supabase/functions/push/index.ts')
const mac = (key, ...parts) => { const h = createHmac('sha256', key); for (const p of parts) h.update(p); return h.digest() }

test('only the browser that signed up can read a message', async () => {
  const browser = createECDH('prime256v1'), auth = randomBytes(16)
  browser.generateKeys()
  const sealed = Buffer.from(await seal('{"title":"வணக்கம்"}', { p256dh: browser.getPublicKey('base64url'), auth: auth.toString('base64url') }))
  // RFC 8291, from the browser's side.
  const salt = sealed.subarray(0, 16), server = sealed.subarray(21, 86), body = sealed.subarray(86)
  assert.equal(sealed.readUInt32BE(16), 4096)
  assert.equal(sealed[20], 65)
  const start = mac(mac(auth, browser.computeSecret(server)), 'WebPush: info\0', browser.getPublicKey(), server, Buffer.from([1])), prk = mac(salt, start)
  const key = mac(prk, 'Content-Encoding: aes128gcm\0', Buffer.from([1])).subarray(0, 16), nonce = mac(prk, 'Content-Encoding: nonce\0', Buffer.from([1])).subarray(0, 12)
  const open = createDecipheriv('aes-128-gcm', key, nonce)
  open.setAuthTag(body.subarray(-16))
  const text = Buffer.concat([open.update(body.subarray(0, -16)), open.final()])
  assert.equal(text.at(-1), 2)
  assert.equal(text.subarray(0, -1).toString(), '{"title":"வணக்கம்"}')
})

test('the pass is signed, for one service, and short-lived', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), jwk = publicKey.export({ format: 'jwk' })
  const [, token] = (await pass('https://fcm.googleapis.com', { public: 'x', private: privateKey.export({ format: 'jwk' }) })).match(/^vapid t=(\S+), k=x$/), [head, claims, signature] = token.split('.')
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')))
  const { aud, exp } = JSON.parse(Buffer.from(claims, 'base64url'))
  assert.equal(aud, 'https://fcm.googleapis.com')
  assert.ok(exp * 1000 > Date.now() && exp * 1000 < Date.now() + 86_400_000)
})

test('the function answers nobody without a sign-in', async () => {
  const answer = await handle(new Request('https://example.test/push', { method: 'POST', body: '{"do":"news","id":1}' }))
  assert.equal(answer.status, 401)
})

test('links from news stay on this site', () => {
  globalThis.location = new URL('https://campus.ssncc.in/')
  assert.equal(ownPage('/?view=drive'), '/?view=drive')
  for (const bad of ['https://evil.com/', '//evil.com/', '/\\evil.com', 'javascript:alert(1)']) assert.equal(ownPage(bad), '/', bad)
})

test('no server-only function is open to browsers', async () => {
  const sql = await readFile(new URL('../../supabase/migrations/20261224_notifications.sql', import.meta.url), 'utf8')
  const open = sql.slice(sql.lastIndexOf('grant execute on function\n  public.push_me'), sql.indexOf('to authenticated;', sql.lastIndexOf('grant execute on function\n  public.push_me')))
  for (const name of ['push_keys_get', 'push_next', 'push_friends', 'push_done', 'sender_code']) assert.ok(!open.includes(name), name)
  for (const [, name] of sql.matchAll(/create table if not exists (private\.\w+)/g)) assert.ok(sql.includes(`alter table ${name} enable row level security`), name)
})
