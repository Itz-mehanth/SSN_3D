import { Builder, cap, offset, orient, tidy, type P2, type Sign, type StyledBuilding, type Wall } from './architecture.ts'
import { Skin } from './facades.ts'
import type { Bed } from './landmarks.ts'
import { Mesher, Surf, rgb, type SurfId, type V3 } from './mesher.ts'
import { drawRoofwork } from './roofs.ts'

/*
 * The main auditorium, after two public photographs of it (one by day from the road to its south-east, one older one from the same corner):
 *   seen in the pictures   the cut corner that stands proud and carries the blue name; two long blank wings of smooth cladding with thin level joints; the deep open
 *                          loggia under each, dark glass doors next to the corner, white back wall, square white columns; three and two upright windows at the far end;
 *                          black granite steps and planters, clipped shrubs; the projection room behind the corner with its brown louvres; the hall's low sheet roof
 *   seen from orbit        the red terrace, the white hall roof with its corner cut off, the three-sided room in front of that cut, the pale forecourt and its round bed
 *   estimated              every size in metres, the back and north sides, the height of the rooms behind the hall and the path to the road
 * The footprint is the mapped one; the corner is cut inside it, so nobody walks through the front.
 */
const shell: V3 = [0.885, 0.868, 0.82], shade: V3 = [0.8, 0.785, 0.745], black = rgb('#26282a'), granite = rgb('#3b3f42'), glassTone = rgb('#1a262d'), louvre = rgb('#8a5646'), sheet = rgb('#dfe1df'), trim = rgb('#4a4038')
const steel = rgb('#c9cdd0'), roofTone = rgb('#a4726b'), pale = rgb('#cfc6b6'), white = rgb('#f1efe8'), soil = rgb('#4a3426')
const ground = 0.17, height = 7.7, head = 3.1, cut = 4.7, floor = ground + 0.45, slab = height - 0.95

const wall = (a: P2, b: P2): Wall => { const length = Math.hypot(b[0] - a[0], b[1] - a[1]), u: P2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]; return { a, u, n: [u[1], -u[0]], length, outer: true } }

/** The outline with its show corner cut, and the frame that everything on the roof is set out in. */
export function auditoriumPlan(footprint: P2[]) {
  const ring = tidy(orient(footprint, true)), n = ring.length - 1, lengths = Array.from({ length: n }, (_, i) => Math.hypot(ring[i + 1][0] - ring[i][0], ring[i + 1][1] - ring[i][1]))
  // The show corner is where the two longest walls meet: the south-east one, towards the road.
  const k = lengths.map((l, i) => [Math.min(l, lengths[(i + n - 1) % n]), i] as const).sort((a, b) => b[0] - a[0])[0][1]
  const corner = ring[k], before = ring[(k + n - 1) % n], after = ring[k + 1], along = (to: P2): P2 => { const l = Math.hypot(to[0] - corner[0], to[1] - corner[1]); return [(to[0] - corner[0]) / l, (to[1] - corner[1]) / l] }
  const e1 = along(before), e2 = along(after), p: P2 = [corner[0] + e1[0] * cut, corner[1] + e1[1] * cut], q: P2 = [corner[0] + e2[0] * cut, corner[1] + e2[1] * cut]
  const outline: P2[] = [p, q, ...Array.from({ length: n - 1 }, (_, i) => ring[(k + 1 + i) % n]), p]
  const on = (s: number, t: number): P2 => [corner[0] + e1[0] * s + e2[0] * t, corner[1] + e1[1] * s + e2[1] * t]
  return { outline, prow: wall(p, q), left: wall(before, p), right: wall(q, after), on, long: [lengths[(k + n - 1) % n], lengths[k]] as const }
}

