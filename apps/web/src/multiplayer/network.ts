import type { RealtimeChannel } from '@supabase/supabase-js'
import type { Object3D } from 'three'
import { ensureAnonymousSession, getSupabaseClient } from './supabase-client'
import { enterCampus, hasCompletedOnboarding, markOnboardingCompleted } from './profiles'
import { Directory, Signer, genuine, playerId, readEnvelope } from './identity'
import { markOf, readInvite, sentBy } from './invite'
import {
  BLOCKED_STORAGE_KEY,
  MUTED_STORAGE_KEY,
  blockPlayer,
  fetchBlockedIds,
  fetchSocialGraph,
  loadLocalSet,
  removeFriendship,
  respondFriendRequest,
  saveLocalSet,
  sayNearby,
  sendFriendRequest,
  submitPlayerReport,
  unblockPlayer,
  type FriendRequestRecord,
  type FriendshipRecord,
  type ReportCategory,
} from './social-service'
import { asRide, rideName, type RideId } from '../rides'
import { tellFriends } from '../news'
import { judge, Stamina, type Blow, type BlowKind } from './clash'
import { BOARDING_SPEED, MAX_REMOVED, seating, seats, turnRate, type Rider } from './riding'
import {
  EMOTE_OPTIONS,
  createDefaultAppearance,
  saveAppearance,
  tidyText,
  validateChatPayload,
  validateEmotePayload,
  validateMovePayload,
  type ActiveEmote,
  type ChatMessage,
  type ChatPayload,
  type ConnectionStatus,
  type EmoteId,
  type EmotePayload,
  type MultiplayerSnapshot,
  type PlayerAppearance,
  type PlayerMovePayload,
  type RemotePlayerState,
} from './types'

/**
 * Every message is paid for once by its sender and once by each person who hears it, so a room of n people moving at
 * f updates a second costs n x n x f. `BUDGET` is what one room may spend a second; updates slow down as a room fills.
 * Supabase's free plan allows 100 a second for the whole project. On a bigger plan, set VITE_REALTIME_BUDGET higher.
 */
const BUDGET = Math.max(20, Number(import.meta.env.VITE_REALTIME_BUDGET) || 80)
const ROOM_SIZE = Math.max(12, Math.min(40, Math.round(Math.sqrt(BUDGET / 0.55))))
const ROOMS = 20 // the server's rules allow no others
/** Places kept in a full room for people who were invited into it. */
const GUESTS = 6
const HEARTBEAT_MS = 10_000
const STALE_PLAYER_MS = 45_000
const CLEANUP_INTERVAL_MS = 3000
const LEAVE_WHEN_HIDDEN_MS = 90_000
const SPEECH_BUBBLE_MS = 6500
const MAX_CHAT_HISTORY = 80
/** How far a signed message's clock may be from ours before it counts as an old one played back. */
const CLOCK_SLACK_MS = 30_000

export interface SocialSnapshot {
  needsOnboarding: boolean
  chatRadiusM: number
  chatMessages: ChatMessage[]
  friends: FriendshipRecord[]
  friendRequests: FriendRequestRecord[]
  blockedIds: string[]
  mutedIds: string[]
  /** Something to tell the player once, such as a name the server refused. */
  notice: string | null
  /** The friend whose link brought us here. */
  meeting: { state: 'waiting' } | { state: 'here'; id: string; name: string } | null
}

/** Where a vehicle is and who may get in, whether it is ours or someone else's. */
interface Host { ride: RideId; x: number; z: number; speed: number; closed: boolean; out: string[]; name: string; driving: boolean }
const openKey = 'ssn-take-passengers', peaceKey = 'ssn-peace'

type Listener = (snapshot: MultiplayerSnapshot) => void
type SocialListener = (social: SocialSnapshot) => void

/** Millimetres are plenty, and shorter messages leave room under the size limit. */
const trim = <T extends object>(values: T): T => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1000) / 1000 : v])) as T
const readSwitch = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }

export class MultiplayerManager {
  readonly players = new Map<string, RemotePlayerState>()
  readonly speechBubbles = new Map<string, { text: string; expiresAt: number }>()
  localEmote: ActiveEmote | null = null
  localPosition: { x: number; z: number } = { x: 0, z: 0 }

  /** Whose vehicle we are a passenger in. */
  riding: { id: string; since: number } | null = null
  /** The drawn vehicles, so passengers can be placed in them. */
  readonly vehicleObjects = new Map<string, Object3D>()
  /** Set by the player card; the drive scene acts on it. */
  wish: string | null = null
  /** Someone to be put next to; the drive scene does it and clears it. */
  visit: string | null = null
  private own = { ride: 'hatch' as RideId, x: 0, z: 0, speed: 0, driving: false, onFoot: false }
  private removed: string[] = []
  private takesPassengers = readSwitch(openKey) !== 'off'

