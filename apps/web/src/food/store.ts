/**
 * What has been bought and is still to be eaten, what is being eaten, and which counter the player is at.
 * The money is the game's own, from life/game.ts, so what a job pays can be spent here.
 */
import { useSyncExternalStore } from 'react'
import { game } from '../life/game.ts'
import { dishes, mealSeconds, type Dish, type Shop } from './menu.ts'

export interface Meal { id: string; /** performance.now() when the first mouthful began. */ started: number }
export interface FoodView {
  /** Bought and not yet eaten, oldest first. */
  bag: string[]
  meal: Meal | null
  /** The counter in reach, and what the panel shows. */
  shop: Shop | null
  panel: 'menu' | 'bag' | null
  /** A dish the player could not pay for, while the warning is up. */
  short: Dish | null
  /** The dish bought last at this counter. */
  bought: Dish | null
}

const key = 'ssn-food-v1'
const saved = (() => { try { const list: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(list) ? list.filter((id): id is string => dishes.has(id)).slice(0, 40) : [] } catch { return [] } })()
let view: FoodView = { bag: saved, meal: null, shop: null, panel: null, short: null, bought: null }
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | undefined

function set(next: Partial<FoodView>) {
  if (Object.entries(next).every(([k, v]) => view[k as keyof FoodView] === v)) return
  view = { ...view, ...next }
  if ('bag' in next) try { localStorage.setItem(key, JSON.stringify(view.bag)) } catch { /* Storage is optional. */ }
  listeners.forEach((f) => f())
}

export const food = {
  get: () => view,
  subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } },
  /** The player has walked up to a counter, or away from it. Its menu comes up on arriving and goes on leaving. */
  near(shop: Shop | undefined) {
    const next = shop ?? null
    if (next === view.shop) return
    set({ shop: next, bought: null, short: null, panel: next ? view.meal ? null : 'menu' : view.panel === 'menu' ? null : view.panel })
  },
  /** Opens or closes: the menu at a counter, what is in hand anywhere else. */
  toggle() { set(view.panel ? { panel: null, short: null } : { panel: view.shop ? 'menu' : 'bag' }) },
  show(panel: 'menu' | 'bag') { set({ panel }) },
  close() { if (view.short) set({ short: null }); else set({ panel: null }) },
  /** Pays for a dish. Without enough money nothing changes hands and the warning goes up. */
  buy(id: string) {
    const dish = dishes.get(id)
    if (!dish) return false
    if (game.get().money < dish.price) { set({ short: dish, bought: null }); return false }
    game.earn(-dish.price)
    set({ bag: [...view.bag, id], bought: dish, short: null })
    return true
  },
  dismiss() { set({ short: null }) },
  /** Starts on something that was bought. One thing at a time. */
  eat(id: string, now = performance.now()) {
    const at = view.bag.indexOf(id), dish = dishes.get(id)
    if (at < 0 || !dish || view.meal) return false
    set({ bag: view.bag.filter((_, i) => i !== at), meal: { id, started: now }, panel: null, bought: null, short: null })
    clearTimeout(timer); timer = setTimeout(() => food.finish(), mealSeconds(dish) * 1000)
    return true
  },
  finish() { clearTimeout(timer); set({ meal: null }) },
}
export const useFood = () => useSyncExternalStore(food.subscribe, food.get, food.get)
