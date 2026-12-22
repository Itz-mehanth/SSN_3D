import { BufferAttribute, BufferGeometry, Vector3 } from 'three'

/** Cells of the 4 x 4 foliage atlas: [column, row, columnSpan]. */
const cell = {
  broad: [0, 0, 1], dark: [1, 0, 1], feather: [2, 0, 1], gulmohar: [3, 0, 1],
  yellow: [0, 1, 1], bougainvillea: [1, 1, 1], hedge: [2, 1, 1], croton: [3, 1, 1],
  frond: [0, 2, 2], fan: [2, 2, 1], tuft: [3, 2, 1],
  bark: [0, 3, 1], palmBark: [1, 3, 1], flower: [2, 3, 1], scrub: [3, 3, 1],
} as const
type Cell = keyof typeof cell

interface Crown { shape: 'umbrella' | 'round' | 'column' | 'bush'; cells: Cell[]; base: number; cards: [number, number]; size: number; limbs: number; trunk: number }
interface Species { height: number; crown: number; canopy?: Crown; palm?: { kind: 'coconut' | 'date' | 'fan' | 'areca' | 'cycad'; fronds: [number, number]; length: number; lean: number; trunk: number } }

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
  hedge: { height: 0.7, crown: 1, canopy: { shape: 'bush', cells: ['hedge'], base: 0, cards: [26, 9], size: 0.62, limbs: 0, trunk: 0 } },
  croton: { height: 0.9, crown: 1.1, canopy: { shape: 'bush', cells: ['croton', 'hedge'], base: 0, cards: [24, 8], size: 0.68, limbs: 0, trunk: 0 } },
  bougainvillea: { height: 1.6, crown: 1.8, canopy: { shape: 'bush', cells: ['bougainvillea', 'bougainvillea', 'hedge'], base: 0.05, cards: [30, 10], size: 1.0, limbs: 0, trunk: 0 } },
  flower: { height: 0.6, crown: 1, canopy: { shape: 'bush', cells: ['flower'], base: 0, cards: [22, 8], size: 0.62, limbs: 0, trunk: 0 } },
  scrub: { height: 2.6, crown: 3.1, canopy: { shape: 'bush', cells: ['scrub', 'hedge', 'scrub'], base: 0.02, cards: [30, 10], size: 1.5, limbs: 0, trunk: 0 } },
}

function generator(seed: number) {
  let state = seed >>> 0
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 }
}

/**
 * Builds one species at one detail level. Geometry is normalised to unit height and unit
 * crown width. `tone` holds baked occlusion (x) and wind weight (y).
 */
