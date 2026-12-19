import type { RealtimeChannel } from '@supabase/supabase-js'
import { ensureAnonymousSession, getSupabaseClient } from './supabase-client'
import { loadPlayerProfile, markOnboardingCompleted, savePlayerProfile } from './profiles'
import {
  BLOCKED_STORAGE_KEY,
  MUTED_STORAGE_KEY,
  blockPlayer,
  claimVehicleSeat,
  fetchBlockedIds,
  fetchSocialGraph,
  loadLocalSet,
  releaseVehicleSeat,
  removeFriendship,
  respondFriendRequest,
  saveLocalSet,
  sendFriendRequest,
  submitPlayerReport,
  unblockPlayer,
  type FriendRequestRecord,
  type FriendshipRecord,
  type ReportCategory,
} from './social-service'
import {
  EMOTE_OPTIONS,
  createDefaultAppearance,
  saveAppearance,
  validateChatPayload,
  validateEmotePayload,
  validateHornPayload,
  validateMovePayload,
  type ActiveEmote,
  type ChatMessage,
  type ChatPayload,
  type ConnectionStatus,
  type EmoteId,
  type EmotePayload,
  type HornPayload,
  type MultiplayerSnapshot,
  type PlayerAppearance,
  type PlayerMovePayload,
  type RemotePlayerState,
} from './types'

const CHANNEL_NAME = 'ssn-campus-main'
const MOVE_INTERVAL_MS = 100 // 10 Hz max while moving
const IDLE_HEARTBEAT_MS = 2000 // 0.5 Hz when stationary
const STALE_PLAYER_MS = 15_000
const CLEANUP_INTERVAL_MS = 3000
const MAX_INCOMING_PER_SEC = 25
const SPEECH_BUBBLE_MS = 6500
const MAX_CHAT_HISTORY = 80

export interface SocialSnapshot {
  needsOnboarding: boolean
  chatRadiusM: number
  chatMessages: ChatMessage[]
  friends: FriendshipRecord[]
  friendRequests: FriendRequestRecord[]
  blockedIds: string[]
  mutedIds: string[]
  hornCount: number
  lastHornAt: number
}

type Listener = (snapshot: MultiplayerSnapshot) => void
type SocialListener = (social: SocialSnapshot) => void

export class MultiplayerManager {
  readonly players = new Map<string, RemotePlayerState>()
  readonly speechBubbles = new Map<string, { text: string; expiresAt: number }>()
  localEmote: ActiveEmote | null = null
  localPosition: { x: number; z: number } = { x: 0, z: 0 }

  private status: ConnectionStatus = 'offline'
  private localId = ''
  private appearance: PlayerAppearance
  private needsOnboarding = false
  private channel: RealtimeChannel | null = null
  private localBroadcast: BroadcastChannel | null = null
  private listeners = new Set<Listener>()
  private socialListeners = new Set<SocialListener>()
  private seq = 0
  private emoteSeq = 0
  private lastSentAt = 0
  private lastSentMode: 'walk' | 'drive' | null = null
  private lastSentState: string | null = null
  private messagesSent = 0
  private messagesReceived = 0
  private rateLimits = new Map<string, { windowStart: number; count: number }>()
  private cleanupTimer: number | null = null
  private reconnectTimer: number | null = null
  private reconnectAttempt = 0
  private disposed = false

  // Social & chat state
  private chatRadiusM = 30
  private chatMessages: ChatMessage[] = []
  private chatTimestamps: number[] = []
  private lastChatText = ''
  private lastChatAt = 0
  private friends: FriendshipRecord[] = []
  private friendRequests: FriendRequestRecord[] = []
  private blockedIds = new Set<string>()
  private mutedIds = new Set<string>()
  private hornCount = 0
  private lastHornAt = 0

  private onUnload = () => {
    if (this.localBroadcast) {
      try {
        this.localBroadcast.postMessage({ type: 'leave', payload: this.localId })
      } catch {
        // Ignore errors during page unload.
      }
    }
    const client = getSupabaseClient()
    if (client && this.localId && !this.localId.startsWith('peer-')) {
      void releaseVehicleSeat(client, this.localId)
    }
  }

