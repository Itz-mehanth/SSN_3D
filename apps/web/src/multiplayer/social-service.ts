import type { SupabaseClient } from '@supabase/supabase-js'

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

export async function blockPlayer(
  client: SupabaseClient | null,
  userId: string,
  targetId: string,
): Promise<boolean> {
  if (!targetId || targetId === userId) return false
  const local = loadLocalSet(BLOCKED_STORAGE_KEY)
  local.add(targetId)
  saveLocalSet(BLOCKED_STORAGE_KEY, local)
  if (!client || !userId || userId.startsWith('peer-')) return true
  try {
    const { error } = await client
      .from('player_blocks')
      .upsert({ blocker_id: userId, blocked_id: targetId }, { onConflict: 'blocker_id,blocked_id' })
    return !error
  } catch {
    return false
  }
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

export async function submitPlayerReport(
  client: SupabaseClient | null,
  userId: string,
  reportedId: string,
  category: ReportCategory,
  details: string,
  context: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string }> {
  if (!reportedId || reportedId === userId) return { ok: false, error: 'Cannot report yourself.' }
  const cleanDetails = details.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 300)
  if (!client || !userId || userId.startsWith('peer-')) {
    return { ok: true }
  }
  try {
    const { error } = await client.from('player_reports').insert({
      reporter_id: userId,
      reported_id: reportedId,
      category,
      details: cleanDetails,
      context,
    })
    if (error) return { ok: false, error: error.message }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Network error submitting report.' }
  }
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
      const { data: profiles } = await client
        .from('player_profiles')
        .select('id, display_name')
        .in('id', [...otherIds])
      for (const p of profiles ?? []) {
        names.set(p.id as string, p.display_name as string)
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

export async function sendFriendRequest(
  client: SupabaseClient | null,
  userId: string,
  recipientId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!client || !userId || userId.startsWith('peer-')) {
    return { ok: false, error: 'Friends require live Supabase connection.' }
  }
  if (!recipientId || recipientId === userId) {
    return { ok: false, error: 'Cannot send a friend request to yourself.' }
  }
  try {
    const { error } = await client.from('friend_requests').insert({
      sender_id: userId,
      recipient_id: recipientId,
      status: 'pending',
    })
    if (error) return { ok: false, error: error.message }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Failed to send friend request.' }
  }
}

export async function respondFriendRequest(
  client: SupabaseClient | null,
  requestId: string,
  action: 'accepted' | 'rejected' | 'cancelled',
): Promise<{ ok: boolean; error?: string }> {
  if (!client) return { ok: false, error: 'Offline.' }
  try {
    const { error } = await client.rpc('respond_friend_request', {
      p_request_id: requestId,
      p_action: action,
    })
    if (error) return { ok: false, error: error.message }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Failed to update friend request.' }
  }
}

export async function removeFriendship(
  client: SupabaseClient | null,
  friendshipId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!client) return { ok: false, error: 'Offline.' }
  try {
    const { error } = await client.from('friendships').delete().eq('id', friendshipId)
    if (error) return { ok: false, error: error.message }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Failed to remove friend.' }
  }
}

export async function claimVehicleSeat(
  client: SupabaseClient | null,
  userId: string,
  vehicleId: string,
  seatIndex: 0 | 1,
  vehicleType = 'campus-coupe',
): Promise<boolean> {
  if (!client || !userId || userId.startsWith('peer-')) return true
  try {
    const { data, error } = await client.rpc('claim_vehicle_seat', {
      p_vehicle_id: vehicleId,
      p_seat_index: seatIndex,
      p_vehicle_type: vehicleType,
    })
    if (error) return false
    return Boolean(data)
  } catch {
    return false
  }
}

export async function releaseVehicleSeat(
  client: SupabaseClient | null,
  userId: string,
  vehicleId?: string,
): Promise<void> {
  if (!client || !userId || userId.startsWith('peer-')) return
  try {
    await client.rpc('release_vehicle_seat', { p_vehicle_id: vehicleId ?? null })
  } catch {
    // Best-effort release.
  }
}