  /** Blows that landed on us and are waiting for the drive scene to act on them. */
  readonly blows: { kind: BlowKind; vx: number; vz: number; by: RideId }[] = []
  readonly stamina = new Stamina()
  /** What others should see of us. */
  fight = { punch: 0, hurt: 0, down: false }
  private peace = readSwitch(peaceKey) === 'on'
  private blow: Blow | null = null
  private blowAt = 0
  private readonly struck = new Map<string, number>()
  private urgent = false

  private status: ConnectionStatus = 'offline'
  private localId = ''
  private appearance: PlayerAppearance
  private needsOnboarding = false
  private channel: RealtimeChannel | null = null
  private chatChannel: RealtimeChannel | null = null
  private localBroadcast: BroadcastChannel | null = null
  private listeners = new Set<Listener>()
  private socialListeners = new Set<SocialListener>()
  private room = 1
  /** The room to come back to: our friends are on their way there. */
  private homeRoom = 1
  private readonly invite = readInvite(window.location.search, ROOMS)
  private inviteFull = false
  private host: string | null = null
  private met = false
  private readonly checked = new Set<string>()
  private meeting: SocialSnapshot['meeting'] = null
  private signer: Signer | null = null
  private readonly directory = new Directory(getSupabaseClient, (id) => this.refreshCard(id))
  /** Who the server says is in this room. Messages from anyone else are ignored. */
  private present = new Set<string>()
  /** The latest move from people whose card is still on its way. */
  private readonly early = new Map<string, unknown>()
  /** Server time minus this device's time. */
  private clockOffset = 0
  private rev = 0
  /** The look the server has. */
  private saved: PlayerAppearance | null = null
  private seq = 0
  private lastSentAt = 0
  private lastSentMode: 'walk' | 'drive' | null = null
  private lastSentState: string | null = null
  private lastMoving = false
  private greetAt = 0
  private messagesSent = 0
  private messagesReceived = 0
  private rateLimits = new Map<string, { windowStart: number; count: number }>()
  private cleanupTimer: number | null = null
  private reconnectTimer: number | null = null
  private hiddenTimer: number | null = null
  private reconnectAttempt = 0
  private wanted = false
  private connecting = false
  private disposed = false

  // Social & chat state
  private chatRadiusM = 30
  private chatMessages: ChatMessage[] = []
  private chatTimestamps: number[] = []
  private lastChatAt = 0
  private friends: FriendshipRecord[] = []
  private friendRequests: FriendRequestRecord[] = []
  private blockedIds = new Set<string>()
  private mutedIds = new Set<string>()
  private notice: string | null = null

  private onUnload = () => {
    if (this.localBroadcast) {
      try {
        this.localBroadcast.postMessage({ type: 'leave', payload: this.localId })
      } catch {
        // Ignore errors during page unload.
      }
    }
  }

  /** A tab nobody is looking at gives its place back after a while and returns when it is opened again. */
  private onVisibility = () => {
    if (this.hiddenTimer !== null) { clearTimeout(this.hiddenTimer); this.hiddenTimer = null }
    if (document.hidden) this.hiddenTimer = window.setTimeout(() => { if (this.localBroadcast || !this.channel) return; this.leaveRoom(); this.setStatus('offline') }, LEAVE_WHEN_HIDDEN_MS)
    else if (this.wanted && this.status === 'offline') void this.connect()
  }

