import { readBlow, type Blow } from './clash.ts'

export type MovementState = 'idle' | 'walk' | 'run' | 'jump' | 'drive'
export type ConnectionStatus = 'offline' | 'connecting' | 'connected' | 'reconnecting' | 'fallback'

export type AvatarId =
  | 'casual-hoodie'
  | 'kenney-medium'
  | 'kenney-feminine'
  | 'kenney-large'
  | 'kenney-small'

export type KenneySkinId =
  | 'adventurer'
  | 'skater-masculine'
  | 'skater-feminine'
  | 'cyborg-feminine'
  | 'criminal-masculine'

export type EmoteId = 'wave' | 'greeting' | 'celebrate' | 'dance' | 'sit' | 'clap' | 'laugh'

export const AVATAR_OPTIONS: { id: AvatarId; label: string }[] = [
  { id: 'kenney-medium', label: 'Medium' },
  { id: 'kenney-feminine', label: 'Slim' },
  { id: 'kenney-large', label: 'Broad' },
  { id: 'kenney-small', label: 'Small' },
]

export const KENNEY_SKIN_OPTIONS: { id: KenneySkinId; label: string }[] = [
  { id: 'skater-masculine', label: 'College tee' },
  { id: 'skater-feminine', label: 'Kurti' },
  { id: 'adventurer', label: 'Formals' },
  { id: 'cyborg-feminine', label: 'Hoodie' },
  { id: 'criminal-masculine', label: 'Lab coat' },
]

/** The body each outfit was drawn for. Players can still choose another. */
export const bodyFor = (skin: KenneySkinId): AvatarId => skin.endsWith('feminine') ? 'kenney-feminine' : 'kenney-medium'

export const EMOTE_OPTIONS: { id: EmoteId; label: string; icon: string; durationMs: number }[] = [
  { id: 'wave', label: 'Wave', icon: '👋', durationMs: 2600 },
  { id: 'greeting', label: 'Greet', icon: '🙏', durationMs: 2400 },
  { id: 'celebrate', label: 'Celebrate', icon: '🎉', durationMs: 2800 },
  { id: 'dance', label: 'Dance', icon: '💃', durationMs: 4200 },
  { id: 'sit', label: 'Sit', icon: '🪑', durationMs: 8000 },
  { id: 'clap', label: 'Clap', icon: '👏', durationMs: 2600 },
  { id: 'laugh', label: 'Laugh', icon: '😄', durationMs: 2500 },
]

export interface VehicleState {
  active: boolean
  vehicleId?: string
  x: number
  y: number
  z: number
  yaw: number
  speed: number
  color: string
  /** The driver is not taking passengers. */
  closed?: boolean
  /** People the driver asked to get out. */
  out?: string[]
}

export interface PlayerAppearance {
  name: string
  avatar: AvatarId
  skin: KenneySkinId
  shirtColor: string
  carColor: string
  bio: string
}

export interface PlayerMovePayload {
  id: string
  seq: number
  ts: number
  x: number
  y: number
  z: number
  yaw: number
  speed: number
  mode: 'walk' | 'drive'
  state: MovementState
  airborne: boolean
  seated: boolean
  vehicle?: VehicleState
  /** Whose vehicle this person is a passenger in, and since when. */
  riding?: string | null
  ridingSince?: number
  /** The two-wheeler they are on. */
  bike?: { id: 'bicycle' | 'motorcycle'; lean: number; steer: number; crank: number } | null
  /** Rise by one with each punch thrown and each blow felt, so others can show it. */
  punch?: number
  hurt?: number
  down?: boolean
  /** Wants no fights or crashes with other people. */
  peace?: boolean
  hit?: Blow | null
  appearance: PlayerAppearance
}

export interface ChatMessage {
  id: string
  senderId: string
  senderName: string
  text: string
  x: number
  z: number
  ts: number
  expiresAt: number
}

export interface ChatPayload {
  id: string
  senderId: string
  senderName: string
  text: string
  x: number
  z: number
  ts: number
}

export interface EmotePayload {
  playerId: string
  emote: EmoteId
  seq: number
  startTime: number
  durationMs: number
}

export interface ActiveEmote {
  emote: EmoteId
  seq: number
  startedAt: number
  durationMs: number
}

