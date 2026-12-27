import { useSyncExternalStore } from 'react'
import type { Spot } from './finder'

/** The directions on show, shared by the ground, the maps and the panel at the top. */
export interface Guidance {
  /** Which place these lead to. */
  to: string
  /** From where the player is to the end of the route. */
  rest: Spot[]
  left: number
  /** A point a few steps on, for the arrow. */
  next: Spot
  reached: boolean
  by: 'path' | 'road'
}
/** Metres from the end of the route, the yellow mark, at which the player has arrived. */
export const arrival = 10

let now: Guidance | null = null
const listeners = new Set<() => void>()
export function setGuidance(next: Guidance | null) {
  if (next === now) return
  now = next
  listeners.forEach((l) => l())
}
export const useGuidance = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => now)
