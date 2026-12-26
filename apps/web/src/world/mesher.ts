import { BufferAttribute, BufferGeometry, Color } from 'three'

/** Surface ids understood by the architecture shader (see materials.ts). */
export const Surf = { plaster: 0, concrete: 1, tile: 2, solar: 3, metal: 4, paving: 5, brick: 6, glow: 7, roof: 8, wood: 9, step: 10, stone: 11 } as const
export type SurfId = (typeof Surf)[keyof typeof Surf]
export type V3 = [number, number, number]

const cache = new Map<string, V3>()
const scratch = new Color()
/** Linear-light RGB for a hex colour. */
export function rgb(hex: string): V3 {
  let value = cache.get(hex)
  if (!value) {
    scratch.set(hex)
    value = [scratch.r, scratch.g, scratch.b]
    cache.set(hex, value)
  }
  return value
}

/**
 * Appends quads into one compact, indexed buffer. Colour carries baked occlusion, so a
 * whole district of buildings can share a single material and draw call.
 */
export class Mesher {
  position: number[] = []
  normal: number[] = []
  color: number[] = []
  uv: number[] = []
  surf: number[] = []
  index: number[] = []

  get empty() { return this.index.length === 0 }

  vertex(p: V3, n: V3, c: V3, shade: number, u: number, v: number, surf: number) {
    this.position.push(p[0], p[1], p[2])
    this.normal.push(n[0], n[1], n[2])
    this.color.push(c[0] * shade, c[1] * shade, c[2] * shade)
    this.uv.push(u, v)
    this.surf.push(surf)
    return this.position.length / 3 - 1
  }

