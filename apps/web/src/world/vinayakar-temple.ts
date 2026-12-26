import type { P2 } from './architecture.ts'
import type { Bed, Sink } from './landmarks.ts'
import { rgb, Surf } from './mesher.ts'

const stone = rgb('#b9b3a6')

/**
 * Shiva Gnana Valampuri Vinayakar Temple (near Main Gate, east-facing along +X).
 * Dimensions are visual estimates matching assets/source/sculta/landmarks/vinayakar-temple/architecture.sculta.
 * Interior deity intentionally omitted.
 */
export function vinayakarTemple([x, z]: P2, sink: Sink) {
  const { solid, beds } = sink, g = 0.17, dh = 0.38
  const sx = x - 2.2, mx = x + 3.45
  const apron = rgb('#c2b89e'), plinth = rgb('#454c54'), pillar = rgb('#545c66'), wall = rgb('#9ec7dc')
  const pink = rgb('#e3a6b8'), pastelY = rgb('#f2de94'), cream = rgb('#f2ede0'), mint = rgb('#8ac29e')
  const peach = rgb('#e8a87a'), gold = rgb('#d4a946'), brass = rgb('#b89442'), roofTop = rgb('#807a70'), pipe = rgb('#858c94')

  // Continuous 360-deg Pradakshina Pathway (circumambulation loop) + stone kerb border
  solid.box(x + 0.9, g, z, 16.6, 0.055, 10.6, stone, Surf.paving)
  solid.box(x + 0.9, g, z + 5.21, 16.6, 0.08, 0.18, plinth, Surf.concrete)
  solid.box(x + 0.9, g, z - 5.21, 16.6, 0.08, 0.18, plinth, Surf.concrete)
  solid.box(x - 7.31, g, z, 0.18, 0.08, 10.6, plinth, Surf.concrete)

  // Elevated Sacred Stone Terrace & 3 East Approach Steps (+0.38 m above pradakshina path)
  solid.box(x + 0.7, g + 0.05, z, 12.2, 0.34, 6.6, plinth, Surf.concrete)
  solid.box(x + 0.7, g + 0.37, z, 12.0, 0.08, 6.4, apron, Surf.paving)
  solid.box(x + 7.74, g + 0.05, z, 0.42, 0.14, 3.8, apron, Surf.step)
  solid.box(x + 7.34, g + 0.05, z, 0.42, 0.26, 3.8, apron, Surf.step)
  solid.box(x + 6.94, g + 0.05, z, 0.42, 0.39, 3.8, apron, Surf.step)

  // Sanctum stepped charcoal plinth (elevated by dh)
  solid.box(sx, g + 0.06 + dh, z, 4.9, 0.26, 4.9, plinth, Surf.concrete)
  solid.box(sx, g + 0.30 + dh, z, 4.55, 0.44, 4.55, plinth, Surf.concrete)
  solid.box(sx, g + 0.72 + dh, z, 4.85, 0.18, 4.85, plinth, Surf.concrete)
  solid.cylinder(sx + 2.38, g + 0.08 + dh, z + 2.05, 0.035, 0.035, 0.96, 6, pipe, Surf.metal)
  // Pastel horizontal molding bands & light-blue sanctum body
  solid.box(sx, g + 0.88 + dh, z, 4.62, 0.14, 4.62, pink, Surf.plaster)
  solid.box(sx, g + 1.00 + dh, z, 4.46, 0.16, 4.46, pastelY, Surf.plaster)
  solid.box(sx, g + 1.14 + dh, z, 4.56, 0.14, 4.56, cream, Surf.plaster)
  solid.box(sx, g + 1.26 + dh, z, 4.2, 2.05, 4.2, wall, Surf.plaster)
  // Pilasters & wall niches on north, south, and west faces
  for (const d of [-1.55, -0.58, 0.58, 1.55]) {
    for (const side of [-1, 1]) {
      solid.box(sx + d, g + 1.30 + dh, z + side * 2.06, 0.22, 1.95, 0.22, pink, Surf.plaster)
      solid.box(sx + d, g + 3.18 + dh, z + side * 2.06, 0.30, 0.12, 0.30, pastelY, Surf.plaster)
    }
    solid.box(sx - 2.06, g + 1.30 + dh, z + d, 0.22, 1.95, 0.22, pink, Surf.plaster)
    solid.box(sx - 2.06, g + 3.18 + dh, z + d, 0.30, 0.12, 0.30, pastelY, Surf.plaster)
  }
  for (const side of [-1, 1]) {
    solid.box(sx, g + 1.80 + dh, z + side * 2.08, 0.76, 0.96, 0.16, cream, Surf.plaster)
    solid.box(sx, g + 1.88 + dh, z + side * 2.13, 0.46, 0.72, 0.10, wall, Surf.plaster)
    solid.box(sx, g + 2.72 + dh, z + side * 2.09, 0.92, 0.22, 0.22, pastelY, Surf.plaster)
  }
  solid.box(sx - 2.08, g + 1.80 + dh, z, 0.16, 0.96, 0.76, cream, Surf.plaster)
  solid.box(sx - 2.13, g + 1.88 + dh, z, 0.10, 0.72, 0.46, wall, Surf.plaster)
  solid.box(sx - 2.09, g + 2.72 + dh, z, 0.22, 0.22, 0.92, pastelY, Surf.plaster)
  // East (+X) doorway frame & dark recess (no invented interior deity)
  solid.box(sx + 2.09, g + 1.08 + dh, z, 0.16, 2.02, 1.56, brass, Surf.metal)
  solid.box(sx + 2.14, g + 1.08 + dh, z, 0.12, 1.82, 1.24, rgb('#1a1c21'), Surf.metal)
  solid.box(sx + 2.38, g + 0.14 + dh, z, 0.60, 0.78, 1.65, plinth, Surf.concrete)
  // Cornice & parapet crest teeth
  solid.box(sx, g + 3.26 + dh, z, 4.56, 0.14, 4.56, pink, Surf.plaster)
  solid.box(sx, g + 3.38 + dh, z, 4.78, 0.24, 4.78, mint, Surf.plaster)
  solid.box(sx, g + 3.60 + dh, z, 4.62, 0.22, 4.62, cream, Surf.plaster)
  for (const d of [-1.5, -0.5, 0.5, 1.5]) {
    for (const side of [-1, 1]) solid.box(sx + d, g + 3.80 + dh, z + side * 2.16, 0.28, 0.30, 0.24, pink, Surf.plaster)
    solid.box(sx - 2.16, g + 3.80 + dh, z + d, 0.24, 0.30, 0.28, pink, Surf.plaster)
  }
  // Multi-tier pastel vimana tower + dome + gold kalasam finial
  solid.box(sx, g + 3.78 + dh, z, 3.25, 0.30, 3.25, pink, Surf.plaster)
  solid.box(sx, g + 4.06 + dh, z, 2.65, 0.68, 2.65, pastelY, Surf.plaster)
  solid.box(sx, g + 4.70 + dh, z, 2.90, 0.20, 2.90, mint, Surf.plaster)
  for (const [dx, dz] of [[-1.42, -1.42], [1.42, -1.42], [-1.42, 1.42], [1.42, 1.42], [0, -1.48], [0, 1.48], [-1.48, 0], [1.48, 0]]) {
    solid.box(sx + dx, g + 3.82 + dh, z + dz, 0.42, 0.52, 0.42, gold, Surf.plaster)
  }
  solid.box(sx, g + 4.86 + dh, z, 2.18, 0.52, 2.18, pink, Surf.plaster)
  solid.box(sx, g + 5.34 + dh, z, 1.88, 0.22, 1.88, wall, Surf.plaster)
  solid.cylinder(sx, g + 5.52 + dh, z, 1.12, 1.12, 0.24, 8, cream, Surf.plaster)
  solid.cylinder(sx, g + 5.72 + dh, z, 1.06, 0.96, 0.42, 10, cream, Surf.plaster)
  solid.cylinder(sx, g + 6.14 + dh, z, 0.96, 0.68, 0.38, 10, cream, Surf.plaster)
  solid.cylinder(sx, g + 6.52 + dh, z, 0.68, 0.28, 0.34, 10, cream, Surf.plaster)
  solid.box(sx, g + 5.72 + dh, z, 2.10, 0.55, 0.40, pink, Surf.plaster)
  solid.box(sx, g + 5.72 + dh, z, 0.40, 0.55, 2.10, pink, Surf.plaster)
  solid.cylinder(sx, g + 6.84 + dh, z, 0.20, 0.16, 0.16, 8, gold, Surf.metal)
  solid.cylinder(sx, g + 7.00 + dh, z, 0.16, 0.16, 0.22, 8, gold, Surf.metal)
  solid.cylinder(sx, g + 7.22 + dh, z, 0.12, 0.02, 0.34, 8, gold, Surf.metal)
  // Slim connecting neck beam (leaves full open gap around all 4 freestanding pillars)
  for (const side of [-1, 1]) solid.box(x + 0.22, g + 0.14 + dh, z + side * 2.08, 0.32, 3.05, 0.28, plinth, Surf.concrete)
  solid.box(x + 0.45, g + 3.10 + dh, z, 0.95, 0.34, 4.95, plinth, Surf.concrete, 0, { bottom: true })
  // Longer open 4-pillar mandapam on elevated terrace
  solid.box(mx, g + 0.41, z, 5.70, 0.05, 5.20, apron, Surf.paving)
  for (const [dx, dz] of [[2.35, 2.15], [2.35, -2.15], [-2.35, 2.15], [-2.35, -2.15]]) {
    const px = mx + dx, pz = z + dz
    solid.box(px, g + 0.44, pz, 0.60, 0.32, 0.60, pillar, Surf.concrete)
    solid.box(px, g + 0.36 + dh, pz, 0.46, 0.36, 0.46, pillar, Surf.concrete)
    solid.box(px, g + 0.70 + dh, pz, 0.30, 0.72, 0.30, pillar, Surf.concrete)
    solid.box(px, g + 1.40 + dh, pz, 0.40, 0.32, 0.40, pillar, Surf.concrete)
    solid.box(px, g + 1.70 + dh, pz, 0.28, 0.66, 0.28, pillar, Surf.concrete)
    solid.box(px, g + 2.34 + dh, pz, 0.40, 0.30, 0.40, pillar, Surf.concrete)
    solid.box(px, g + 2.62 + dh, pz, 0.56, 0.24, 0.56, pillar, Surf.concrete)
    solid.box(px, g + 2.84 + dh, pz, 0.68, 0.18, 0.44, pillar, Surf.concrete)
  }
  // Overhanging mandapam slab roof, bright cream soffit, peach/yellow fascia, weathered concrete top
  solid.box(mx, g + 3.02 + dh, z, 6.25, 0.30, 5.75, cream, Surf.concrete, 0, { bottom: true })
  solid.box(mx, g + 3.14 + dh, z, 6.55, 0.16, 6.05, peach, Surf.plaster, 0, { bottom: true })
  solid.box(mx, g + 3.28 + dh, z, 6.70, 0.10, 6.20, pastelY, Surf.plaster)
  solid.box(mx, g + 3.36 + dh, z, 6.10, 0.14, 5.60, plinth, Surf.concrete)
  solid.box(mx, g + 3.48 + dh, z, 5.55, 0.06, 5.05, roofTop, Surf.concrete)
  // Arched white parapet crests (east, north, south) & corner figures
  const archCrest = (cx: number, cz: number, alongX: boolean) => {
    const [sx0, sz0] = alongX ? [0.96, 0.24] : [0.24, 0.96]
    const [sx1, sz1] = alongX ? [0.74, 0.24] : [0.24, 0.74]
    const [sx2, sz2] = alongX ? [0.44, 0.24] : [0.24, 0.44]
    solid.box(cx, g + 3.48 + dh, cz, sx0, 0.36, sz0, cream, Surf.plaster)
    solid.box(cx, g + 3.82 + dh, cz, sx1, 0.18, sz1, cream, Surf.plaster)
    solid.box(cx, g + 3.98 + dh, cz, sx2, 0.14, sz2, cream, Surf.plaster)
  }
  archCrest(mx + 2.86, z, false)
  archCrest(mx, z + 2.62, true)
  archCrest(mx, z - 2.62, true)
  for (const [dx, dz] of [[2.65, 2.38], [2.65, -2.38], [-2.65, 2.38], [-2.65, -2.38]]) {
    solid.box(mx + dx, g + 3.48 + dh, z + dz, 0.38, 0.38, 0.38, cream, Surf.plaster)
  }

  // Narrow footpath (~1.4 m wide, 2-person width, estimated) from main road north kerb to east pradakshina entrance.
  const pathPts: P2[] = [[753.9, 12.1], [755.0, 2.0], [754.9, -12.0], [753.6, -12.0]]
  const pathW = 1.4
  const segDist = (px0: number, pz0: number, [ax, az]: P2, [bx, bz]: P2) => {
    const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz
    const t = l ? Math.max(0, Math.min(1, ((px0 - ax) * dx + (pz0 - az) * dz) / l)) : 0
    return Math.hypot(px0 - ax - dx * t, pz0 - az - dz * t)
  }
  const distToPath = (px0: number, pz0: number) => Math.min(...pathPts.slice(1).map((b, i) => segDist(px0, pz0, pathPts[i], b)))
  const inPrad = (px0: number, pz0: number, pad: number) =>
    px0 > x - 7.4 - pad && px0 < x + 9.2 + pad && pz0 > z - 5.3 - pad && pz0 < z + 5.3 + pad

  const bushPalette: Bed['species'][] = ['cycad', 'croton', 'bougainvillea', 'flower']
  let seed = 4219
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  for (let i = 1; i < pathPts.length; i++) {
    const [ax, az] = pathPts[i - 1], [bx, bz] = pathPts[i]
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1
    const nx = -dz / len, nz = dx / len, yaw = -Math.atan2(dz, dx)
    const count = Math.max(1, Math.round(len / 0.85))
    // Slabs meet edge to edge, and the two at a bend share a colour, so nothing flickers.
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count, px = ax + dx * t, pz = az + dz * t
      if (inPrad(px, pz, 0)) continue // the paving round the temple is there already
      solid.box(px, g - 0.03, pz, len / count, 0.055, pathW, (i % 2 ? count - 1 - k : k) % 2 ? apron : stone, Surf.paving, yaw)
    }
    // Irregular, unorganised bushes placed strictly ASIDE from the narrow walkway & pradakshina loop.
    const bushStep = Math.max(1, Math.round(len / 2.4))
    for (let k = 1; k < bushStep; k++) {
      const t = (k + (rand() - 0.5) * 0.5) / bushStep
      if (t < 0.08 || t > 0.94) continue
      const cx = ax + dx * t, cz = az + dz * t
      for (const side of [-1, 1]) {
        if (rand() < 0.34) continue
        const crown = 0.62 + rand() * 0.72
        const off = pathW / 2 + crown / 2 + 0.65 + rand() * 1.15
        const bx0 = cx + nx * side * off, bz0 = cz + nz * side * off
        if (bz0 > 10.2) continue // stay clear of main road kerb
        if (distToPath(bx0, bz0) < pathW / 2 + crown / 2 + 0.55) continue
        if (inPrad(bx0, bz0, crown / 2 + 0.55)) continue
        const roll = rand()
        const species = roll < 0.52 ? bushPalette[0] : roll < 0.72 ? bushPalette[1] : roll < 0.88 ? bushPalette[3] : bushPalette[2]
        beds.push({ species, x: bx0, y: g, z: bz0, height: 0.42 + rand() * 0.58, crown })
      }
    }
  }
  // A few irregular shrubs set cleanly outside the pradakshina perimeter (never on the loop).
  for (const [ox, oz, s, h, cr] of [
    [-8.6, -4.4, 'croton', 0.72, 0.95], [-8.5, 3.6, 'croton', 0.58, 0.85], [-2.8, -6.5, 'bougainvillea', 0.92, 1.12],
    [4.4, 6.6, 'croton', 0.64, 0.88], [8.8, 6.5, 'flower', 0.55, 0.82],
  ] as const) {
    beds.push({ species: s, x: x + ox, y: g, z: z + oz, height: h, crown: cr })
  }
}
