import { Mesher, Surf, rgb, type SurfId, type V3 } from './mesher.ts'
import { basin, bowl } from './fountain-flow.ts'

const TAU = Math.PI * 2
/** One corner of a turned profile: radius, height, how much light reaches it. */
type Turn = [r: number, y: number, light: number]

/** Turns a profile round the middle, like a potter's wheel. `cut` takes stone away with the angle, for flutes and joints. */
function turned(out: Mesher, x: number, z: number, profile: Turn[], columns: number | number[], color: V3, surf: SurfId, tone: (angle: number, row: number) => number = () => 1, cut?: (angle: number, row: number) => number, pattern = 1) {
  // Across an open joint the faces stay as they are; only true curves are smoothed.
  const turn = typeof columns === 'number' ? 0.012 : 0.0002
  const at = (angle: number, row: number): V3 => { const [r, y] = profile[row], q = r - (cut?.(angle, row) ?? 0); return [Math.cos(angle) * q, y, Math.sin(angle) * q] }
  const base = out.position.length / 3, angles = typeof columns === 'number' ? Array.from({ length: columns + 1 }, (_, i) => i / columns * TAU) : columns, sides = angles.length - 1
  for (let row = 0; row < profile.length; row++) for (let i = 0; i <= sides; i++) {
    const a = angles[i], p = at(a, row)
    // Rows this close belong to one worn edge, so their light runs together.
    const up = at(a, Math.min(profile.length - 1, row + 1)), down = at(a, Math.max(0, row - 1)), l = at(a - turn, row), r = at(a + turn, row)
    const ux = up[0] - down[0], uy = up[1] - down[1], uz = up[2] - down[2], vx = r[0] - l[0], vy = r[1] - l[1], vz = r[2] - l[2]
    const n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], length = Math.hypot(...n) || 1
    out.vertex([x + p[0], p[1], z + p[2]], [n[0] / length, n[1] / length, n[2] / length], color, profile[row][2] * tone(a, row), a * profile[row][0] * pattern, p[1] * pattern, surf)
  }
  for (let row = 0; row < profile.length - 1; row++) for (let i = 0; i < sides; i++) {
    const a = base + row * (sides + 1) + i, b = a + sides + 1
    out.index.push(a, b, a + 1, a + 1, b, b + 1)
  }
}

/** Slow uneven bands round the stone, 0 to 1: where water keeps running and where it only splashes. */
export const runs = (a: number) => 0.5 + 0.22 * Math.sin(a * 5 + 1.3) + 0.16 * Math.sin(a * 11 + 4.1) + 0.12 * Math.sin(a * 23 + 0.6)

/** How dark splashes keep the inner edge of the coping: reaching further out in some places than others. */
const splashed = (a: number, row: number) => 1 - 0.58 * Math.min(1, Math.max(0, (runs(a * 3) - 0.52 + (row - 7) * 0.2) * 2.2))
const carved = rgb('#7f8380'), coping = rgb('#bdb5a4'), granite = rgb('#959085'), dark = rgb('#2b2c2b')
/** Columns for a ring of separate stones: two close together at each joint, and enough between them to stay round. */
const jointed = (count: number, half: number, between: number) => Array.from({ length: count }, (_, i) => [0, half, ...Array.from({ length: between + 1 }, (_, k) => half * 1.6 + (1 - half * 3.2) * k / between), 1 - half].map((f) => (i + f) / count * TAU)).flat().concat(TAU)
const notch = (a: number, count: number, half: number) => { const f = ((a / TAU * count) % 1 + 1) % 1; return Math.min(f, 1 - f) < half ? 1 : 0 }