  constructor() {
    this.localId = this.getOrCreateLocalFallbackId()
    this.appearance = createDefaultAppearance(this.localId)
    this.mutedIds = loadLocalSet(MUTED_STORAGE_KEY)
    this.blockedIds = loadLocalSet(BLOCKED_STORAGE_KEY)
  }

  private getOrCreateLocalFallbackId(): string {
    try {
      const key = 'ssn-world-local-peer-id'
      const existing = sessionStorage.getItem(key)
      if (existing && existing.length >= 8) return existing
      const id = `peer-${crypto.randomUUID()}`
      sessionStorage.setItem(key, id)
      return id
    } catch {
      return `peer-${Math.random().toString(36).slice(2, 12)}`
    }
  }

  getLocalId(): string {
    return this.localId
  }

  getAppearance(): PlayerAppearance {
    return this.appearance
  }

  async updateProfile(next: Partial<PlayerAppearance>): Promise<{ ok: boolean; error?: string }> {
    const merged = saveAppearance({ ...this.appearance, ...next })
    this.appearance = merged
    this.needsOnboarding = false
    this.lastSentState = null
    const client = getSupabaseClient()
    const res = await savePlayerProfile(client, this.localId, merged)
    if (this.channel && this.status === 'connected') {
      void this.channel.track({
        id: this.localId,
        name: this.appearance.name,
        shirtColor: this.appearance.shirtColor,
        joinedAt: Date.now(),
      })
    }
    this.emit()
    this.emitSocial()
    return res.error ? { ok: false, error: res.error } : { ok: true }
  }

  skipOnboarding() {
    markOnboardingCompleted()
    this.needsOnboarding = false
    this.emitSocial()
  }

  setAppearance(next: Partial<PlayerAppearance>) {
    void this.updateProfile(next)
  }

  getSnapshot(): MultiplayerSnapshot {
    const list = Array.from(this.players.values())
      .filter((p) => !this.blockedIds.has(p.id))
      .map((p) => ({
        id: p.id,
        name: p.target.appearance.name,
        mode: p.target.mode,
        avatar: p.target.appearance.avatar,
        skin: p.target.appearance.skin,
        shirtColor: p.target.appearance.shirtColor,
        carColor: p.target.appearance.carColor,
        bio: p.target.appearance.bio,
        x: p.target.x,
        z: p.target.z,
        vehicleActive: Boolean(p.target.vehicle?.active),
        vehicleId: p.target.vehicle?.vehicleId ?? `veh-${p.id}`,
        passengerId: p.target.vehicle?.passengerId ?? null,
      }))
    return {
      status: this.status,
      localId: this.localId,
      onlineCount: this.status === 'connected' ? list.length + 1 : 1,
      players: list,
      messagesSent: this.messagesSent,
      messagesReceived: this.messagesReceived,
    }
  }

