export type Corner = [x: number, z: number, height: number]
export interface RoofFace { edge: number; corners: Corner[] }
export interface Hips { faces: RoofFace[]; ridges: [Corner, Corner][]; top: number }
type P2 = [number, number]
/** A straight line as a x + b z + c, zero on the line and positive on the side that is kept. */
type Line = [number, number, number]
interface Point { x: number; z: number; /** What the edge leaving this corner was cut by: another wall's number, or -1. */ by: number }

const at = (l: Line, x: number, z: number) => l[0] * x + l[1] * z + l[2]
function clip(shape: Point[], line: Line, by: number): Point[] {
  const out: Point[] = []
  shape.forEach((p, i) => {
    const q = shape[(i + 1) % shape.length], dp = at(line, p.x, p.z), dq = at(line, q.x, q.z)
    if (dp >= 0) out.push(p)
    if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, by: dp >= 0 ? by : p.by }) }
  })
  return out
}
const area = (s: { x: number; z: number }[]) => Math.abs(s.reduce((sum, p, i) => { const q = s[(i + 1) % s.length]; return sum + p.x * q.z - q.x * p.z }, 0) / 2)

/**
 * Roofs over any outline the way a carpenter does: every wall sends up one slope, and each point belongs to the lowest slope above it. Hips, ridges and valleys fall out of that.
 * `ring` is closed and runs with its outside on the right of travel in x, z. Returns null when the outline is too tangled to roof this way.
 */
export function hipRoof(ring: P2[], pitch: number): Hips | null {
  const n = ring.length - 1, minus = (a: Line, b: Line): Line => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], flip = (l: Line): Line => [-l[0], -l[1], -l[2]]
  const slopes = Array.from({ length: n }, (_, i): Line => { const [ax, az] = ring[i], [bx, bz] = ring[i + 1], l = Math.hypot(bx - ax, bz - az) || 1, x = -(bz - az) / l, z = (bx - ax) / l; return [x, z, -(x * ax + z * az)] })
  const bends = Array.from({ length: n }, (_, i) => { const a = ring[(i + n - 1) % n], p = ring[i], b = ring[i + 1]; return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) })
  /** Where slope i may lie: between the mitres at the two ends of its wall. */
  const reach = (i: number): Line[] => [[(i + n - 1) % n, i], [(i + 1) % n, (i + 1) % n]].map(([other, corner]) => bends[corner] >= 0 ? minus(slopes[other], slopes[i]) : minus(slopes[i], slopes[other]))
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), [x0, x1, z0, z1] = [Math.min(...xs) - 1, Math.max(...xs) + 1, Math.min(...zs) - 1, Math.max(...zs) + 1]
  const faces: RoofFace[] = [], ridges: [Corner, Corner][] = []
  let covered = 0, top = 0
  for (let i = 0; i < n; i++) {
    let pieces: Point[][] = [[{ x: x0, z: z0, by: -1 }, { x: x1, z: z0, by: -1 }, { x: x1, z: z1, by: -1 }, { x: x0, z: z1, by: -1 }]]
    const own = reach(i), next = [(i + n - 1) % n, (i + 1) % n]
    pieces = [clip(clip(clip(pieces[0], slopes[i], -1), own[0], bends[i] >= 0 ? next[0] : -1), own[1], bends[(i + 1) % n] >= 0 ? next[1] : -1)]
    for (let j = 0; j < n; j++) {
      if (j === i) continue
      const lower = minus(slopes[i], slopes[j]), cuts = [...reach(j).map((line) => [line, -1] as const), [lower, j] as const]
      pieces = pieces.flatMap((piece) => {
        const kept: Point[][] = []
        let rest = piece
        for (const [line, by] of cuts) { if (rest.length < 3) break; const out = clip(rest, flip(line), by); if (out.length > 2 && area(out) > 1e-4) kept.push(out); rest = clip(rest, line, -1) }
        return kept
      })
    }
    for (const piece of pieces) {
      if (piece.length < 3 || area(piece) < 1e-3) continue
      const corners = piece.map(({ x, z }): Corner => [x, z, Math.max(0, at(slopes[i], x, z)) * pitch])
      covered += area(piece); top = Math.max(top, ...corners.map((c) => c[2]))
      faces.push({ edge: i, corners })
      piece.forEach((p, k) => { const a = corners[k], b = corners[(k + 1) % corners.length]; if (p.by > i && Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.25 && Math.max(a[2], b[2]) > 0.02) ridges.push([a, b]) })
    }
  }
  const whole = area(ring.slice(0, -1).map(([x, z]) => ({ x, z })))
  return faces.length && Math.abs(covered - whole) < whole * 0.01 ? { faces, ridges, top } : null
}
