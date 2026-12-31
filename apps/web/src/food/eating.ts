/**
 * What the character holds while eating, and where the hands go. Small things and drinks are lifted to the mouth;
 * a plate or a packet is held in the left hand while the right carries each mouthful up.
 * Places are in metres from the character's feet, facing +Z.
 */
import { Box3, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three'
import { biteSeconds, dishes, eaten } from './menu.ts'
import { buildFood, type FoodModel } from './models.ts'
import type { Meal } from './store.ts'

export type Spot = [number, number, number]
export interface Hands { left?: Spot; right: Spot; weight: number }

/** Where the food goes on each kind of body: the mouth, a plate held in front, and a cup waiting to be lifted. */
const bodies: Record<'student' | 'tall', { mouth: Spot; plate: Spot; low: Spot }> = {
  // The students' heads are large, so "just clear of the face" is well forward.
  student: { mouth: [-0.02, 1.19, 0.46], plate: [0.07, 0.95, 0.35], low: [-0.17, 1.0, 0.36] },
  tall: { mouth: [-0.01, 1.53, 0.19], plate: [0.1, 1.17, 0.33], low: [-0.2, 1.2, 0.32] },
}
const ease = (t: number) => t * t * (3 - 2 * t)
/** 0 with the food held low, 1 at the mouth: up, a moment there, and down again, once for each mouthful. */
export const lift = (seconds: number) => { const t = (seconds % biteSeconds) / biteSeconds; return t < 0.42 ? ease(t / 0.42) : t < 0.62 ? 1 : ease((1 - t) / 0.38) }
const mix = (a: Spot, b: Spot, t: number): Spot => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

export function createEating(body: keyof typeof bodies = 'student') {
  const { mouth, plate, low: rest } = bodies[body]
  const group = new Group(), paint = new MeshStandardMaterial({ roughness: 0.7 }), geometry = new SphereGeometry(0.036, 10, 8), morsel = new Mesh(geometry, paint)
  group.add(morsel); group.visible = false
  let model: FoodModel | null = null, showing = '', height = 0
  const drop = () => { if (model) { group.remove(model.object); model.dispose(); model = null } showing = ''; group.visible = false }
  return {
    group,
    step(meal: Meal | null | undefined, now: number): Hands | null {
      const dish = meal && dishes.get(meal.id)
      if (!meal || !dish) { drop(); return null }
      if (showing !== meal.id) {
        drop(); model = buildFood(meal.id); showing = meal.id; group.add(model.object)
        height = new Box3().setFromObject(model.object).getSize(new Vector3()).y
      }
      const seconds = Math.max(0, (now - meal.started) / 1000), up = lift(seconds), gone = eaten(dish, seconds), m = model!
      group.visible = true; m.left(gone)
      const weight = Math.min(1, seconds * 3.5)
      if (dish.serve === 'drink' || m.held) {
        const size = 1.6, tall = height * size, tip = dish.serve === 'drink' ? -0.75 * up : -0.25 * up
        // The top of it comes to the mouth; the hand stays about a third of the way up.
        const low: Spot = [rest[0], rest[1] - tall * 0.3, rest[2]], high: Spot = [mouth[0], mouth[1] - tall * Math.cos(tip) * 0.88, mouth[2] - tall * Math.sin(tip) * 0.88]
        const at = mix(low, high, up)
        m.object.position.set(...at); m.object.rotation.set(tip, 0, 0); m.object.scale.setScalar(size); morsel.visible = false
        return { right: [at[0] - 0.075, at[1] + tall * 0.32 * Math.cos(tip), at[2] + tall * 0.32 * Math.sin(tip) - 0.03], weight }
      }
      const size = 1.35
      m.object.position.set(...plate); m.object.rotation.set(0.12, 0, 0); m.object.scale.setScalar(size)
      const from: Spot = [plate[0] - 0.08, plate[1] + Math.min(0.12, height * size) + 0.02, plate[2]], at = mix(from, mouth, up)
      // The mouthful goes up in the right hand and is gone at the mouth; the hand comes back empty.
      const t = (seconds % biteSeconds) / biteSeconds
      morsel.visible = t > 0.06 && t < 0.56 && gone < 1
      morsel.position.set(...at); paint.color.copy(m.colour(gone))
      return { left: [plate[0] + 0.15, plate[1] - 0.01, plate[2] - 0.08], right: [at[0] - 0.095, at[1] - 0.065, at[2] - 0.065], weight }
    },
    dispose() { drop(); geometry.dispose(); paint.dispose() },
  }
}