  getSocialSnapshot(): SocialSnapshot {
    return {
      needsOnboarding: this.needsOnboarding,
      chatRadiusM: this.chatRadiusM,
      chatMessages: this.chatMessages,
      friends: this.friends,
      friendRequests: this.friendRequests,
      blockedIds: [...this.blockedIds],
      mutedIds: [...this.mutedIds],
      hornCount: this.hornCount,
      lastHornAt: this.lastHornAt,
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    listener(this.getSnapshot())
    return () => this.listeners.delete(listener)
  }

  subscribeSocial(listener: SocialListener): () => void {
    this.socialListeners.add(listener)
    listener(this.getSocialSnapshot())
    return () => this.socialListeners.delete(listener)
  }

  private emit() {
    const snap = this.getSnapshot()
    for (const listener of this.listeners) listener(snap)
  }

  private emitSocial() {
    const snap = this.getSocialSnapshot()
    for (const listener of this.socialListeners) listener(snap)
  }

  private setStatus(status: ConnectionStatus) {
    if (this.status === status) return
    this.status = status
    this.emit()
  }

  async connect() {
    if (this.disposed) return
    this.startCleanupLoop()
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', this.onUnload)
      window.addEventListener('beforeunload', this.onUnload)
    }

    const localMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('multiplayer') === 'local'

    if (localMode && typeof BroadcastChannel !== 'undefined') {
      const profile = await loadPlayerProfile(null, this.localId)
      this.appearance = profile.appearance
      this.needsOnboarding = profile.isNew
      this.emitSocial()
      this.connectLocalChannel()
      return
    }

    const client = getSupabaseClient()
    if (!client) {
      const profile = await loadPlayerProfile(null, this.localId)
      this.appearance = profile.appearance
      this.needsOnboarding = profile.isNew
      this.emitSocial()
      this.setStatus('fallback')
      return
    }

    this.setStatus('connecting')
    const userId = await ensureAnonymousSession(client)
    if (this.disposed) return
    if (!userId) {
      this.scheduleReconnect()
      return
    }
    this.localId = userId

    const [profileRes, blocked] = await Promise.all([
      loadPlayerProfile(client, userId),
      fetchBlockedIds(client, userId),
    ])
    if (this.disposed) return
    this.appearance = profileRes.appearance
    this.needsOnboarding = profileRes.isNew
    this.blockedIds = blocked
    void this.refreshSocialGraph()

    const channel = client.channel(CHANNEL_NAME, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: this.localId },
      },
    })

    channel
      .on('broadcast', { event: 'move' }, ({ payload }) => this.handleIncomingMove(payload))
      .on('broadcast', { event: 'chat' }, ({ payload }) => this.handleIncomingChat(payload))
      .on('broadcast', { event: 'emote' }, ({ payload }) => this.handleIncomingEmote(payload))
      .on('broadcast', { event: 'horn' }, ({ payload }) => this.handleIncomingHorn(payload))
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{ id?: string }>()
        const nextIds = new Set<string>()
        for (const [key, entries] of Object.entries(state)) {
          if (key && key !== this.localId) nextIds.add(key)
          for (const entry of entries) {
            if (entry.id && entry.id !== this.localId) nextIds.add(entry.id)
          }
        }
        let removed = false
        for (const id of this.players.keys()) {
          if (!nextIds.has(id)) {
            this.players.delete(id)
            removed = true
          }
        }
        if (removed) this.emit()
      })
      .on('presence', { event: 'leave' }, ({ key }) => {
        if (key && this.players.delete(key)) {
          this.emit()
        }
      })

    this.channel = channel
    channel.subscribe(async (status) => {
      if (this.disposed) return
      if (status === 'SUBSCRIBED') {
        this.reconnectAttempt = 0
        this.setStatus('connected')
        try {
          await channel.track({
            id: this.localId,
            name: this.appearance.name,
            shirtColor: this.appearance.shirtColor,
            joinedAt: Date.now(),
          })
        } catch {
          // Presence track failure does not block broadcast.
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.cleanupSupabaseChannel()
        this.scheduleReconnect()
      }
    })
  }

  private connectLocalChannel() {
    this.setStatus('connecting')
    const bc = new BroadcastChannel('ssn-campus-local')
    bc.onmessage = (event) => {
      const msg = event.data as { type?: string; payload?: unknown }
      if (msg?.type === 'move') this.handleIncomingMove(msg.payload)
      else if (msg?.type === 'chat') this.handleIncomingChat(msg.payload)
      else if (msg?.type === 'emote') this.handleIncomingEmote(msg.payload)
      else if (msg?.type === 'horn') this.handleIncomingHorn(msg.payload)
      else if (msg?.type === 'leave' && typeof msg.payload === 'string') {
        if (this.players.delete(msg.payload)) this.emit()
      }
    }
    this.localBroadcast = bc
    this.setStatus('connected')
  }

  private scheduleReconnect() {
    if (this.disposed || this.reconnectTimer !== null) return
    if (this.reconnectAttempt >= 6) {
      this.setStatus('fallback')
      return
    }
    this.setStatus('reconnecting')
    const delay = Math.min(15_000, 1000 * 2 ** this.reconnectAttempt)
    this.reconnectAttempt++
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null
      void this.connect()
    }, delay)
  }

  private startCleanupLoop() {
    if (this.cleanupTimer !== null) return
    this.cleanupTimer = window.setInterval(() => {
      const now = performance.now()
      let changed = false
      for (const [id, player] of this.players) {
        if (now - player.lastSeenAt > STALE_PLAYER_MS) {
          this.players.delete(id)
          changed = true
        }
      }
      const wallNow = Date.now()
      for (const [id, bubble] of this.speechBubbles) {
        if (wallNow > bubble.expiresAt) this.speechBubbles.delete(id)
      }
      if (changed) this.emit()
    }, CLEANUP_INTERVAL_MS)
  }

  private broadcastEvent(event: 'move' | 'chat' | 'emote' | 'horn', payload: unknown) {
    if (this.status !== 'connected') return
    this.messagesSent++
    if (this.localBroadcast) {
      this.localBroadcast.postMessage({ type: event, payload })
      return
    }
    if (this.channel) {
      void this.channel.send({ type: 'broadcast', event, payload })
    }
  }

  private checkRateLimit(senderId: string): boolean {
    const now = performance.now()
    const rate = this.rateLimits.get(senderId) ?? { windowStart: now, count: 0 }
    if (now - rate.windowStart > 1000) {
      rate.windowStart = now
      rate.count = 0
    }
    rate.count++
    this.rateLimits.set(senderId, rate)
    return rate.count <= MAX_INCOMING_PER_SEC
  }

  private handleIncomingMove(raw: unknown) {
    const payload = validateMovePayload(raw)
    if (!payload || payload.id === this.localId || this.blockedIds.has(payload.id)) return
    if (!this.checkRateLimit(payload.id)) return

    const now = performance.now()
    const existing = this.players.get(payload.id)
    if (existing && payload.seq <= existing.lastSeq && now - existing.lastSeenAt < 5000) {
      return
    }

    this.messagesReceived++
    if (!existing) {
      this.players.set(payload.id, {
        id: payload.id,
        lastSeq: payload.seq,
        lastSeenAt: now,
        lastEmoteSeq: 0,
        activeEmote: null,
        target: payload,
        current: {
          x: payload.x,
          y: payload.y,
          z: payload.z,
          yaw: payload.yaw,
          speed: payload.speed,
          carX: payload.vehicle?.x ?? payload.x,
          carY: payload.vehicle?.y ?? payload.y,
          carZ: payload.vehicle?.z ?? payload.z,
          carYaw: payload.vehicle?.yaw ?? payload.yaw,
          carSpeed: payload.vehicle?.speed ?? 0,
        },
      })
      this.emit()
    } else {
      const metaChanged =
        existing.target.appearance.name !== payload.appearance.name ||
        existing.target.appearance.avatar !== payload.appearance.avatar ||
        existing.target.appearance.skin !== payload.appearance.skin ||
        existing.target.appearance.shirtColor !== payload.appearance.shirtColor ||
        existing.target.mode !== payload.mode ||
        existing.target.vehicle?.passengerId !== payload.vehicle?.passengerId
      existing.lastSeq = payload.seq
      existing.lastSeenAt = now
      existing.target = payload
      if (metaChanged) this.emit()
    }
  }

  // Note: Client-side proximity filtering is a presentation feature, not a privacy boundary.
  private handleIncomingChat(raw: unknown) {
    const payload = validateChatPayload(raw)
    if (!payload || payload.senderId === this.localId) return
    if (this.blockedIds.has(payload.senderId) || this.mutedIds.has(payload.senderId)) return
    if (!this.checkRateLimit(`chat:${payload.senderId}`)) return

    const dist = Math.hypot(payload.x - this.localPosition.x, payload.z - this.localPosition.z)
    if (dist > this.chatRadiusM) return

    this.messagesReceived++
    const expiresAt = Date.now() + SPEECH_BUBBLE_MS
    this.speechBubbles.set(payload.senderId, { text: payload.text, expiresAt })
    this.chatMessages = [
      ...this.chatMessages.slice(-(MAX_CHAT_HISTORY - 1)),
      { ...payload, expiresAt },
    ]
    this.emitSocial()
  }

  private handleIncomingEmote(raw: unknown) {
    const payload = validateEmotePayload(raw)
    if (!payload || payload.playerId === this.localId || this.blockedIds.has(payload.playerId)) return
    const remote = this.players.get(payload.playerId)
    if (!remote || payload.seq <= remote.lastEmoteSeq) return
    remote.lastEmoteSeq = payload.seq
    remote.activeEmote = {
      emote: payload.emote,
      seq: payload.seq,
      startedAt: Date.now(),
      durationMs: payload.durationMs,
    }
  }

  private handleIncomingHorn(raw: unknown) {
    const payload = validateHornPayload(raw)
    if (!payload || payload.senderId === this.localId || this.blockedIds.has(payload.senderId)) return
    this.hornCount++
    this.lastHornAt = Date.now()
    this.emitSocial()
  }

  setChatRadius(radiusM: number) {
    this.chatRadiusM = Math.max(10, Math.min(100, radiusM))
    this.emitSocial()
  }

  sendChatMessage(rawText: string): { ok: boolean; error?: string } {
    const text = rawText.replace(/[\r\n\t]+/g, ' ').trim()
    if (!text) return { ok: false, error: 'Enter a message.' }
    if (text.length > 160) return { ok: false, error: 'Message exceeds 160 characters.' }

    const now = Date.now()
    if (now - this.lastChatAt < 1000) {
      return { ok: false, error: 'Wait 1 second between messages.' }
    }
    this.chatTimestamps = this.chatTimestamps.filter((t) => now - t < 10_000)
    if (this.chatTimestamps.length >= 5) {
      return { ok: false, error: 'Rate limit: max 5 messages per 10 seconds.' }
    }
    if (text === this.lastChatText && now - this.lastChatAt < 4000) {
      return { ok: false, error: 'Duplicate message ignored.' }
    }

    this.lastChatAt = now
    this.lastChatText = text
    this.chatTimestamps.push(now)

    const payload: ChatPayload = {
      id: `msg-${this.localId.slice(0, 6)}-${now}`,
      senderId: this.localId,
      senderName: this.appearance.name,
      text,
      x: this.localPosition.x,
      z: this.localPosition.z,
      ts: now,
    }
    const expiresAt = now + SPEECH_BUBBLE_MS
    this.speechBubbles.set(this.localId, { text, expiresAt })
    this.chatMessages = [
      ...this.chatMessages.slice(-(MAX_CHAT_HISTORY - 1)),
      { ...payload, expiresAt },
    ]
    this.emitSocial()

    if (this.status === 'connected') {
      this.broadcastEvent('chat', payload)
    }
    return { ok: true }
  }

  triggerEmote(emote: EmoteId) {
    const option = EMOTE_OPTIONS.find((e) => e.id === emote)
    if (!option) return
    this.emoteSeq++
    const now = Date.now()
    this.localEmote = {
      emote,
      seq: this.emoteSeq,
      startedAt: now,
      durationMs: option.durationMs,
    }
    if (this.status === 'connected') {
      const payload: EmotePayload = {
        playerId: this.localId,
        emote,
        seq: this.emoteSeq,
        startTime: now,
        durationMs: option.durationMs,
      }
      this.broadcastEvent('emote', payload)
    }
  }

  sendHorn(vehicleId: string) {
    this.hornCount++
    this.lastHornAt = Date.now()
    this.emitSocial()
    if (this.status === 'connected') {
      const payload: HornPayload = {
        vehicleId,
        senderId: this.localId,
        ts: Date.now(),
      }
      this.broadcastEvent('horn', payload)
    }
  }

  async claimSeat(vehicleId: string, seatIndex: 0 | 1): Promise<boolean> {
    if (this.disposed || this.status !== 'connected' || !this.channel || this.localId.startsWith('peer-')) return false
    const client = getSupabaseClient()
    if (!client) return false
    const userId = this.localId
    const claimed = await claimVehicleSeat(client, userId, vehicleId, seatIndex)
    if (claimed && (this.disposed || this.status !== 'connected' || this.localId !== userId)) {
      await releaseVehicleSeat(client, userId, vehicleId)
      return false
    }
    return claimed
  }

  async releaseSeat(vehicleId?: string): Promise<void> {
    await releaseVehicleSeat(getSupabaseClient(), this.localId, vehicleId)
  }

  toggleMute(targetId: string) {
    if (this.mutedIds.has(targetId)) this.mutedIds.delete(targetId)
    else this.mutedIds.add(targetId)
    saveLocalSet(MUTED_STORAGE_KEY, this.mutedIds)
    this.emitSocial()
  }

  async blockUser(targetId: string) {
    await blockPlayer(getSupabaseClient(), this.localId, targetId)
    this.blockedIds.add(targetId)
    this.players.delete(targetId)
    this.speechBubbles.delete(targetId)
    this.emit()
    this.emitSocial()
  }

  async unblockUser(targetId: string) {
    await unblockPlayer(getSupabaseClient(), this.localId, targetId)
    this.blockedIds.delete(targetId)
    this.emitSocial()
  }

  async reportUser(targetId: string, category: ReportCategory, details: string) {
    return submitPlayerReport(getSupabaseClient(), this.localId, targetId, category, details, {
      position: this.localPosition,
      ts: Date.now(),
    })
  }

  async refreshSocialGraph() {
    const res = await fetchSocialGraph(getSupabaseClient(), this.localId)
    this.friends = res.friends
    this.friendRequests = res.requests
    this.emitSocial()
  }

  async addFriend(targetId: string) {
    const res = await sendFriendRequest(getSupabaseClient(), this.localId, targetId)
    if (res.ok) await this.refreshSocialGraph()
    return res
  }

  async respondToFriendRequest(requestId: string, action: 'accepted' | 'rejected' | 'cancelled') {
    const res = await respondFriendRequest(getSupabaseClient(), requestId, action)
    if (res.ok) await this.refreshSocialGraph()
    return res
  }

  async unfriend(friendshipId: string) {
    const res = await removeFriendship(getSupabaseClient(), friendshipId)
    if (res.ok) await this.refreshSocialGraph()
    return res
  }

  publishMovement(sample: Omit<PlayerMovePayload, 'id' | 'seq' | 'ts' | 'appearance'>) {
    this.localPosition = { x: sample.x, z: sample.z }
    if (this.status !== 'connected') return
    const now = performance.now()
    const moving =
      Math.abs(sample.speed) > 0.05 ||
      sample.airborne ||
      Math.abs(sample.vehicle?.speed ?? 0) > 0.05
    const stateChanged = sample.mode !== this.lastSentMode || sample.state !== this.lastSentState
    const interval = moving ? MOVE_INTERVAL_MS : IDLE_HEARTBEAT_MS

    if (!stateChanged && now - this.lastSentAt < interval) return

    this.lastSentAt = now
    this.lastSentMode = sample.mode
    this.lastSentState = sample.state
    this.seq++

    const payload: PlayerMovePayload = {
      ...sample,
      id: this.localId,
      seq: this.seq,
      ts: Date.now(),
      appearance: this.appearance,
    }
    this.broadcastEvent('move', payload)
  }

  private cleanupSupabaseChannel() {
    if (!this.channel) return
    const client = getSupabaseClient()
    if (client) {
      void client.removeChannel(this.channel)
    }
    this.channel = null
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    void this.releaseSeat()
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.onUnload)
      window.removeEventListener('beforeunload', this.onUnload)
    }
    if (this.cleanupTimer !== null) {
      clearInterval(this.cleanupTimer)
      this.cleanupTimer = null
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.localBroadcast) {
      this.localBroadcast.postMessage({ type: 'leave', payload: this.localId })
      this.localBroadcast.close()
      this.localBroadcast = null
    }
    this.cleanupSupabaseChannel()
    this.players.clear()
    this.listeners.clear()
    this.socialListeners.clear()
    this.setStatus('offline')
  }
}
