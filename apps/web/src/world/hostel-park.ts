/**
 * The park in front of Gents Hostel 5, and what stands outside the UG mess.
 * From the satellite picture of 2026-06-30: the round lawn with a pole exactly in its middle, a second and taller pole to the south-east, the kerbed walk from the west,
 * the red seats and the round shrubs. That the middle pole is the lamp, and that lightning rods stand there, is told by a student; how each looks, and all that is outside the mess, is an estimate.
 */
import type { P2 } from './architecture.ts'
import type { Sink } from './landmarks.ts'
import type { Lamp } from './night.ts'
import { rgb, Surf, type SurfId, type V3 } from './mesher.ts'

export interface HostelPark { circle: { at: P2; radius: number }; centreLamp: P2; seats: [number, number, number][]; shrubs: P2[]; lamps: P2[]; rods: P2[]; gate?: { at: P2; yaw: number; width: number }; mess: { at: P2; yaw: number; basins: { at: P2; yaw: number }; stores: { at: P2; yaw: number } } }

const ground = 0.17, steel = rgb('#8f979b'), dark = rgb('#2b2f33'), pale = rgb('#d8d2c4'), red = rgb('#a2402f'), copper = rgb('#b06a3c'), white = rgb('#eceae3')

function frame([x, z]: P2, yaw: number, { solid }: Pick<Sink, 'solid'>) {
  const c = Math.cos(yaw), s = Math.sin(yaw), p = (lx: number, y: number, lz: number): V3 => [x + lx * c + lz * s, y, z - lx * s + lz * c]
  const box = (lx: number, y: number, lz: number, sx: number, sy: number, sz: number, color: V3, surf: SurfId = Surf.metal, turn = 0) => { const q = p(lx, y, lz); solid.box(q[0], y, q[2], sx, sy, sz, color, surf, yaw + turn, { bottom: true }) }
  const rod = (lx: number, y: number, lz: number, r: number, h: number, color: V3, sides = 8, top = r) => { const q = p(lx, y, lz); solid.cylinder(q[0], y, q[2], r, top, h, sides, color, Surf.metal) }
  return { p, box, rod, yaw }
}

export function seats(list: [number, number, number][], sink: Sink, low: boolean) {
  for (const [x, z, yaw] of list) {
    const { box } = frame([x, z], yaw, sink)
    for (const s of [-0.85, 0.85]) { box(s, ground, 0, 0.12, 0.4, 0.5, pale, Surf.concrete); box(s, ground + 0.4, -0.22, 0.08, 0.48, 0.07, red) }
    const slats = low ? 1 : 4; for (let i = 0; i < slats; i++) box(0, ground + 0.41, low ? 0 : -0.18 + i * 0.13, 2.1, 0.04, low ? 0.5 : 0.1, red); for (let i = 0; i < (low ? 1 : 3); i++) box(0, ground + 0.54 + i * 0.13, -0.24, 2.1, low ? 0.32 : 0.09, 0.035, red)
  }
}
function lampPosts(list: P2[], sink: Sink) {
  for (const at of list) { const { box, rod } = frame(at, 0, sink); box(0, ground, 0, 0.34, 0.3, 0.34, pale, Surf.concrete); rod(0, ground + 0.3, 0, 0.055, 3.3, dark, 8, 0.04); rod(0, ground + 3.6, 0, 0.13, 0.06, dark, 10); box(0, ground + 3.66, 0, 0.26, 0.28, 0.26, rgb('#fff0cf'), Surf.glow); rod(0, ground + 3.94, 0, 0.24, 0.12, dark, 10, 0.03) }
}

