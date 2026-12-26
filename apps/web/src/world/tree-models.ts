import { BufferAttribute, BufferGeometry, Vector3 } from 'three'

/** Cells of the 4 x 4 foliage atlas: column, row, width. Half cells are upright shoots with their stalk at the bottom. */
const cell = {
  broad: [0, 0, 1], dark: [1, 0, 1], feather: [2, 0, 1], gulmohar: [3, 0, 1],
  yellow: [0, 1, 1], cane: [1, 1, 0.5], caneB: [1.5, 1, 0.5], clipped: [2, 1, 1], croton: [3, 1, 0.5], crotonB: [3.5, 1, 0.5],
  frond: [0, 2, 2], fan: [2, 2, 1], shoot: [3, 2, 0.5], posy: [3.5, 2, 0.5],
  bark: [0, 3, 1], palmBark: [1, 3, 1], ixora: [2, 3, 0.5], ixoraB: [2.5, 3, 0.5], scrub: [3, 3, 0.5], scrubB: [3.5, 3, 0.5],
} as const
type Cell = keyof typeof cell

interface Crown { shape: 'umbrella' | 'round' | 'column'; cells: Cell[]; base: number; cards: [number, number]; size: number; limbs: number; trunk: number }
/** Loose bushes: shoots from one root, the outer ones leaning by `spread`, lower by `skirt` and falling over by `arch`. `fill` closes the dark middle. */
interface Shrub { stems: [number, number]; cells: Cell[]; fill: Cell; filler: [number, number]; spread: number; arch: number; skirt: number; tall?: number }
/** `palette` picks a colouring in forest.ts: 1 bougainvillea, 2 ixora, 3 bedding flowers, 4 clipped hedge, 5 golden hedge. */
interface Species { height: number; crown: number; palette?: 1 | 2 | 3 | 4 | 5; canopy?: Crown; shrub?: Shrub; hedge?: { depth: number }; palm?: { kind: 'coconut' | 'date' | 'fan' | 'areca' | 'cycad'; fronds: [number, number]; length: number; lean: number; trunk: number } }

// Nominal proportions. Instances scale these, so cards stay close to square.
export const speciesModels: Record<string, Species> = {
  rain: { height: 12, crown: 13.4, canopy: { shape: 'umbrella', cells: ['feather', 'feather', 'broad'], base: 0.42, cards: [250, 48], size: 2.75, limbs: 8, trunk: 0.42 } },
  neem: { height: 11, crown: 8.6, canopy: { shape: 'round', cells: ['dark', 'dark', 'feather'], base: 0.27, cards: [215, 42], size: 2.15, limbs: 7, trunk: 0.27 } },
  pungan: { height: 7, crown: 6.3, canopy: { shape: 'round', cells: ['broad', 'broad', 'dark'], base: 0.24, cards: [160, 34], size: 1.75, limbs: 6, trunk: 0.17 } },
  peltophorum: { height: 10.5, crown: 9, canopy: { shape: 'umbrella', cells: ['feather', 'yellow', 'yellow'], base: 0.36, cards: [200, 40], size: 2.35, limbs: 7, trunk: 0.26 } },
  gulmohar: { height: 8.5, crown: 9.8, canopy: { shape: 'umbrella', cells: ['gulmohar', 'gulmohar', 'feather'], base: 0.4, cards: [190, 40], size: 2.35, limbs: 7, trunk: 0.26 } },
  alstonia: { height: 12, crown: 5, canopy: { shape: 'column', cells: ['broad', 'dark', 'broad'], base: 0.18, cards: [170, 36], size: 1.85, limbs: 6, trunk: 0.2 } },
  coconut: { height: 11, crown: 6, palm: { kind: 'coconut', fronds: [22, 12], length: 3.6, lean: 0.9, trunk: 0.17 } },
  date: { height: 7.5, crown: 5.2, palm: { kind: 'date', fronds: [34, 14], length: 2.9, lean: 0.05, trunk: 0.26 } },
  fan: { height: 6, crown: 3.4, palm: { kind: 'fan', fronds: [30, 13], length: 1.15, lean: 0.12, trunk: 0.18 } },
  areca: { height: 4, crown: 3, palm: { kind: 'areca', fronds: [20, 9], length: 1.9, lean: 0.25, trunk: 0.05 } },
  cycad: { height: 1.3, crown: 2, palm: { kind: 'cycad', fronds: [22, 10], length: 1.15, lean: 0, trunk: 0.14 } },
  // A metre of clipped hedge, its run along x.
  hedge: { height: 0.7, crown: 1, palette: 4, hedge: { depth: 0.8 } },
  // The yellow kind clipped into low arcs beside the fountain.
  golden: { height: 0.7, crown: 1, palette: 5, hedge: { depth: 0.8 } },
  croton: { height: 0.9, crown: 1.1, shrub: { stems: [13, 5], cells: ['croton', 'crotonB'], fill: 'dark', filler: [6, 2], spread: 0.86, arch: 0.05, skirt: 0.5 } },
  bougainvillea: { height: 1.9, crown: 2.4, palette: 1, shrub: { stems: [24, 8], cells: ['cane', 'caneB', 'cane', 'shoot'], fill: 'broad', filler: [12, 4], spread: 0.95, arch: 0.42, skirt: 0.75 } },
  flower: { height: 0.8, crown: 1, palette: 2, shrub: { stems: [12, 5], cells: ['ixora', 'ixoraB', 'shoot'], fill: 'dark', filler: [6, 2], spread: 0.86, arch: 0.04, skirt: 0.5 } },
  bedding: { height: 0.36, crown: 0.6, palette: 3, shrub: { stems: [5, 2], cells: ['posy'], fill: 'dark', filler: [2, 1], spread: 0.6, arch: 0, skirt: 0.2, tall: 1.5 } },
  scrub: { height: 2.6, crown: 3.1, shrub: { stems: [22, 7], cells: ['scrub', 'scrubB', 'shoot'], fill: 'dark', filler: [12, 4], spread: 0.92, arch: 0.12, skirt: 0.7 } },
}

