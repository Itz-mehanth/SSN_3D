import type { SupabaseClient } from '@supabase/supabase-js'
import { sanitizeName } from './types.ts'

export interface FriendRequestRecord {
  id: string
  sender_id: string
  recipient_id: string
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled'
  created_at: string
  other_name?: string
}

export interface FriendshipRecord {
  id: string
  friend_id: string
  friend_name: string
  created_at: string
}

export type ReportCategory =
  | 'harassment'
  | 'offensive_username'
  | 'spam'
  | 'inappropriate_messages'
  | 'cheating'
  | 'other'

const MUTED_STORAGE_KEY = 'ssn-world-muted-v1'
const BLOCKED_STORAGE_KEY = 'ssn-world-blocked-v1'

export function loadLocalSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return new Set()
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === 'string')) : new Set()
  } catch {
    return new Set()
  }
}

export function saveLocalSet(key: string, set: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]))
  } catch {
    // Ignore storage errors.
  }
}

export { MUTED_STORAGE_KEY, BLOCKED_STORAGE_KEY }

export async function fetchBlockedIds(client: SupabaseClient | null, userId: string): Promise<Set<string>> {
  const local = loadLocalSet(BLOCKED_STORAGE_KEY)
  if (!client || !userId || userId.startsWith('peer-')) return local
  try {
    const { data, error } = await client
      .from('player_blocks')
      .select('blocked_id')
      .eq('blocker_id', userId)
    if (error || !data) return local
    const merged = new Set([...local, ...data.map((r) => r.blocked_id as string)])
    saveLocalSet(BLOCKED_STORAGE_KEY, merged)
    return merged
  } catch {
    return local
  }
}

/** What every server function answers with. */
interface Answer { ok: boolean; error?: string }
async function ask(client: SupabaseClient | null, name: string, args: Record<string, unknown>): Promise<Answer> {
  if (!client) return { ok: false, error: 'You are offline.' }
  try {
    const { data, error } = await client.rpc(name, args)
    if (error) return { ok: false, error: 'That did not work. Try again in a moment.' }
    return data && typeof data === 'object' ? data as Answer : { ok: Boolean(data) }
  } catch {
    return { ok: false, error: 'That did not work. Check your connection.' }
  }
}
const signedIn = (userId: string) => Boolean(userId) && !userId.startsWith('peer-')

export async function blockPlayer(client: SupabaseClient | null, userId: string, targetId: string): Promise<boolean> {
  if (!targetId || targetId === userId) return false
  const local = loadLocalSet(BLOCKED_STORAGE_KEY)
  local.add(targetId)
  saveLocalSet(BLOCKED_STORAGE_KEY, local)
  return signedIn(userId) ? (await ask(client, 'block_player', { p_id: targetId })).ok : true
}

export async function unblockPlayer(
  client: SupabaseClient | null,
  userId: string,
  targetId: string,
): Promise<boolean> {
  const local = loadLocalSet(BLOCKED_STORAGE_KEY)
  local.delete(targetId)
  saveLocalSet(BLOCKED_STORAGE_KEY, local)
  if (!client || !userId || userId.startsWith('peer-')) return true
  try {
    const { error } = await client
      .from('player_blocks')
      .delete()
      .eq('blocker_id', userId)
      .eq('blocked_id', targetId)
    return !error
  } catch {
    return false
  }
}

/** The server adds what the person last said, so a report can't be made up. */
export async function submitPlayerReport(client: SupabaseClient | null, userId: string, reportedId: string, category: ReportCategory, details: string): Promise<Answer> {
  if (!reportedId || reportedId === userId) return { ok: false, error: 'You can’t report yourself.' }
  if (!signedIn(userId)) return { ok: false, error: 'You are offline, so the report was not sent.' }
  return ask(client, 'report_player', { p_id: reportedId, p_category: category, p_details: details })
}

export async function fetchSocialGraph(
  client: SupabaseClient | null,
  userId: string,
): Promise<{ friends: FriendshipRecord[]; requests: FriendRequestRecord[] }> {
  if (!client || !userId || userId.startsWith('peer-')) {
    return { friends: [], requests: [] }
  }
  try {
    const [{ data: reqRows }, { data: friendRows }] = await Promise.all([
      client
        .from('friend_requests')
        .select('id, sender_id, recipient_id, status, created_at')
        .eq('status', 'pending')
        .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`),
      client
        .from('friendships')
        .select('id, user_a, user_b, created_at')
        .or(`user_a.eq.${userId},user_b.eq.${userId}`),
    ])

    const otherIds = new Set<string>()
    for (const r of reqRows ?? []) {
      otherIds.add(r.sender_id === userId ? r.recipient_id : r.sender_id)
    }
    for (const f of friendRows ?? []) {
      otherIds.add(f.user_a === userId ? f.user_b : f.user_a)
    }

    const names = new Map<string, string>()
    if (otherIds.size > 0) {
      const { data } = await client.rpc('who_is', { p_ids: [...otherIds].slice(0, 50) })
      const profiles = (Array.isArray(data) ? data : []) as { id: string; display_name: string }[]
      for (const p of profiles) {
        names.set(p.id, sanitizeName(p.display_name))
      }
    }

    const requests: FriendRequestRecord[] = (reqRows ?? []).map((r) => {
      const otherId = r.sender_id === userId ? r.recipient_id : r.sender_id
      return {
        id: r.id as string,
        sender_id: r.sender_id as string,
        recipient_id: r.recipient_id as string,
        status: r.status as FriendRequestRecord['status'],
        created_at: r.created_at as string,
        other_name: names.get(otherId) ?? 'Explorer',
      }
    })

    const friends: FriendshipRecord[] = (friendRows ?? []).map((f) => {
      const friendId = f.user_a === userId ? (f.user_b as string) : (f.user_a as string)
      return {
        id: f.id as string,
        friend_id: friendId,
        friend_name: names.get(friendId) ?? 'Explorer',
        created_at: f.created_at as string,
      }
    })

    return { friends, requests }
  } catch {
    return { friends: [], requests: [] }
  }
}

export async function sendFriendRequest(client: SupabaseClient | null, userId: string, recipientId: string): Promise<Answer> {
  if (!signedIn(userId)) return { ok: false, error: 'You are offline.' }
  if (!recipientId || recipientId === userId) return { ok: false, error: 'You can’t add yourself.' }
  return ask(client, 'send_friend_request', { p_to: recipientId })
}

export const respondFriendRequest = (client: SupabaseClient | null, requestId: string, action: 'accepted' | 'rejected' | 'cancelled') =>
  ask(client, 'respond_friend_request', { p_request_id: requestId, p_action: action })

export const sayNearby = (client: SupabaseClient | null, room: number, text: string, x: number, z: number) =>
  ask(client, 'say', { p_room: room, p_text: text, p_x: x, p_z: z }) as Promise<Answer & { id?: string; text?: string }>

export async function removeFriendship(
  client: SupabaseClient | null,
  friendshipId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!client) return { ok: false, error: 'Offline.' }
  try {
    const { error } = await client.from('friendships').delete().eq('id', friendshipId)
    if (error) return { ok: false, error: 'That did not work. Try again in a moment.' }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Failed to remove friend.' }
  }
}