  constructor() {
    this.localId = this.getOrCreateLocalFallbackId()
    this.appearance = createDefaultAppearance(this.localId)
    this.needsOnboarding = !hasCompletedOnboarding()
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
    const before = this.appearance, merged = saveAppearance({ ...this.appearance, ...next })
    const client = getSupabaseClient()
    if (client && this.signer && this.status === 'connected' && !this.localBroadcast) {
      const res = await enterCampus(client, merged, this.signer.publicKey)
      if (!res.ok) { saveAppearance(before); return { ok: false, error: res.error } }
      this.rev = res.rev ?? this.rev
      this.saved = merged
    }
    markOnboardingCompleted()
    this.appearance = merged
    this.needsOnboarding = false
    this.lastSentState = null
    this.emit()
    this.emitSocial()
    return { ok: true }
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
        ...this.placeOf(p),
        vehicleActive: Boolean(p.target.vehicle?.active),
        vehicleId: p.target.vehicle?.vehicleId ?? `veh-${p.id}`,
        riding: p.target.riding ?? null,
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
      notice: this.notice,
      meeting: this.meeting,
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

  /** Safe to call again: it does nothing while a connection is up or on its way. */
  async connect() {
    if (this.disposed || this.connecting || this.channel || this.localBroadcast) return
    this.wanted = true
    this.connecting = true
    try { await this.open() } finally { this.connecting = false }
  }

  private async open() {
    this.startCleanupLoop()
    window.addEventListener('pagehide', this.onUnload)
    window.addEventListener('beforeunload', this.onUnload)
    document.addEventListener('visibilitychange', this.onVisibility)

    if (new URLSearchParams(window.location.search).get('multiplayer') === 'local' && typeof BroadcastChannel !== 'undefined') {
      this.connectLocalChannel()
      return
    }
    const client = getSupabaseClient()
    if (!client || !globalThis.crypto?.subtle) { this.setStatus('fallback'); return }

    this.setStatus('connecting')
    // The switches are read before signing in, so a closed campus creates no accounts.
    const { data: switches, error } = await client.from('site_switches').select('multiplayer').maybeSingle()
    if (this.disposed) return
    if (error && error.code !== 'PGRST205' && error.code !== '42P01') { this.scheduleReconnect(); return }
    // No switches means the server's safety rules are not set up yet, and without them nobody should meet strangers.
    if (!switches?.multiplayer) { this.setStatus('fallback'); return }

    const userId = await ensureAnonymousSession(client)
    if (this.disposed) return
    if (!userId) { this.scheduleReconnect(); return }
    this.localId = userId
    const signer = await Signer.load(userId)
    this.signer = signer
    if (!(await this.saveCard(signer))) { if (!this.disposed) this.scheduleReconnect(); return }
    this.blockedIds = await fetchBlockedIds(client, userId)
    void this.refreshSocialGraph().then(() => { if (this.friends.length) tellFriends() })
    await client.realtime.setAuth()
    if (!this.disposed) this.joinRoom(this.invite && !this.inviteFull ? this.invite.room : this.homeRoom)
    this.emitSocial()
  }

  /** Tells the server how this player looks. A name it refuses is swapped for a plain one. */
  private async saveCard(signer: Signer): Promise<boolean> {
    const client = getSupabaseClient()
    if (!client) return false
    let look = this.appearance, entered = await enterCampus(client, look, signer.publicKey)
    if (!entered.ok && entered.field === 'name') {
      this.notice = `The name “${look.name}” can’t be used here, so you got a new one. You can change it.`
      look = this.appearance = saveAppearance({ ...look, name: `Explorer-${1000 + Math.floor(Math.random() * 9000)}` })
      entered = await enterCampus(client, look, signer.publicKey)
      this.emitSocial()
    }
    if (!entered.ok || this.disposed) return false
    this.saved = look
    this.rev = entered.rev ?? 0
    this.clockOffset = this.rev ? this.rev - Date.now() : 0
    return true
  }

  /**
   * Joins this room, or the first with space. Both channels are private, so the server checks the sign-in at the door.
   * An invited friend, and whoever invited them, may also have one of the places kept for guests.
   */
  private joinRoom(room: number, first = true) {
    const client = getSupabaseClient()
    if (!client || this.disposed) return
    if (room > ROOMS) { this.setStatus('fallback'); return }
    this.leaveRoom()
    this.room = room
    const channel = client.channel(`ssn-campus-room-${room}`, { config: { private: true, broadcast: { self: false, ack: false }, presence: { key: this.localId } } })
    let settled = false
    const settle = () => {
      if (settled || this.channel !== channel || this.disposed) return
      settled = true
      const invited = first && this.invite?.room === room && !this.inviteFull
      if (this.present.size >= ROOM_SIZE + (invited || (first && room === this.homeRoom && room > 1) ? GUESTS : 0)) {
        if (invited) { this.inviteFull = true; this.tell('Your friend’s group is full, so you’re in the next one.') }
        this.joinRoom(first && room > 1 ? 1 : room + 1, false)
        return
      }
      this.reconnectAttempt = 0
      void channel.track({ at: Date.now() })
      const chat = this.chatChannel = client.channel(`ssn-campus-chat-${room}`, { config: { private: true, broadcast: { self: false, ack: false } } })
      chat.on('broadcast', { event: 'chat' }, ({ payload }) => this.handleIncomingChat(payload)).subscribe()
      this.setStatus('connected')
      this.expectHost()
      // Someone who picked a name while we were connecting is still known by the old one.
      if (this.saved !== this.appearance && this.signer) void this.saveCard(this.signer)
    }
    channel
      .on('broadcast', { event: 'move' }, ({ payload }) => void this.receive('move', payload))
      .on('broadcast', { event: 'emote' }, ({ payload }) => void this.receive('emote', payload))
      .on('presence', { event: 'sync' }, () => {
        if (this.channel !== channel) return
        const here = new Set(Object.keys(channel.presenceState()).filter((id) => id !== this.localId && playerId.test(id)).slice(0, ROOM_SIZE * 2))
        // Someone new can't see us until we next speak. Spread the hellos out so a full room doesn't all answer at once.
        if ([...here].some((id) => !this.present.has(id))) this.greetAt = performance.now() + 400 + Math.random() * 1200
        this.present = here
        for (const id of here) this.directory.ask(id)
        void this.lookForHost(here)
        let removed = false
        for (const id of this.players.keys()) if (!here.has(id)) { this.players.delete(id); removed = true }
        if (removed) this.emit()
        settle()
      })
    this.channel = channel
    channel.subscribe((status) => {
      if (this.disposed || this.channel !== channel) return
      if (status === 'SUBSCRIBED') window.setTimeout(settle, 2500)
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.leaveRoom()
        this.scheduleReconnect()
      }
    })
  }

