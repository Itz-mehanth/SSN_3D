/**
 * A small 3D model of everything the counters sell, built from plain shapes, with our own colours and no brands.
 * Each stands on y = 0 at its middle, in metres. `left(gone)` shows what is left after a share of it has been eaten or drunk:
 * food goes mouthful by mouthful, a drink goes down, and the plate, cup or wrapper stays.
 */
import {
  BoxGeometry, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry,
  Mesh, MeshStandardMaterial, Object3D, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three'

export interface FoodModel {
  object: Group
  /** Whether it is lifted to the mouth whole, not eaten off a plate or out of a packet. */
  held: boolean
  /** Show what is left once this share, 0 to 1, is gone. */
  left: (gone: number) => void
  /** The colour of the next mouthful. */
  colour: (gone: number) => Color
  dispose: () => void
}

type Look = { rough?: number; metal?: number; clear?: number; glow?: number }
type Build = ReturnType<typeof kit>

/** Always the same scatter, so a dish looks the same every time. */
const odd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }

function kit() {
  const root = new Group(), bites: Object3D[] = [], levels: Group[] = [], shapes: BufferGeometry[] = [], paints = new Map<string, MeshStandardMaterial>()
  const paint = (color: string, { rough = 0.7, metal = 0, clear, glow = 0 }: Look = {}) => {
    const key = `${color}|${rough}|${metal}|${clear}|${glow}`
    let m = paints.get(key)
    if (!m) {
      m = new MeshStandardMaterial({ color, roughness: rough, metalness: metal, side: DoubleSide, emissive: color, emissiveIntensity: glow })
      if (clear !== undefined) Object.assign(m, { transparent: true, opacity: clear, depthWrite: false })
      paints.set(key, m)
    }
    return m
  }
  const add = (geometry: BufferGeometry, color: string, look?: Look, into: Object3D = root) => {
    shapes.push(geometry)
    const mesh = new Mesh(geometry, paint(color, look)); mesh.castShadow = !look?.clear; into.add(mesh); return mesh
  }
  /** One mouthful: what is put in it goes away together. Mouthfuls go in the order they are made. */
  const bite = () => { const g = new Group(); root.add(g); bites.push(g); return g }
  const at = <T extends Object3D>(o: T, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o }
  const box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, into?: Object3D, look?: Look) => at(add(new BoxGeometry(w, h, d), color, look, into), x, y, z)
  /** A round thing standing on y. */
  const tube = (top: number, low: number, h: number, color: string, x: number, y: number, z: number, into?: Object3D, look?: Look, sides = 24, open = false) =>
    at(add(new CylinderGeometry(top, low, h, sides, 1, open), color, look, into), x, y + h / 2, z)
  const ball = (r: number, color: string, x: number, y: number, z: number, into?: Object3D, squash: [number, number, number] = [1, 1, 1], look?: Look) => {
    const m = at(add(new SphereGeometry(r, 14, 10), color, look, into), x, y, z); m.scale.set(...squash); return m
  }
  const ring = (r: number, thick: number, color: string, x: number, y: number, z: number, into?: Object3D, arc = Math.PI * 2, turn = 0, look?: Look) =>
    at(add(new TorusGeometry(r, thick, 10, Math.max(8, Math.round(arc * 6)), arc), color, look, into), x, y, z, -Math.PI / 2, 0, turn)
  const pill = (r: number, long: number, color: string, x: number, y: number, z: number, into?: Object3D, rz = 0, ry = 0, look?: Look) => at(add(new CapsuleGeometry(r, long, 4, 10), color, look, into), x, y, z, 0, ry, rz)
  /** A flat shape, given in x and z, raised from y by h. */
  const slab = (points: [number, number][], h: number, color: string, y: number, into?: Object3D, look?: Look) => {
    const shape = new Shape(points.map(([x, z]) => new Vector2(x, -z)))
    const geometry = new ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }); geometry.rotateX(-Math.PI / 2)
    return at(add(geometry, color, look, into), 0, y, 0)
  }
  /** The part of a disc between two places along x: what a burger or a biscuit is after some bites. */
  const chord = (r: number, x0: number, x1: number, h: number, color: string, y: number, into?: Object3D) => {
    const a = Math.max(-r, x0), b = Math.min(r, x1); if (b - a < 0.002) return
    const side = Array.from({ length: 7 }, (_, i): [number, number] => { const x = a + (b - a) * i / 6; return [x, Math.sqrt(Math.max(0, r * r - x * x))] })
    slab([...side, ...side.map(([x, z]): [number, number] => [x, -z]).reverse()], h, color, y, into)
  }
  /** A turned shape from [radius, height] points. */
  const turned = (profile: [number, number][], color: string, y: number, into?: Object3D, look?: Look, x = 0, z = 0) => at(add(new LatheGeometry(profile.map(([r, h]) => new Vector2(r, h)), 28), color, look, into), x, y, z)
  /** A slice of something round about the x axis, such as a fruit, a roll or a sausage: radius as a function of x. */
  const round = (radius: (x: number) => number, x0: number, x1: number, color: string, y: number, into?: Object3D, z = 0) => {
    // The two rim points are given twice, which keeps the cut faces flat instead of shading round the edge.
    const steps = 5, side = Array.from({ length: steps + 1 }, (_, i) => { const x = x0 + (x1 - x0) * i / steps; return new Vector2(Math.max(0.0001, radius(x)), x) })
    const pts = [new Vector2(0.0001, x0), side[0].clone(), ...side, side[steps].clone(), new Vector2(0.0001, x1)]
    const geometry = new LatheGeometry(pts, 18); geometry.rotateZ(-Math.PI / 2)
    return at(add(geometry, color, undefined, into), 0, y, z)
  }
  const bend = (points: [number, number, number][], thick: number, color: string, into?: Object3D) => add(new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 24, thick, 9), color, undefined, into)
  /** A drink, or anything spooned out of a cup: it stands on `base` and goes down as it is taken. */
  const liquid = (top: number, low: number, h: number, color: string, base: number) => {
    const g = new Group(); g.position.y = base; root.add(g); levels.push(g); tube(top, low, h, color, 0, 0, 0, g, { rough: 0.35 }); return g
  }
  const plate = (r = 0.11, color = '#e9e6de') => turned([[0, 0.004], [r * 0.72, 0.004], [r, 0.018], [r * 0.99, 0.022], [r * 0.7, 0.01], [0, 0.01]], color, 0, undefined, { rough: 0.3 })
  const bowl = (r = 0.085, color = '#e9e6de', deep = 0.05, x = 0, z = 0) => turned([[0, 0.003], [r * 0.55, 0.003], [r * 0.92, deep * 0.6], [r, deep], [r * 0.93, deep], [r * 0.84, deep * 0.62], [r * 0.5, 0.012], [0, 0.012]], color, 0, undefined, { rough: 0.3 }, x, z)
  const glass = (top: number, low: number, h: number) => { tube(top, low, h, '#dff3f8', 0, 0, 0, undefined, { rough: 0.05, clear: 0.28 }, 24, true); tube(low, low, 0.006, '#cfe6ee', 0, 0, 0, undefined, { rough: 0.05, clear: 0.6 }); ring(top, 0.0022, '#e8f6fa', 0, h, 0) }
  const straw = (color: string, h: number, lean = 0.22) => at(add(new CylinderGeometry(0.0045, 0.0045, h, 8), color), 0.014, h / 2 + 0.02, 0, 0, 0, -lean)
  return { root, bites, levels, shapes, paints, add, bite, at, box, tube, ball, ring, pill, slab, chord, turned, round, bend, liquid, plate, bowl, glass, straw }
}

/* ------------------------------------------------------------------ shapes shared by several dishes */

