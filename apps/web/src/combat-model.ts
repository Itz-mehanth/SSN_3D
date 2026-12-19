// Local sandbox combat simulation. Networked PvP must use authoritative validation.
export type CombatPhase = 'idle' | 'windup' | 'active' | 'recovery'
export interface CombatState {
  phase: CombatPhase
  elapsed: number
  hitIds: Set<string>
}
export interface CombatPose { x: number; z: number; yaw: number }
export interface CombatTarget { id: string; x: number; z: number; enabled: boolean }
export const punchTiming = { windup: .14, active: .12, recovery: .32 } as const
export function createCombatState(): CombatState {
  return { phase: 'idle', elapsed: 0, hitIds: new Set() }
}
export function beginPunch(state: CombatState): boolean {
  if (state.phase !== 'idle') return false
  state.phase = 'windup'
  state.elapsed = 0
  state.hitIds.clear()
  return true
}
// Return whether the active window was traversed, including on a slow frame.
export function stepCombat(state: CombatState, delta: number): boolean {
  let remaining = Number.isFinite(delta) ? Math.max(0, Math.min(delta, .25)) : 0
  let active = state.phase === 'active'
  while (remaining > 0 && state.phase !== 'idle') {
    const phase: Exclude<CombatPhase, 'idle'> = state.phase
    const available = Math.max(0, punchTiming[phase] - state.elapsed)
    const step = Math.min(remaining, available)
    if (phase === 'active' && step > 0) active = true
    state.elapsed += step
    remaining -= step
    if (state.elapsed >= punchTiming[phase] - 1e-8) {
      state.phase = phase === 'windup' ? 'active' : phase === 'active' ? 'recovery' : 'idle'
      state.elapsed = 0
    }
  }
  return active
}
export function punchTargets(state: CombatState, attacker: CombatPose, targets: readonly CombatTarget[], visible: (target: CombatTarget) => boolean): string[] {
  const hits: string[] = []
  for (const target of targets) {
    if (!target.enabled || state.hitIds.has(target.id)) continue
    const dx = target.x - attacker.x, dz = target.z - attacker.z
    const distance = Math.hypot(dx, dz)
    if (!Number.isFinite(distance) || distance > 1.4 || distance < .001) continue
    const facing = (Math.sin(attacker.yaw)*dx + Math.cos(attacker.yaw)*dz)/distance
    if (facing < .65 || !visible(target)) continue
    state.hitIds.add(target.id)
    hits.push(target.id)
  }
  return hits
}