export interface RemotePlayerState {
  id: string
  lastSeq: number
  lastSeenAt: number
  lastEmoteSeq: number
  activeEmote: ActiveEmote | null
  /** How fast their vehicle was last turning. */
  turn?: number
  /** The frame `current` was last worked out for. */
  frame?: number
  /** When they last appeared somewhere else at once. */
  jumpedAt?: number
  /** The number of the last blow of theirs we looked at. */
  lastBlow?: number
  punchAt?: number
  hurtAt?: number
  downAt?: number
  target: PlayerMovePayload
  current: {
    x: number
    y: number
    z: number
    yaw: number
    speed: number
    carX: number
    carY: number
    carZ: number
    carYaw: number
    carSpeed: number
  }
}

export interface MultiplayerSnapshot {
  status: ConnectionStatus
  localId: string
  onlineCount: number
  players: {
    id: string
    name: string
    mode: 'walk' | 'drive'
    avatar: AvatarId
    skin: KenneySkinId
    shirtColor: string
    carColor: string
    bio: string
    x: number
    z: number
    vehicleActive: boolean
    vehicleId: string
    riding: string | null
  }[]
  messagesSent: number
  messagesReceived: number
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
export const SHIRT_PALETTE = ['#2f6fb0', '#1f7a5c', '#b8322a', '#d99a26', '#6a4c93', '#e6e2d8', '#2b3038']
export const CAR_PALETTE = ['#b3221d', '#e9ebec', '#1f5f9e', '#8b939b', '#20242a', '#c76a1c', '#2c6b4a']
const VALID_STATES = new Set<MovementState>(['idle', 'walk', 'run', 'jump', 'drive'])
const VALID_AVATARS = new Set<AvatarId>(['casual-hoodie', 'kenney-medium', 'kenney-feminine', 'kenney-large', 'kenney-small'])
const VALID_SKINS = new Set<KenneySkinId>(['adventurer', 'skater-masculine', 'skater-feminine', 'cyborg-feminine', 'criminal-masculine'])
const VALID_EMOTES = new Set<EmoteId>(['wave', 'greeting', 'celebrate', 'dance', 'sit', 'clap', 'laugh'])
const RESERVED_NAME_RE = /admin|moderator|official|principal|security|^(system|support|staff|ssn|mod|hod|dean|police)$/i
const isReserved = (name: string) => RESERVED_NAME_RE.test(name.replace(/[^A-Za-z]/g, ''))
/** Control, zero-width and direction-changing characters, which can hide or reorder what someone wrote. */
const HIDDEN_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g
export const tidyText = (raw: string) => raw.replace(HIDDEN_RE, '').replace(/\s+/g, ' ').trim()
const NAME_FORMAT_RE = /^[A-Za-z0-9 _.-]{2,20}$/

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

export function validateDisplayName(raw: string): { ok: true; value: string } | { ok: false; error: string } {
  const cleaned = raw.trim()
  if (cleaned.length < 2 || cleaned.length > 20) {
    return { ok: false, error: 'Display name must be 2–20 characters.' }
  }
  if (!NAME_FORMAT_RE.test(cleaned)) {
    return { ok: false, error: 'Use letters, numbers, spaces, _, -, or .' }
  }
  if (isReserved(cleaned)) {
    return { ok: false, error: 'That display name is reserved.' }
  }
  return { ok: true, value: cleaned }
}

export function sanitizeName(raw: unknown, fallback = 'Explorer'): string {
  if (typeof raw !== 'string') return fallback
  const cleaned = raw.replace(/[^A-Za-z0-9 _.-]/g, '').trim().slice(0, 20)
  if (cleaned.length < 2 || isReserved(cleaned)) return fallback
  return cleaned
}

export function sanitizeBio(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return tidyText(raw).slice(0, 140)
}

export function sanitizeColor(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && HEX_COLOR.test(raw) ? raw : fallback
}

export function sanitizeAvatar(raw: unknown, fallback: AvatarId = 'kenney-medium'): AvatarId {
  return typeof raw === 'string' && VALID_AVATARS.has(raw as AvatarId) ? (raw as AvatarId) : fallback
}

export function sanitizeSkin(raw: unknown, fallback: KenneySkinId = 'skater-masculine'): KenneySkinId {
  return typeof raw === 'string' && VALID_SKINS.has(raw as KenneySkinId) ? (raw as KenneySkinId) : fallback
}

export function lerpAngle(from: number, to: number, alpha: number): number {
  const diff = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + diff * alpha
}

export function createDefaultAppearance(seed?: string): PlayerAppearance {
  const storageKey = 'ssn-world-appearance-v2'
  try {
    const saved = localStorage.getItem(storageKey) ?? localStorage.getItem('ssn-world-appearance-v1')
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<PlayerAppearance>
      return {
        name: sanitizeName(parsed.name, 'SSN Explorer'),
        avatar: sanitizeAvatar(parsed.avatar, 'kenney-medium'),
        skin: sanitizeSkin(parsed.skin, 'skater-masculine'),
        shirtColor: sanitizeColor(parsed.shirtColor, SHIRT_PALETTE[0]),
        carColor: sanitizeColor(parsed.carColor, CAR_PALETTE[0]),
        bio: sanitizeBio(parsed.bio),
      }
    }
  } catch {
    // Ignore storage errors.
  }
  let hash = 0
  const s = seed ?? `${Math.random()}`
  for (let i = 0; i < s.length; i++) hash = (Math.imul(hash, 31) + s.charCodeAt(i)) >>> 0
  const tag = String((hash % 8999) + 1000)
  const appearance: PlayerAppearance = {
    name: `Explorer-${tag}`,
    avatar: bodyFor(KENNEY_SKIN_OPTIONS[hash % KENNEY_SKIN_OPTIONS.length].id),
    skin: KENNEY_SKIN_OPTIONS[hash % KENNEY_SKIN_OPTIONS.length].id,
    shirtColor: SHIRT_PALETTE[hash % SHIRT_PALETTE.length],
    carColor: CAR_PALETTE[(hash >>> 3) % CAR_PALETTE.length],
    bio: '',
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(appearance))
  } catch {
    // Ignore storage errors.
  }
  return appearance
}

