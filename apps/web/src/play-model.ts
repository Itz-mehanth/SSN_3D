/** Rules of the game controls that need no browser and no 3D: keys, mouse look, jumping and flying. */

// ------------------------------------------------------------------ keys
export type Bindable = 'forward' | 'reverse' | 'left' | 'right' | 'brake' | 'handbrake' | 'sprint' | 'interact' | 'punch' | 'camera' | 'behind'
  | 'food' | 'walk' | 'cycle' | 'car' | 'drone' | 'map' | 'talk' | 'job' | 'horn' | 'radio' | 'ignition' | 'clip' | 'photo' | 'sound' | 'help'
export const bindable: readonly (readonly [Bindable, string, string])[] = [
  ['forward', 'Forward', 'KeyW'], ['reverse', 'Back', 'KeyS'], ['left', 'Left', 'KeyA'], ['right', 'Right', 'KeyD'],
  ['sprint', 'Run, or fly fast', 'ShiftLeft'], ['brake', 'Jump, brake, or fly up', 'Space'], ['handbrake', 'Handbrake, or fly down', 'KeyX'],
  ['interact', 'Get in or out, sit or stand', 'KeyE'], ['punch', 'Punch', 'KeyF'], ['camera', 'Change camera', 'KeyC'], ['behind', 'Look behind', 'KeyZ'],
  ['food', 'Food menu, or your food', 'KeyO'],
  ['walk', 'Go on foot', 'Digit1'], ['cycle', 'Take the bicycle', 'Digit2'], ['car', 'Take the car', 'Digit3'], ['drone', 'Fly the drone', 'Digit4'],
  ['map', 'Map', 'KeyM'], ['talk', 'Talk to someone', 'KeyT'], ['job', 'Start or stop a job', 'KeyJ'], ['horn', 'Horn or bell', 'KeyG'], ['radio', 'Next radio station', 'KeyQ'],
  ['ignition', 'Motorcycle engine', 'KeyI'], ['photo', 'Photo mode', 'KeyP'], ['clip', 'Save a clip', 'KeyV'], ['sound', 'Sound on or off', 'KeyN'], ['help', 'Show the controls', 'KeyH'],
]
export type Bindings = Record<Bindable, string>
export const defaultBindings = Object.fromEntries(bindable.map(([id, , code]) => [id, code])) as Bindings
/** Keys that always do the same thing, so nobody can lock themselves out of the menu or the chat. */
const fixed = new Set(['Escape', 'Enter', 'KeyB', 'KeyR', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftRight'])
export const canBind = (code: string) => /^(Key[A-Z]|Digit\d|Space|ShiftLeft|Backquote|Comma|Period|Slash|Semicolon|Quote|BracketLeft|BracketRight|Backslash)$/.test(code) && !fixed.has(code)
/** Gives an action a new key. Whatever used that key takes the old one, so every action always has a key of its own. */
export function rebind(keys: Bindings, action: Bindable, code: string): Bindings {
  if (!canBind(code)) return keys
  const other = (Object.keys(keys) as Bindable[]).find((id) => keys[id] === code)
  return { ...keys, ...(other ? { [other]: keys[action] } : {}), [action]: code }
}
/** Saved keys from an older version may miss actions or clash; those fall back to the defaults. */
export function readBindings(saved: unknown): Bindings {
  if (!saved || typeof saved !== 'object') return defaultBindings
  const keys = { ...defaultBindings }
  for (const id of Object.keys(keys) as Bindable[]) { const code = (saved as Record<string, unknown>)[id]; if (typeof code === 'string' && canBind(code)) keys[id] = code }
  return new Set(Object.values(keys)).size === Object.keys(keys).length ? keys : defaultBindings
}
/** Movement keys are held; every other key does its thing once. */
export const heldActions = ['forward', 'reverse', 'left', 'right', 'brake', 'handbrake'] as const
export const modes = ['walk', 'cycle', 'car', 'drone'] as const
export type Mode = typeof modes[number]
export const isMode = (id: string): id is Mode => (modes as readonly string[]).includes(id)
/** How the player is getting about right now. */
export const modeOf = (r: { mode?: string; vehicle?: string; drone?: number }): Mode | undefined => r.drone !== undefined ? 'drone' : r.mode === 'walk' ? 'walk' : r.vehicle === 'bicycle' ? 'cycle' : !r.vehicle || r.vehicle === 'car' ? 'car' : undefined
export function whichAction(keys: Bindings, code: string): Bindable | undefined { return (Object.keys(keys) as Bindable[]).find((id) => keys[id] === code) }
const names: Record<string, string> = { Space: 'Space', ShiftLeft: 'Shift', Backquote: '`', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\' }
export const keyName = (code: string) => names[code] ?? code.replace(/^(Key|Digit)/, '')

// ------------------------------------------------------------------ looking
export interface LookSettings { sensitivity: number; invert: boolean }
export const defaultLook: LookSettings = { sensitivity: 1, invert: false }
export function readLook(saved: unknown): LookSettings {
  const s = saved && typeof saved === 'object' ? saved as Partial<LookSettings> : {}
  return { sensitivity: typeof s.sensitivity === 'number' && Number.isFinite(s.sensitivity) ? Math.min(3, Math.max(0.2, s.sensitivity)) : 1, invert: s.invert === true }
}
/** Mouse travel in pixels to radians. A single jump, as some browsers send when the pointer is captured, is ignored. */
export function look(dx: number, dy: number, { sensitivity, invert }: LookSettings) {
  if (Math.abs(dx) > 400 || Math.abs(dy) > 400) return { orbit: 0, pitch: 0 }
  return { orbit: dx * 0.0024 * sensitivity, pitch: dy * 0.002 * sensitivity * (invert ? -1 : 1) }
}
/** Thumbsticks: nothing near the centre, fine control early, full speed at the edge. */
export const stickCurve = (value: number) => { const v = Math.max(0, Math.abs(value) - 0.14) / 0.86; return Math.sign(value) * Math.min(1, v) ** 1.6 }

// ------------------------------------------------------------------ jumping
export interface JumpState { height: number; velocity: number; held: boolean; /** Seconds a press is still remembered for. */ early?: number }
/** A press just before landing still counts, and letting go early makes a smaller hop. */
export function stepJump(j: JumpState, dt: number, pressed: boolean, allowed: boolean): 'jump' | 'land' | null {
  let event: 'jump' | 'land' | null = null
  j.early = pressed && !j.held ? 0.14 : Math.max(0, (j.early ?? 0) - dt)
  if (allowed && j.height === 0 && j.early > 0) { j.velocity = 4.2; j.early = 0; event = 'jump' }
  if (!pressed && j.velocity > 1.9) j.velocity = 1.9
  const airborne = j.height > 0
  for (let left = dt; left > 1e-6; left -= 0.02) {
    const h = Math.min(0.02, left)
    j.height = Math.max(0, j.height + j.velocity * h - 0.5 * 9.81 * h * h)
    j.velocity = j.height > 0 ? j.velocity - 9.81 * h : 0
  }
  j.held = pressed
  if (airborne && j.height === 0) event = 'land'
  return event
}
/** Follows steps and slopes closely, without the jolt of standing on each one at once. A real change of place is taken at once. */
export const settle = (from: number, to: number, dt: number) => Math.abs(to - from) > 1.2 || !Number.isFinite(from) ? to : from + (to - from) * (1 - Math.exp(-dt * 16))

// ------------------------------------------------------------------ flying
export interface DroneState { x: number; y: number; z: number; yaw: number; vx: number; vy: number; vz: number; pitch: number; roll: number; spin: number; blocked: boolean; /** Height it climbs to by itself after take-off; gone once the pilot chooses a height. */ rise?: number }
export const droneLimits = { cruise: 11, fast: 24, climb: 6, ceiling: 120, clearance: 0.35, takeOff: 7 }
export const launchDrone = (x: number, y: number, z: number, yaw: number): DroneState => ({ x, y, z, yaw, vx: 0, vy: 2.4, vz: 0, pitch: 0, roll: 0, spin: 0, blocked: false, rise: y + droneLimits.takeOff })
/** A HUD button clicked with a pointer gives the keyboard straight back to the game, or Space would press that button again. */
export const letGo = (event: { detail: number; target: unknown }) => { const button = (event.target as { closest?: (s: string) => { blur(): void } | null } | null)?.closest?.('.hud button'); if (event.detail > 0 && button) { button.blur(); return true } return false }
/**
 * How steeply the drone flies when it is sent forward, in radians, up being positive: along the middle of the screen.
 * The camera rests looking a little down on the drone; there it flies level, and the nearer a look is to steep the more exactly it is followed.
 */
export function droneSight(pitch: number, rest: number) {
  const away = rest - pitch, past = Math.abs(away) - 0.05, sure = Math.min(1, past / 0.55)
  return past <= 0 ? 0 : away - Math.sign(away) * 0.05 * (1 - sure) - rest * sure
}
/**
 * Flies like a camera drone: it speeds up and slows down smoothly, tips towards where it is going, and hovers when the sticks are let go.
 * `floor` is the height of whatever is underneath, roofs included, so walls stop it and roofs can be landed on.
 */
export function stepDrone(d: DroneState, delta: number, stick: { forward: number; lateral: number; lift: number; fast: boolean; /** Slope of the pilot's look, from droneSight. */ sight?: number }, floor: (x: number, z: number) => number, allowed: (x: number, z: number) => boolean) {
  const top = stick.fast ? droneLimits.fast : droneLimits.cruise, size = Math.max(1, Math.hypot(stick.forward, stick.lateral)), sin = Math.sin(d.yaw), cos = Math.cos(d.yaw)
  const sight = stick.sight ?? 0, ahead = stick.forward / size, f = ahead * Math.cos(sight), s = stick.lateral / size, along = ahead * Math.sin(sight) * top
  d.blocked = false
  if (stick.lift || along) d.rise = undefined
  for (let left = Math.min(delta, 0.2); left > 1e-6; left -= 0.02) {
    const dt = Math.min(0.02, left), wantX = (sin * f + cos * s) * top, wantZ = (cos * f - sin * s) * top, wantY = d.rise !== undefined ? Math.min(droneLimits.climb, (d.rise - d.y) * 1.6) : Math.max(-1, Math.min(1, stick.lift)) * droneLimits.climb + along
    const ease = 1 - Math.exp(-dt * (ahead || s ? 1.9 : 2.6)), ax = (wantX - d.vx) * ease / dt, az = (wantZ - d.vz) * ease / dt
    d.vx += ax * dt; d.vz += az * dt; d.vy += (wantY - d.vy) * (1 - Math.exp(-dt * 4))
    const clear = (x: number, z: number) => allowed(x, z) && d.y >= floor(x, z) + droneLimits.clearance - 0.25
    const nx = d.x + d.vx * dt, nz = d.z + d.vz * dt
    if (clear(nx, nz)) { d.x = nx; d.z = nz }
    else if (clear(nx, d.z)) { d.x = nx; d.vz *= -0.2; d.blocked = true }
    else if (clear(d.x, nz)) { d.z = nz; d.vx *= -0.2; d.blocked = true }
    else { d.vx *= -0.2; d.vz *= -0.2; d.blocked = true }
    const low = floor(d.x, d.z) + droneLimits.clearance
    d.y += d.vy * dt
    if (d.y < low) { d.y = low; d.vy = Math.max(0, d.vy) }
    if (d.rise !== undefined && d.y > d.rise - 0.15) d.rise = undefined
    if (d.y > droneLimits.ceiling) { d.y = droneLimits.ceiling; d.vy = Math.min(0, d.vy) }
    const tip = 1 - Math.exp(-dt * 6)
    d.pitch += (Math.max(-0.42, Math.min(0.42, (d.vx * sin + d.vz * cos) * 0.012 + (ax * sin + az * cos) * 0.018)) - d.pitch) * tip
    d.roll += (Math.max(-0.42, Math.min(0.42, -(d.vx * cos - d.vz * sin) * 0.012 - (ax * cos - az * sin) * 0.018)) - d.roll) * tip
  }
  d.spin = (d.spin + delta * 70) % (Math.PI * 2)
}
