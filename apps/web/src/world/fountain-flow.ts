/**
 * How the fountain's water moves, in metres and seconds, with no drawing in it. The shaders, the stonework and the
 * tests all read these numbers. Nothing here was measured on site: shapes follow photographs of the garden, scaled
 * from the basin, whose radius the walk collision also uses.
 */
export const GRAVITY = 9.81
/** Ratio of surface tension to density for water, m3/s2. It is what drives ripples shorter than about 17 mm. */
const TENSION = 7.28e-5

/** Heights are above the site's zero, radii are from the middle of the basin. */
export const basin = { radius: 3.44, rim: 3.86, top: 0.975, level: 0.85, floor: 0.4 }
/** Water is pushed out all round the bowl, just under its cap. */
export const bowl = { lip: 0.735, spill: 2.275, top: 2.36 }
/** The column's foot and shaft, the bowl and the ball, as plain drums: radius, foot, head. */
export const drums: [number, number, number][] = [[0.34, 0.2, 1.02], [0.225, 1.02, 2.1], [0.7, 2.13, 2.35], [0.19, 2.35, 2.8]]

export interface Throw { from: [number, number, number]; go: [number, number, number]; /** Seconds in the air. */ time: number }

export const heightAt = (y: number, up: number, age: number) => y + up * age - GRAVITY * age * age / 2
/** Seconds until something thrown from `y` at `up` m/s comes down to `level`. */
export const airTime = (y: number, up: number, level: number) => (up + Math.sqrt(up * up + 2 * GRAVITY * (y - level))) / GRAVITY

/** Holes round the bowl. No two throw alike: lime has narrowed some of them. */
export const SPOUTS = 44
export const spouts: Throw[] = Array.from({ length: SPOUTS }, (_, i) => {
  const wander = (k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s) }
  const a = (i + 0.5 + (wander(1) - 0.5) * 0.4) / SPOUTS * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), out = 0.62 + wander(2) * 0.34, up = 0.2 + wander(3) * 0.3
  return { from: [c * bowl.lip, bowl.spill, s * bowl.lip], go: [c * out, up, s * out], time: airTime(bowl.spill, up, basin.level) }
})
export const reachOf = (t: Throw) => Math.hypot(t.from[0] + t.go[0] * t.time, t.from[2] + t.go[2] * t.time)
/** Where, on average, the falling water meets the basin. Ripples and foam start here. */
export const landing = spouts.reduce((sum, t) => sum + reachOf(t), 0) / SPOUTS

/** Between the holes the water leaves as one thin skirt, slower than the arcs. */
export const skirt = { lip: bowl.lip, y: bowl.spill, out: 0.6, up: 0.18, time: airTime(bowl.spill, 0.18, basin.level) }
/** How thin the skirt has become, against 1 at the bowl: the same water passes every height each second. */
export const thinning = (age: number) => skirt.lip * Math.hypot(skirt.out, skirt.up) / ((skirt.lip + skirt.out * age) * Math.hypot(skirt.out, skirt.up - GRAVITY * age))

/** Seconds before a round jet of this width (m) and speed (m/s) pinches into drops. Rough holes cut the smooth-jet length to about a half. */
export const breakAge = (width: number, speed: number) => 12 * width * Math.sqrt(speed * speed * width / TENSION) * 0.5 / speed

/** Angular speed of a ripple with wave number `k` on water `deep` metres deep: gravity, surface tension and the floor all count. */
export const rippleSpeed = (k: number, deep = basin.level - basin.floor) => Math.sqrt((GRAVITY * k + TENSION * k ** 3) * Math.tanh(k * deep))

/** The restless chop of the basin: many small waves in unrelated directions, none steep enough to break. */
export const chop = Array.from({ length: 10 }, (_, i) => {
  const angle = i * 2.39996 + 0.4, k = 8.5 * 1.27 ** i, steep = 0.026 - i * 0.0009
  return { x: Math.cos(angle) * k, z: Math.sin(angle) * k, height: steep / k, speed: rippleSpeed(k) }
})