export function saveAppearance(appearance: PlayerAppearance): PlayerAppearance {
  const clean: PlayerAppearance = {
    name: sanitizeName(appearance.name, 'Explorer'),
    avatar: sanitizeAvatar(appearance.avatar),
    skin: sanitizeSkin(appearance.skin),
    shirtColor: sanitizeColor(appearance.shirtColor, SHIRT_PALETTE[0]),
    carColor: sanitizeColor(appearance.carColor, CAR_PALETTE[0]),
    bio: sanitizeBio(appearance.bio),
  }
  try {
    localStorage.setItem('ssn-world-appearance-v2', JSON.stringify(clean))
  } catch {
    // Ignore storage errors.
  }
  return clean
}

function readBike(raw: unknown): PlayerMovePayload['bike'] {
  if (!raw || typeof raw !== 'object') return null
  const { id, lean, steer, crank } = raw as Record<string, unknown>
  if ((id !== 'bicycle' && id !== 'motorcycle') || !isFiniteInRange(lean, -1, 1) || !isFiniteInRange(steer, -1, 1) || !isFiniteInRange(crank, -7, 7)) return null
  return { id, lean, steer, crank }
}

export function validateMovePayload(raw: unknown): PlayerMovePayload | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.id !== 'string' || obj.id.length < 4 || obj.id.length > 64) return null
  if (!isFiniteInRange(obj.seq, 0, 1e15)) return null
  if (!isFiniteInRange(obj.ts, 0, 1e15)) return null
  if (!isFiniteInRange(obj.x, -1500, 1500)) return null
  if (!isFiniteInRange(obj.y, -120, 200)) return null
  if (!isFiniteInRange(obj.z, -1500, 1500)) return null
  if (!isFiniteInRange(obj.yaw, -100, 100)) return null
  if (!isFiniteInRange(obj.speed, -30, 50)) return null
  if (obj.mode !== 'walk' && obj.mode !== 'drive') return null
  if (!VALID_STATES.has(obj.state as MovementState)) return null

  const appRaw = obj.appearance as Record<string, unknown> | undefined
  const appearance: PlayerAppearance = {
    name: sanitizeName(appRaw?.name, 'Explorer'),
    avatar: sanitizeAvatar(appRaw?.avatar),
    skin: sanitizeSkin(appRaw?.skin),
    shirtColor: sanitizeColor(appRaw?.shirtColor, SHIRT_PALETTE[0]),
    carColor: sanitizeColor(appRaw?.carColor, CAR_PALETTE[0]),
    bio: sanitizeBio(appRaw?.bio),
  }

  let vehicle: VehicleState | undefined
  if (obj.vehicle && typeof obj.vehicle === 'object') {
    const v = obj.vehicle as Record<string, unknown>
    if (
      typeof v.active === 'boolean' &&
      isFiniteInRange(v.x, -1500, 1500) &&
      isFiniteInRange(v.y, -20, 200) &&
      isFiniteInRange(v.z, -1500, 1500) &&
      isFiniteInRange(v.yaw, -100, 100) &&
      isFiniteInRange(v.speed, -30, 50)
    ) {
      vehicle = {
        active: v.active,
        vehicleId: typeof v.vehicleId === 'string' && v.vehicleId.length <= 64 ? v.vehicleId : undefined,
        x: v.x,
        y: v.y,
        z: v.z,
        yaw: v.yaw,
        speed: v.speed,
        color: sanitizeColor(v.color, appearance.carColor),
        closed: v.closed === true,
        out: Array.isArray(v.out) ? v.out.slice(0, 6).filter((id): id is string => typeof id === 'string' && id.length >= 4 && id.length <= 64) : [],
      }
    }
  }

  return {
    id: obj.id,
    seq: obj.seq,
    ts: obj.ts,
    x: obj.x,
    y: obj.y,
    z: obj.z,
    yaw: obj.yaw,
    speed: obj.speed,
    mode: obj.mode,
    state: obj.state as MovementState,
    airborne: Boolean(obj.airborne),
    seated: Boolean(obj.seated),
    vehicle,
    riding: typeof obj.riding === 'string' && obj.riding.length >= 4 && obj.riding.length <= 64 && obj.riding !== obj.id ? obj.riding : null,
    ridingSince: isFiniteInRange(obj.ridingSince, 0, 1e15) ? obj.ridingSince : 1e15,
    bike: readBike(obj.bike),
    punch: isFiniteInRange(obj.punch, 0, 1e9) ? obj.punch : 0,
    hurt: isFiniteInRange(obj.hurt, 0, 1e9) ? obj.hurt : 0,
    down: obj.down === true,
    peace: obj.peace === true,
    hit: readBlow(obj.hit),
    appearance,
  }
}