export function raiseAuditorium(building: StyledBuilding, b: Builder, signs: Sign[]) {
  const { outline, prow, left, right, on, long } = auditoriumPlan(building.polygons[0][0]), m = b.solid, simple = b.simple
  /** Cladding whose joints are counted in metres from the ground up. */
  const clad = (w: Wall, s0: number, s1: number, y0: number, y1: number, d = 0, tone = shell) => { if (s1 - s0 > 0.005 && y1 - y0 > 0.005) m.quad(b.at(w, s0, y0, d), b.at(w, s1, y0, d), b.at(w, s1, y1, d), b.at(w, s0, y1, d), tone, Skin.panel, [w.n[0], 0, w.n[1]], [1, 1, 1, 1], [s0, y0 - ground, s1, y1 - ground]) }
  const window = (w: Wall, s: number, y0: number, y1: number, wide: number) => {
    b.cell(w, s, s + wide, y0, y1, { x0: s + 0.001, x1: s + wide - 0.001, y0, y1, depth: 0.42, mullions: 1, frame: black }, shell)
    if (!simple) b.block(w, s - 0.05, s + wide + 0.05, y0 - 0.06, y0, 0, 0.05, shell, Surf.concrete)
  }

  // ---------------------------------------------------------------- the corner
  clad(prow, 0, prow.length, ground, height + 0.22, 0.4)
  for (const [s, side] of [[0, -1], [prow.length, 1]] as const) {
    const n: V3 = [prow.u[0] * side, 0, prow.u[1] * side]
    m.quad(b.at(prow, s, ground, -0.3), b.at(prow, s, ground, 0.4), b.at(prow, s, height + 0.22, 0.4), b.at(prow, s, height + 0.22, -0.3), shell, Skin.panel, n, [0.9, 1, 1, 0.9], [0, 0, 0.7, height + 0.05])
  }
  m.quad(b.at(prow, 0, height + 0.22, 0.4), b.at(prow, prow.length, height + 0.22, 0.4), b.at(prow, prow.length, height + 0.22, -0.3), b.at(prow, 0, height + 0.22, -0.3), shell, Surf.concrete, [0, 1, 0])
  m.quad(b.at(prow, 0, slab, -0.3), b.at(prow, prow.length, slab, -0.3), b.at(prow, prow.length, height + 0.22, -0.3), b.at(prow, 0, height + 0.22, -0.3), shade, Skin.washed, [-prow.n[0], 0, -prow.n[1]], [0.7, 0.7, 1, 1], [0, height - slab, prow.length, 0])
  const words = building.name ?? '', split = words.lastIndexOf(' ')
  for (const [text, y, wide] of [[words.slice(0, split), 0.745, 0.86], [words.slice(split + 1), 0.625, 0.5]] as const) if (text) {
    signs.push({ text, position: b.at(prow, prow.length / 2, ground + height * y, 0.44), yaw: Math.atan2(prow.n[0], prow.n[1]), width: prow.length * wide, height: 0.62, color: '#27408f' })
  }

  // ---------------------------------------------------------------- the two wings, measured from the corner outwards
  for (const w of [left, right]) {
    const flip = w === left, L = w.length, span = (t0: number, t1: number) => (flip ? [L - t1, L - t0] : [t0, t1]) as [number, number]
    const pier = 1.9, open = L * 0.74, deep = 3.3, tail = L
    // Upright windows, three and two, near the far end; blank cladding everywhere else.
    const holes = [1.3, 2.35, 3.4, 5.5, 6.55].map((t) => L - t), y0 = ground + 3.75, y1 = ground + 5.4, wide = 0.74, from = holes[4], to = holes[0] + wide
    clad(w, ...span(0, from), ground + head, height); clad(w, ...span(to, tail), ground + head, height)
    clad(w, ...span(from, to), ground + head, y0); clad(w, ...span(from, to), y1, height)
    const order = [...holes].reverse()
    order.forEach((t, i) => { const [s] = span(t, t + wide); window(w, s, y0, y1, wide); if (i < order.length - 1) clad(w, ...span(t + wide, order[i + 1]), y0, y1) })
    // Solid to the ground beside the corner and at the far end.
    clad(w, ...span(0, pier), ground, ground + head); clad(w, ...span(open, tail), ground, ground + head)
    const [o0, o1] = span(pier, open), u: V3 = [w.u[0], 0, w.u[1]], top = ground + head
    m.quad(b.at(w, o0, floor, 0.1), b.at(w, o1, floor, 0.1), b.at(w, o1, floor, -deep), b.at(w, o0, floor, -deep), granite, Surf.stone, [0, 1, 0], [1, 1, 0.6, 0.6])
    m.quad(b.at(w, o0, top, 0), b.at(w, o1, top, 0), b.at(w, o1, top, -deep), b.at(w, o0, top, -deep), white, Surf.plaster, [0, -1, 0], [0.8, 0.8, 0.5, 0.5])
    m.quad(b.at(w, o0, floor, 0), b.at(w, o0, floor, -deep), b.at(w, o0, top, -deep), b.at(w, o0, top, 0), shell, Surf.plaster, u, [0.9, 0.55, 0.55, 0.85])
    m.quad(b.at(w, o1, floor, 0), b.at(w, o1, floor, -deep), b.at(w, o1, top, -deep), b.at(w, o1, top, 0), shell, Surf.plaster, [-u[0], 0, -u[2]], [0.9, 0.55, 0.55, 0.85])
    // Back of the loggia: glass doors by the corner, a white wall, then the dark way to the services.
    const doors = pier + (open - pier) * 0.46, dark = open - 3.6, back = (t0: number, t1: number, low: number, high: number, tone: V3, surf: SurfId, d = -deep) => { const [a, c] = span(t0, t1); b.panel(w, a, c, low, high, d, tone, surf, [0.72, 0.72, 0.62, 0.62]) }
    back(doors, dark, floor, top, shell, Surf.plaster); back(dark, open, floor, top, black, Surf.metal); back(pier, doors, floor + 2.35, top, shell, Surf.plaster)
    const leaves = simple ? 1 : Math.max(4, Math.round((doors - pier) / 1.15)), pw = (doors - pier) / leaves
    for (let i = 0; i < leaves; i++) { const [a, c] = span(pier + i * pw, pier + (i + 1) * pw); b.pane(w, a, c, floor, floor + 2.35, -deep, glassTone) }
    if (!simple) {
      for (let i = 0; i <= leaves; i++) back(pier + i * pw - 0.04, pier + i * pw + 0.04, floor, floor + 2.35, black, Surf.metal, -deep + 0.04)
      for (const y of [0, 0.95, 2.28]) back(pier, doors, floor + y, floor + y + 0.08, black, Surf.metal, -deep + 0.05)
      for (let t = pier + 1.4; t < open - 1; t += 2.6) { const [s] = span(t, t), p = b.at(w, s, top - 0.012, -deep / 2); m.quad([p[0] - 0.1, p[1], p[2] - 0.1], [p[0] + 0.1, p[1], p[2] - 0.1], [p[0] + 0.1, p[1], p[2] + 0.1], [p[0] - 0.1, p[1], p[2] + 0.1], [0.95, 0.85, 0.65], Surf.glow, [0, -1, 0]) }
    }
    for (const t of [pier + (open - pier) * 0.37, pier + (open - pier) * 0.7]) { const [s] = span(t, t); b.block(w, s - 0.2, s + 0.2, floor, top, -0.46, -0.04, white, Surf.concrete) }
    // Two black granite steps run the length of the opening and close round the corner; planters stand at their end.
    const steps = open - (open - pier) * 0.3, [p0, p1] = span(0, steps)
    b.block(w, p0, p1, ground - 0.05, floor, 0, 1.5, granite, Surf.stone); b.block(w, p0, p1, ground - 0.05, ground + 0.29, 1.5, 1.95, granite, Surf.stone); b.block(w, p0, p1, ground - 0.05, ground + 0.14, 1.95, 2.4, granite, Surf.stone)
    const [q0, q1] = span(steps, tail)
    b.block(w, q0, q1, ground - 0.05, ground + 0.55, 0.02, 1.7, granite, Surf.stone)
    m.quad(b.at(w, q0 + 0.14, ground + 0.556, 0.1), b.at(w, q1 - 0.14, ground + 0.556, 0.1), b.at(w, q1 - 0.14, ground + 0.556, 1.56), b.at(w, q0 + 0.14, ground + 0.556, 1.56), soil, Surf.wood, [0, 1, 0])
  }
  b.block(prow, -1.1, prow.length + 1.1, ground - 0.05, ground + 0.3, 0, 1.1, granite, Surf.stone); b.block(prow, -1.4, prow.length + 1.4, ground - 0.05, ground + 0.15, 1.1, 1.6, granite, Surf.stone)

  // ---------------------------------------------------------------- the back, not seen in any picture: plain cladding, exits, high vents
  for (let i = 1; i < outline.length - 1; i++) {
    const w = wall(outline[i], outline[i + 1])
    if (w.length < 0.3 || Math.hypot(w.a[0] - right.a[0], w.a[1] - right.a[1]) < 0.02 || Math.hypot(w.a[0] - left.a[0], w.a[1] - left.a[1]) < 0.02) continue
    const bays = Math.max(1, Math.round(w.length / 4.6)), step = w.length / bays
    for (let k = 0; k < bays; k++) {
      const s0 = k * step, s1 = s0 + step, exit = bays > 2 && k === Math.floor(bays / 2), vent = !exit && k % 2 === 0 && w.length > 6, low = exit ? ground + 2.7 : ground + 5.1, o0 = s0 + step * (exit ? 0.26 : 0.2), o1 = s1 - step * (exit ? 0.26 : 0.2)
      if (!exit && !vent) { clad(w, s0, s1, ground, height); continue }
      const from = exit ? floor : low, till = exit ? low : ground + 5.75
      clad(w, s0, o0, ground, height); clad(w, o1, s1, ground, height); clad(w, o0, o1, ground, from); clad(w, o0, o1, till, height)
      if (exit) {
        b.panel(w, o0, o1, from, till, -0.02, louvre, Surf.metal); if (!simple) { b.panel(w, (o0 + o1) / 2 - 0.02, (o0 + o1) / 2 + 0.02, from, till, 0, black, Surf.metal) }
        b.block(w, o0 - 0.3, o1 + 0.3, till + 0.1, till + 0.24, 0, 1.2, shell, Surf.concrete); b.block(w, o0 - 0.3, o1 + 0.3, ground - 0.05, floor, 0, 1.4, pale, Surf.step); b.block(w, o0 - 0.3, o1 + 0.3, ground - 0.05, ground + 0.22, 1.4, 1.8, pale, Surf.step)
      } else {
        b.panel(w, o0, o1, from, till, -0.12, black, Surf.metal, [0.5, 0.5, 0.5, 0.5])
        if (!simple) for (let y = from + 0.06; y < till - 0.05; y += 0.13) m.quad(b.at(w, o0, y, -0.02), b.at(w, o1, y, -0.02), b.at(w, o1, y + 0.09, -0.1), b.at(w, o0, y + 0.09, -0.1), steel, Surf.concrete, [w.n[0] * 0.7, 0.7, w.n[1] * 0.7])
      }
    }
    b.block(w, 0, w.length, ground - 0.05, ground + 0.4, 0, 0.06, granite, Surf.concrete)
    if (!simple && w.length > 8) for (const s of [step * 0.12, w.length - step * 0.12]) { const p = b.at(w, s, ground + 0.3, 0.1); m.cylinder(p[0], p[1], p[2], 0.075, 0.075, height - 0.5, 6, steel, Surf.metal, false) }
  }

  // ---------------------------------------------------------------- the roof
  cap(m, [outline], slab, roofTone, Surf.roof)
  for (let i = 1; i < outline.length - 1; i++) {
    const w = wall(outline[i], outline[i + 1])
    m.quad(b.at(w, 0, slab, -0.25), b.at(w, w.length, slab, -0.25), b.at(w, w.length, height, -0.25), b.at(w, 0, height, -0.25), shade, Skin.washed, [-w.n[0], 0, -w.n[1]], [0.7, 0.7, 1, 1], [0, height - slab, w.length, 0])
    m.quad(b.at(w, 0, height, 0), b.at(w, w.length, height, 0), b.at(w, w.length, height, -0.25), b.at(w, 0, height, -0.25), shade, Surf.concrete, [0, 1, 0])
  }
  /** A room standing on the roof, set out in metres from the show corner along its two walls. */
  const room = (corners: P2[], top: number, tone: V3, surf: SurfId, lid = true) => {
    const places = corners.map(([s, t]) => on(s, t)), ring = orient([...places, places[0]], true), sides = ring.slice(1).map((p, i) => wall(ring[i], p))
    for (const w of sides) m.quad(b.at(w, 0, slab, 0), b.at(w, w.length, slab, 0), b.at(w, w.length, top, 0), b.at(w, 0, top, 0), tone, surf, [w.n[0], 0, w.n[1]], [0.82, 0.82, 1, 1], surf === Skin.washed ? [0, top - slab, w.length, 0] : undefined)
    if (lid) {
      cap(m, [ring], top - 0.3, roofTone, Surf.roof)
      for (const w of sides) { m.quad(b.at(w, 0, top - 0.3, -0.2), b.at(w, w.length, top - 0.3, -0.2), b.at(w, w.length, top, -0.2), b.at(w, 0, top, -0.2), tone, Surf.plaster, [-w.n[0], 0, -w.n[1]], [0.7, 0.7, 1, 1]); m.quad(b.at(w, 0, top, 0), b.at(w, w.length, top, 0), b.at(w, w.length, top, -0.2), b.at(w, 0, top, -0.2), shade, Surf.concrete, [0, 1, 0]) }
    }
    return sides
  }
  // The hall: a wide, low, white sheet roof whose corner towards the name is cut off, and the far corner too.
  const [h0, h1, k0, k1] = [4.4, long[0] - 3.4, 4.4, long[1] - 3.6], eaves = height + 1.5, shy = 15, nook = 12, lip = 0.35
  const hall = (out: number): P2[] => [[h0 + shy - out * 0.4, k0 - out], [h1 + out, k0 - out], [h1 + out, k1 - nook + out * 0.4], [h1 - nook + out * 0.4, k1 + out], [h0 - out, k1 + out], [h0 - out, k0 + shy - out * 0.4]]
  room(hall(0), eaves, sheet, Surf.metal, false)
  const rim = hall(lip).map(([s, t]) => on(s, t)), brim = orient([...rim, rim[0]], true)
  cap(m, [brim], eaves + 0.16, sheet, Surf.metal)
  for (const [i, p] of brim.slice(1).entries()) { const w = wall(brim[i], p); b.panel(w, 0, w.length, eaves - 0.12, eaves + 0.16, 0, trim, Surf.concrete); m.quad(b.at(w, 0, eaves - 0.12, 0), b.at(w, w.length, eaves - 0.12, 0), b.at(w, w.length, eaves - 0.12, -lip), b.at(w, 0, eaves - 0.12, -lip), trim, Surf.concrete, [0, -1, 0]) }
  // The projection room fills the corner in front of that cut, its brown louvres just clearing the parapet.
  const booth = room([[4.4, 4.4], [h0 + shy - 0.3, 4.4], [4.4, k0 + shy - 0.3]], height + 1.15, shell, Skin.washed)
  for (const w of booth) if (Math.abs(w.n[0] * prow.n[0] + w.n[1] * prow.n[1]) > 0.3 && w.length < shy * 1.2) { const near = Math.hypot(w.a[0] - on(4.4, 4.4)[0], w.a[1] - on(4.4, 4.4)[1]) < 0.1; b.panel(w, near ? 0.9 : w.length - 6.2, near ? 6.2 : w.length - 0.9, height + 0.1, height + 0.75, 0.03, louvre, Surf.metal) }
  // The low rooms behind the hall's far corner, as the picture from orbit shows them; the rest of the terrace is empty.
  const yaw = Math.atan2(-prow.u[1], prow.u[0]) + Math.PI / 4
  if (building.roofwork) drawRoofwork(m, building.roofwork, slab, yaw, shell, simple)
  if (!simple) {
    // The ladder up to the hall roof that shows over the south wing.
    const foot = on(h0 + 18.2, k0 - lip - 0.12); for (const e of [-0.22, 0.22]) m.box(foot[0] + left.u[0] * e, slab, foot[1] + left.u[1] * e, 0.05, 2.9, 0.05, steel, Surf.metal, yaw); for (let y = 0.3; y < 2.8; y += 0.32) m.box(foot[0], slab + y, foot[1], 0.44, 0.03, 0.03, steel, Surf.metal, Math.atan2(-left.u[1], left.u[0]))
  }
  return ground + 7.5
}

