import { useSyncExternalStore } from 'react'
import { ensureAnonymousSession, getSupabaseClient, getSupabaseConfig } from './multiplayer/supabase-client'

export interface NewsItem { id: number; title: string; body: string; link: string; created_at: string }
/** Whether this browser can show notifications, and if not, what the visitor can do about it. */
export type AlertState = 'on' | 'off' | 'blocked' | 'home-screen' | 'other-browser' | 'unsupported'
export interface Wishes { news: boolean; friends: boolean }

const keep = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* Storage is optional. */ } }
const kept = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }

// ------------------------------------------------------------------ the list
let news: { items: NewsItem[]; ready: boolean; seen: number } = { items: [], ready: false, seen: Number(kept('ssn-news-seen')) || 0 }
const listeners = new Set<() => void>()
const change = (next: Partial<typeof news>) => { news = { ...news, ...next }; listeners.forEach((l) => l()) }
export const useNews = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => news)
export const unread = (state: typeof news) => state.items.some((item) => item.id > state.seen)

export async function loadNews() {
  const config = getSupabaseConfig()
  if (!config) return
  try {
    const answer = await fetch(`${config.url}/rest/v1/news?select=id,title,body,link,created_at&order=id.desc&limit=12`, { headers: { apikey: config.anonKey } })
    // Until the database part is set up there is no list, and the section says there is no news.
    if (!answer.ok) return
    const items = await answer.json() as NewsItem[]
    // What was posted before someone's first visit isn't new to them.
    if (kept('ssn-news-seen') === null) { news.seen = Math.max(0, ...items.map((i) => i.id)); keep('ssn-news-seen', String(news.seen)) }
    change({ items, ready: true })
  } catch { /* Offline. */ }
}
export function markSeen() {
  const last = Math.max(news.seen, ...news.items.map((i) => i.id))
  if (last === news.seen) return
  keep('ssn-news-seen', String(last))
  change({ seen: last })
}

// ------------------------------------------------------------------ notifications on this device
const wishesKey = 'ssn-alerts'
export const savedWishes = (): Wishes => { try { return { news: true, friends: true, ...JSON.parse(kept(wishesKey) ?? '{}') } } catch { return { news: true, friends: true } } }
const registration = async () => (await navigator.serviceWorker?.getRegistration()) ?? null
const call = async <T>(name: string, args?: object) => { const answer = await getSupabaseClient()?.rpc(name, args); return answer && !answer.error ? answer.data as T : null }
const functions = async <T>(body: object) => { const answer = await getSupabaseClient()?.functions.invoke('push', { body }); return answer && !answer.error ? answer.data as T : null }

export async function alertState(): Promise<AlertState> {
  const agent = navigator.userAgent, apple = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
  if (!('PushManager' in window) || !('Notification' in window) || !('serviceWorker' in navigator)) {
    if (/Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Snapchat|LinkedInApp/.test(agent)) return 'other-browser'
    return apple && !matchMedia('(display-mode: standalone)').matches ? 'home-screen' : 'unsupported'
  }
  if (Notification.permission === 'denied') return 'blocked'
  return Notification.permission === 'granted' && (await (await registration())?.pushManager.getSubscription()) ? 'on' : 'off'
}

const same = (a: ArrayBuffer | null, b: Uint8Array) => { const x = a && new Uint8Array(a); return Boolean(x && x.length === b.length && x.every((v, i) => v === b[i])) }
const bytes = (value: string) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

/** Call from a tap: browsers only ask people who have just pressed something. */
export async function turnOn(wishes: Wishes): Promise<{ ok: boolean; error?: string }> {
  if (await Notification.requestPermission() !== 'granted') return { ok: false, error: 'Your browser said no. You can allow notifications for this site in its settings.' }
  const later = { ok: false, error: 'That did not work. Check your connection and try again.' }
  try {
    const client = getSupabaseClient(), place = await registration()
    if (!client || !place || !(await ensureAnonymousSession(client))) return later
    const key = (await call<{ key: string | null }>('push_me'))?.key ?? (await functions<{ key?: string }>({ do: 'setup' }))?.key
    if (!key) return { ok: false, error: 'Notifications are not ready yet. Try again later.' }
    const applicationServerKey = bytes(key)
    let device = await place.pushManager.getSubscription()
    if (device && !same(device.options.applicationServerKey, applicationServerKey)) { await device.unsubscribe(); device = null }
    device ??= await place.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
    const { endpoint, keys } = device.toJSON()
    const saved = await call<{ ok: boolean }>('push_save', { p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth, p_news: wishes.news, p_friends: wishes.friends })
    if (!saved?.ok) { await device.unsubscribe(); return later }
    keep(wishesKey, JSON.stringify(wishes)); keep('ssn-alerts-at', String(Date.now()))
    return { ok: true }
  } catch (error) { console.warn(error); return later }
}

export async function turnOff() {
  const device = await (await registration())?.pushManager.getSubscription()
  if (!device) return
  await call('push_forget', { p_endpoint: device.endpoint })
  await device.unsubscribe()
}

/** Browsers change a device's address now and then, so it is saved again once a week. */
export async function keepFresh() {
  if (Date.now() - Number(kept('ssn-alerts-at') ?? Date.now()) > 7 * 864e5 && await alertState() === 'on') await turnOn(savedWishes())
}

// ------------------------------------------------------------------ friends
const quietKey = 'ssn-arrive-quietly', arrivedKey = 'ssn-arrived-at'
export const arrivesQuietly = () => kept(quietKey) === 'yes'
export const setArrivesQuietly = (quiet: boolean) => keep(quietKey, quiet ? 'yes' : 'no')
/** Lets friends who asked for it know we are here. The server limits this too. */
export function tellFriends() {
  if (arrivesQuietly() || Date.now() - Number(kept(arrivedKey) ?? 0) < 3 * 36e5) return
  keep(arrivedKey, String(Date.now()))
  void functions({ do: 'here' }).catch(() => {})
}

// ------------------------------------------------------------------ for the team
/** Only looks when this browser already has a sign-in, so opening the section creates no accounts. */
export async function senderInfo(): Promise<{ sender: boolean; devices: number }> {
  const session = (await getSupabaseClient()?.auth.getSession())?.data.session
  const me = session && await call<{ sender: boolean; devices: number | null }>('push_me')
  return { sender: Boolean(me && me.sender), devices: (me && me.devices) || 0 }
}
export async function becomeSender(code: string): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient()
  if (!client || !(await ensureAnonymousSession(client))) return { ok: false, error: 'No connection. Try again.' }
  return await call<{ ok: boolean; error?: string }>('become_sender', { p_code: code }) ?? { ok: false, error: 'No connection. Try again.' }
}
export const publish = async (title: string, body: string, link: string) => await call<{ ok: boolean; id?: number; error?: string }>('publish_news', { p_title: title, p_body: body, p_link: link }) ?? { ok: false, error: 'No connection. Nothing was sent.' }
export const withdraw = (id: number) => call<boolean>('withdraw_news', { p_id: id })

/** The server sends to a few hundred at a time and remembers who has had it, so stopping halfway and going on is safe. */
export async function deliver(id: number, onProgress: (sent: number, left: number) => void): Promise<{ sent: number; done: boolean }> {
  let sent = 0
  for (let round = 0; round < 500; round++) {
    const answer = await functions<{ ok: boolean; sent: number; left: number }>({ do: 'news', id })
    if (!answer?.ok) return { sent, done: false }
    sent += answer.sent
    onProgress(sent, answer.left)
    if (!answer.left) return { sent, done: true }
  }
  return { sent, done: false }
}
