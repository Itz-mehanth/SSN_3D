/**
 * What stands round Gents Hostel 9 besides the building. Told by the project's owner, who knows the hostels (2026-12-26): benches where the paving makes a T, plants and four benches under
 * the open dome. The bare parking and the cars are in the satellite picture of the same year.
 * How the benches look, and their exact spots, are estimates.
 */
import type { P2 } from './architecture.ts'
import { seats } from './hostel-park.ts'
import type { Sink } from './landmarks.ts'
import { rgb, Surf, type V3 } from './mesher.ts'

export type Bench = [number, number, number]
export interface DomeGarden { at: P2; /** Half-axes of the planted bed. */ bed: P2; benches: Bench[] }
export interface GentsNine { benches: Bench[]; garden: DomeGarden; cars: [number, number, number][] }
const kerb = rgb('#d8d2c4'), soil = rgb('#5b4632')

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

export const benchBoxes = (list: Bench[]): P2[][][] => list.map(([x, z, yaw]) => { const c = Math.cos(yaw), s = Math.sin(yaw), q = ([[-1.1, -0.3], [1.1, -0.3], [1.1, 0.3], [-1.1, 0.3], [-1.1, -0.3]] as P2[]).map(([a, b]): P2 => [x + a * c + b * s, z - a * s + b * c]); return [q] })
export const benchPlaces = (list: Bench[]) => list.flatMap(([x, z, yaw]) => [-0.5, 0.5].map((k) => ({ x: x + k * Math.cos(yaw), y: 0.62, z: z - k * Math.sin(yaw), yaw })))