/** Forecourt slabs round the show corner, the walk out to the road beside it, and the clipped shrubs in the granite planters. */
export function auditoriumGarden(building: StyledBuilding, sink: { solid: Mesher; beds: Bed[] }) {
  const { left, right, prow } = auditoriumPlan(building.polygons[0][0]), b = new Builder(sink.solid, sink.solid, () => 0.5, false), y = ground + 0.05
  const slab4 = (w: Wall, s0: number, s1: number, d0: number, d1: number, h: number) => sink.solid.quad(b.at(w, s0, h, d0), b.at(w, s1, h, d0), b.at(w, s1, h, d1), b.at(w, s0, h, d1), pale, Surf.paving, [0, 1, 0], [1, 1, 1, 1], [s0, d0, s1, d1])
  const wide = 7.4
  slab4(left, 0, left.length + 1.8, 0, wide, y); slab4(right, -1.8, right.length, 0, wide, y + 0.002); slab4(prow, -3.4, prow.length + 3.4, -1.6, 4.6, y + 0.004)
  // The round bed in the middle of the forecourt: a low granite kerb, shrubs, and the paving bowed out past it.
  const [x, , z] = b.at(prow, prow.length / 2, 0, 13.2), side = Math.atan2(prow.u[1], prow.u[0])
  sink.solid.ring(x, z, ground + 0.24, 2.3, 2.62, 0, Math.PI * 2, granite, Surf.stone, 0.24); sink.solid.ring(x, z, ground + 0.16, 0, 2.3, 0, Math.PI * 2, soil, Surf.wood)
  for (let i = 0; i < 9; i++) { const a = side + i * 2.4, r = i ? 0.75 + i % 3 * 0.45 : 0; sink.beds.push({ species: i % 3 ? 'croton' : 'hedge', x: x + Math.cos(a) * r, y: ground + 0.17, z: z + Math.sin(a) * r, height: 0.7, crown: 1 }) }
  for (const w of [left, right]) {
    const flip = w === left, L = w.length, open = L * 0.74, steps = open - (open - 1.9) * 0.3
    for (let t = steps + 0.5; t < L - 0.3; t += 0.78) for (const d of [0.5, 1.15]) { const p = b.at(w, flip ? L - t : t, ground + 0.5, d); sink.beds.push({ species: t < steps + 2.2 ? 'hedge' : 'croton', x: p[0], y: p[1], z: p[2], height: 0.62, crown: 0.95 }) }
  }
}
