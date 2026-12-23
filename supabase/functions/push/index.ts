// SSN World: delivers notifications.
//
// In the Supabase dashboard: Edge Functions > Deploy a new function > Via Editor. Name it "push", replace everything in
// the editor with this file, and deploy. There is nothing to set up: it makes its own sending key the first time it runs
// and keeps it in the database, where only this function can read it.
//
// It never decides who may send. The database does (supabase/migrations/20261224_notifications.sql).

interface Device { id: string; endpoint: string; p256dh: string; auth: string }
interface Keys { public: string; private: JsonWebKey }

const site = 'https://campus.ssncc.in'
const origins = [site, 'https://ssn.mehanth.com', 'https://ssn-3d.vercel.app']
const url = Deno.env.get('SUPABASE_URL')!
const secret = (() => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default as string } catch { return undefined } })() ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
/** The older kind of key is a token as well and has to be sent as one. */
const asServer: Record<string, string> = { apikey: secret, 'Content-Type': 'application/json', ...(secret.startsWith('eyJ') ? { Authorization: `Bearer ${secret}` } : {}) }

async function rpc<T>(name: string, args: object): Promise<T> {
  const answer = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers: asServer, body: JSON.stringify(args) })
  if (!answer.ok) throw new Error(`${name} ${answer.status}`)
  const text = await answer.text()
  return (text ? JSON.parse(text) : null) as T
}

/** Asks Supabase whose sign-in this is, rather than reading it from the token ourselves. */
async function caller(request: Request): Promise<string | null> {
  const token = request.headers.get('Authorization')
  if (!token?.startsWith('Bearer ')) return null
  const answer = await fetch(`${url}/auth/v1/user`, { headers: { apikey: secret, Authorization: token } })
  return answer.ok ? ((await answer.json()) as { id?: string }).id ?? null : null
}

// ---------------------------------------------------------------- the Web Push standard
const text = new TextEncoder()
export const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
export const fromBase64 = (value: string) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const join = (...parts: Uint8Array[]) => { const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length } return all }

async function derive(secretBytes: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number) {
  const key = await crypto.subtle.importKey('raw', secretBytes, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/** RFC 8291: only the browser that signed up can read this, not Google, Apple or Mozilla on the way. */
export async function seal(message: string, device: Pick<Device, 'p256dh' | 'auth'>): Promise<Uint8Array> {
  const theirs = fromBase64(device.p256dh), curve = { name: 'ECDH', namedCurve: 'P-256' }
  const pair = await crypto.subtle.generateKey(curve, true, ['deriveBits']) as CryptoKeyPair
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, curve, false, []) }, pair.privateKey, 256))
  const start = await derive(shared, fromBase64(device.auth), join(text.encode('WebPush: info\0'), theirs, ours), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', await derive(start, salt, text.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt'])
  const iv = await derive(start, salt, text.encode('Content-Encoding: nonce\0'), 12)
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(text.encode(message), new Uint8Array([2]))))
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, body)
}

/** RFC 8292: tells the delivery service who is sending. One pass is good for every device on the same service. */
export async function pass(audience: string, keys: Keys): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', keys.private, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const head = `${toBase64(text.encode('{"typ":"JWT","alg":"ES256"}'))}.${toBase64(text.encode(JSON.stringify({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: site })))}`
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text.encode(head)))
  return `vapid t=${head}.${toBase64(signature)}, k=${keys.public}`
}

async function keys(): Promise<Keys> {
  const kept = await rpc<Keys | null>('push_keys_get', {})
  if (kept) return kept
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
  const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', pair.privateKey)
  // Two people may arrive here together; the database keeps the first pair and gives both the same answer.
  return rpc<Keys>('push_keys_get', { p_public: toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), p_private: { kty, crv, x, y, d } })
}

/** Forty at a time. Phones that are gone are forgotten; ones that fail five times are too. */
async function deliver(devices: Device[], message: object, seconds: number, urgency: 'normal' | 'high') {
  if (!devices.length) return { sent: 0, gone: 0, failed: 0 }
  const own = await keys(), passes = new Map<string, Promise<string>>(), body = JSON.stringify(message), gone: string[] = [], failed: string[] = []
  const queue = [...devices]
  await Promise.all(Array.from({ length: Math.min(40, queue.length) }, async () => {
    for (let device = queue.pop(); device; device = queue.pop()) try {
      const audience = new URL(device.endpoint).origin
      if (!passes.has(audience)) passes.set(audience, pass(audience, own))
      const answer = await fetch(device.endpoint, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(12_000), body: await seal(body, device),
        headers: { Authorization: await passes.get(audience)!, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(seconds), Urgency: urgency },
      })
      await answer.body?.cancel()
      if (answer.status === 404 || answer.status === 410) gone.push(device.id)
      else if (!answer.ok) failed.push(device.id)
    } catch { failed.push(device.id) }
  }))
  if (gone.length || failed.length) await rpc('push_done', { p_gone: gone, p_failed: failed })
  return { sent: devices.length - gone.length - failed.length, gone: gone.length, failed: failed.length }
}

Deno.serve(async (request: Request) => {
  const from = request.headers.get('Origin') ?? ''
  const headers = {
    'Access-Control-Allow-Origin': origins.includes(from) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(from) ? from : site, Vary: 'Origin',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST', 'Content-Type': 'application/json',
  }
  const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply(405, { ok: false })
  try {
    const me = await caller(request)
    if (!me) return reply(401, { ok: false })
    const asked = await request.json().catch(() => ({})) as { do?: string; id?: number }
    if (asked.do === 'setup') return reply(200, { ok: true, key: (await keys()).public })
    if (asked.do === 'news' && Number.isSafeInteger(asked.id)) {
      const next = await rpc<{ title: string; body: string; link: string; devices: Device[]; left: number } | null>('push_next', { p_sender: me, p_news: asked.id, p_limit: 300 })
      if (!next) return reply(403, { ok: false })
      const { title, body, link, devices, left } = next
      return reply(200, { ok: true, left, ...await deliver(devices, { title, body, link, tag: `news-${asked.id}` }, 86_400, 'normal') })
    }
    if (asked.do === 'here') {
      const found = await rpc<{ name: string; devices: Device[] } | null>('push_friends', { p_user: me })
      // Whoever arrives isn't told who was alerted.
      if (found?.devices.length) await deliver(found.devices, { title: `${found.name} is on campus`, body: 'Come and join them.', link: '/?view=drive', tag: 'friend' }, 1800, 'high')
      return reply(200, { ok: true })
    }
    return reply(400, { ok: false })
  } catch (error) {
    console.error(error)
    return reply(500, { ok: false })
  }
})
