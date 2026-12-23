import type { SupabaseClient } from '@supabase/supabase-js'
import { sanitizeAvatar, sanitizeBio, sanitizeColor, sanitizeName, sanitizeSkin, CAR_PALETTE, SHIRT_PALETTE, type PlayerAppearance } from './types.ts'

/**
 * Movement travels from browser to browser without the server looking inside, so a message can claim to come from
 * anyone. Each browser therefore signs what it sends. The public half of its key is saved with the player's card, and
 * only the signed-in owner can save that card. A message that doesn't match its sender's key is dropped.
 */
const algorithm = { name: 'ECDSA', namedCurve: 'P-256' }, signing = { name: 'ECDSA', hash: 'SHA-256' }
const text = new TextEncoder()
const storageKey = 'ssn-world-key-v1'

const toText = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const toBytes = (value: string) => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

export interface Envelope { /** Sender. */ i: string; /** The message, as text. */ b: string; /** Signature over the text. */ s: string }
export const playerId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Checks the shape before anything expensive happens. */
export function readEnvelope(raw: unknown): Envelope | null {
  if (!raw || typeof raw !== 'object') return null
  const { i, b, s } = raw as Record<string, unknown>
  if (typeof i !== 'string' || !playerId.test(i) || typeof b !== 'string' || b.length > 1200 || typeof s !== 'string' || !/^[\w-]{86}$/.test(s)) return null
  return { i, b, s }
}

export class Signer {
  readonly publicKey: string
  private readonly key: CryptoKey
  private constructor(key: CryptoKey, publicKey: string) { this.key = key; this.publicKey = publicKey }

  static async load(userId: string): Promise<Signer> {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as { user: string; jwk: JsonWebKey } | null
      if (saved?.user === userId) return await Signer.from(await crypto.subtle.importKey('jwk', saved.jwk, algorithm, true, ['sign']), saved.jwk)
    } catch { /* A damaged key is simply replaced. */ }
    const pair = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']) as CryptoKeyPair, jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
    try { localStorage.setItem(storageKey, JSON.stringify({ user: userId, jwk })) } catch { /* Private browsing: the key lasts for this visit. */ }
    return Signer.from(pair.privateKey, jwk)
  }
  private static async from(key: CryptoKey, { kty, crv, x, y }: JsonWebKey) {
    const open = await crypto.subtle.importKey('jwk', { kty, crv, x, y }, algorithm, true, ['verify'])
    return new Signer(key, toText(await crypto.subtle.exportKey('raw', open)))
  }
  async seal(id: string, message: object): Promise<Envelope> {
    const b = JSON.stringify(message)
    return { i: id, b, s: toText(await crypto.subtle.sign(signing, this.key, text.encode(b))) }
  }
}

export const importPublicKey = (key: string) => crypto.subtle.importKey('raw', toBytes(key), algorithm, false, ['verify'])
export async function genuine(key: CryptoKey, { b, s }: Envelope) {
  try { return await crypto.subtle.verify(signing, key, toBytes(s), text.encode(b)) } catch { return false }
}

export interface Card { appearance: PlayerAppearance; key: CryptoKey; rev: number; /** Newest message seen, so an old one can't be played back. */ seq: number }

/** Looks up the cards of people in the room, a few at a time. */
export class Directory {
  private readonly cards = new Map<string, Card>()
  private readonly wanted = new Set<string>()
  /** When each person was last looked up, found or not, so nobody can make us ask over and over. */
  private readonly asked = new Map<string, number>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private readonly client: () => SupabaseClient | null
  private readonly changed: (id: string) => void
  constructor(client: () => SupabaseClient | null, changed: (id: string) => void) { this.client = client; this.changed = changed }

  get(id: string) { return this.cards.get(id) }

  ask(id: string, rev = 0) {
    const card = this.cards.get(id)
    if ((card && rev <= card.rev) || Date.now() - (this.asked.get(id) ?? 0) < (card ? 8000 : 15_000) || this.wanted.size >= 50) return
    this.wanted.add(id)
    this.timer ??= setTimeout(() => { this.timer = null; void this.fetch() }, 350)
  }

  private async fetch() {
    const ids = [...this.wanted], client = this.client()
    this.wanted.clear()
    if (!client || !ids.length) return
    if (this.asked.size > 400) this.asked.clear()
    for (const id of ids) this.asked.set(id, Date.now())
    const { data } = await client.rpc('who_is', { p_ids: ids })
    for (const row of (Array.isArray(data) ? data : []) as Record<string, unknown>[]) {
      if (typeof row.id !== 'string' || typeof row.signing_key !== 'string') continue
      try {
        const appearance: PlayerAppearance = {
          name: sanitizeName(row.display_name), avatar: sanitizeAvatar(row.avatar), skin: sanitizeSkin(row.skin),
          shirtColor: sanitizeColor(row.accent_color, SHIRT_PALETTE[0]), carColor: sanitizeColor(row.car_color, CAR_PALETTE[0]), bio: sanitizeBio(row.bio),
        }
        this.cards.set(row.id, { appearance, key: await importPublicKey(row.signing_key), rev: Number(row.rev) || 0, seq: this.cards.get(row.id)?.seq ?? 0 })
        this.changed(row.id)
      } catch { /* A key that doesn't parse leaves its owner unseen. */ }
    }
    if (this.cards.size > 300) for (const id of [...this.cards.keys()].slice(0, 100)) this.cards.delete(id)
  }

  clear() { if (this.timer !== null) clearTimeout(this.timer); this.timer = null; this.cards.clear(); this.wanted.clear(); this.asked.clear() }
}
