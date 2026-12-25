import { useSyncExternalStore } from 'react'

export interface JobView { title: string; objective: string; time?: number; meter?: { label: string; value: number }; note?: string }
export interface GameView {
  money: number
  stars: number
  job: JobView | null
  /** Where the current objective is, for the guide arrow and the maps. */
  goal: { x: number; z: number; label: string } | null
  offer: { id: string; title: string } | null
  talk: { id: number; name: string; /** Greeted by name, not just talked to. */ staff?: boolean } | null
  subtitle: { who: string; text: string } | null
  card: { kind: 'start' | 'win' | 'lose' | 'fine'; title: string; detail: string; amount?: number } | null
  best: Record<string, number>
  done: Record<string, number>
  radio: string | null
  rain: boolean
}
const saved = (() => { try { return JSON.parse(localStorage.getItem('ssn-game-v1') ?? '{}') as Partial<GameView> } catch { return {} } })()
const record = (v: unknown) => v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, n]) => Number.isFinite(n))) as Record<string, number> : {}
let view: GameView = {
  money: Number.isFinite(saved.money) ? Math.max(0, saved.money!) : 100, stars: 0, job: null, goal: null, offer: null, talk: null, subtitle: null, card: null,
  best: record(saved.best), done: record(saved.done), radio: null, rain: false,
}
const listeners = new Set<() => void>()
export const game = {
  get: () => view,
  set(next: Partial<GameView>) {
    if (Object.entries(next).every(([k, v]) => view[k as keyof GameView] === v)) return
    const keep = 'money' in next || 'best' in next || 'done' in next
    view = { ...view, ...next }
    if (keep) try { localStorage.setItem('ssn-game-v1', JSON.stringify({ money: view.money, best: view.best, done: view.done })) } catch { /* Storage is optional. */ }
    listeners.forEach((f) => f())
  },
  earn(amount: number) { game.set({ money: Math.max(0, Math.round(view.money + amount)) }) },
  subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } },
}
export const useGame = () => useSyncExternalStore(game.subscribe, game.get)

let cardTimer = 0
export function showCard(card: NonNullable<GameView['card']>, seconds = 4.2) {
  clearTimeout(cardTimer); game.set({ card }); cardTimer = window.setTimeout(() => game.set({ card: null }), seconds * 1000)
}
export const rupees = (amount: number) => `₹${Math.round(amount).toLocaleString('en-IN')}`
/** Ranks follow a student's years on campus. */
export const rank = (jobs: number) => jobs >= 25 ? 'Campus legend' : jobs >= 14 ? 'Final year' : jobs >= 7 ? 'Third year' : jobs >= 3 ? 'Second year' : 'Fresher'