export function hostelPark(d: HostelPark, sink: Sink, low: boolean) {
  const { solid, beds } = sink, [bx, bz] = d.circle.at, R = d.circle.radius, n = low ? 18 : 44
  // A low kerb and a clipped line of plants round the lawn, open where the walk comes in from the west.
  for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2; if (Math.abs(a - Math.PI) < 0.3) continue; solid.box(bx + Math.cos(a) * R, 0.05, bz + Math.sin(a) * R, 0.14, 0.27, R * Math.PI * 2 / n * 1.03, pale, Surf.concrete, -a) }
  for (let i = 0; i < 26; i++) { const a = (i + 0.5) / 26 * Math.PI * 2; if (Math.abs(a - Math.PI) > 0.36) beds.push({ species: 'hedge', x: bx + Math.cos(a) * (R - 0.35), y: 0.12, z: bz + Math.sin(a) * (R - 0.35), height: 0.42, crown: 0.78, yaw: Math.PI / 2 - a }) }
  // The lamp in the middle: a stepped base, a tall pole and four lanterns on arms.
  { const { box, rod, p } = frame(d.centreLamp, 0, sink), c = Math.SQRT1_2
    rod(0, 0.05, 0, 0.95, 0.27, pale, 16, 0.95); rod(0, 0.32, 0, 0.6, 0.22, pale, 16, 0.55); rod(0, 0.54, 0, 0.16, 0.5, dark, 10, 0.1); rod(0, 1.04, 0, 0.075, 4, dark, 10, 0.055); rod(0, 5.04, 0, 0.11, 0.1, dark, 10); rod(0, 5.14, 0, 0.05, 0.45, dark, 8, 0.01)
    for (const [i, [ax, az]] of ([[c, c], [-c, c], [-c, -c], [c, -c]] as P2[]).entries()) { const q = p(ax * 0.42, 0, az * 0.42); solid.box(q[0], 4.92, q[2], 0.84, 0.05, 0.05, dark, Surf.metal, -Math.atan2(az, ax), { bottom: true }); box(ax * 0.84, 4.52, az * 0.84, 0.27, 0.32, 0.27, rgb('#fff0cf'), Surf.glow, i); rod(ax * 0.84, 4.84, az * 0.84, 0.25, 0.13, dark, 10, 0.04); rod(ax * 0.84, 4.46, az * 0.84, 0.1, 0.06, dark, 8) } }
  // Lines of low plants along both sides of the walk from the west.
  for (let i = 0; i < 16; i++) for (const s of [-1, 1]) beds.push({ species: 'hedge', x: bx - R - 0.6 - i * 0.74, y: 0.12, z: bz - 0.45 - Math.min(1, i / 10) * 0.35 + s * 1.15, height: 0.4, crown: 0.8, yaw: 0 })
  for (const [x, z] of d.shrubs) beds.push({ species: 'croton', x, y: ground, z, height: 1.3, crown: 1.7, yaw: x })
  seats(d.seats, sink, low); lampPosts(d.lamps, sink)
  for (const at of d.rods) {
    const { box, rod } = frame(at, 0, sink), top = ground + 10.5
    box(0, ground, 0, 0.7, 0.35, 0.7, pale, Surf.concrete); rod(0, ground + 0.35, 0, 0.07, 6.2, steel, 8, 0.05); rod(0, ground + 6.55, 0, 0.035, 3.6, steel, 6, 0.02); rod(0, top - 0.4, 0, 0.018, 0.9, copper, 6, 0.004)
    // The ball with its spikes, the copper strip down the pole, and three stays.
    rod(0, top - 0.44, 0, 0.09, 0.1, copper, 8, 0.05)
    box(0.08, ground, 0, 0.03, 9.6, 0.008, copper); if (!low) box(0, ground, 0.55, 0.45, 0.3, 0.35, pale, Surf.concrete)
  }
}
export const parkLamps = (d: HostelPark): Lamp[] => [...d.lamps.map(([x, z]) => ({ x, y: 3.9, z, color: '#ffe3b8', power: 110, radius: 11, reach: 3 })), { x: d.centreLamp[0], y: 4.7, z: d.centreLamp[1], color: '#ffe3b8', power: 260, radius: 17, reach: 4 }]