/** Stacked discs bitten from the right: burgers. */
function burger(k: Build, filling: string, sauce: string) {
  const parts = 4, r = 0.065
  for (let i = parts - 1; i >= 0; i--) {
    const g = k.bite(), x0 = -r + i * 2 * r / parts, x1 = x0 + 2 * r / parts
    k.chord(r, x0, x1, 0.022, '#c88a3d', 0.012, g); k.chord(r * 1.08, x0, x1, 0.007, '#63a83a', 0.034, g); k.chord(r * 1.02, x0, x1, 0.022, filling, 0.041, g)
    k.chord(r * 1.06, x0, x1, 0.004, sauce, 0.063, g); k.chord(r, x0, x1, 0.007, '#c9402c', 0.067, g)
    k.chord(r, x0, x1, 0.016, '#d29446', 0.074, g); k.chord(r * 0.88, x0, x1, 0.012, '#c9873a', 0.09, g); k.chord(r * 0.62, x0, x1, 0.008, '#bd7b31', 0.102, g)
    for (let s = 0; s < 5; s++) k.ball(0.0035, '#f6e8c3', x0 + odd(i * 7 + s) * (x1 - x0), 0.11 - Math.abs(x0 + x1) * 0.12, (odd(i + s * 3) - 0.5) * 0.05, g, [1.3, 0.6, 1])
  }
  k.plate(0.1, '#d9c49a')
}
/** Something wrapped and held upright: rolls. */
function roll(k: Build, filling: string[]) {
  const r = 0.033
  k.tube(r * 1.12, r * 0.9, 0.085, '#e8e4da', 0, 0, 0); k.tube(r * 1.13, r * 1.11, 0.014, '#c4452f', 0, 0.05, 0)
  for (let i = 3; i >= 0; i--) {
    const g = k.bite(), y = 0.07 + i * 0.028
    k.tube(r, r, 0.028, '#d9a85e', 0, y, 0, g); k.tube(r * 0.82, r * 0.82, 0.003, filling[0], 0, y + 0.028, 0, g)
    for (let s = 0; s < 7; s++) k.ball(0.008, filling[s % filling.length], Math.cos(s * 0.9) * r * 0.5, y + 0.031, Math.sin(s * 0.9) * r * 0.5, g)
    for (let s = 0; s < 3; s++) k.ball(0.006, '#9b6a2c', Math.cos(s * 2.1 + i) * r, y + 0.014, Math.sin(s * 2.1 + i) * r, g, [0.5, 1, 1])
  }
}
/** A flaky pastry envelope. */
function puff(k: Build, inside: string, egg = false) {
  for (let i = 3; i >= 0; i--) {
    const g = k.bite(), x = -0.048 + i * 0.032
    k.box(0.032, 0.011, 0.075, '#c58a35', x, 0.008, 0, g); k.box(0.032, 0.012, 0.064, inside, x, 0.019, 0, g); k.box(0.032, 0.016, 0.076, '#dca245', x, 0.032, 0, g)
    for (let s = -1; s <= 1; s++) k.box(0.004, 0.003, 0.06, '#eec06a', x + s * 0.01, 0.041, 0, g)
    if (egg && (i === 1 || i === 2)) { k.ball(0.022, '#f7f3e8', x, 0.022, 0.028, g, [0.7, 0.55, 0.6]); k.ball(0.011, '#f0b21f', x, 0.024, 0.04, g, [0.7, 0.8, 0.4]) }
  }
  k.plate(0.085, '#d9c49a')
}
/** Food in a bowl, in heaps that go one by one. */
function heap(k: Build, base: string, bits: string[], dish: string, bit = 0.008) {
  k.bowl(0.085, dish)
  const spots: [number, number, number][] = [[0, 0.052, 0], [0.035, 0.038, 0], [-0.035, 0.038, 0.008], [0.008, 0.038, 0.037], [-0.006, 0.038, -0.037], [0.028, 0.034, -0.028], [-0.028, 0.034, 0.028]]
  spots.forEach(([x, y, z], i) => {
    const g = k.bite(); k.ball(0.033, base, x, y, z, g, [1, 0.7, 1])
    for (let s = 0; s < 5; s++) k.ball(bit, bits[(i + s) % bits.length], x + (odd(i * 9 + s) - 0.5) * 0.045, y + 0.018 + odd(s + i) * 0.008, z + (odd(i + s * 5) - 0.5) * 0.045, g)
  })
}
/** A tangle of noodles, a few strands to each mouthful. */
function tangle(k: Build, color: string, bits: string[], r: number, y: number, mouthfuls = 6) {
  for (let i = 0; i < mouthfuls; i++) {
    const g = k.bite(), level = y + (mouthfuls - i) * 0.0045
    for (let s = 0; s < 6; s++) { const n = i * 6 + s; k.at(k.ring(r * (0.25 + odd(n) * 0.3), 0.0034, color, 0, 0, 0, g), (odd(n + 1) - 0.5) * r * 1.1, level + odd(n + 2) * 0.008, (odd(n + 3) - 0.5) * r * 1.1, -Math.PI / 2 + (odd(n + 4) - 0.5) * 0.8, (odd(n + 5) - 0.5) * 0.8, odd(n + 6) * 6) }
    for (let s = 0; s < 2; s++) k.ball(0.007, bits[(i + s) % bits.length], (odd(i * 3 + s) - 0.5) * r * 1.3, level + 0.014, (odd(i + s * 11) - 0.5) * r * 1.3, g)
  }
}
/** A cup or mug with what is in it; a handle and a saucer if it has them. */
function cup(k: Build, color: string, drink: string, r: number, h: number, extras: { saucer?: boolean; handle?: boolean; foam?: string } = {}) {
  const lift = extras.saucer ? 0.012 : 0
  if (extras.saucer) k.plate(r * 2, color)
  k.tube(r, r * 0.8, h, color, 0, lift, 0, undefined, { rough: 0.3 }, 24, true); k.tube(r * 0.8, r * 0.8, 0.006, color, 0, lift, 0); k.ring(r, 0.0028, color, 0, lift + h, 0)
  if (extras.handle) k.at(k.add(new TorusGeometry(h * 0.27, 0.006, 8, 20, Math.PI), color, { rough: 0.3 }), r * 0.95, lift + h * 0.52, 0, 0, 0, -Math.PI / 2)
  const level = k.liquid(r * 0.93, r * 0.77, h - 0.014, drink, lift + 0.006)
  if (extras.foam) k.tube(r * 0.55, r * 0.55, 0.003, extras.foam, 0, h - 0.013, 0, level)
}
/** A tall or short glass of something cold. */
function tumbler(k: Build, drink: string, h: number, r: number, straw?: string) { k.glass(r, r * 0.8, h); k.liquid(r * 0.91, r * 0.77, h * 0.8, drink, 0.008); if (straw) k.straw(straw, h + 0.05) }
/** A scoop-topped cone, and the other frozen things on sticks. */
function stick(k: Build, h = 0.07) { k.box(0.012, h, 0.005, '#d8b57c', 0, h / 2, 0) }

/* ------------------------------------------------------------------ the menu, dish by dish */