  /** Four corners in order; winding is corrected to face `n` when it is given. */
  quad(a: V3, b: V3, c: V3, d: V3, color: V3, surf: SurfId = Surf.plaster, n?: V3, shade: [number, number, number, number] = [1, 1, 1, 1], uv?: [number, number, number, number]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
    // From the diagonals, so a quad folded into a triangle still knows which way it faces.
    const px = c[0] - a[0], py = c[1] - a[1], pz = c[2] - a[2], qx = d[0] - b[0], qy = d[1] - b[1], qz = d[2] - b[2]
    let nx = py * qz - pz * qy, ny = pz * qx - px * qz, nz = px * qy - py * qx
    const length = Math.hypot(nx, ny, nz) || 1
    nx /= length; ny /= length; nz /= length
    const flip = n ? nx * n[0] + ny * n[1] + nz * n[2] < 0 : false
    const normal: V3 = n ?? [nx, ny, nz]
    const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz)
    const [u0, v0, u1, v1] = uv ?? [0, 0, w, h]
    const i = this.vertex(a, normal, color, shade[0], u0, v0, surf)
    this.vertex(b, normal, color, shade[1], u1, v0, surf)
    this.vertex(c, normal, color, shade[2], u1, v1, surf)
    this.vertex(d, normal, color, shade[3], u0, v1, surf)
    if (flip) this.index.push(i, i + 2, i + 1, i, i + 3, i + 2)
    else this.index.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  tri(a: V3, b: V3, c: V3, color: V3, surf: SurfId = Surf.plaster, up = false) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    let n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const l = Math.hypot(...n) || 1
    n = [n[0] / l, n[1] / l, n[2] / l]
    const flip = up && n[1] < 0
    if (flip) n = [-n[0], -n[1], -n[2]]
    const i = this.vertex(a, n, color, 1, a[0], a[2], surf)
    this.vertex(b, n, color, 1, b[0], b[2], surf)
    this.vertex(c, n, color, 1, c[0], c[2], surf)
    this.index.push(i, flip ? i + 2 : i + 1, flip ? i + 1 : i + 2)
  }

  /** Box centred on (x, z) with its base at y. `yaw` turns the local +X axis. */
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: V3, surf: SurfId = Surf.plaster, yaw = 0, options: { bottom?: boolean; ao?: number; tiltX?: number } = {}) {
    const c = Math.cos(yaw), s = Math.sin(yaw), hx = sx / 2, hz = sz / 2, ao = options.ao ?? 0.86
    const p = (lx: number, ly: number, lz: number): V3 => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c]
    const n = (lx: number, lz: number): V3 => [lx * c + lz * s, 0, -lx * s + lz * c]
    const side: [number, number, number, number] = [ao, ao, 1, 1]
    this.quad(p(-hx, 0, hz), p(hx, 0, hz), p(hx, sy, hz), p(-hx, sy, hz), color, surf, n(0, 1), side)
    this.quad(p(hx, 0, -hz), p(-hx, 0, -hz), p(-hx, sy, -hz), p(hx, sy, -hz), color, surf, n(0, -1), side)
    this.quad(p(hx, 0, hz), p(hx, 0, -hz), p(hx, sy, -hz), p(hx, sy, hz), color, surf, n(1, 0), side)
    this.quad(p(-hx, 0, -hz), p(-hx, 0, hz), p(-hx, sy, hz), p(-hx, sy, -hz), color, surf, n(-1, 0), side)
    this.quad(p(-hx, sy, hz), p(hx, sy, hz), p(hx, sy, -hz), p(-hx, sy, -hz), color, surf, [0, 1, 0])
    if (options.bottom) this.quad(p(-hx, 0, -hz), p(hx, 0, -hz), p(hx, 0, hz), p(-hx, 0, hz), color, surf, [0, -1, 0], [0.55, 0.55, 0.55, 0.55])
  }

  cylinder(x: number, y: number, z: number, r0: number, r1: number, h: number, sides: number, color: V3, surf: SurfId = Surf.plaster, cap = true) {
    for (let i = 0; i < sides; i++) {
      const a = i / sides * Math.PI * 2, b = (i + 1) / sides * Math.PI * 2
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b)
      const base = this.position.length / 3
      const slope = (r0 - r1) / h
      this.vertex([x + ca * r0, y, z + sa * r0], [ca, slope, sa], color, 0.86, i, 0, surf)
      this.vertex([x + cb * r0, y, z + sb * r0], [cb, slope, sb], color, 0.86, i + 1, 0, surf)
      this.vertex([x + cb * r1, y + h, z + sb * r1], [cb, slope, sb], color, 1, i + 1, h, surf)
      this.vertex([x + ca * r1, y + h, z + sa * r1], [ca, slope, sa], color, 1, i, h, surf)
      this.index.push(base, base + 2, base + 1, base, base + 3, base + 2)
      if (cap && r1 > 0.001) this.tri([x, y + h, z], [x + ca * r1, y + h, z + sa * r1], [x + cb * r1, y + h, z + sb * r1], color, surf, true)
    }
  }

  /** Horizontal annulus sector with optional outer riser, for stepped plazas. */
  ring(x: number, z: number, y: number, r0: number, r1: number, a0: number, a1: number, color: V3, surf: SurfId = Surf.step, riser = 0, segments = Math.max(3, Math.ceil(Math.abs(a1 - a0) * Math.sqrt(r1) * 2.6))) {
    for (let i = 0; i < segments; i++) {
      const a = a0 + (a1 - a0) * i / segments, b = a0 + (a1 - a0) * (i + 1) / segments
      const at = (r: number, t: number, h: number): V3 => [x + Math.cos(t) * r, h, z + Math.sin(t) * r]
      this.quad(at(r0, a, y), at(r1, a, y), at(r1, b, y), at(r0, b, y), color, surf, [0, 1, 0], [0.9, 1, 1, 0.9], [r0, a * r1, r1, b * r1])
      if (riser > 0) {
        const m = (a + b) / 2
        this.quad(at(r1, a, y - riser), at(r1, b, y - riser), at(r1, b, y), at(r1, a, y), color, surf, [Math.cos(m), 0, Math.sin(m)], [0.6, 0.6, 0.85, 0.85])
      }
    }
  }

  /** Flat polygon cap from triangulated indices. */
  polygon(points: [number, number][], triangles: number[][], y: number, color: V3, surf: SurfId, shade = 1) {
    const base = this.position.length / 3
    for (const [x, z] of points) this.vertex([x, y, z], [0, 1, 0], color, shade, x, z, surf)
    for (const [a, b, c] of triangles) {
      const [ax, az] = points[a], [bx, bz] = points[b], [cx, cz] = points[c]
      const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az) > 0
      this.index.push(base + a, base + (up ? b : c), base + (up ? c : b))
    }
  }

  build() {
    const geometry = new BufferGeometry()
    const count = this.position.length / 3
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3))
    const normal = new Int8Array(count * 4), color = new Uint8Array(count * 4)
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) {
        normal[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, this.normal[i * 3 + k])) * 127)
        // Square-root packing keeps dark tones smooth in 8 bits; the shader squares it back.
        color[i * 4 + k] = Math.round(Math.sqrt(Math.max(0, Math.min(1, this.color[i * 3 + k]))) * 255)
      }
      color[i * 4 + 3] = this.surf[i]
    }
    geometry.setAttribute('normal', new BufferAttribute(normal, 4, true))
    geometry.setAttribute('tone', new BufferAttribute(color, 4, true))
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2))
    geometry.setIndex(new BufferAttribute(count > 65535 ? new Uint32Array(this.index) : new Uint16Array(this.index), 1))
    geometry.computeBoundingSphere()
    geometry.computeBoundingBox()
    this.position = []; this.normal = []; this.color = []; this.uv = []; this.surf = []; this.index = []
    return geometry
  }
}
