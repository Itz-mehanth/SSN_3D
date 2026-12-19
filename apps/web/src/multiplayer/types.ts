export type MovementState = 'idle' | 'walk' | 'run' | 'jump' | 'drive'
export type ConnectionStatus = 'offline' | 'connecting' | 'connected' | 'reconnecting' | 'fallback'

export interface VehicleState {
  active: boolean
  x: number
  y: number
  z: number
  yaw: number
  speed: number
  color: string
}

export interface PlayerAppearance {
  name: string
  shirtColor: string
  carColor: string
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
  appearance: PlayerAppearance
}

export interface RemotePlayerState {
  id: string
  lastSeq: number
  lastSeenAt: number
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
  players: { id: string; name: string; mode: 'walk' | 'drive'; shirtColor: string }[]
  messagesSent: number
  messagesReceived: number
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
const SHIRT_PALETTE = ['#42677d', '#3e6e58', '#8d5b4c', '#5b567a', '#356a75', '#7e693c']
const CAR_PALETTE = ['#c93b32', '#2f6b88', '#3c7a57', '#c78a2c', '#5d4d7a', '#485966']
const VALID_STATES = new Set<MovementState>(['idle', 'walk', 'run', 'jump', 'drive'])

function isFiniteInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

export function sanitizeName(raw: unknown, fallback = 'Explorer'): string {
  if (typeof raw !== 'string') return fallback
  const cleaned = raw.replace(/[^\w\s-]/g, '').trim().slice(0, 20)
  return cleaned.length >= 2 ? cleaned : fallback
}

export function sanitizeColor(raw: unknown, fallback: string): string {
  return typeof raw === 'string' && HEX_COLOR.test(raw) ? raw : fallback
}

export function lerpAngle(from: number, to: number, alpha: number): number {
  const diff = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + diff * alpha
}

export function createDefaultAppearance(seed?: string): PlayerAppearance {
  const storageKey = 'ssn-world-appearance-v1'
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<PlayerAppearance>
      return {
        name: sanitizeName(parsed.name, 'SSN Explorer'),
        shirtColor: sanitizeColor(parsed.shirtColor, SHIRT_PALETTE[0]),
        carColor: sanitizeColor(parsed.carColor, CAR_PALETTE[0]),
      }
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  let hash = 0
  const s = seed ?? `${Math.random()}`
  for (let i = 0; i < s.length; i++) hash = (Math.imul(hash, 31) + s.charCodeAt(i)) >>> 0
  const tag = String((hash % 8999) + 1000)
  const appearance: PlayerAppearance = {
    name: `Explorer-${tag}`,
    shirtColor: SHIRT_PALETTE[hash % SHIRT_PALETTE.length],
    carColor: CAR_PALETTE[(hash >>> 3) % CAR_PALETTE.length],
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
    shirtColor: sanitizeColor(appearance.shirtColor, SHIRT_PALETTE[0]),
    carColor: sanitizeColor(appearance.carColor, CAR_PALETTE[0]),
  }
  try {
    localStorage.setItem('ssn-world-appearance-v1', JSON.stringify(clean))
  } catch {
    // Ignore storage errors.
  }
  return clean
}

export function validateMovePayload(raw: unknown): PlayerMovePayload | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (typeof obj.id !== 'string' || obj.id.length < 4 || obj.id.length > 64) return null
  if (!isFiniteInRange(obj.seq, 0, 1e12)) return null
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
    shirtColor: sanitizeColor(appRaw?.shirtColor, SHIRT_PALETTE[0]),
    carColor: sanitizeColor(appRaw?.carColor, CAR_PALETTE[0]),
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
        x: v.x,
        y: v.y,
        z: v.z,
        yaw: v.yaw,
        speed: v.speed,
        color: sanitizeColor(v.color, appearance.carColor),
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
    appearance,
  }
}