export function buildSpecies(name: string, detail: 0 | 1): BufferGeometry {
  const spec = speciesModels[name]
  const random = generator(name.length * 7919 + name.charCodeAt(0) * 131 + name.charCodeAt(1))
  const { height: H, crown: C } = spec
  const position: number[] = [], normal: number[] = [], uv: number[] = [], tone: number[] = [], index: number[] = []
  const inset = 0.004
  const vertex = (p: Vector3, n: Vector3, id: Cell, u: number, v: number, ao: number, wind: number) => {
    const [cx, cy, span] = cell[id]
    position.push(p.x / C, p.y / H, p.z / C)
    normal.push(n.x, n.y, n.z)
    uv.push((cx + inset + u * (span - inset * 2)) / 4, 1 - (cy + inset + (1 - v) * (1 - inset * 2)) / 4)
    tone.push(ao, wind)
    return position.length / 3 - 1
  }
  const tube = (points: Vector3[], radii: number[], sides: number, id: Cell, ao = 0.75) => {
    let below: number[] = []
    let run = 0
    points.forEach((p, i) => {
      const next = points[Math.min(points.length - 1, i + 1)], prev = points[Math.max(0, i - 1)]
      const axis = next.clone().sub(prev).normalize()
      const side = new Vector3(0, 0, 1).cross(axis)
      if (side.lengthSq() < 0.01) side.set(1, 0, 0)
      side.normalize()
      const other = axis.clone().cross(side)
      if (i) run += p.distanceTo(points[i - 1])
      const ring: number[] = []
      for (let s = 0; s <= sides; s++) {
        const a = s / sides * Math.PI * 2
        const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(other, Math.sin(a))
        const v = (run / 3) % 1
        ring.push(vertex(p.clone().addScaledVector(n, radii[i]), n, id, s / sides, v, ao, Math.max(0, p.y / H - 0.25) * 0.25))
      }
      if (i) for (let s = 0; s < sides; s++) index.push(below[s], ring[s + 1], ring[s], below[s], below[s + 1], ring[s + 1])
      below = ring
    })
  }

  if (spec.canopy) {
    const { shape, cells, base, cards, size, limbs, trunk } = spec.canopy
    const bush = shape === 'bush'
    const y0 = H * base, top = H * 0.985
    const center = new Vector3(0, shape === 'umbrella' ? y0 + (top - y0) * 0.3 : (y0 + top) / 2, 0)
    const rx = C / 2 - size * 0.28, ry = shape === 'umbrella' ? (top - center.y) - size * 0.22 : (top - y0) / 2 - size * 0.2
    // Lobes make the silhouette billow instead of reading as one sphere.
    const lobes = Array.from({ length: bush ? 4 : shape === 'column' ? 5 : 8 }, (_, i) => {
      const a = i * 2.39996 + random() * 0.6, f = (i + 0.5) / 8
      return { dir: new Vector3(Math.cos(a), shape === 'column' ? f * 2.4 - 0.9 : 0.15 + random() * 0.9, Math.sin(a)).normalize(), gain: 0.1 + random() * 0.14 }
    })
    const radius = (d: Vector3) => lobes.reduce((r, l) => r + l.gain * Math.pow(Math.max(0, d.dot(l.dir)), 5), 0.86)
    if (!bush) {
      const bend = (random() - 0.5) * H * 0.05
      const fork = new Vector3(bend, y0 * (shape === 'umbrella' ? 0.82 : 1.15), bend * 0.6)
      const sides = detail ? 4 : 7
      tube([new Vector3(0, -0.12, 0), new Vector3(bend * 0.3, H * 0.05, 0), fork.clone().multiplyScalar(0.6), fork, new Vector3(bend, H * 0.74, 0)],
        [trunk * 1.5, trunk * 1.05, trunk * 0.88, trunk * 0.8, trunk * 0.16], sides, 'bark')
      for (let i = 0; i < (detail ? 3 : limbs); i++) {
        const a = i * 2.39996 + 0.4, reach = rx * (0.62 + random() * 0.25)
        const end = new Vector3(Math.cos(a) * reach, center.y + ry * (shape === 'umbrella' ? 0.3 : 0.1 + random() * 0.5), Math.sin(a) * reach)
        const start = fork.clone().lerp(new Vector3(bend, H * 0.7, 0), random() * 0.55)
        const mid = start.clone().lerp(end, 0.5).add(new Vector3(0, (shape === 'umbrella' ? 0.06 : -0.02) * H, 0))
        tube([start, mid, end], [trunk * 0.5, trunk * 0.3, trunk * 0.08], detail ? 3 : 5, 'bark', 0.6)
      }
    }
    const count = cards[detail]
    const scale = detail ? 1.85 : 1
    for (let i = 0; i < count; i++) {
      const f = (i + 0.5) / count
      // Fibonacci shell; an umbrella crown keeps only a shallow underside.
      const lowest = shape === 'umbrella' ? -0.28 : bush ? -0.55 : -0.82
      const dy = 1 - f * (1 - lowest), ring = Math.sqrt(Math.max(0, 1 - dy * dy)), a = i * 2.39996
      const dir = new Vector3(Math.cos(a) * ring, dy, Math.sin(a) * ring)
      const inner = i % 5 === 0 && !detail ? 0.62 : 1
      const r = radius(dir) * inner * (0.94 + random() * 0.1)
      const p = new Vector3(center.x + dir.x * rx * r, center.y + dir.y * ry * r, center.z + dir.z * rx * r)
      if (bush) p.y = Math.max(p.y, size * 0.2)
      const facing = dir.clone().add(new Vector3(random() - 0.5, random() * 0.7 - 0.15, random() - 0.5).multiplyScalar(0.95)).normalize()
      const spin = random() * Math.PI * 2, half = size * scale * (0.42 + random() * 0.2)
      const t = new Vector3(0, 1, 0).cross(facing).normalize(), b = facing.clone().cross(t)
      const x = t.clone().multiplyScalar(Math.cos(spin)).addScaledVector(b, Math.sin(spin)), y = facing.clone().cross(x)
      const id = cells[Math.floor(random() * cells.length)]
      // Shade the inside and underside of the crown; leaf tips at the top stay bright.
      const rel = (p.y - y0) / Math.max(0.01, top - y0)
      const ao = (0.36 + 0.64 * Math.pow(Math.min(1, Math.max(0, rel)), 0.75)) * (inner < 1 ? 0.55 : 1)
      const at = (sx: number, sy: number, lift: number) => p.clone().addScaledVector(x, sx * half).addScaledVector(y, sy * half).addScaledVector(facing, lift * half)
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
        const q = at(sx, sy, -0.22)
        const n = new Vector3((q.x - center.x) / rx, (q.y - center.y) / ry + 0.25, (q.z - center.z) / rx).normalize().addScaledVector(facing, 0.35).normalize()
        return vertex(q, n, id, (sx + 1) / 2, (sy + 1) / 2, ao * (0.9 + 0.1 * (q.y > p.y ? 1 : 0)), bush ? 0.25 : 0.55 + rel * 0.45)
      })
      if (detail) index.push(corners[0], corners[1], corners[2], corners[0], corners[2], corners[3])
      else {
        const n = dir.clone().add(new Vector3(0, 0.25, 0)).addScaledVector(facing, 0.35).normalize()
        const mid = vertex(at(0, 0, 0.18), n, id, 0.5, 0.5, ao, bush ? 0.25 : 0.55 + rel * 0.45)
        for (let k = 0; k < 4; k++) index.push(corners[k], corners[(k + 1) % 4], mid)
      }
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
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  geometry.setAttribute('tone', new BufferAttribute(new Float32Array(tone), 2))
  geometry.setIndex(index)
  return geometry
}