export function validateChatPayload(raw: unknown): ChatPayload | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.id !== 'string' || obj.id.length < 4 || obj.id.length > 64) return null
  if (typeof obj.senderId !== 'string' || obj.senderId.length < 4 || obj.senderId.length > 64) return null
  if (typeof obj.text !== 'string') return null
  const text = tidyText(obj.text.slice(0, 400))
  if (text.length === 0 || text.length > 160) return null
  if (!isFiniteInRange(obj.x, -1500, 1500)) return null
  if (!isFiniteInRange(obj.z, -1500, 1500)) return null
  if (!isFiniteInRange(obj.ts, 0, 1e15)) return null
  return {
    id: obj.id,
    senderId: obj.senderId,
    senderName: sanitizeName(obj.senderName, 'Explorer'),
    text,
    x: obj.x,
    z: obj.z,
    ts: obj.ts,
  }
}

export function validateEmotePayload(raw: unknown): EmotePayload | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.playerId !== 'string' || obj.playerId.length < 4 || obj.playerId.length > 64) return null
  if (typeof obj.emote !== 'string' || !VALID_EMOTES.has(obj.emote as EmoteId)) return null
  if (!isFiniteInRange(obj.seq, 0, 1e15)) return null
  if (!isFiniteInRange(obj.startTime, 0, 1e15)) return null
  if (!isFiniteInRange(obj.durationMs, 500, 15_000)) return null
  return {
    playerId: obj.playerId,
    emote: obj.emote as EmoteId,
    seq: obj.seq,
    startTime: obj.startTime,
    durationMs: obj.durationMs,
  }
}