  // ------------------------------------------------------------------ invites
  /** A link that brings friends into this room, right beside us. Null while we are not connected. */
  async inviteLink(base: string): Promise<string | null> {
    if (this.status !== 'connected' || !globalThis.crypto?.subtle) return null
    this.homeRoom = this.room
    return `${base}?meet=${this.room}-${await markOf(this.localId, this.now())}${this.localBroadcast ? '&multiplayer=local' : ''}`
  }

  /** Works out which of the people here sent the link we came by, and takes us to them once we can see them. */
  private async lookForHost(ids: Iterable<string>) {
    if (!this.invite || this.inviteFull || this.met) return
    for (const id of ids) {
      if (this.host || this.checked.has(id)) continue
      this.checked.add(id)
      if (await sentBy(this.invite, id, this.now())) this.host = id
    }
    const name = this.host && !this.blockedIds.has(this.host) && this.players.get(this.host)?.target.appearance.name
    if (!name || !this.host || this.met) return
    this.met = true
    // Whoever has already been told to look around is asked first, not moved in the middle of something.
    if (this.meeting) { this.meeting = { state: 'here', id: this.host, name }; this.emitSocial() }
    else this.goTo(this.host)
  }

  private expectHost() {
    if (this.invite && !this.inviteFull && !this.met) window.setTimeout(() => {
      if (this.disposed || this.met || this.inviteFull || this.meeting) return
      this.meeting = { state: 'waiting' }
      this.emitSocial()
    }, 9000)
  }

  goTo(id: string) {
    const name = this.players.get(id)?.target.appearance.name
    this.meeting = null
    if (name) this.visit = id
    this.tell(name ? `You’re with ${name}` : 'They’re not here right now.')
  }

  dismissMeeting() { if (this.meeting) { this.meeting = null; this.emitSocial() } }

  private leaveRoom() {
    const client = getSupabaseClient(), old = [this.channel, this.chatChannel]
    this.channel = this.chatChannel = null
    for (const channel of old) if (channel && client) void client.removeChannel(channel)
    this.present.clear()
    this.early.clear()
    if (this.players.size) { this.players.clear(); this.emit() }
  }

  private connectLocalChannel() {
    this.setStatus('connecting')
    const bc = new BroadcastChannel('ssn-campus-local')
    bc.onmessage = (event) => {
      const msg = event.data as { type?: string; payload?: unknown }
      if (msg?.type === 'move') this.handleIncomingMove(msg.payload)
      else if (msg?.type === 'chat') this.handleIncomingChat(msg.payload)
      else if (msg?.type === 'emote') this.handleIncomingEmote(msg.payload)
      else if (msg?.type === 'leave' && typeof msg.payload === 'string') {
        if (this.players.delete(msg.payload)) this.emit()
      }
    }
    this.localBroadcast = bc
    this.setStatus('connected')
    this.expectHost()
  }

