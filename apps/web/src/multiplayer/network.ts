import type { RealtimeChannel } from '@supabase/supabase-js'
import { ensureAnonymousSession, getSupabaseClient } from './supabase-client'
import {
  createDefaultAppearance,
  saveAppearance,
  validateMovePayload,
  type ConnectionStatus,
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

type Listener = (snapshot: MultiplayerSnapshot) => void

export class MultiplayerManager {
  readonly players = new Map<string, RemotePlayerState>()
  private status: ConnectionStatus = 'offline'
  private localId = ''
  private appearance: PlayerAppearance
  private channel: RealtimeChannel | null = null
  private localBroadcast: BroadcastChannel | null = null
  private listeners = new Set<Listener>()
  private seq = 0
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
  private presenceIds = new Set<string>()
  private onUnload = () => {
    if (this.localBroadcast) {
      try {
        this.localBroadcast.postMessage({ type: 'leave', payload: this.localId })
      } catch {
        // Ignore errors during page unload.
      }
    }
  }

  constructor() {
    this.localId = this.getOrCreateLocalFallbackId()
    this.appearance = createDefaultAppearance(this.localId)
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

  getAppearance(): PlayerAppearance {
    return this.appearance
  }

  setAppearance(next: Partial<PlayerAppearance>) {
    this.appearance = saveAppearance({ ...this.appearance, ...next })
    this.lastSentState = null // Force immediate broadcast with updated appearance.
    if (this.channel && this.status === 'connected') {
      void this.channel.track({
        id: this.localId,
        name: this.appearance.name,
        shirtColor: this.appearance.shirtColor,
        joinedAt: Date.now(),
      })
    }
    this.emit()
  }

  getSnapshot(): MultiplayerSnapshot {
    const list = Array.from(this.players.values()).map((p) => ({
      id: p.id,
      name: p.target.appearance.name,
      mode: p.target.mode,
      shirtColor: p.target.appearance.shirtColor,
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

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    listener(this.getSnapshot())
    return () => this.listeners.delete(listener)
  }

  private emit() {
    const snap = this.getSnapshot()
    for (const listener of this.listeners) listener(snap)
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
      this.connectLocalChannel()
      return
    }

    const client = getSupabaseClient()
    if (!client) {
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

    const channel = client.channel(CHANNEL_NAME, {
      config: {
        broadcast: { self: false, ack: false },
        presence: { key: this.localId },
      },
    })

    channel
      .on('broadcast', { event: 'move' }, ({ payload }) => {
        this.handleIncoming(payload)
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{ id?: string }>()
        const nextIds = new Set<string>()
        for (const [key, entries] of Object.entries(state)) {
          if (key && key !== this.localId) nextIds.add(key)
          for (const entry of entries) {
            if (entry.id && entry.id !== this.localId) nextIds.add(entry.id)
          }
        }
        this.presenceIds = nextIds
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
          this.presenceIds.delete(key)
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
      if (msg?.type === 'move') this.handleIncoming(msg.payload)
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
      if (changed) this.emit()
    }, CLEANUP_INTERVAL_MS)
  }

  private handleIncoming(raw: unknown) {
    const payload = validateMovePayload(raw)
    if (!payload || payload.id === this.localId) return

    const now = performance.now()
    const rate = this.rateLimits.get(payload.id) ?? { windowStart: now, count: 0 }
    if (now - rate.windowStart > 1000) {
      rate.windowStart = now
      rate.count = 0
    }
    rate.count++
    this.rateLimits.set(payload.id, rate)
    if (rate.count > MAX_INCOMING_PER_SEC) return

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
      const nameChanged = existing.target.appearance.name !== payload.appearance.name
      const modeChanged = existing.target.mode !== payload.mode
      existing.lastSeq = payload.seq
      existing.lastSeenAt = now
      existing.target = payload
      if (nameChanged || modeChanged) this.emit()
    }
  }

  publishMovement(
    sample: Omit<PlayerMovePayload, 'id' | 'seq' | 'ts' | 'appearance'>,
  ) {
    if (this.status !== 'connected') return
    const now = performance.now()
    const moving = Math.abs(sample.speed) > 0.05 || sample.airborne || Math.abs(sample.vehicle?.speed ?? 0) > 0.05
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

    this.messagesSent++
    if (this.localBroadcast) {
      this.localBroadcast.postMessage({ type: 'move', payload })
      return
    }
    if (this.channel) {
      void this.channel.send({
        type: 'broadcast',
        event: 'move',
        payload,
      })
    }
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
    this.disposed = true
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
    this.setStatus('offline')
  }
}