/** Basin wall, rounded coping, and the column that carries the bowl and the ball. */
export function fountainStone(x: number, z: number, solid: Mesher) {
  const g = 0.22
  // Upright granite slabs, stained where the coping drips, darker at the foot.
  const slab = (a: number) => { const s = Math.sin(Math.floor(((a / TAU + 1) % 1) * 48) * 12.9898) * 43758.5453; return 0.86 + (s - Math.floor(s)) * 0.18 }
  turned(solid, x, z, [[3.735, g - 0.03, 0.4], [3.735, g + 0.06, 0.62], [3.735, 0.47, 0.86], [3.735, 0.71, 0.88], [3.735, 0.795, 0.62], [3.735, 0.83, 0.38]], jointed(48, 0.012, 1), granite, Surf.concrete, (a) => slab(a + 0.0002) * (notch(a, 48, 0.0125) ? 0.42 : 1), (a) => notch(a, 48, 0.0125) * 0.005)
  // Splashes keep the inner edge dark and wet; the outer edge dries in the sun.
  turned(solid, x, z, [[3.735, 0.822, 0.45], [3.82, 0.822, 0.55], [3.848, 0.84, 0.85], [basin.rim, 0.87, 1], [basin.rim, 0.915, 1], [3.846, 0.95, 1], [3.8, 0.97, 1], [3.7, basin.top, 1], [3.56, basin.top, 0.94], [3.5, 0.97, 0.74], [3.46, 0.95, 0.6], [basin.radius, 0.92, 0.5], [basin.radius, 0.885, 0.4], [3.47, 0.875, 0.3], [3.47, 0.81, 0.3]],
    jointed(24, 0.005, 4), coping, Surf.concrete, (a, row) => (notch(a, 24, 0.0055) ? 0.5 : 0.93 + 0.07 * runs(a * 2)) * (row > 7 ? splashed(a, row) : 1), (a, row) => row > 1 && row < 9 ? notch(a, 24, 0.0055) * 0.005 : 0)
  // Louvred openings in the wall, as the photographs show: a dark box behind five slats.
  for (let k = 0; k < 8; k++) {
    const a = (k + 0.72) / 8 * TAU, at = (r: number): [number, number] => [x + Math.cos(a) * r, z + Math.sin(a) * r], [bx, bz] = at(3.735)
    solid.box(bx, 0.44, bz, 0.03, 0.17, 0.3, dark, Surf.metal, -a)
    const [sx, sz] = at(3.755)
    for (let i = 0; i < 5; i++) solid.box(sx, 0.448 + i * 0.033, sz, 0.018, 0.012, 0.28, rgb('#77756e'), Surf.metal, -a)
  }

  const wet = (a: number) => 0.6 + 0.3 * runs(a)
  // A banded foot, a plain shaft that narrows upwards, and a neck ring.
  turned(solid, x, z, [[0.4, basin.floor, 0.4], [0.4, 0.72, 0.6], [0.395, 0.745, 0.72], [0.375, 0.765, 0.72], [0.345, 0.78, 0.6], [0.34, 0.8, 0.72], [0.34, 0.97, 0.84], [0.33, 1.0, 0.95], [0.3, 1.02, 0.8], [0.275, 1.035, 0.62], [0.268, 1.07, 0.74], [0.258, 1.2, 0.86], [0.235, 1.5, 0.88], [0.212, 1.8, 0.8], [0.203, 1.93, 0.7], [0.228, 1.95, 0.72], [0.235, 1.975, 0.72], [0.225, 2.0, 0.56], [0.21, 2.015, 0.45], [0.24, 2.05, 0.42]], 44, carved, Surf.concrete, wet)
  // The bowl is shallow and closed: a flared underside, the slot the water leaves by, and a thick rounded cap.
  turned(solid, x, z, [[0.24, 2.05, 0.42], [0.36, 2.09, 0.42], [0.52, 2.14, 0.45], [0.66, 2.2, 0.52], [0.725, 2.24, 0.6], [bowl.lip, 2.258, 0.66], [bowl.lip, bowl.spill - 0.008, 0.5], [0.72, bowl.spill - 0.006, 0.35], [0.712, bowl.spill, 0.3], [0.72, bowl.spill + 0.007, 0.35], [0.738, bowl.spill + 0.012, 0.6], [0.752, 2.3, 0.9], [0.75, 2.325, 1], [0.73, 2.345, 1], [0.69, bowl.top, 1], [0.5, 2.378, 0.95], [0.3, 2.388, 0.85], [0.16, 2.39, 0.6]], 60, carved, Surf.concrete, (a) => 0.72 + 0.28 * runs(a))
  // The stone ball: carved bands round it and meridians over it, standing on a short neck.
  const ball: Turn[] = [[0.13, 2.385, 0.5], [0.115, 2.398, 0.5]]
  for (let i = 1; i <= 17; i++) { const t = -1.12 + (i - 1) / 16 * 2.69, groove = [4, 9, 13].includes(i) ? 0.007 : 0; ball.push([Math.max(0.001, Math.cos(t) * 0.225 - groove), 2.608 + Math.sin(t) * 0.225, (groove ? 0.6 : 1) * (0.72 + 0.28 * Math.min(1, (t + 1.12) / 1.3))]) }
  turned(solid, x, z, ball, jointed(8, 0.022, 3), rgb('#908f86'), Surf.concrete, (a, row) => (0.88 + 0.12 * runs(a)) * (row > 2 && row < 16 && notch(a, 8, 0.023) ? 0.68 : 1), (a, row) => row > 2 && row < 16 ? notch(a, 8, 0.023) * 0.006 : 0)
}

/** The outside of the stone that water runs down, for the wet film drawn over it, high to low: the splashed edge of the coping, then the bowl and column. */
export const wetSkin: [number, number][][] = [
  [[3.62, 0.979], [3.5, 0.974], [3.457, 0.954], [3.435, 0.92], [3.435, 0.885]],
  [[0.739, 2.256], [0.729, 2.236], [0.664, 2.195], [0.524, 2.135], [0.364, 2.085], [0.246, 2.045], [0.24, 1.97], [0.21, 1.93], [0.218, 1.8], [0.241, 1.5], [0.264, 1.2], [0.275, 1.06], [0.304, 1.025], [0.346, 0.97], [0.346, 0.8], [0.38, 0.77], [0.406, 0.73], [0.406, 0.69]],
]