/** Two piers, two barred leaves standing open, a lamp on each pier and a short railing either side. */
export function sideGate({ at, yaw, width }: NonNullable<HostelPark['gate']>, sink: Sink) {
  const { box } = frame(at, yaw, sink), h = width / 2
  for (const s of [-1, 1]) {
    box(s * (h + 0.25), 0.05, 0, 0.5, 2.35, 0.5, white, Surf.plaster); box(s * (h + 0.25), 2.4, 0, 0.62, 0.1, 0.62, pale, Surf.concrete); box(s * (h + 0.25), 2.5, 0, 0.2, 0.22, 0.2, rgb('#fff0cf'), Surf.glow)
    const leaf = h - 0.08; for (const y of [0.32, 1.1, 1.85]) box(s * h, y, -leaf / 2 - 0.1, 0.05, 0.05, leaf, dark)
    for (let i = 0; i <= Math.round(leaf / 0.13); i++) box(s * h, 0.28, -0.1 - i * leaf / Math.round(leaf / 0.13), 0.022, 1.72, 0.022, dark)
    for (let i = 1; i < 22; i++) box(s * (h + 0.5 + i * 0.13), 0.12, 0, 0.022, 1.5, 0.022, dark); for (const y of [0.35, 1.5]) box(s * (h + 0.5 + 1.43), y, 0, 2.86, 0.045, 0.045, dark)
  }
}

type MessPlace = HostelPark['mess']
/** Both ends of the row of basins, and of the row with the board, bins and gas: each must have wall behind it. */
export const messRows = ({ basins, stores }: MessPlace): P2[] => [[basins, 2.1], [stores, 2.9]].flatMap(([q, half]) => { const { at: [x, z], yaw } = q as MessPlace['basins'], h = half as number; return [-1, 1].map((k): P2 => [x + k * h * Math.cos(yaw), z - k * h * Math.sin(yaw)]) })
/** Outside the UG mess: a sheet porch with the name on the road side; round the corners a tiled row of wash basins, and a menu board, bins and a cage of gas cylinders. All a guess, but each stands against a wall. */
export function messFront({ at, yaw, basins, stores }: MessPlace, sink: Sink, low: boolean) {
  const { p, box, rod } = frame(at, yaw, sink), tile = rgb('#a9bfc2'), blue = rgb('#4a6f96')
  box(0, 0.05, 1.6, 7, 0.22, 3.4, rgb('#a9a294'), Surf.concrete); box(0, 0.05, 3.5, 7, 0.11, 0.4, rgb('#a9a294'), Surf.concrete)
  for (const x of [-3.2, 0, 3.2]) rod(x, 0.27, 3, 0.05, 2.75, blue); for (const [z, y] of [[0.1, 3.35], [3.1, 3]]) box(0, y, z, 7, 0.08, 0.08, blue)
  sink.solid.quad(p(-3.6, 3.5, -0.02), p(3.6, 3.5, -0.02), p(3.6, 3.08, 3.5), p(-3.6, 3.08, 3.5), rgb('#9db3bb'), Surf.metal, [0, 1, 0]); sink.solid.quad(p(-3.6, 3.48, -0.02), p(3.6, 3.48, -0.02), p(3.6, 3.06, 3.5), p(-3.6, 3.06, 3.5), rgb('#6f8087'), Surf.metal, [0, -1, 0])
  box(0, 3.12, 3.45, 4.6, 0.7, 0.08, blue); sink.signs.push({ text: 'UG MESS', position: p(0, 3.47, 3.51), yaw, width: 2.6, height: 0.44, color: '#f4f6f7' })
  box(0, 0.27, 0.06, 2.2, 2.35, 0.06, rgb('#6e4a2c'), Surf.wood); box(0, 0.27, 0.1, 0.05, 2.35, 0.03, dark); for (const s of [-0.25, 0.25]) box(s, 1.2, 0.12, 0.04, 0.3, 0.04, steel)
  // Basins under a strip of tile.
  const b = frame(basins.at, basins.yaw, sink)
  b.box(0, 0.05, 0.35, 4, 0.8, 0.55, tile, Surf.concrete); b.box(0, 0.85, 0.05, 4, 0.7, 0.05, tile, Surf.tile)
  if (!low) for (let i = 0; i < 5; i++) { const x = -1.6 + i * 0.8; b.box(x, 0.83, 0.36, 0.54, 0.07, 0.42, white, Surf.tile); b.box(x, 0.895, 0.36, 0.4, 0.008, 0.28, rgb('#b9c0c0')); b.box(x, 1.08, 0.14, 0.04, 0.04, 0.16, steel); b.rod(x, 1, 0.21, 0.014, 0.09, steel, 6) }
  const g = frame(stores.at, stores.yaw, sink)
  g.box(-2.1, 1, 0.08, 1.5, 1.15, 0.05, rgb('#6b4a2e'), Surf.wood); g.box(-2.1, 1.06, 0.11, 1.38, 1.03, 0.02, rgb('#20352c')); if (!low) for (let i = 0; i < 7; i++) g.box(-2.15 - (i % 3) * 0.08, 1.95 - i * 0.12, 0.125, 0.9 - (i % 3) * 0.16, 0.03, 0.005, rgb('#cfd6cf'))
  for (const [i, c] of ['#2f7a52', '#2d5f9a'].entries()) g.rod(-0.9 + i * 0.7, 0.05, 0.5, 0.26, 0.85, rgb(c), 12, 0.29)
  if (!low) { for (let i = 0; i < 4; i++) { g.rod(1 + i * 0.45, 0.1, 0.5, 0.17, 0.95, red, 10); g.rod(1 + i * 0.45, 1.05, 0.5, 0.08, 0.14, steel, 8) } for (const x of [0.7, 2.7]) g.box(x, 0.05, 0.95, 0.05, 1.7, 0.05, dark); for (const y of [0.12, 0.6, 1.1, 1.7]) g.box(1.7, y, 0.95, 2, 0.035, 0.035, dark); for (let i = 0; i < 13; i++) g.box(0.75 + i * 0.16, 0.1, 0.95, 0.015, 1.6, 0.015, dark); g.box(1.7, 1.75, 0.5, 2.2, 0.05, 1.05, rgb('#9db3bb')) }
}

