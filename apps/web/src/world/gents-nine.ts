/**
 * What stands round Gents Hostel 9 besides the building. Told by the project's owner, who knows the hostels (2026-12-26): benches where the paving makes a T, plants and four benches under
 * the open dome, and an office shed by the parking with finger readers for in and out. The shed's two roofs, the bare parking and the cars are in the satellite picture of the same year.
 * How the shed's walls, the readers and the benches look, and their exact spots, are estimates.
 */
import type { P2 } from './architecture.ts'
import { seats } from './hostel-park.ts'
import type { Sink } from './landmarks.ts'
import { rgb, Surf, type V3 } from './mesher.ts'

export type Bench = [number, number, number]
export interface DomeGarden { at: P2; /** Half-axes of the planted bed. */ bed: P2; benches: Bench[] }
export interface GentsNine { benches: Bench[]; garden: DomeGarden; cars: [number, number, number][] }

const wall = rgb('#d9d2c0'), stain = rgb('#a9a08c'), sheet = rgb('#aeb4b4'), red = rgb('#9c4436'), dark = rgb('#23262a'), steel = rgb('#8f979b'), door = rgb('#3e5a6b'), kerb = rgb('#d8d2c4'), soil = rgb('#5b4632'), screen = rgb('#79b7a0')

/** An oval bed inside a kerb where rain falls through the dome, and a bench on each side of it. */
export function garden({ at: [x, z], bed: [a, b], benches }: DomeGarden, sink: Pick<Sink, 'solid' | 'beds'>, low: boolean) {
  const n = low ? 14 : 36, on = (i: number, k: number, y: number): V3 => { const t = i / n * Math.PI * 2; return [x + Math.cos(t) * (a + k), y, z + Math.sin(t) * (b + k)] }
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n * Math.PI * 2, out: V3 = [Math.cos(t), 0, Math.sin(t)]
    sink.solid.quad(on(i, 0, 0.4), on(i + 1, 0, 0.4), on(i + 1, 0.2, 0.4), on(i, 0.2, 0.4), kerb, Surf.concrete, [0, 1, 0]); sink.solid.quad(on(i, 0.2, 0.19), on(i + 1, 0.2, 0.19), on(i + 1, 0.2, 0.4), on(i, 0.2, 0.4), kerb, Surf.concrete, out)
    sink.solid.tri([x, 0.36, z], on(i, 0, 0.36), on(i + 1, 0, 0.36), soil, Surf.stone, true)
  }
  for (let i = 0; i < 18; i++) { const r = Math.sqrt((i + 0.5) / 18) * 0.82, t = i * 2.39996; sink.beds.push({ species: i % 3 ? 'croton' : 'hedge', x: x + Math.cos(t) * a * r, y: 0.34, z: z + Math.sin(t) * b * r, height: 0.6 + i % 4 * 0.22, crown: 0.9 + i % 3 * 0.2, yaw: t }) }
  seats(benches, sink as Sink, low)
}

/** Two sheet roofs side by side, as in the picture: the office under the pale one, an open lean-to under the red one. Door, window and readers look west over the parking. */
export function office(ring: P2[], { solid, signs }: Pick<Sink, 'solid' | 'signs'>) {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), mid = x0 + (x1 - x0) * 0.55, zc = (z0 + z1) / 2, face = x0 + 0.35
  const box = (ax: number, bx: number, y: number, h: number, az: number, bz: number, tone: V3, surf = Surf.plaster as never) => solid.box((ax + bx) / 2, y, (az + bz) / 2, bx - ax, h, bz - az, tone, surf, 0, { bottom: true })
  box(x0 + 0.1, x1 - 0.1, 0.02, 0.18, z0 + 0.1, z1 - 0.1, stain, Surf.concrete as never)
  box(face, mid - 0.15, 0.2, 2.75, z0 + 0.4, z1 - 0.4, wall); box(face - 0.02, mid - 0.13, 0.2, 0.4, z0 + 0.38, z1 - 0.38, stain, Surf.concrete as never)
  for (let z = z0 + 2.2; z < z1 - 2; z += 3.1) box(x1 - 0.45, x1 - 0.36, 0.2, 2.3, z, z + 0.09, steel, Surf.metal as never)
  const roof = (ax: number, ay: number, bx: number, by: number, az: number, bz: number, tone: V3) => {
    const count = Math.round((bz - az) / 0.36)
    for (let i = 0; i < count; i++) { const p = az + (bz - az) * i / count, q = az + (bz - az) * (i + 1) / count, up = i % 2 * 0.035; for (const s of [1, -1]) solid.quad([ax, ay + up * s + s * 0.01, p], [bx, by + up * s + s * 0.01, p], [bx, by + up * s + s * 0.01, q], [ax, ay + up * s + s * 0.01, q], tone, Surf.metal, [0, s, 0]) }
  }
  roof(x0, 3.0, mid, 3.35, z0, z1, sheet); roof(mid - 0.05, 3.05, x1, 2.55, z0 + 2, z1 - 2.4, red)
  const front = (z: number, wide: number, y: number, h: number, tone: V3, deep = 0.06, surf = Surf.metal as never) => box(face - deep, face + 0.02, y, h, z - wide / 2, z + wide / 2, tone, surf)
  front(zc, 1, 0.2, 2.1, door); front(zc - 5, 1.5, 1.15, 1.1, dark); for (let i = 0; i < 7; i++) front(zc - 5.6 + i * 0.2, 0.03, 1.15, 1.1, steel, 0.09)
  signs.push({ text: 'OFFICE', position: [face - 0.08, 2.58, zc], yaw: -Math.PI / 2, width: 1.1, height: 0.24, color: '#26313a' })
  for (const [k, text] of [[-1.7, 'IN'], [1.7, 'OUT']] as const) {
    // A small reader with a lit screen and a finger plate, under a hood.
    front(zc + k, 0.24, 1.2, 0.34, dark, 0.1); front(zc + k, 0.16, 1.38, 0.1, screen, 0.105, Surf.glow as never); front(zc + k, 0.07, 1.25, 0.08, steel, 0.115); front(zc + k, 0.4, 1.62, 0.04, steel, 0.26)
    signs.push({ text, position: [face - 0.08, 1.92, zc + k], yaw: -Math.PI / 2, width: 0.44, height: 0.2, color: '#26313a' })
  }
}
export const benchBoxes = (list: Bench[]): P2[][][] => list.map(([x, z, yaw]) => { const c = Math.cos(yaw), s = Math.sin(yaw), q = ([[-1.1, -0.3], [1.1, -0.3], [1.1, 0.3], [-1.1, 0.3], [-1.1, -0.3]] as P2[]).map(([a, b]): P2 => [x + a * c + b * s, z - a * s + b * c]); return [q] })
export const benchPlaces = (list: Bench[]) => list.flatMap(([x, z, yaw]) => [-0.5, 0.5].map((k) => ({ x: x + k * Math.cos(yaw), y: 0.62, z: z - k * Math.sin(yaw), yaw })))