const recipes: Record<string, (k: Build) => void> = {
  // PR Canteen
  samosa: (k) => {
    for (const [x, turn] of [[0.036, 0.6], [-0.036, -0.3]]) {
      const top = k.bite(), low = k.bite()
      k.at(k.add(new ConeGeometry(0.024, 0.036, 3), '#c98f3a', undefined, top), x, 0.063, 0, 0, turn)
      k.at(k.add(new CylinderGeometry(0.024, 0.046, 0.035, 3), '#c4872f', undefined, low), x, 0.028, 0, 0, turn)
      k.tube(0.023, 0.023, 0.002, '#d8a21f', x, 0.0455, 0, low, undefined, 3).rotation.y = turn
    }
    k.plate(0.095, '#d9c49a')
  },
  'veg-puff': (k) => puff(k, '#b8641f'),
  'egg-puff': (k) => puff(k, '#a9481c', true),
  'bread-omelette': (k) => {
    for (let i = 3; i >= 0; i--) {
      const g = k.bite(), x = -0.048 + i * 0.032
      k.box(0.032, 0.015, 0.1, '#d9a55c', x, 0.02, 0, g); k.box(0.032, 0.014, 0.108, '#f1c232', x, 0.035, 0, g); k.box(0.032, 0.015, 0.1, '#dfae66', x, 0.05, 0, g)
      for (let s = 0; s < 3; s++) k.ball(0.005, ['#3f7d32', '#c0392b', '#e8e0c8'][(i + s) % 3], x, 0.036, 0.055 - s * 0.004, g)
      for (const z of [-0.051, 0.051]) k.box(0.032, 0.015, 0.003, '#a86a2c', x, 0.05, z, g)
    }
    k.plate(0.11)
  },
  'veg-sandwich': (k) => {
    for (const [side, ox] of [[1, 0.008], [-1, -0.008]]) for (const half of [1, 0]) {
      const g = k.bite(), tri: [number, number][] = half ? [[0, -0.02], [0.03, -0.02], [0, 0.055]] : [[0, -0.065], [0.065, -0.065], [0.03, -0.02], [0, -0.02]]
      const pts = tri.map(([x, z]): [number, number] => [ox + side * x, z])
      k.slab(pts, 0.014, '#efdcb0', 0.012, g); k.slab(pts, 0.006, '#5f9e3a', 0.026, g); k.slab(pts, 0.006, '#c9402c', 0.032, g); k.slab(pts, 0.006, '#e8c34a', 0.038, g); k.slab(pts, 0.014, '#e9cf98', 0.044, g)
    }
    k.plate(0.11)
  },
  'masala-maggi': (k) => { k.bowl(0.082, '#2f6f9a'); tangle(k, '#f0c23c', ['#3f8b36', '#c9402c', '#e98a24'], 0.055, 0.015) },
  // Main Canteen
  idli: (k) => {
    for (const [x, z] of [[-0.047, 0.012], [0.008, -0.04]]) for (const side of [1, -1]) {
      const g = k.bite()
      k.chord(0.038, side > 0 ? 0 : -0.038, side > 0 ? 0.038 : 0, 0.016, '#f7f4ea', 0.011, g)
      k.at(k.ball(0.019, '#fbf9f2', 0, 0, 0, g, [1, 0.5, 1.9]), side * 0.017, 0.027, 0)
      g.position.set(x, 0, z)
    }
    k.bowl(0.028, '#b9bdbd', 0.028, 0.05, 0.035); k.tube(0.022, 0.022, 0.004, '#8fb65a', 0.05, 0.018, 0.035); k.plate(0.12, '#c9ced1')
  },
  'medu-vada': (k) => {
    for (const [x, z] of [[-0.042, 0.02], [0.04, -0.025]]) for (const half of [0, 1]) { const g = k.bite(); k.ring(0.024, 0.016, '#b9741f', x, 0.028, z, g, Math.PI, half * Math.PI) }
    k.bowl(0.028, '#b9bdbd', 0.028, 0.045, 0.048); k.tube(0.022, 0.022, 0.004, '#c4572a', 0.045, 0.018, 0.048); k.plate(0.12, '#c9ced1')
  },
  pongal: (k) => heap(k, '#e6c65c', ['#f3e2a0', '#3f7d32', '#2b2b22', '#d9a441'], '#c9ced1', 0.006),
  upma: (k) => heap(k, '#e9d79a', ['#3f7d32', '#c9402c', '#b9741f', '#f4ead0'], '#c9ced1', 0.0058),
  poori: (k) => {
    for (const [x, y, z] of [[-0.038, 0.042, 0.02], [-0.02, 0.03, -0.035], [-0.045, 0.02, 0.0]]) { const g = k.bite(); k.ball(0.04, '#d99a35', x, y, z, g, [1, 0.45, 1]); k.ball(0.016, '#b8741f', x + 0.008, y + 0.013, z, g, [1, 0.35, 1]) }
    k.bowl(0.036, '#b9bdbd', 0.032, 0.05, 0.012); const g = k.bite(); for (let s = 0; s < 8; s++) k.ball(0.01, s % 4 ? '#e2b431' : '#c9702a', 0.05 + (odd(s) - 0.5) * 0.04, 0.026 + odd(s + 9) * 0.008, 0.012 + (odd(s + 3) - 0.5) * 0.04, g)
    k.plate(0.125, '#c9ced1')
  },
  'masala-dosa': (k) => {
    const radius = (x: number) => 0.014 + (x + 0.13) * 0.075
    for (let i = 4; i >= 0; i--) {
      const g = k.bite(), x0 = -0.13 + i * 0.052
      k.round(radius, x0, x0 + 0.052, i % 2 ? '#c9822c' : '#d69235', 0.036, g)
      k.ball(radius(x0 + 0.05) * 0.7, '#e8c33a', x0 + 0.049, 0.036, 0, g, [0.35, 1, 1])
    }
    for (const [x, tone] of [[0.04, '#8fb65a'], [-0.02, '#b8502a']] as const) { k.bowl(0.026, '#b9bdbd', 0.026, x, 0.075); k.tube(0.02, 0.02, 0.004, tone, x, 0.017, 0.075) }
    k.plate(0.145, '#c9ced1')
  },
  // Metro Cafe
  espresso: (k) => cup(k, '#f4f1ea', '#3a2014', 0.027, 0.04, { saucer: true, handle: true, foam: '#9a6a3c' }),
  cappuccino: (k) => {
    cup(k, '#f4f1ea', '#a9713f', 0.043, 0.062, { saucer: true, handle: true, foam: '#f1e0c4' })
    for (const x of [-0.007, 0.007]) k.ball(0.01, '#8a5530', x, 0.0608, -0.004, k.levels[0], [1, 0.1, 1])
  },
  'cold-coffee': (k) => { tumbler(k, '#9b6a44', 0.14, 0.038, '#2f6f4f'); const g = k.bite(); for (let i = 0; i < 5; i++) k.ball(0.017 - i * 0.0022, '#fbf4e6', 0, 0.128 + i * 0.008, 0, g, [1.5 - i * 0.2, 0.7, 1.5 - i * 0.2]); k.ball(0.006, '#5a3418', 0.01, 0.152, 0.008, g) },
  croissant: (k) => {
    const sizes = [0.014, 0.022, 0.03, 0.034, 0.03, 0.022, 0.014]
    sizes.forEach((r, i) => { const a = (i - 3) * 0.36, g = k.bite(); k.at(k.ball(r, i % 2 ? '#c9832f' : '#dc9b40', 0, 0, 0, g, [0.85, 0.85, 1.05]), Math.sin(a) * 0.07, r * 0.85 + 0.008, 0.045 - Math.cos(a) * 0.07 + 0.012, 0, -a) })
    k.plate(0.105)
  },
  muffin: (k) => {
    k.tube(0.036, 0.028, 0.042, '#c9433a', 0, 0, 0, undefined, undefined, 14); k.ring(0.036, 0.0022, '#f2d9c8', 0, 0.042, 0); k.ring(0.032, 0.0016, '#f2d9c8', 0, 0.02, 0)
    for (let q = 3; q >= 0; q--) { const g = k.bite(), a = q * Math.PI / 2 + 0.79, x = Math.cos(a) * 0.014, z = Math.sin(a) * 0.014; k.ball(0.025, '#6b3b21', x, 0.049, z, g, [1, 0.82, 1]); for (let s = 0; s < 3; s++) k.ball(0.0045, '#2c150a', x + (odd(q * 3 + s) - 0.5) * 0.022, 0.067 + odd(s) * 0.003, z + (odd(q + s * 7) - 0.5) * 0.022, g) }
  },
  brownie: (k) => {
    for (let i = 3; i >= 0; i--) { const g = k.bite(), x = -0.036 + i * 0.024; k.box(0.024, 0.032, 0.07, '#4a2413', x, 0.026, 0, g); k.box(0.024, 0.004, 0.07, '#6b3820', x, 0.044, 0, g); for (let s = 0; s < 3; s++) k.box(0.024, 0.003, 0.006, '#2a1208', x, 0.047, -0.022 + s * 0.022 + (i % 2) * 0.006, g); k.ball(0.007, '#c79a62', x, 0.047, (odd(i) - 0.5) * 0.05, g) }
    k.plate(0.09)
  },
  cheesecake: (k) => {
    const tip = -0.065, long = 0.13, wide = 0.042
    for (let i = 0; i < 4; i++) {
      const g = k.bite(), a = i / 4, b = (i + 1) / 4, pts: [number, number][] = [[tip + long * a, -wide * a - 0.001], [tip + long * b, -wide * b], [tip + long * b, wide * b], [tip + long * a, wide * a + 0.001]]
      k.slab(pts, 0.01, '#a9702f', 0.012, g); k.slab(pts, 0.034, '#f3dfa0', 0.022, g); k.slab(pts, 0.005, '#c8364a', 0.056, g); k.ball(0.008, '#8e1d38', tip + long * (a + 0.12), 0.066, 0, g)
    }
    k.plate(0.095)
  },
  // Rishabh
  'veg-burger': (k) => burger(k, '#8a5a22', '#f1c232'),
  fries: (k) => {
    k.tube(0.047, 0.03, 0.075, '#c8372e', 0, 0, 0, undefined, undefined, 4).rotation.y = Math.PI / 4; k.box(0.04, 0.012, 0.002, '#f4d35e', 0, 0.045, 0.028)
    for (let i = 0; i < 8; i++) { const g = k.bite(); for (let s = 0; s < 3; s++) { const n = i * 3 + s; k.at(k.box(0.007, 0.075, 0.007, s % 2 ? '#f2c14e' : '#e8ae35', 0, 0, 0, g), (odd(n) - 0.5) * 0.048, 0.078 + odd(n + 1) * 0.022, (odd(n + 2) - 0.5) * 0.038, (odd(n + 3) - 0.5) * 0.4, 0, (odd(n + 4) - 0.5) * 0.5) } }
  },
  pizza: (k) => {
    const tip = -0.085, long = 0.17, wide = 0.062
    for (let i = 0; i < 5; i++) {
      const g = k.bite(), a = i / 5, b = (i + 1) / 5, pts: [number, number][] = [[tip + long * a, -wide * a - 0.001], [tip + long * b, -wide * b], [tip + long * b, wide * b], [tip + long * a, wide * a + 0.001]]
      k.slab(pts, 0.009, '#d9a353', 0.01, g); k.slab(pts, 0.003, '#c0392b', 0.019, g); k.slab(pts.map(([x, z]): [number, number] => [x, z * 0.93]), 0.004, '#f4cf5c', 0.022, g)
      for (let s = 0; s <= i; s++) k.tube(0.007, 0.007, 0.003, ['#9e2b20', '#2f6b2f', '#3a2a3a'][(i + s) % 3], tip + long * (a + 0.1), 0.026, (odd(i * 5 + s) - 0.5) * wide * a * 1.6, g, undefined, 10)
      if (i === 4) k.pill(0.011, wide * 1.85, '#c98f3a', tip + long + 0.004, 0.021, 0, g).rotation.x = Math.PI / 2
    }
    k.plate(0.115)
  },
  'chicken-roll': (k) => roll(k, ['#b5652a', '#e8c9a0', '#6d9f3a', '#c9402c']),
  'fried-rice': (k) => heap(k, '#e6cf8e', ['#e8732a', '#3f8b36', '#c9402c', '#f5ecd0'], '#33363a', 0.0062),
  gobi: (k) => heap(k, '#a8321f', ['#d9772a', '#c0481f', '#3f8b36', '#e8a23c'], '#e9e6de', 0.012),
  // Snow Cube
  'vanilla-cone': (k) => {
    const top = k.bite(), mid = k.bite(), low = k.bite()
    k.ball(0.024, '#fbeec2', 0, 0.163, 0, top); k.ball(0.036, '#f8e6b0', 0, 0.133, 0, mid); for (let i = 0; i < 6; i++) k.ball(0.011, '#f8e6b0', Math.cos(i) * 0.028, 0.115, Math.sin(i) * 0.028, mid)
    k.tube(0.033, 0.022, 0.036, '#d59a4c', 0, 0.075, 0, low, undefined, 14); k.tube(0.022, 0.002, 0.075, '#c98b3f', 0, 0, 0, undefined, undefined, 14)
    for (let i = 0; i < 4; i++) k.ring(0.0095 + i * 0.0062, 0.0014, '#a86c28', 0, 0.028 + i * 0.022, 0, i === 3 || i === 2 ? low : undefined)
  },
  'choco-bar': (k) => {
    stick(k)
    for (let i = 3; i >= 0; i--) { const g = k.bite(), y = 0.064 + i * 0.026; k.box(0.05, 0.026, 0.024, '#4a2413', 0, y, 0, g); k.box(0.038, 0.003, 0.021, '#f3e3c0', 0, y - 0.012, 0, g); if (i === 3) k.pill(0.012, 0.026, '#4a2413', 0, y + 0.012, 0, g, Math.PI / 2) }
  },
  kulfi: (k) => {
    stick(k)
    for (let i = 3; i >= 0; i--) { const g = k.bite(), r = 0.029 - i * 0.004; k.tube(r - 0.004, r, 0.028, '#efd9a4', 0, 0.06 + i * 0.028, 0, g); for (let s = 0; s < 4; s++) k.ball(0.004, s % 2 ? '#7a9a3a' : '#a86a2c', Math.cos(s * 1.6 + i) * (r - 0.001), 0.074 + i * 0.028, Math.sin(s * 1.6 + i) * (r - 0.001), g) }
  },
  sundae: (k) => {
    k.turned([[0.036, 0], [0.034, 0.005], [0.006, 0.01], [0.006, 0.034], [0.03, 0.045], [0.05, 0.085]], '#dff3f8', 0, undefined, { rough: 0.05, clear: 0.38 })
    const cherry = k.bite(); k.ball(0.011, '#b5172f', 0, 0.147, 0, cherry); k.bend([[0, 0.155, 0], [0.006, 0.17, 0], [0.018, 0.176, 0]], 0.0015, '#4f7a2a', cherry)
    const top = k.bite(); k.ball(0.028, '#6b3820', 0, 0.118, 0, top); k.ball(0.018, '#3a1a0a', 0.004, 0.134, 0.002, top, [1.3, 0.5, 1.3])
    const left = k.bite(); k.ball(0.028, '#f8e6b0', -0.02, 0.083, 0, left); const right = k.bite(); k.ball(0.028, '#8a4a28', 0.02, 0.083, 0, right); const low = k.bite(); k.ball(0.024, '#f8e6b0', 0, 0.06, 0, low)
  },
  'ice-gola': (k) => {
    stick(k)
    const tone = [['#e2364f', '#f0667a'], ['#f08a24', '#f8ac55'], ['#57a84a', '#84c872'], ['#8e3fa8', '#b26ac8']]
    for (let i = 3; i >= 0; i--) {
      const g = k.bite(), y = 0.078 + i * 0.019, r = [0.032, 0.038, 0.032, 0.022][i]
      k.ball(r, tone[i][0], 0, y, 0, g, [1, 0.7, 1])
      for (let s = 0; s < 16; s++) { const n = i * 16 + s, a = s * 0.4 + i; k.ball(0.0062, s % 5 ? tone[i][1] : '#f4f9fb', Math.cos(a) * r * 0.9, y + (odd(n) - 0.4) * 0.018, Math.sin(a) * r * 0.9, g) }
    }
  },
  waffle: (k) => {
    for (const [x, z] of [[0.028, 0.028], [-0.028, 0.028], [-0.028, -0.028], [0.028, -0.028]]) {
      const g = k.bite(); k.box(0.055, 0.012, 0.055, '#e0a64a', x, 0.018, z, g)
      for (let i = -1; i <= 1; i++) { k.box(0.006, 0.008, 0.055, '#c98a2f', x + i * 0.0245, 0.028, z, g); k.box(0.055, 0.008, 0.006, '#c98a2f', x, 0.028, z + i * 0.0245, g) }
      k.ball(0.02, '#8a4a14', x * 0.6, 0.026, z * 0.6, g, [1, 0.22, 1]); if (x > 0 && z > 0) k.ball(0.019, '#fbeec2', x, 0.048, z, g)
    }
    k.plate(0.105)
  },
  falooda: (k) => {
    k.glass(0.04, 0.026, 0.15)
    const g = k.liquid(0.035, 0.0245, 0.028, '#c2334d', 0.008); k.tube(0.035, 0.035, 0.03, '#f4ead8', 0, 0.028, 0, g); k.tube(0.036, 0.036, 0.04, '#f08aa8', 0, 0.058, 0, g); k.tube(0.0365, 0.0365, 0.018, '#f6d77a', 0, 0.098, 0, g)
    const top = k.bite(); k.ball(0.029, '#fbeec2', 0, 0.148, 0, top); k.ball(0.009, '#b5172f', 0, 0.178, 0, top); for (let s = 0; s < 6; s++) k.ball(0.004, '#6f9a3a', Math.cos(s) * 0.022, 0.166, Math.sin(s) * 0.022, top)
    k.straw('#d63b56', 0.2)
  },
  // Central Perk
  popcorn: (k) => {
    k.tube(0.05, 0.035, 0.085, '#f4f0e6', 0, 0, 0, undefined, undefined, 4).rotation.y = Math.PI / 4
    for (const s of [-1, 1]) { for (const x of [-0.016, 0.016]) k.at(k.box(0.009, 0.084, 0.002, '#c8372e', 0, 0, 0), x, 0.043, s * 0.0305, s * 0.125); for (const z of [-0.016, 0.016]) k.at(k.box(0.002, 0.084, 0.009, '#c8372e', 0, 0, 0), s * 0.0305, 0.043, z, 0, 0, -s * 0.125) }
    for (let i = 0; i < 9; i++) { const g = k.bite(), level = 0.12 - i * 0.0042; for (let s = 0; s < 4; s++) { const n = i * 4 + s; k.ball(0.011 + odd(n) * 0.004, s % 3 ? '#fbeeb8' : '#f2d36b', (odd(n + 1) - 0.5) * 0.058, level + odd(n + 2) * 0.01, (odd(n + 3) - 0.5) * 0.058, g) } }
  },
  nachos: (k) => {
    k.turned([[0, 0.003], [0.085, 0.003], [0.1, 0.032], [0.095, 0.034], [0.082, 0.01], [0, 0.01]], '#33363a', 0)
    k.bowl(0.03, '#e9e6de', 0.03, 0.045, 0.03); k.tube(0.024, 0.024, 0.004, '#c0392b', 0.045, 0.02, 0.03)
    for (let i = 0; i < 9; i++) { const g = k.bite(), a = i * 2.4, r = 0.012 + odd(i) * 0.034; k.at(k.tube(0.027, 0.027, 0.004, i % 2 ? '#e8ae35' : '#f2c14e', 0, 0, 0, g, undefined, 3), Math.cos(a) * r - 0.022, 0.018 + (9 - i) * 0.0042, Math.sin(a) * r - 0.012, (odd(i + 2) - 0.5) * 0.6, a, (odd(i + 4) - 0.5) * 0.6) }
  },
  donut: (k) => {
    for (let i = 0; i < 5; i++) {
      const g = k.bite(), arc = Math.PI * 2 / 5, turn = i * arc
      k.ring(0.034, 0.02, '#d99a48', 0, 0.034, 0, g, arc + 0.02, turn); k.ring(0.034, 0.0185, '#ee7fa6', 0, 0.041, 0, g, arc + 0.02, turn, { rough: 0.3 })
      for (let s = 0; s < 6; s++) { const a = turn + odd(i * 6 + s) * arc, r = 0.026 + odd(s + i) * 0.018; k.pill(0.0017, 0.006, ['#ffffff', '#ffd21f', '#3f8be0', '#57a84a'][(i + s) % 4], Math.cos(a) * r, 0.0595, -Math.sin(a) * r, g, Math.PI / 2, odd(s * 3 + i) * 3) }
    }
    k.plate(0.085)
  },
  cookies: (k) => {
    for (const [x, y, z] of [[0.03, 0.03, -0.012], [-0.028, 0.02, -0.02], [0, 0.015, 0.03]]) for (const side of [1, -1]) {
      const g = k.bite(); k.chord(0.032, side > 0 ? 0 : -0.032, side > 0 ? 0.032 : 0, 0.01, '#c98a3f', 0, g)
      for (let s = 0; s < 3; s++) k.ball(0.0045, '#3a1a0a', side * (0.005 + odd(s + x * 99) * 0.02), 0.011, (odd(s * 3 + z * 99) - 0.5) * 0.036, g)
      g.position.set(x, y, z)
    }
    k.plate(0.09)
  },
  'garlic-bread': (k) => {
    for (const x of [-0.052, 0, 0.052]) for (const half of [1, -1]) {
      const g = k.bite(); k.chord(0.042, half > 0 ? 0 : -0.042, half > 0 ? 0.042 : 0, 0.022, '#d9a04e', 0, g); k.chord(0.034, half > 0 ? 0 : -0.034, half > 0 ? 0.034 : 0, 0.003, '#f6dc8c', 0.022, g)
      for (let s = 0; s < 4; s++) k.ball(0.0035, '#3f7d32', half * (0.004 + odd(s + x * 50) * 0.02), 0.026, (odd(s * 5 + half) - 0.5) * 0.04, g, [1, 0.4, 1])
      g.position.set(x, 0.014, 0); g.scale.set(0.6, 1, 1.15); g.rotation.z = 0.18
    }
    k.plate(0.11)
  },
  'spring-rolls': (k) => {
    for (const [z, y] of [[0.034, 0.029], [-0.034, 0.029], [0, 0.06]]) for (const half of [1, -1]) {
      const g = k.bite(), x0 = half > 0 ? 0 : -0.065
      k.round(() => 0.018, x0, x0 + 0.065, '#d69235', y, g, z); k.round(() => 0.013, half > 0 ? 0.064 : -0.067, half > 0 ? 0.067 : -0.064, '#7aa23f', y, g, z)
    }
    k.plate(0.105)
  },
  // Ashwin's
  banana: (k) => {
    const spine = (t: number): [number, number, number] => [Math.sin(t * 1.5) * 0.06 - 0.028, t * 0.17 + 0.008, 0]
    k.bend([spine(0), spine(0.2), spine(0.4)], 0.022, '#f4cf3a'); k.ball(0.009, '#5a4320', ...spine(0))
    for (let i = 3; i >= 0; i--) { const g = k.bite(), a = 0.4 + i * 0.15; k.bend([spine(a), spine(a + 0.075), spine(a + 0.15)], 0.019 - i * 0.002, '#fbefc0', g); k.ball(0.019 - i * 0.002, '#fbefc0', ...spine(a + 0.15), g) }
    for (const s of [-1, 0, 1]) k.at(k.pill(0.008, 0.05, '#f0c52f', 0, 0, 0), spine(0.4)[0] + 0.022 * Math.cos(s * 2), spine(0.4)[1] - 0.02, 0.026 * Math.sin(s * 2), s * 0.5, 0, -0.9)
  },
  apple: (k) => {
    const r = (x: number) => 0.045 * Math.sqrt(Math.max(0, 1 - (x / 0.045) ** 2))
    const top = k.bite(); k.bend([[0, 0.085, 0], [0.003, 0.1, 0], [0.01, 0.112, 0]], 0.0028, '#5a3a1c', top); k.ball(0.012, '#4f8b2f', 0.018, 0.102, 0, top, [1.5, 0.25, 0.8])
    for (let i = 3; i >= 0; i--) { const g = k.bite(), x0 = -0.045 + i * 0.0225; k.round(r, x0, x0 + 0.0225, '#c8261f', 0.045, g); if (i < 3) k.round((x) => r(x) * 0.9, x0 + 0.0222, x0 + 0.0235, '#f6e7b8', 0.045, g) }
  },
  orange: (k) => {
    const r = (x: number) => 0.043 * Math.sqrt(Math.max(0, 1 - (x / 0.044) ** 2))
    k.ball(0.006, '#4f7a2a', 0, 0.084, 0, k.bite(), [1, 0.5, 1])
    for (let i = 3; i >= 0; i--) { const g = k.bite(), x0 = -0.044 + i * 0.022; k.round(r, x0, x0 + 0.022, '#f08a1c', 0.042, g); if (i < 3) k.round((x) => r(x) * 0.86, x0 + 0.0217, x0 + 0.023, '#ffc45a', 0.042, g) }
  },
  'bread-loaf': (k) => {
    for (let i = 5; i >= 0; i--) {
      const g = k.bite(), x = -0.062 + i * 0.025
      k.box(0.022, 0.06, 0.08, '#f1dcae', x, 0.04, 0, g); k.box(0.022, 0.022, 0.088, '#b9742c', x, 0.079, 0, g); for (const z of [-0.041, 0.041]) k.box(0.022, 0.06, 0.005, '#c4843a', x, 0.04, z, g)
    }
    k.box(0.165, 0.01, 0.1, '#3f6fb0', 0, 0.005, 0)
  },
  biscuits: (k) => {
    k.box(0.062, 0.085, 0.036, '#2f62b8', 0, 0.042, 0); k.box(0.064, 0.022, 0.038, '#f2c14e', 0, 0.045, 0); k.ball(0.014, '#c98a3f', 0, 0.045, 0.019, undefined, [1, 1, 0.2])
    for (let i = 0; i < 5; i++) { const g = k.bite(); const z = 0.013 - i * 0.0065; k.at(k.tube(0.025, 0.025, 0.0055, i % 2 ? '#d9a04e' : '#c98a3f', 0, 0, 0, g), 0, 0.1 + (4 - i) * 0.006, z, Math.PI / 2) }
  },
  chips: (k) => {
    const bag = { rough: 0.35 }
    k.box(0.074, 0.084, 0.026, '#e8ad1c', 0, 0.056, 0, undefined, bag); k.ball(0.037, '#e8ad1c', 0, 0.056, 0, undefined, [0.98, 1.1, 0.46], bag)
    for (const y of [0.011, 0.101]) k.box(0.078, 0.008, 0.007, '#b9861a', 0, y, 0)
    k.ball(0.024, '#c8372e', 0, 0.058, 0.015, undefined, [1.3, 0.85, 0.22]); k.box(0.05, 0.01, 0.002, '#f7f3ea', 0, 0.084, 0.0145)
    for (let i = 0; i < 7; i++) { const g = k.bite(); k.at(k.ball(0.02, i % 2 ? '#f6d25a' : '#efc33d', 0, 0, 0, g, [1, 0.14, 0.8]), (odd(i) - 0.5) * 0.05, 0.112 + (6 - i) * 0.0055, (odd(i + 7) - 0.5) * 0.018, (odd(i + 2) - 0.5) * 1.4, i, (odd(i + 3) - 0.5) * 1.4) }
  },
  choco: (k) => {
    k.box(0.05, 0.068, 0.017, '#6a2f86', 0, 0.034, 0); k.box(0.052, 0.012, 0.019, '#d8b23a', 0, 0.04, 0); k.box(0.05, 0.006, 0.019, '#cfd4d6', 0, 0.071, 0)
    for (let row = 2; row >= 0; row--) for (const x of [0.0118, -0.0118]) { const g = k.bite(), y = 0.084 + row * 0.022; k.box(0.0225, 0.021, 0.013, '#4a2413', x, y, 0, g); k.box(0.015, 0.014, 0.004, '#5e311b', x, y, 0.008, g) }
  },
  peanuts: (k) => {
    k.tube(0.03, 0.036, 0.06, '#e9e2cf', 0, 0, 0, undefined, { clear: 0.55, rough: 0.25 }); k.box(0.042, 0.02, 0.002, '#b8321f', 0, 0.028, 0.0355); k.ring(0.03, 0.003, '#b8321f', 0, 0.06, 0)
    for (let i = 0; i < 6; i++) k.ball(0.011, '#b9742c', (odd(i) - 0.5) * 0.035, 0.014 + odd(i + 4) * 0.012, (odd(i + 8) - 0.5) * 0.035)
    for (let i = 0; i < 7; i++) { const g = k.bite(); for (let s = 0; s < 3; s++) { const n = i * 3 + s; k.at(k.pill(0.0065, 0.007, s % 2 ? '#c98a4a' : '#a8612c', 0, 0, 0, g), (odd(n + 2) - 0.5) * 0.04, 0.052 + (6 - i) * 0.004 + odd(n) * 0.006, (odd(n + 5) - 0.5) * 0.04, odd(n) * 3, 0, odd(n + 1) * 3) } }
  },
  'cup-noodles': (k) => {
    k.tube(0.047, 0.034, 0.09, '#f4f1ea', 0, 0, 0, undefined, { rough: 0.4 }, 24, true); k.tube(0.034, 0.034, 0.004, '#f4f1ea', 0, 0, 0); k.ring(0.047, 0.003, '#c8372e', 0, 0.09, 0)
    k.tube(0.0435, 0.0385, 0.028, '#c8372e', 0, 0.033, 0, undefined, undefined, 24, true)
    tangle(k, '#f0c23c', ['#3f8b36', '#e98a24'], 0.042, 0.062, 5)
    k.at(k.box(0.009, 0.09, 0.003, '#e9e6de', 0, 0, 0), 0.028, 0.11, 0, 0, 0, -0.4)
  },
  curd: (k) => {
    k.tube(0.038, 0.03, 0.055, '#f4f1ea', 0, 0, 0, undefined, undefined, 24, true); k.tube(0.03, 0.03, 0.004, '#f4f1ea', 0, 0, 0); k.ring(0.038, 0.0028, '#2f62b8', 0, 0.055, 0); k.tube(0.036, 0.034, 0.016, '#2f62b8', 0, 0.018, 0, undefined, undefined, 24, true)
    k.liquid(0.035, 0.029, 0.046, '#fdfcf6', 0.004); k.at(k.box(0.008, 0.07, 0.002, '#d8b57c', 0, 0, 0), 0.022, 0.065, 0, 0, 0, -0.45)
  },
  milk: (k) => {
    k.box(0.055, 0.1, 0.055, '#f4f6f8', 0, 0.05, 0); k.box(0.0565, 0.032, 0.0565, '#2f62b8', 0, 0.045, 0); k.ball(0.011, '#f4f6f8', 0, 0.045, 0.029, undefined, [1, 1.3, 0.2])
    k.at(k.add(new CylinderGeometry(0.0318, 0.0318, 0.055, 3), '#dfe6ee'), 0, 0.116, 0, 0, 0, Math.PI / 2); k.box(0.056, 0.012, 0.004, '#2f62b8', 0, 0.147, 0)
    k.at(k.tube(0.004, 0.004, 0.07, '#d63b56', 0, 0, 0), 0.012, 0.15, 0.012, 0.35)
  },
  water: (k) => {
    k.turned([[0, 0], [0.033, 0], [0.033, 0.13], [0.013, 0.165], [0.013, 0.178]], '#d4eef6', 0, undefined, { clear: 0.3, rough: 0.05 })
    k.liquid(0.0305, 0.0305, 0.122, '#8fd0ea', 0.004); k.tube(0.0338, 0.0338, 0.035, '#2f62b8', 0, 0.06, 0, undefined, undefined, 24, true); k.tube(0.0145, 0.0145, 0.014, '#2f62b8', 0, 0.175, 0)
  },
  // Fresh Crush
  lollipop: (k) => {
    k.tube(0.0035, 0.0035, 0.1, '#f4f1ea', 0, 0, 0)
    const tone = ['#e2364f', '#f7f3ea', '#f5a623', '#f7f3ea', '#57a84a', '#f7f3ea']
    for (let i = 0; i < 6; i++) {
      const g = k.bite(), a0 = i / 6 * Math.PI * 2, a1 = (i + 1) / 6 * Math.PI * 2
      const wedge = k.slab([[0, 0], ...Array.from({ length: 6 }, (_, s): [number, number] => { const a = a0 + (a1 - a0) * s / 5; return [Math.cos(a) * 0.037, Math.sin(a) * 0.037] })], 0.014, tone[i], 0, g, { rough: 0.25 })
      wedge.position.set(0, 0.132, -0.007); wedge.rotation.x = Math.PI / 2; wedge.position.z = -0.007
    }
  },
  toffees: (k) => {
    for (const [x, y, z, turn, tone] of [[-0.028, 0.02, 0.015, 0.4, '#e2364f'], [0.028, 0.02, 0.012, -0.5, '#f5a623'], [0, 0.02, -0.028, 0.1, '#57a84a'], [-0.008, 0.042, -0.002, -0.2, '#8e3fa8'], [0.02, 0.04, -0.012, 0.9, '#2f8be0']] as [number, number, number, number, string][]) {
      const g = k.bite(); k.ball(0.014, tone, 0, 0, 0, g, [1.35, 1, 1], { rough: 0.2 })
      for (const s of [-1, 1]) k.at(k.add(new ConeGeometry(0.011, 0.014, 8), tone, { rough: 0.2 }, g), s * 0.024, 0, 0, 0, 0, s * Math.PI / 2)
      g.position.set(x, y, z); g.rotation.y = turn
    }
    k.plate(0.075, '#f4d6e2')
  },
  'candy-cane': (k) => {
    const path = [[0, 0, 0], [0, 0.04, 0], [0, 0.08, 0], [0, 0.12, 0], [0.008, 0.143, 0], [0.028, 0.152, 0], [0.048, 0.143, 0], [0.056, 0.118, 0]] as [number, number, number][]
    const curve = new CatmullRomCurve3(path.map((p) => new Vector3(...p))), at = (t: number) => curve.getPoint(t).toArray() as [number, number, number]
    const piece = (i: number, into?: Group) => { const a = 1 - (i + 1) / 16, b = 1 - i / 16; k.bend([at(a), at((a + b) / 2), at(b)], 0.0085, i % 2 ? '#f7f3ea' : '#d12a3c', into) }
    // Bitten from the crook downwards; the end in the hand is left.
    for (let j = 0; j < 6; j++) { const g = k.bite(); piece(j * 2, g); piece(j * 2 + 1, g) }
    for (let i = 12; i < 16; i++) piece(i)
  },
  gummies: (k) => {
    const tone = ['#e2364f', '#f5a623', '#57a84a', '#f0d22a', '#8e3fa8', '#f06a2a', '#3fb0c9', '#e2364f']
    tone.forEach((c, i) => {
      const g = k.bite(), look = { rough: 0.15, clear: 0.88 }
      k.ball(0.011, c, 0, 0.012, 0, g, [1, 1.15, 0.8], look); k.ball(0.0085, c, 0, 0.029, 0, g, [1, 1, 0.85], look)
      for (const s of [-1, 1]) { k.ball(0.0033, c, s * 0.006, 0.037, 0, g, [1, 1, 1], look); k.ball(0.0048, c, s * 0.01, 0.017, 0.004, g, [1, 1, 1], look); k.ball(0.0055, c, s * 0.0065, 0.004, 0.004, g, [1, 1, 1], look) }
      g.position.set(((i % 4) - 1.5) * 0.028 + (odd(i) - 0.5) * 0.006, 0.008, i < 4 ? -0.018 : 0.02); g.rotation.y = (odd(i + 3) - 0.5) * 0.9
    })
    k.turned([[0, 0.002], [0.065, 0.002], [0.078, 0.02], [0.074, 0.022], [0.062, 0.008], [0, 0.008]], '#f4d6e2', 0)
  },
  'cotton-candy': (k) => {
    k.tube(0.004, 0.006, 0.12, '#d8b57c', 0, 0, 0)
    for (let i = 0; i < 8; i++) { const g = k.bite(), a = i * 2.4, up = 0.215 - i * 0.012, r = i < 1 ? 0 : 0.03; k.ball(0.036, i % 2 ? '#f59ac0' : '#f9b4d2', Math.cos(a) * r, up, Math.sin(a) * r, g, [1, 0.85, 1], { rough: 1, glow: 0.12 }); for (let s = 0; s < 5; s++) k.ball(0.016, '#f7a6c9', Math.cos(a) * r + (odd(i * 5 + s) - 0.5) * 0.06, up + (odd(i + s) - 0.5) * 0.035, Math.sin(a) * r + (odd(i + s * 9) - 0.5) * 0.06, g, [1, 1, 1], { rough: 1, glow: 0.12 }) }
  },
  'jelly-beans': (k) => {
    const tone = ['#e2364f', '#f5a623', '#57a84a', '#f0d22a', '#8e3fa8', '#2f8be0', '#f7f3ea']
    k.tube(0.04, 0.04, 0.085, '#dff3f8', 0, 0, 0, undefined, { clear: 0.25, rough: 0.05 }, 24, true); k.tube(0.04, 0.04, 0.004, '#dff3f8', 0, 0, 0, undefined, { clear: 0.5 }); k.ring(0.04, 0.0032, '#d12a3c', 0, 0.085, 0)
    for (let i = 9; i >= 0; i--) { const g = k.bite(); for (let s = 0; s < 6; s++) { const n = i * 6 + s, a = s * 1.05 + i * 0.5, r = s ? 0.024 : 0; k.at(k.pill(0.0085, 0.007, tone[n % 7], 0, 0, 0, g, 0, 0, { rough: 0.2 }), Math.cos(a) * r, 0.01 + i * 0.0085, Math.sin(a) * r, odd(n) * 3, 0, odd(n + 1) * 3) } }
  },
  marshmallows: (k) => {
    k.tube(0.0035, 0.0035, 0.19, '#c9a26a', 0, 0, 0)
    for (let i = 3; i >= 0; i--) { const g = k.bite(), y = 0.065 + i * 0.035, tone = i % 2 ? '#f9b4d2' : '#fdf6ee'; k.tube(0.021, 0.021, 0.028, tone, 0, y, 0, g, { rough: 0.9 }); k.ball(0.021, tone, 0, y + 0.028, 0, g, [1, 0.28, 1]); k.ball(0.021, tone, 0, y, 0, g, [1, 0.28, 1]) }
  },
  // Chai Truck
  chai: (k) => tumbler(k, '#b9773f', 0.085, 0.031),
  'ginger-tea': (k) => {
    cup(k, '#a9552f', '#b57a3c', 0.036, 0.062)
    k.ring(0.033, 0.003, '#8a3f22', 0, 0.045, 0); k.ball(0.009, '#e3c07a', 0.008, 0.052, 0.004, k.levels[0], [1.3, 0.35, 0.8])
  },
  'lemon-tea': (k) => { tumbler(k, '#d98a1e', 0.1, 0.033); const g = k.bite(); k.at(k.tube(0.022, 0.022, 0.005, '#f4d92a', 0, 0, 0, g), 0.03, 0.102, 0, Math.PI / 2); k.at(k.tube(0.017, 0.017, 0.0055, '#fbf1a0', 0, 0, 0, g), 0.03, 0.102, 0, Math.PI / 2) },
  'filter-coffee': (k) => {
    const steel = { rough: 0.25, metal: 0.8 }
    k.turned([[0, 0.002], [0.045, 0.002], [0.058, 0.028], [0.062, 0.03]], '#c9ced1', 0, undefined, steel)
    k.tube(0.033, 0.027, 0.07, '#c9ced1', 0, 0.006, 0, undefined, steel, 24, true); k.tube(0.027, 0.027, 0.004, '#c9ced1', 0, 0.006, 0, undefined, steel); k.ring(0.035, 0.0035, '#dfe3e5', 0, 0.076, 0, undefined, undefined, undefined, steel)
    const level = k.liquid(0.0308, 0.026, 0.058, '#8a5a34', 0.01); k.tube(0.029, 0.029, 0.004, '#c79a66', 0, 0.056, 0, level)
  },
  'hot-chocolate': (k) => {
    cup(k, '#2f6f9a', '#4f2a18', 0.042, 0.075, { handle: true })
    for (const [x, z] of [[0.012, 0.008], [-0.014, 0.004], [0.002, -0.015]]) k.box(0.014, 0.01, 0.014, '#fdf6ee', x, 0.068, z, k.levels[0])
  },
  buttermilk: (k) => { tumbler(k, '#f4f3e8', 0.12, 0.033); for (let i = 0; i < 4; i++) k.ball(0.007, '#3f7d32', Math.cos(i * 1.7) * 0.015, 0.0955, Math.sin(i * 1.7) * 0.015, k.levels[0], [1.5, 0.2, 0.7]) },
  'lime-soda': (k) => {
    tumbler(k, '#cfe58a', 0.14, 0.035, '#2f8b4f')
    for (let i = 0; i < 9; i++) k.ball(0.0035, '#f7fbe8', (odd(i) - 0.5) * 0.045, 0.02 + odd(i + 1) * 0.09, (odd(i + 2) - 0.5) * 0.045, k.levels[0])
    k.at(k.tube(0.024, 0.024, 0.005, '#7fae2a', 0, 0, 0), -0.033, 0.14, 0, Math.PI / 2); k.at(k.tube(0.019, 0.019, 0.0055, '#d9ee9a', 0, 0, 0), -0.033, 0.14, 0, Math.PI / 2)
  },
  'rose-milk': (k) => { tumbler(k, '#f48fb1', 0.13, 0.034, '#f7f3ea'); k.ball(0.008, '#c2334d', 0.012, 0.114, 0.006, k.levels[0], [1.3, 0.3, 1]) },
  'mango-juice': (k) => { tumbler(k, '#f7a81c', 0.13, 0.035, '#57a84a'); k.at(k.ball(0.024, '#f9c22e', 0, 0, 0, undefined, [1.1, 0.7, 0.35]), -0.034, 0.132, 0, 0, 0, 0.5) },
  cola: (k) => {
    k.turned([[0, 0], [0.029, 0], [0.031, 0.02], [0.027, 0.06], [0.031, 0.1], [0.012, 0.15], [0.012, 0.175]], '#cfe8ee', 0, undefined, { clear: 0.25, rough: 0.05 })
    k.liquid(0.0265, 0.0265, 0.118, '#2a0f08', 0.004); k.tube(0.0306, 0.0298, 0.035, '#c8372e', 0, 0.062, 0, undefined, undefined, 24, true); k.tube(0.0135, 0.0135, 0.01, '#c8372e', 0, 0.172, 0)
  },
  // Nilavan's
  'hot-dog': (k) => {
    const bun = (x: number) => 0.022 * Math.min(1, Math.sqrt(Math.max(0, (0.072 - Math.abs(x)) / 0.02)) + 0.05)
    for (let i = 3; i >= 0; i--) {
      const g = k.bite(), x0 = -0.072 + i * 0.036
      for (const z of [-0.019, 0.019]) k.round(bun, x0, x0 + 0.036, '#d9a04e', 0.032, g, z)
      k.round((x) => 0.014 * Math.min(1, Math.sqrt(Math.max(0, (0.085 - Math.abs(x)) / 0.014))), i === 0 ? -0.084 : x0, i === 3 ? 0.084 : x0 + 0.036, '#a8402a', 0.052, g)
      for (let s = 0; s < 3; s++) k.ball(0.0045, '#f1c232', x0 + 0.006 + s * 0.012, 0.067, (s % 2 ? 1 : -1) * 0.006, g)
    }
    k.plate(0.11, '#d9c49a')
  },
  'cheese-toast': (k) => {
    for (let i = 3; i >= 0; i--) {
      const g = k.bite(), x = -0.0375 + i * 0.025
      k.box(0.025, 0.018, 0.098, '#d99a48', x, 0.02, 0, g); k.box(0.025, 0.008, 0.088, '#f5c33b', x, 0.033, 0, g); if (i % 2) k.ball(0.009, '#f5c33b', x, 0.026, 0.048, g, [1, 1.3, 0.6])
      for (const z of [-0.022, 0.02]) k.ball(0.007, (i + (z > 0 ? 1 : 0)) % 2 ? '#c9402c' : '#3f8b36', x, 0.038, z, g, [1, 0.35, 1])
    }
    k.plate(0.095)
  },
  momos: (k) => {
    for (const [x, z] of [[-0.04, -0.022], [0.002, -0.04], [-0.045, 0.026], [-0.002, 0.008], [0.038, -0.014], [-0.004, 0.048]]) {
      const g = k.bite(); k.ball(0.022, '#f3e8cc', x, 0.026, z, g, [1, 0.72, 1]); k.at(k.add(new ConeGeometry(0.009, 0.016, 7), '#eadcb8', undefined, g), x, 0.046, z)
    }
    k.bowl(0.024, '#e9e6de', 0.025, 0.052, 0.036); k.tube(0.019, 0.019, 0.004, '#c0392b', 0.052, 0.017, 0.036); k.plate(0.11, '#c9a86a')
  },
  'paneer-roll': (k) => roll(k, ['#f6eccb', '#e8732a', '#3f8b36', '#f6eccb']),
  noodles: (k) => { k.bowl(0.09, '#33363a'); tangle(k, '#e8c46a', ['#e8732a', '#3f8b36', '#c9402c', '#7a3b8c'], 0.062, 0.016) },
  'chicken-burger': (k) => burger(k, '#b9702a', '#f4ead0'),
  'fried-chicken': (k) => {
    for (const [x, z, turn] of [[-0.02, 0.026, 0.35], [0.02, -0.028, -0.25]]) {
      const tip = k.bite(), mid = k.bite(), low = k.bite()
      for (const [g, dx, r] of [[tip, 0.028, 0.029], [mid, 0.004, 0.025], [low, -0.018, 0.017]] as [Group, number, number][]) { k.ball(r, '#c4741f', x + dx * Math.cos(turn), r + 0.008, z - dx * Math.sin(turn), g); for (let s = 0; s < 7; s++) k.ball(0.006, s % 2 ? '#a85a14' : '#d8902f', x + dx * Math.cos(turn) + (odd(s + dx * 300) - 0.5) * r * 1.6, r + 0.008 + r * (0.55 + odd(s) * 0.4), z - dx * Math.sin(turn) + (odd(s * 7 + x * 99) - 0.5) * r * 1.4, g) }
      k.pill(0.006, 0.045, '#f4ead8', x - 0.047 * Math.cos(turn), 0.024, z + 0.047 * Math.sin(turn), undefined, Math.PI / 2, turn)
      for (const s of [-1, 1]) k.ball(0.008, '#f4ead8', x - 0.072 * Math.cos(turn) + s * 0.005 * Math.sin(turn), 0.024, z + 0.072 * Math.sin(turn) + s * 0.005 * Math.cos(turn))
    }
    k.plate(0.115, '#d9c49a')
  },
}