export interface HostelGround { seats: [number, number, number][]; lamps: P2[]; bins: P2[]; washing: [number, number, number][]; board: P2; cabin?: P2; /** A tree in a round walled bed. */ island?: { at: P2; radius: number; tree: [number, number] } }
/** Small things between the hostels: seats, lamp posts, bins, washing lines, a notice board, and by the ladies' gate a guard's cabin. None is seen in a picture; only the round bed in the gents' square is. */
export function hostelGround(d: HostelGround, sink: Sink, low: boolean) {
  seats(d.seats, sink, low); lampPosts(d.lamps, sink)
  for (const at of d.bins) { const { rod, box } = frame(at, 0, sink); for (const [i, c] of ['#2f7a52', '#2d5f9a'].entries()) { rod(i * 0.7 - 0.35, 0.05, 0, 0.24, 0.8, rgb(c), 12, 0.27); box(i * 0.7 - 0.35, 0.85, 0, 0.56, 0.05, 0.56, dark) } }
  const cloth = ['#d8c9a8', '#8fb0c4', '#c98f86', '#e6e4dc', '#7f8fae', '#b8c49a'].map(rgb)
  for (const [x, z, yaw] of d.washing) {
    const { box, rod } = frame([x, z], yaw, sink); for (const s of [-3.2, 3.2]) { rod(s, 0.1, 0, 0.045, 2, steel); box(s, 2, 0, 0.05, 0.05, 1.5, steel) }
    for (const l of [-0.65, 0, 0.65]) { box(0, 2.02, l, 6.4, 0.012, 0.012, pale); if (!low) for (let i = 0; i < 8; i++) { const h = 0.55 + (i * 7 + l * 10 + 20) % 5 * 0.12; if ((i + Math.round(l * 3)) % 4) box(-2.75 + i * 0.78, 2.03 - h, l, 0.6, h, 0.015, cloth[Math.abs(Math.round(i * 2 + l * 4)) % 6], Surf.concrete) } }
  }
  if (d.island) {
    // A round seat-high wall with a plaster cap; earth and low plants inside.
    const { at: [x, z], radius: r } = d.island, n = low ? 14 : 32, long = r * Math.PI * 2 / n * 1.04
    for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2; sink.solid.box(x + Math.cos(a) * r, 0.05, z + Math.sin(a) * r, 0.24, 0.5, long, rgb('#a8674f'), Surf.brick, -a); sink.solid.box(x + Math.cos(a) * r, 0.55, z + Math.sin(a) * r, 0.4, 0.07, long * 1.04, pale, Surf.concrete, -a, { bottom: true }) }
    sink.solid.cylinder(x, 0.05, z, r - 0.1, r - 0.1, 0.38, n, rgb('#6b4a33'), Surf.concrete)
    for (let i = 0; i < 9; i++) { const a = i * 0.7, q = r * 0.66; sink.beds.push({ species: i % 2 ? 'croton' : 'flower', x: x + Math.cos(a) * q, y: 0.42, z: z + Math.sin(a) * q, height: 0.45, crown: 0.7, yaw: a }) }
  }
  if (d.cabin) { const { box, rod, p } = frame(d.cabin, 0, sink), cream = rgb('#ddd6c4')
    box(0, 0.05, 0, 2.3, 0.18, 2.3, pale, Surf.concrete); box(0, 0.23, 0, 1.9, 0.95, 1.9, cream, Surf.plaster); for (const a of [-0.88, 0.88]) for (const b of [-0.88, 0.88]) box(a, 1.18, b, 0.14, 1.1, 0.14, cream, Surf.plaster); box(0, 1.2, 0, 1.7, 1.05, 1.7, rgb('#33424a')); box(0, 2.28, 0, 2.5, 0.14, 2.5, rgb('#b9b4a8'), Surf.concrete)
    box(-0.96, 0.25, 0.2, 0.03, 1.95, 0.75, rgb('#6e4a2c'), Surf.wood); box(1.5, 0.5, 0.5, 0.45, 0.05, 0.45, red); for (const a of [1.32, 1.68]) for (const b of [0.32, 0.68]) rod(a, 0.05, b, 0.015, 0.46, steel, 6); sink.signs.push({ text: 'SECURITY', position: p(0, 2.35, 1.27), yaw: 0, width: 0.95, height: 0.12, color: '#2b2f33' }) }
  { const { box, rod } = frame(d.board, 0, sink); for (const s of [-0.85, 0.85]) rod(s, 0.05, 0, 0.035, 2.05, steel); box(0, 0.95, 0, 1.75, 1.05, 0.07, rgb('#6b4a2e'), Surf.wood); box(0, 1.02, 0.04, 1.6, 0.9, 0.012, rgb('#3e6b52')); box(0, 2.06, 0.05, 2, 0.05, 0.4, rgb('#9db3bb')); if (!low) for (const [i, [a, b]] of [[-0.55, 1.45], [-0.1, 1.5], [0.4, 1.42], [-0.4, 1.1], [0.15, 1.12], [0.6, 1.08]].entries()) box(a, b, 0.05, 0.26, 0.34, 0.006, [white, pale, rgb('#e6d47c')][i % 3], Surf.concrete) }
}
export const groundLamps = (d: HostelGround): Lamp[] => d.lamps.map(([x, z]) => ({ x, y: 3.9, z, color: '#ffe3b8', power: 110, radius: 11, reach: 3 }))