const BARK_M = 3

function generator(seed: number) {
  let state = seed >>> 0
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 }
}

/** One of a species' three figures. All three have the same cards in the same order, so a plant can switch between them in the shader. */
function grow(name: string, detail: 0 | 1, shape: number) {
  const spec = speciesModels[name], palette = spec.palette ?? 0
  const seed = name.length * 7919 + name.charCodeAt(0) * 131 + name.charCodeAt(1)
  // Timber and the choice of picture stay the same in every shape; only the leaves are rearranged.
  const fixed = generator(seed), random = generator(seed + shape * 104729 + 17)
  const { height: H, crown: C } = spec
  const position: number[] = [], normal: number[] = [], uv: number[] = [], tone: number[] = [], index: number[] = []
  const inset = 0.004
  const vertex = (p: Vector3, n: Vector3, id: Cell, u: number, v: number, ao: number, wind: number) => {
    const [cx, cy, wide] = cell[id]
    position.push(p.x / C, p.y / H, p.z / C)
    normal.push(n.x, n.y, n.z)
    uv.push((cx + inset + u * (wide - inset * 2)) / 4, 1 - (cy + inset + (1 - v) * (1 - inset * 2)) / 4)
    tone.push(ao, wind, palette)
    return position.length / 3 - 1
  }
  const tube = (points: Vector3[], radii: number[], sides: number, id: Cell, ao = 0.75, roots = 0) => {
    let below: number[] = []
    // Roots make the way down longer than the stem is high, so the picture starts a little up to leave room for it.
    let run = roots ? 0.6 : 0
    // One picture of bark covers three metres. Where it starts again the stem gets two rings, one ending it and one beginning it.
    const rings: { p: Vector3; r: number; axis: Vector3; v: number }[] = []
    points.forEach((p, i) => {
      const next = points[Math.min(points.length - 1, i + 1)], prev = points[Math.max(0, i - 1)]
      const axis = next.clone().sub(prev).normalize()
      if (i) {
        const from = points[i - 1], length = Math.hypot(p.distanceTo(from), radii[i] - radii[i - 1]), last = rings[rings.length - 1].axis
        for (let at = (Math.floor(run / BARK_M + 1e-6) + 1) * BARK_M; at < run + length - 1e-6; at += BARK_M) {
          const t = (at - run) / length, ring = { p: from.clone().lerp(p, t), r: radii[i - 1] + (radii[i] - radii[i - 1]) * t, axis: last.clone().lerp(axis, t).normalize() }
          rings.push({ ...ring, v: 1 }, { ...ring, v: 0 })
        }
        run += length
      }
      const v = run / BARK_M
      rings.push({ p, r: radii[i], axis, v: i && v % 1 < 1e-6 ? 1 : v % 1 })
    })
    const around: { q: Vector3; n: Vector3; low: number; rib: number; v: number }[][] = []
    rings.forEach(({ p, r, axis, v }) => {
      const side = new Vector3(0, 0, 1).cross(axis)
      if (side.lengthSq() < 0.01) side.set(1, 0, 0)
      side.normalize()
      const other = axis.clone().cross(side)
      const row: typeof around[number] = []
      for (let s = 0; s <= sides; s++) {
        const a = s / sides * Math.PI * 2
        const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(other, Math.sin(a))
        // Near the soil the trunk opens into a few thick roots with dark hollows between them.
        const low = roots * (1 - Math.min(1, Math.max(0, p.y) / 0.75)) ** 2, rib = low ? 0.5 + 0.5 * Math.cos(a * 5 + Math.sin(a * 2 + seed) * 0.9) : 0
        row.push({ q: p.clone().addScaledVector(n, r * (1 + low * (rib - 0.42))), n, low, rib, v })
      }
      around.push(row)
    })
    // Along the roots the bark is measured on the surface itself, from the plain stem downwards.
    for (let i = around.length - 2; i >= 0; i--) around[i].forEach((c, s) => { const up = around[i + 1][s]; if (c.low) c.v = Math.max(0, up.v - c.q.distanceTo(up.q) / BARK_M) })
    rings.forEach(({ p, v }, i) => {
      const ring = around[i].map((c, s) => vertex(c.q, c.n, id, s / sides, c.v, ao * (1 - c.low * (0.62 - c.rib * 0.5)), Math.max(0, p.y / H - 0.25) * 0.25))
      if (i && !(v === 0 && rings[i - 1].v === 1)) for (let s = 0; s < sides; s++) index.push(below[s], ring[s + 1], ring[s], below[s], below[s + 1], ring[s + 1])
      below = ring
    })
  }

  if (spec.canopy) {
    const { shape: habit, cells, base, cards, size, limbs, trunk } = spec.canopy
    const y0 = H * base, top = H * 0.985
    const center = new Vector3(0, habit === 'umbrella' ? y0 + (top - y0) * 0.3 : (y0 + top) / 2, 0)
    const rx = C / 2 - size * 0.28, ry = habit === 'umbrella' ? (top - center.y) - size * 0.22 : (top - y0) / 2 - size * 0.2
    // Lobes with gaps between them make the silhouette billow instead of reading as one sphere.
    const turn = shape * 2.1
    const lobes = Array.from({ length: habit === 'column' ? 7 : 12 }, (_, i) => {
      const a = turn + i * 2.39996 + random() * 0.9, f = (i + 0.5) / 9
      return { dir: new Vector3(Math.cos(a), habit === 'column' ? f * 2.6 - 0.9 : i < 2 ? 1.1 + random() : -0.1 + random() * 1.1, Math.sin(a)).normalize(), gain: 0.24 + random() * 0.3 }
    })
    const radius = (d: Vector3) => Math.min(1.1, lobes.reduce((r, l) => r + l.gain * Math.pow(Math.max(0, d.dot(l.dir)), 14), 0.58))
    // Trees lean for the light: each figure is wider one way and carries its crown a little off the trunk.
    const broad = habit === 'column' ? 1.04 : 1.14, narrow = habit === 'column' ? 0.92 : 0.8, aim = shape * 1.05 + 0.3
    const spread = (p: Vector3) => { const u = p.x * Math.cos(aim) + p.z * Math.sin(aim), w = -p.x * Math.sin(aim) + p.z * Math.cos(aim), a = u * broad + rx * 0.07, b = w * narrow; return p.set(a * Math.cos(aim) - b * Math.sin(aim), p.y, a * Math.sin(aim) + b * Math.cos(aim)) }
    const bend = (fixed() - 0.5) * H * 0.05
    const fork = new Vector3(bend, y0 * (habit === 'umbrella' ? 0.82 : 1.15), bend * 0.6)
    const sides = detail ? 5 : 15
    const foot = (y: number) => new Vector3(bend * 0.3 * Math.min(1, y / (H * 0.05)), y, 0)
    tube([new Vector3(0, -0.12, 0), foot(0.03), ...(detail ? [] : [foot(0.12), foot(0.26)]), foot(Math.max(0.45, H * 0.05)), fork.clone().multiplyScalar(0.6), fork, new Vector3(bend, H * 0.74, 0)],
      [trunk * 2.5, trunk * 2, ...(detail ? [] : [trunk * 1.55, trunk * 1.24]), trunk * 1.04, trunk * 0.88, trunk * 0.8, trunk * 0.16], sides, 'bark', 0.75, detail ? 0 : 0.7)
    for (let i = 0; i < (detail ? 3 : limbs); i++) {
      const a = i * 2.39996 + 0.4, reach = rx * (0.62 + fixed() * 0.25)
      const end = new Vector3(Math.cos(a) * reach, center.y + ry * (habit === 'umbrella' ? 0.3 : 0.1 + fixed() * 0.5), Math.sin(a) * reach)
      const start = fork.clone().lerp(new Vector3(bend, H * 0.7, 0), fixed() * 0.55)
      const mid = start.clone().lerp(end, 0.5).add(new Vector3(0, (habit === 'umbrella' ? 0.06 : -0.02) * H, 0))
      tube([start, mid, end], [trunk * 0.5, trunk * 0.3, trunk * 0.08], detail ? 3 : 5, 'bark', 0.6)
    }
    const count = cards[detail]
    const scale = detail ? 1.85 : 1
    for (let i = 0; i < count; i++) {
      const f = (i + 0.5) / count
      // Fibonacci shell; an umbrella crown keeps only a shallow underside.
      const lowest = habit === 'umbrella' ? -0.28 : -0.82
      const dy = 1 - f * (1 - lowest), ring = Math.sqrt(Math.max(0, 1 - dy * dy)), a = i * 2.39996
      const dir = new Vector3(Math.cos(a) * ring, dy, Math.sin(a) * ring)
      const inner = i % 5 === 0 && !detail ? 0.62 : 1
      // Leaves gather on the nearest bough, which leaves real gaps between boughs.
      const lobe = lobes.reduce((m, l) => l.dir.dot(dir) > m.dir.dot(dir) ? l : m).dir
      if (inner === 1) dir.lerp(lobe, 0.3 + random() * 0.14).normalize()
      const reach = radius(dir), r = reach * inner * (0.86 + random() * 0.2)
      const p = new Vector3(center.x + dir.x * rx * r, center.y + dir.y * ry * r, center.z + dir.z * rx * r)
      spread(p)
      const facing = dir.clone().add(new Vector3(random() - 0.5, random() * 0.7 - 0.15, random() - 0.5).multiplyScalar(0.95)).normalize()
      const spin = random() * Math.PI * 2, half = size * scale * (0.42 + random() * 0.2)
      const t = new Vector3(0, 1, 0).cross(facing).normalize(), b = facing.clone().cross(t)
      const x = t.clone().multiplyScalar(Math.cos(spin)).addScaledVector(b, Math.sin(spin)), y = facing.clone().cross(x)
      const id = cells[Math.floor(fixed() * cells.length)]
      // Shade the inside and underside of the crown and the clefts between lobes; leaf tips at the top stay bright.
      const rel = (p.y - y0) / Math.max(0.01, top - y0)
      const ao = (0.48 + 0.52 * Math.pow(Math.min(1, Math.max(0, rel)), 0.75)) * (inner < 1 ? 0.52 : 0.58 + 0.52 * Math.min(1, Math.max(0, (reach - 0.6) / 0.36)))
      const at = (sx: number, sy: number, lift: number) => p.clone().addScaledVector(x, sx * half).addScaledVector(y, sy * half).addScaledVector(facing, lift * half)
      // Light falls on each lobe as on a small crown of its own, so the whole tree does not shade like one ball.
      const round = (q: Vector3) => { const e = new Vector3((q.x - center.x) / rx, (q.y - center.y) / ry, (q.z - center.z) / rx), whole = e.clone().normalize(); return e.addScaledVector(lobe, -0.62).normalize().multiplyScalar(0.9).add(whole.multiplyScalar(0.6)).add(new Vector3(0, 0.25, 0)).addScaledVector(facing, 0.35).normalize() }
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
        const q = at(sx, sy, -0.22), n = round(q)
        return vertex(q, n, id, (sx + 1) / 2, (sy + 1) / 2, ao * (0.9 + 0.1 * (q.y > p.y ? 1 : 0)), 0.55 + rel * 0.45)
      })
      if (detail) index.push(corners[0], corners[1], corners[2], corners[0], corners[2], corners[3])
      else {
        const mid = vertex(at(0, 0, 0.18), round(p), id, 0.5, 0.5, ao, 0.55 + rel * 0.45)
        for (let k = 0; k < 4; k++) index.push(corners[k], corners[(k + 1) % 4], mid)
      }
    }
  }

  /** A flat card. `flip` turns its picture, so neighbours never show the same leaves. */
  const card = (p: Vector3, x: Vector3, y: Vector3, n: Vector3, id: Cell, ao: [number, number], wind: number, flip = 0) => {
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const [u, v] = flip & 4 ? [sy, sx] : [sx, sy]
      return vertex(p.clone().addScaledVector(x, sx).addScaledVector(y, sy), n, id, (u * (flip & 1 ? -1 : 1) + 1) / 2, (v * (flip & 2 ? -1 : 1) + 1) / 2, ao[sy > 0 ? 1 : 0], wind)
    })
    index.push(c[0], c[1], c[2], c[0], c[2], c[3])
  }

  if (spec.shrub) {
    const { stems, cells, fill, filler, spread, arch, skirt, tall = 1 } = spec.shrub
    // Each shape leans its own way: full on one side, thin or low on the other.
    const lean = new Vector3(Math.cos(shape * 2.3 + 0.6), 0, Math.sin(shape * 2.3 + 0.6)), uneven = [0.1, 0.24, 0.17][shape], squat = [1, 0.8, 0.92][shape]
    const heart = new Vector3(0, H * 0.3, 0), n = stems[detail], extent = new Vector3(C / 2, H * 0.6, C / 2)
    const outward = (p: Vector3) => p.clone().sub(heart).divide(extent).normalize().add(new Vector3(0, 0.35, 0)).normalize()
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n, a = i * 2.39996 + shape * 1.3 + (random() - 0.5) * 0.7, out = new Vector3(Math.cos(a), 0, Math.sin(a)), side = out.dot(lean)
      const reach = C / 2 * Math.sqrt(f) * spread * (0.78 + random() * 0.26) * (1 + side * uneven), rise = H * (1 - skirt * Math.pow(f, 1.4)) * (0.74 + random() * 0.3) * squat * (1 + side * uneven)
      // Every fourth shoot stands clear of the rest.
      const proud = i % 4 === 1 ? 1.12 : 1, root = out.clone().multiplyScalar(C * 0.05 * f).setY(-0.02)
      const end = out.clone().multiplyScalar(reach * proud).setY(Math.min(H * 1.04, rise * proud)), knee = root.clone().lerp(end, 0.36).add(new Vector3(0, H * (0.14 + arch * (0.5 + f * 0.6)), 0))
      const point = (t: number) => root.clone().multiplyScalar((1 - t) ** 2).addScaledVector(knee, 2 * t * (1 - t)).addScaledVector(end, t * t)
      const id = cells[Math.floor(fixed() * cells.length)], segments = detail ? 1 : arch > 0.2 ? 4 : 2, half = Math.max(root.distanceTo(end) * tall * 0.25, C * 0.1) * (detail ? 1.35 : 1), spin = random() * 3.14
      const shade = 0.78 + random() * 0.3
      for (let blade = 0; blade < 2; blade++) {
        let below: number[] = []
        for (let k = 0; k <= segments; k++) {
          const t = k / segments, p = point(t), along = point(Math.min(1, t + 0.05)).sub(point(Math.max(0, t - 0.05))).normalize()
          if (tall > 1) p.sub(root).multiplyScalar(tall).add(root)
          const x = new Vector3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(along, spin + blade * 1.5708)
          const ao = (0.34 + 0.74 * Math.pow(t, 0.8)) * shade, wind = 0.05 + t * 0.4
          const row = [-1, 1].map((s) => { const q = p.clone().addScaledVector(x, s * half); q.y = Math.max(q.y, 0.004); return vertex(q, outward(q), id, (s + 1) / 2, t, ao, wind) })
          if (k) index.push(below[0], below[1], row[1], below[0], row[1], row[0])
          below = row
        }
      }
    }
    // Shaded leaves in the middle keep a bush from being see-through.
    for (let i = 0; i < filler[detail]; i++) {
      const a = i * 2.39996 + random(), d = C * 0.27 * Math.sqrt((i + 0.4) / filler[detail]) * spread, half = Math.min(C, H * 1.3) * (0.2 + random() * 0.06) * (detail ? 1.4 : 1)
      const p = new Vector3(Math.cos(a) * d, H * squat * (0.2 + 0.36 * random()), Math.sin(a) * d), facing = outward(p).add(new Vector3(random() - 0.5, random() * 0.4, random() - 0.5)).normalize()
      const x = new Vector3(0, 1, 0).cross(facing).normalize(), y = facing.clone().cross(x)
      p.y = Math.max(p.y, half * Math.abs(y.y) * 0.8)
      card(p, x.multiplyScalar(half), y.multiplyScalar(half), outward(p), fill, [0.3, 0.56], 0.12, Math.floor(random() * 8))
    }
  }

  if (spec.hedge) {
    const D = C * spec.hedge.depth, X = new Vector3(1, 0, 0), foot = H * 0.07
    // Dark twigs inside, so gaps between leaves show depth rather than sky.
    const box = (hx: number, y: number, hz: number) => [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => new Vector3(x, y, z)), low = box(C * 0.42, foot, D * 0.33), high = box(C * 0.42, H * 0.72, D * 0.29)
    const panel = (q: Vector3[], n: Vector3) => { const run = q[1].distanceTo(q[2]) / BARK_M, c = q.map((p, i) => vertex(p, n, 'bark', i === 1 || i === 2 ? 0.7 : 0.2, i > 1 ? run : 0, 0.24, 0)); index.push(c[0], c[1], c[2], c[0], c[2], c[3]) }
    for (let k = 0; k < 4; k++) { const m = (k + 1) % 4; panel([low[m], low[k], high[k], high[m]], low[m].clone().add(low[k]).setY(0).normalize()) }
    panel([high[3], high[2], high[1], high[0]], new Vector3(0, 1, 0))
    if (!detail) for (const [x, z] of [[-0.36, 0.3], [-0.05, -0.32], [0.27, 0.3], [0.44, -0.3]]) tube([new Vector3(x * C, -0.04, z * D), new Vector3((x + (random() - 0.5) * 0.1) * C, H * 0.2, z * D * 1.15)], [0.016, 0.011], 3, 'bark', 0.42)
    /** One leaf card on the clipped surface, a little proud, sunk or tilted, facing `n` with its width along `along`. */
    const leaf = (p: Vector3, n: Vector3, along: Vector3, w: number, h: number) => {
      const up = n.clone().cross(along).normalize(), tilt = (random() - 0.5) * 0.28, roll = (random() - 0.5) * 0.28, turn = (random() - 0.5) * 0.24
      p.addScaledVector(n, (random() - 0.6) * 0.04)
      const x = along.clone().applyAxisAngle(n, turn).applyAxisAngle(up, tilt).multiplyScalar(w * 0.72), y = up.clone().applyAxisAngle(n, turn).applyAxisAngle(along, roll).multiplyScalar(h * (0.66 + random() * 0.08))
      const lit = 0.93 + random() * 0.13, shade = (dy: number) => lit * (0.36 + 0.74 * Math.pow(Math.min(1, Math.max(0, (p.y + dy) / H)), 0.9))
      card(p, x, y, n.clone().add(new Vector3(tilt * 0.6, 0.25, roll * 0.6)).normalize(), 'clipped', [shade(-y.y), shade(y.y)], 0.03, Math.floor(random() * 8))
    }
    // Upright sides, a rounded shoulder and a level top: [height, distance out, slope of the surface, length of the card].
    const profile = detail ? [[0.42, 0.45, 0, 0.74], [0.9, 0.32, 0.9, 0.42]] : [[0.24, 0.44, -0.05, 0.42], [0.58, 0.47, 0.08, 0.4], [0.87, 0.385, 0.8, 0.36]]
    const cols = detail ? 2 : 3
    for (const s of [-1, 1]) for (const [y, z, slope, h] of profile) {
      for (let c = 0; c < cols; c++) leaf(new Vector3(((c + 0.5) / cols - 0.5) * C, y * H, s * z * D), new Vector3(0, Math.sin(slope), s * Math.cos(slope)), X.clone().multiplyScalar(s), C / cols, h * H)
      // The two ends of a run.
      for (const e of detail ? [0] : [-0.2, 0.2]) leaf(new Vector3(s * z * C * 1.04, y * H, e * D), new Vector3(s * Math.cos(slope), Math.sin(slope), 0), new Vector3(0, 0, -s), D * (detail ? 0.64 : 0.36), h * H)
    }
    for (let c = 0; c < cols; c++) leaf(new Vector3(((c + 0.5) / cols - 0.5) * C, H * 0.965, 0), new Vector3(0, 1, 0), X, C / cols, D * 0.76)
    // New growth since the last clipping.
    for (let i = 0; i < (detail ? 0 : 5); i++) {
      const a = random() * 6.28, tall = 0.04 + random() * 0.05, p = new Vector3((random() - 0.5) * C * 0.94, H * 0.95 + tall * 0.8, (random() - 0.5) * D * 0.6)
      card(p, new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(tall * 0.6), new Vector3((random() - 0.5) * 0.4, 1, (random() - 0.5) * 0.4).normalize().multiplyScalar(tall), new Vector3(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3).normalize(), 'shoot', [0.9, 1.15], 0.1)
    }
  }

  if (spec.palm) {
    const { kind, fronds, length, lean, trunk } = spec.palm
    const crownY = kind === 'cycad' ? 0.3 : kind === 'areca' ? H * 0.42 : H - length * (kind === 'coconut' ? 0.34 : 0.42)
    const stems = kind === 'areca' ? 4 : 1
    for (let s = 0; s < stems; s++) {
      const a = s * 1.7, off = stems > 1 ? 0.24 : 0
      const foot = new Vector3(Math.cos(a) * off, -0.1, Math.sin(a) * off)
      const head = new Vector3(foot.x + lean * Math.cos(a), crownY * (1 - s * 0.09), foot.z + lean * Math.sin(a) * 0.5)
      const bulge = kind === 'date' ? 1.05 : 0.8
      tube([foot, foot.clone().lerp(head, 0.08), foot.clone().lerp(head, 0.5).add(new Vector3(-lean * 0.18, 0, 0)), head],
        [trunk * 1.7, trunk, trunk * 0.86 * bulge, trunk * 0.82], detail ? 4 : 7, 'palmBark', 0.85)
      const total = Math.round(fronds[detail] / stems)
      for (let i = 0; i < total; i++) {
        const f = (i + 0.5) / total, yaw = i * 2.39996 + s
        const rise = kind === 'cycad' ? 0.95 - f * 0.7 : kind === 'areca' ? 1.25 - f * 0.6 : 1.35 - f * (kind === 'date' ? 2.05 : 1.95)
        const ao = 0.55 + 0.45 * (1 - f)
        const out = new Vector3(Math.cos(yaw), 0, Math.sin(yaw)), side = new Vector3(-Math.sin(yaw), 0, Math.cos(yaw))
        if (kind === 'fan') {
          // Costapalmate leaf on a petiole, tilted by age.
          const dir = out.clone().multiplyScalar(Math.cos(rise)).add(new Vector3(0, Math.sin(rise), 0)), up = out.clone().multiplyScalar(-Math.sin(rise)).add(new Vector3(0, Math.cos(rise), 0))
          const root = head.clone(), tip = head.clone().addScaledVector(dir, length * 1.62), w = length * 0.86
          const n = up.clone().multiplyScalar(0.6).add(dir.clone().multiplyScalar(0.5)).add(new Vector3(0, 0.3, 0)).normalize()
          const mid = root.clone().lerp(tip, 0.72).addScaledVector(up, 0.12)
          const q = [vertex(root.clone().addScaledVector(side, -w), n, 'fan', 0, 0, ao * 0.7, 0.5), vertex(root.clone().addScaledVector(side, w), n, 'fan', 1, 0, ao * 0.7, 0.5), vertex(tip.clone().addScaledVector(side, w), n, 'fan', 1, 1, ao, 1), vertex(tip.clone().addScaledVector(side, -w), n, 'fan', 0, 1, ao, 1), vertex(mid, n, 'fan', 0.5, 0.6, ao, 0.8)]
          for (let k = 0; k < 4; k++) index.push(q[k], q[(k + 1) % 4], q[4])
          continue
        }
        const segments = detail ? 3 : 6, droop = kind === 'coconut' ? 1.5 : kind === 'date' ? 1.15 : 1.25
        const width = length * (kind === 'coconut' ? 0.25 : kind === 'cycad' ? 0.2 : 0.2)
        let p = head.clone(), below: number[] = []
        const L = length * (0.88 + random() * 0.2) * (kind === 'date' && f > 0.7 ? 0.85 : 1)
        for (let k = 0; k <= segments; k++) {
          const t = k / segments, pitch = rise - droop * t * t * (0.75 + 0.25 * Math.cos(rise))
          const dir = out.clone().multiplyScalar(Math.cos(pitch)).add(new Vector3(0, Math.sin(pitch), 0))
          const up = out.clone().multiplyScalar(-Math.sin(pitch)).add(new Vector3(0, Math.cos(pitch), 0))
          if (k) p = p.clone().addScaledVector(dir, L / segments)
          const n = up.clone().add(new Vector3(0, 0.45, 0)).addScaledVector(out, 0.25).normalize()
          const fold = width * (kind === 'date' ? 0.55 : -0.32)
          const row = [vertex(p.clone().addScaledVector(side, -width).addScaledVector(up, fold), n.clone().addScaledVector(side, -0.4).normalize(), 'frond', t, 0, ao, 0.4 + t * 0.6), vertex(p, n, 'frond', t, 0.5, ao, 0.4 + t * 0.6), vertex(p.clone().addScaledVector(side, width).addScaledVector(up, fold), n.clone().addScaledVector(side, 0.4).normalize(), 'frond', t, 1, ao, 0.4 + t * 0.6)]
          if (k) index.push(below[0], below[1], row[1], below[0], row[1], row[0], below[1], below[2], row[2], below[1], row[2], row[1])
          below = row
        }
      }
    }
  }
  return { position, normal, uv, tone, index }
}

/**
 * Builds one species at one detail level. Geometry is normalised to unit height and unit
 * crown width. `tone` holds baked occlusion (x), wind weight (y) and palette (z).
 * `shapeB` and `shapeC` are two more figures of the same plant; forest.ts picks one for each place.
 */
export function buildSpecies(name: string, detail: 0 | 1): BufferGeometry {
  const palm = !!speciesModels[name].palm, a = grow(name, detail, 0), b = palm ? a : grow(name, detail, 1), c = palm ? a : grow(name, detail, 2)
  if (b.position.length !== a.position.length || c.position.length !== a.position.length) throw new Error(`${name}: its three shapes differ in size`)
  const geometry = new BufferGeometry(), set = (key: string, values: number[], size: number) => geometry.setAttribute(key, new BufferAttribute(new Float32Array(values), size))
  set('position', a.position, 3); set('normal', a.normal, 3); set('uv', a.uv, 2); set('tone', a.tone, 3)
  set('shapeB', b.position, 3); set('normalB', b.normal, 3); set('shapeC', c.position, 3); set('normalC', c.normal, 3)
  geometry.setIndex(a.index)
  return geometry
}