export const modelled = Object.keys(recipes)
/** Eaten straight from the hand; drinks are always lifted too. */
const inHand = new Set(['lollipop', 'vanilla-cone', 'choco-bar', 'kulfi', 'ice-gola', 'candy-cane', 'cotton-candy', 'marshmallows', 'chicken-roll', 'paneer-roll', 'banana', 'apple', 'orange', 'choco'])

export function buildFood(id: string): FoodModel {
  const k = kit()
  ;(recipes[id] ?? recipes.samosa)(k)
  const plain = new Color('#d9a04e')
  return {
    object: k.root,
    held: inHand.has(id),
    colour(gone) {
      const next = k.bites[Math.min(k.bites.length - 1, Math.round(gone * k.bites.length))]
      let found: Color | undefined
      next?.traverse((o) => { if (!found && o instanceof Mesh) found = (o.material as MeshStandardMaterial).color })
      return found ?? plain
    },
    left(gone) {
      const away = Math.round(Math.min(1, Math.max(0, gone)) * k.bites.length)
      k.bites.forEach((b, i) => { b.visible = i >= away })
      for (const level of k.levels) { level.scale.y = Math.max(0.001, 1 - gone); level.visible = gone < 0.999 }
    },
    dispose() { k.shapes.forEach((g) => g.dispose()); k.paints.forEach((m) => m.dispose()) },
  }
}