  private scheduleReconnect() {
    if (this.disposed || this.reconnectTimer !== null) return
    if (this.reconnectAttempt >= 6) {
      this.setStatus('fallback')
      return
    }
    this.setStatus('reconnecting')
    // The random part stops everyone coming back in the same second after an outage.
    const delay = Math.min(30_000, 1000 * 2 ** this.reconnectAttempt) * (0.6 + Math.random() * 0.8)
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
      if (this.rateLimits.size > 200) this.rateLimits.clear()
      const wallNow = Date.now()
      for (const [id, bubble] of this.speechBubbles) {
        if (wallNow > bubble.expiresAt) this.speechBubbles.delete(id)
      }
      if (changed) this.emit()
    }, CLEANUP_INTERVAL_MS)
  }

  private broadcastEvent(event: 'move' | 'emote', payload: object) {
    if (this.status !== 'connected') return
    this.messagesSent++
    if (this.localBroadcast) {
      this.localBroadcast.postMessage({ type: event, payload })
      return
    }
    const { channel, signer } = this
    if (!channel || !signer) return
    // The room and the kind of message are signed too, so neither can be swapped.
    void signer.seal(this.localId, { ...payload, e: event, r: this.room, v: this.rev }).then((sealed) => {
      if (this.channel === channel) void channel.send({ type: 'broadcast', event, payload: sealed })
    })
  }

  private allow(who: string, perSecond: number): boolean {
    const now = performance.now()
    const rate = this.rateLimits.get(who) ?? { windowStart: now, count: 0 }
    if (now - rate.windowStart > 1000) {
      rate.windowStart = now
      rate.count = 0
    }
    rate.count++
    this.rateLimits.set(who, rate)
    return rate.count <= perSecond
  }

  /** Checks a message from another browser: right room, known person, their own signature, not a repeat. */
  private async receive(event: 'move' | 'emote', raw: unknown) {
    const sealed = readEnvelope(raw)
    if (!sealed || sealed.i === this.localId || !this.present.has(sealed.i) || this.blockedIds.has(sealed.i)) return
    if (!this.allow('everyone', 150)) return
    const card = this.directory.get(sealed.i)
    if (!card) {
      if (event === 'move' && (this.early.has(sealed.i) || this.early.size < 40)) this.early.set(sealed.i, raw)
      this.directory.ask(sealed.i)
      return
    }
    // Counted only once it is known to be theirs. Otherwise a stranger could use up someone's share with fakes and freeze them for everybody.
    if (!(await genuine(card.key, sealed)) || this.disposed || !this.allow(sealed.i, 14)) return
    let message: Record<string, unknown>
    try { message = JSON.parse(sealed.b) as Record<string, unknown> } catch { return }
    const { e, r, v, ts, seq } = message
    if (e !== event || r !== this.room || typeof ts !== 'number' || Math.abs(ts - Date.now() - this.clockOffset) > CLOCK_SLACK_MS) return
    if (typeof seq !== 'number' || !(seq > card.seq)) return
    card.seq = seq
    if (typeof v === 'number' && v > card.rev) this.directory.ask(sealed.i, v)
    if (event === 'move') this.handleIncomingMove({ ...message, id: sealed.i, appearance: card.appearance })
    else this.handleIncomingEmote({ ...message, playerId: sealed.i, startTime: ts })
  }

  /** Someone's card arrived or changed. */
  private refreshCard(id: string) {
    const early = this.early.get(id)
    if (early) { this.early.delete(id); void this.receive('move', early) }
    const player = this.players.get(id), card = this.directory.get(id)
    if (!player || !card) return
    player.target = { ...player.target, appearance: card.appearance }
    this.emit()
  }

  private handleIncomingMove(raw: unknown) {
    const payload = validateMovePayload(raw)
    if (!payload || payload.id === this.localId || this.blockedIds.has(payload.id)) return

    const now = performance.now()
    const existing = this.players.get(payload.id)
    if (existing && payload.seq <= existing.lastSeq && now - existing.lastSeenAt < 5000) {
      return
    }
    if (!existing && this.players.size >= ROOM_SIZE * 2) return

    this.messagesReceived++
    if (!existing) {
      this.players.set(payload.id, {
        id: payload.id,
        lastSeq: payload.seq,
        lastSeenAt: now,
        lastEmoteSeq: 0,
        activeEmote: null,
        // Someone's first message may repeat a blow from before we met.
        lastBlow: payload.hit?.n ?? 0,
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
      void this.lookForHost([payload.id])
    } else {
      const metaChanged =
        existing.target.appearance.name !== payload.appearance.name ||
        existing.target.appearance.avatar !== payload.appearance.avatar ||
        existing.target.appearance.skin !== payload.appearance.skin ||
        existing.target.appearance.shirtColor !== payload.appearance.shirtColor ||
        existing.target.mode !== payload.mode ||
        existing.target.vehicle?.vehicleId !== payload.vehicle?.vehicleId ||
        existing.target.vehicle?.closed !== payload.vehicle?.closed ||
        existing.target.riding !== payload.riding
      const before = this.ridersOf(this.localId).includes(payload.id)
      if (existing.target.vehicle && payload.vehicle) existing.turn = turnRate({ yaw: existing.target.vehicle.yaw, ts: existing.target.ts }, { yaw: payload.vehicle.yaw, ts: payload.ts })
      const gap = Math.max(0.2, (payload.ts - existing.target.ts) / 1000), old = existing.target
      const leap = (a?: { x: number; z: number }, b?: { x: number; z: number }) => a && b ? Math.hypot(a.x - b.x, a.z - b.z) : 0
      if (leap(old, payload) > 25 + gap * 24 || leap(old.vehicle, payload.vehicle) > 25 + gap * 24) existing.jumpedAt = now
      if ((payload.punch ?? 0) > (old.punch ?? 0)) existing.punchAt = now
      if ((payload.hurt ?? 0) > (old.hurt ?? 0)) existing.hurtAt = now
      if (payload.down && !old.down) {
        existing.downAt = now
        if (now - (this.struck.get(payload.id) ?? -1e9) < 2500) this.tell(`You knocked ${payload.appearance.name} down`)
      }
      existing.lastSeq = payload.seq
      existing.lastSeenAt = now
      existing.target = payload
      if (metaChanged) this.emit()
      const after = this.ridersOf(this.localId).includes(payload.id)
      this.feel(existing, now)
      if (before !== after) this.tell(`${payload.appearance.name} got ${after ? 'in' : 'out'}`)
    }
  }

  // Only the server can write to the chat channel, and it fills in the sender. Distance is for comfort, not privacy.
  private handleIncomingChat(raw: unknown) {
    const payload = validateChatPayload(raw)
    if (!payload || payload.senderId === this.localId) return
    if (this.blockedIds.has(payload.senderId) || this.mutedIds.has(payload.senderId)) return
    if (!this.allow(`chat:${payload.senderId}`, 3)) return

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

  // ------------------------------------------------------------------ fights and crashes
  getPeace() { return this.peace }
  setPeace(on: boolean) {
    this.peace = on
    try { localStorage.setItem(peaceKey, on ? 'on' : 'off') } catch { /* Storage is optional. */ }
    this.lastSentState = null
    this.emit()
  }

  /** Whether we and this person can hit each other. Someone who wants peace is passed through, not run into. */
  clashes(id: string) {
    const target = this.players.get(id)?.target
    return Boolean(target && !this.peace && !target.peace && !this.blockedIds.has(id))
  }

  /** Tells someone we hit them. What it does to them is up to their browser. */
  strike(to: string, kind: BlowKind, vx: number, vz: number): boolean {
    const now = performance.now()
    if (this.status !== 'connected' || !this.clashes(to) || now - (this.struck.get(to) ?? -1e9) < 600 || !this.allow('my-blows', 5)) return false
    this.struck.set(to, now)
    this.blow = { n: this.nextSeq(), to, kind, vx: Math.round(vx * 100) / 100, vz: Math.round(vz * 100) / 100 }
    this.blowAt = now
    this.urgent = true
    return true
  }

  /** Our own state changed in a way others should see without waiting. */
  show(change: Partial<MultiplayerManager['fight']>) { Object.assign(this.fight, change); this.urgent = true }

  private feel(remote: RemotePlayerState, now: number) {
    const { hit, vehicle } = remote.target
    if (!hit || hit.n <= (remote.lastBlow ?? 0)) return
    remote.lastBlow = hit.n
    // Whoever just appeared out of nowhere can't have run anyone over.
    if (hit.to !== this.localId || !this.clashes(remote.id) || this.riding && hit.kind !== 'crash' || now - (remote.jumpedAt ?? -1e9) < 2000 || !this.allow(`blow:${remote.id}`, 2)) return
    const ride = asRide(vehicle?.vehicleId?.replace('ride-', '')), { x, z, mode, bike, down, riding } = remote.target
    const landed = judge(hit, { x, z, mode, bike: Boolean(bike), down: Boolean(down), riding: Boolean(riding), car: vehicle?.active ? { x: vehicle.x, z: vehicle.z, ride } : undefined },
      { x: this.localPosition.x, z: this.localPosition.z, onFoot: this.own.onFoot, car: this.own })
    if (landed && this.blows.length < 4) this.blows.push({ ...landed, by: bike ? 'auto' : ride })
  }

  // ------------------------------------------------------------------ riding together
  tell(text: string) { this.notice = text; this.emitSocial() }

  private hostOf(id: string): Host | null {
    if (id === this.localId) return { ...this.own, closed: !this.takesPassengers, out: this.removed, name: this.appearance.name }
    const target = this.blockedIds.has(id) ? undefined : this.players.get(id)?.target, v = target?.vehicle
    if (!target || !v?.active) return null
    return { ride: asRide(v.vehicleId?.replace('ride-', '')), x: v.x, z: v.z, speed: v.speed, closed: Boolean(v.closed), out: v.out ?? [], name: target.appearance.name, driving: target.mode === 'drive' && !target.riding }
  }

  /** Everyone sitting in someone's vehicle, in seat order. */
  ridersOf(id: string): string[] {
    const host = this.hostOf(id)
    if (!host) return []
    const riders: Rider[] = []
    for (const p of this.players.values()) if (p.target.riding === id && p.id !== id && !this.blockedIds.has(p.id)) riders.push({ id: p.id, since: p.target.ridingSince ?? 1e15 })
    if (this.riding?.id === id) riders.push({ id: this.localId, since: this.riding.since })
    return riders.length ? seating(riders, host.ride, host) : riders.map((r) => r.id)
  }

  /** Where a passenger sits, or null for someone who isn't in a seat. */
  seatOf(id: string): { host: string; ride: RideId; index: number; count: number } | null {
    const host = id === this.localId ? this.riding?.id : this.players.get(id)?.target.riding
    if (!host) return null
    const all = this.ridersOf(host), index = all.indexOf(id)
    return index < 0 ? null : { host, ride: this.hostOf(host)!.ride, index, count: all.length }
  }

  /** Passengers are wherever their driver is. */
  private placeOf(p: RemotePlayerState) {
    const host = p.target.riding ? this.hostOf(p.target.riding) : null
    return host ? { x: host.x, z: host.z } : { x: p.target.x, z: p.target.z }
  }

  /** What to show about getting in: null when this person isn't driving anything you could join. */
  lift(id: string): { name: string; thing: string; ride: RideId; free: number; slow: boolean } | null {
    const host = this.status === 'connected' && id !== this.localId ? this.hostOf(id) : null
    if (!host?.driving || host.closed || host.out.includes(this.localId)) return null
    return { name: host.name, thing: rideName('car', host.ride), ride: host.ride, free: seats[host.ride] - this.ridersOf(id).length, slow: Math.abs(host.speed) < BOARDING_SPEED }
  }

  getIn(id: string): boolean {
    const lift = this.lift(id)
    if (!lift) { this.tell('You can’t get in there right now.'); return false }
    if (lift.free < 1) { this.tell(`${lift.name}’s ${lift.thing} is full.`); return false }
    this.riding = { id, since: this.now() }
    this.lastSentState = null
    this.emit()
    this.tell(`You’re riding with ${lift.name}`)
    return true
  }

  getOut() {
    if (!this.riding) return
    this.riding = null
    this.stamina.shelter(5) // Stepping out next to a moving vehicle.
    this.lastSentState = null
    this.emit()
  }

  /** Why the ride is over, or null while it goes on. */
  rideOver(): string | null {
    if (!this.riding) return null
    const host = this.hostOf(this.riding.id)
    if (!host) return 'Your driver left.'
    if (host.out.includes(this.localId)) return `${host.name} asked you to get out.`
    if (host.closed) return `${host.name} isn’t taking passengers now.`
    return this.ridersOf(this.riding.id).includes(this.localId) ? null : `${host.name}’s ${rideName('car', host.ride)} is full.`
  }

  /** The driver's say. Nobody can ride against it, because every browser leaves them out. */
  askToGetOut(id: string) {
    this.removed = [...this.removed.filter((other) => other !== id), id].slice(-MAX_REMOVED)
    this.lastSentState = null
    this.emit()
  }

  getTakesPassengers() { return this.takesPassengers }
  setTakesPassengers(on: boolean) {
    this.takesPassengers = on
    if (on) this.removed = []
    try { localStorage.setItem(openKey, on ? 'on' : 'off') } catch { /* Storage is optional. */ }
    this.lastSentState = null
    this.emit()
  }

  clearNotice() {
    if (!this.notice) return
    this.notice = null
    this.emitSocial()
  }

  setChatRadius(radiusM: number) {
    this.chatRadiusM = Math.max(10, Math.min(100, radiusM))
    this.emitSocial()
  }

  async sendChatMessage(rawText: string): Promise<{ ok: boolean; error?: string }> {
    const text = tidyText(rawText)
    if (!text) return { ok: false, error: 'Enter a message.' }
    if (text.length > 160) return { ok: false, error: 'Message exceeds 160 characters.' }
    if (this.status !== 'connected') return { ok: false, error: 'Nobody else can hear you right now.' }

    // The server enforces its own limits; these only answer faster.
    const now = Date.now()
    if (now - this.lastChatAt < 1000) return { ok: false, error: 'Wait 1 second between messages.' }
    this.chatTimestamps = this.chatTimestamps.filter((t) => now - t < 10_000)
    if (this.chatTimestamps.length >= 5) return { ok: false, error: 'Slow down a little.' }

    const { x, z } = this.localPosition
    let id = `msg-${this.localId.slice(0, 6)}-${now}`
    this.lastChatAt = now
    if (!this.localBroadcast) {
      const res = await sayNearby(getSupabaseClient(), this.room, text, x, z)
      if (!res.ok) return { ok: false, error: res.error }
      id = res.id ?? id
    }
    this.chatTimestamps.push(now)
    const payload: ChatPayload = { id, senderId: this.localId, senderName: this.appearance.name, text, x, z, ts: now }
    const expiresAt = Date.now() + SPEECH_BUBBLE_MS
    this.speechBubbles.set(this.localId, { text, expiresAt })
    this.chatMessages = [
      ...this.chatMessages.slice(-(MAX_CHAT_HISTORY - 1)),
      { ...payload, expiresAt },
    ]
    this.emitSocial()
    this.localBroadcast?.postMessage({ type: 'chat', payload })
    return { ok: true }
  }

  triggerEmote(emote: EmoteId) {
    const option = EMOTE_OPTIONS.find((e) => e.id === emote)
    if (!option) return
    if (!this.allow('my-emotes', 2)) return
    const now = Date.now(), seq = this.nextSeq()
    this.localEmote = {
      emote,
      seq,
      startedAt: now,
      durationMs: option.durationMs,
    }
    if (this.status === 'connected') {
      const payload: EmotePayload = {
        playerId: this.localId,
        emote,
        seq,
        startTime: now,
        durationMs: option.durationMs,
      }
      if (this.present.size || this.localBroadcast) this.broadcastEvent('emote', { ...payload, ts: this.now() })
    }
  }

  toggleMute(targetId: string) {
    if (this.mutedIds.has(targetId)) this.mutedIds.delete(targetId)
    else this.mutedIds.add(targetId)
    saveLocalSet(MUTED_STORAGE_KEY, this.mutedIds)
    this.emitSocial()
  }

  async blockUser(targetId: string) {
    if (this.riding?.id === targetId) this.getOut()
    this.askToGetOut(targetId)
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
    return submitPlayerReport(getSupabaseClient(), this.localId, targetId, category, details)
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

  private now() { return Math.round(Date.now() + this.clockOffset) }
  /** Always rising, even across visits, so an old message can never pass for a new one. */
  private nextSeq() { return this.seq = Math.max(this.seq + 1, this.now()) }

  /** Milliseconds between updates while moving: quick in a small room, slower as it fills or when nobody is near. */
  private moveInterval() {
    if (this.localBroadcast) return 100
    const people = this.present.size + 1, share = 1000 * people * people / BUDGET
    let nearest = Infinity
    let moving = 1
    for (const p of this.players.values()) {
      const { x, z } = this.placeOf(p)
      nearest = Math.min(nearest, Math.hypot(x - this.localPosition.x, z - this.localPosition.z))
      if (!p.target.riding && (Math.abs(p.target.speed) > 0.05 || Math.abs(p.target.vehicle?.speed ?? 0) > 0.05)) moving++
    }
    // Passengers send almost nothing, so a driver with people on board can use what they save to keep the ride smooth.
    if (this.ridersOf(this.localId).length) return Math.max(180, Math.min(share, 1000 * people * moving / BUDGET))
    return Math.max(125, Math.min(4000, nearest > 120 ? Math.max(share, 2000) : share))
  }

  publishMovement(sample: Omit<PlayerMovePayload, 'id' | 'seq' | 'ts' | 'appearance' | 'riding' | 'ridingSince' | 'peace' | 'punch' | 'hurt' | 'down' | 'hit'>) {
    this.localPosition = { x: sample.x, z: sample.z }
    if (sample.vehicle) this.own = { ride: asRide(sample.vehicle.vehicleId?.replace('ride-', '')), x: sample.vehicle.x, z: sample.vehicle.z, speed: sample.vehicle.speed, driving: sample.mode === 'drive', onFoot: sample.mode === 'walk' && !this.riding }
    // Alone in the room, there is nobody to tell.
    if (this.status !== 'connected' || (!this.present.size && !this.localBroadcast)) return
    const now = performance.now(), since = now - this.lastSentAt
    const moving = Math.abs(sample.speed) > 0.05 || sample.airborne || Math.abs(sample.vehicle?.speed ?? 0) > 0.05
    const changed = sample.mode !== this.lastSentMode || sample.state !== this.lastSentState || moving !== this.lastMoving
    const pace = this.moveInterval(), greet = this.greetAt > 0 && now > this.greetAt
    if (this.urgent && since > 60) this.urgent = false
    else if (since < (changed || greet ? Math.min(pace, 300) : moving ? pace : this.localBroadcast ? 2000 : HEARTBEAT_MS)) return

    this.greetAt = greet ? 0 : this.greetAt
    this.lastSentAt = now
    this.lastSentMode = sample.mode
    this.lastSentState = sample.state
    this.lastMoving = moving
    const vehicle = sample.vehicle && { ...sample.vehicle, ...(this.takesPassengers ? {} : { closed: true }), ...(this.removed.length ? { out: this.removed } : {}) }
    const payload = { ...trim(sample), vehicle: vehicle && trim(vehicle), ...(this.riding ? { riding: this.riding.id, ridingSince: this.riding.since } : {}), ...(this.peace ? { peace: true } : {}), ...(this.fight.punch ? { punch: this.fight.punch } : {}), ...(this.fight.hurt ? { hurt: this.fight.hurt } : {}), ...(this.fight.down ? { down: true } : {}),
      ...(this.blow && now - this.blowAt < 1500 ? { hit: this.blow } : {}), seq: this.nextSeq(), ts: this.now() }
    this.broadcastEvent('move', this.localBroadcast ? { ...payload, id: this.localId, appearance: this.appearance } : payload)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    window.removeEventListener('pagehide', this.onUnload)
    window.removeEventListener('beforeunload', this.onUnload)
    document.removeEventListener('visibilitychange', this.onVisibility)
    if (this.hiddenTimer !== null) clearTimeout(this.hiddenTimer)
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
    this.leaveRoom()
    this.directory.clear()
    this.players.clear()
    this.listeners.clear()
    this.socialListeners.clear()
    this.setStatus('offline')
  }
}
