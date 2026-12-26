import { useEffect, useMemo, useState } from 'react'
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group, LatheGeometry, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, Object3D, RingGeometry, PlaneGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Box3, type Material,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { RideId } from './rides'
import { litByLamps } from './world/night.ts'

type P2 = [number, number]
export interface RideRig {
  root: Group
  wheels: { spin: Object3D; steer: Object3D; front: boolean }[]
  wheelRadius: number
  /** Lamp materials driven each frame: brake lights, headlights, and left and right indicators. */
  lamps: { brake: MeshStandardMaterial[]; head: MeshStandardMaterial[]; left: MeshStandardMaterial[]; right: MeshStandardMaterial[] }
  headlights: [number, number, number][]
  dispose: () => void
}

const curve = (points: P2[]) => (at: number) => {
  let i = 1
  while (i < points.length - 1 && points[i][0] < at) i++
  const [a, p] = points[i - 1], [b, q] = points[i], t = Math.min(1, Math.max(0, (at - a) / (b - a))), s = t * t * (3 - 2 * t)
  return p + (q - p) * (t * 0.45 + s * 0.55)
}
const range = (from: number, to: number, count: number) => Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count)

/** Sweeps a mirrored half-section along the car and sorts its faces by material, sharing smooth normals. */
function loft(stations: number[], section: (z: number) => P2[], pick: (z: number, k: number) => number, materials: Material[], caps = true) {
  const position: number[] = [], groups: number[][] = materials.map(() => [])
  const rows = [...new Set(stations.map((z) => Math.round(z * 1e4) / 1e4))].sort((a, b) => a - b)
  const half = section(rows[0]).length, ring = half * 2
  for (const z of rows) { const s = section(z); for (const [x, y] of s) position.push(x, y, z); for (const [x, y] of s) position.push(-x, y, z) }
  for (let r = 0; r < rows.length - 1; r++) for (let k = 0; k < half - 1; k++) {
    const group = groups[pick((rows[r] + rows[r + 1]) / 2, k)], a = r * ring + k, b = a + ring
    group.push(a, a + 1, b + 1, a, b + 1, b, a + half, b + half + 1, a + half + 1, a + half, b + half, b + half + 1)
  }
  if (caps) for (const end of [0, rows.length - 1]) {
    // Duplicate the end ring so the nose and tail keep a crisp edge.
    const base = position.length / 3, s = section(rows[end]), low = Math.min(...s.map(([, y]) => y))
    for (const side of [1, -1]) for (const [x, y] of s) position.push(side * x, y, rows[end])
    const centre = position.length / 3; position.push(0, low, rows[end])
    for (const [offset, side] of [[0, 1], [half, -1]]) for (let k = 0; k < half - 1; k++) {
      const a = base + offset + k, face = [centre, a, a + 1]
      groups[0].push(...((end === 0 ? 1 : -1) * side > 0 ? [face[0], face[2], face[1]] : face))
    }
  }
  const geometry = new BufferGeometry(), index: number[] = []
  groups.forEach((g, i) => { if (g.length) { geometry.addGroup(index.length, g.length, i); index.push(...g) } })
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3)); geometry.setIndex(index); geometry.computeVertexNormals()
  // The two halves meet at x = 0 with separate vertices; flatten their normals there so no seam shows.
  const n = geometry.getAttribute('normal'), p = geometry.getAttribute('position')
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 1e-5 && Math.abs(n.getZ(i)) < 0.98) { const l = Math.hypot(n.getY(i), n.getZ(i)) || 1; n.setXYZ(i, 0, n.getY(i) / l, n.getZ(i) / l) }
  return new Mesh(geometry, materials)
}

class Kit {
  root = new Group()
  made: { dispose: () => void }[] = []
  lamps: RideRig['lamps'] = { brake: [], head: [], left: [], right: [] }
  paint: MeshPhysicalMaterial
  glass = this.keep(new MeshStandardMaterial({ color: '#0c1318', roughness: 0.06, metalness: 0.35, envMapIntensity: 1.3 }))
  black = this.keep(new MeshStandardMaterial({ color: '#17191b', roughness: 0.72 }))
  tyre = this.keep(new MeshStandardMaterial({ color: '#1b1b1c', roughness: 0.93 }))
  alloy = this.keep(new MeshStandardMaterial({ color: '#b9bec4', roughness: 0.32, metalness: 0.85 }))
  constructor(color: string) { this.paint = this.keep(new MeshPhysicalMaterial({ color, roughness: 0.42, metalness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08 })) }
  keep<T extends { dispose: () => void }>(item: T) { this.made.push(item); if (item instanceof MeshStandardMaterial) litByLamps(item); return item }
  add(geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const mesh = new Mesh(geometry, material); mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); this.root.add(mesh); return mesh }
  box(material: Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) { return this.add(new BoxGeometry(w, h, d), material, x, y, z, rx) }
  pair(material: Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) { for (const s of [1, -1]) this.box(material, w, h, d, s * x, y, z, rx) }
  lamp(kind: keyof RideRig['lamps'], color: string, geometry: BufferGeometry, x: number, y: number, z: number, ry = 0) {
    const material = this.keep(new MeshStandardMaterial({ color, roughness: 0.25, emissive: new Color(color), emissiveIntensity: 0.12 }))
    this.lamps[kind].push(material); return this.add(geometry, material, x, y, z, 0, ry)
  }
  wheel(radius: number, width: number, at: [number, number, number], front: boolean, plain = false, round = 28): RideRig['wheels'][number] {
    const steer = new Group(), spin = new Group(), w = width / 2, inner = radius * (plain ? 0.56 : 0.66)
    steer.position.set(...at); steer.add(spin); this.root.add(steer)
    if (round < 20) {
      // Parked cars: a tyre, a rim on both faces and five spokes.
      const face = [...[1, -1].map((s) => new RingGeometry(inner * 0.86, inner * 1.04, round).rotateY(s * Math.PI / 2).translate(s * w * 1.01, 0, 0)),
        ...range(0, 4, 4).map((i) => new BoxGeometry(width * 1.03, inner * 0.98, inner * 0.26).translate(0, inner * 0.49, 0).rotateX(i * Math.PI * 0.4)), new CylinderGeometry(inner * 0.24, inner * 0.24, width * 1.06, 6).rotateZ(Math.PI / 2)]
      spin.add(new Mesh(new CylinderGeometry(radius, radius, width, round).rotateZ(Math.PI / 2), this.tyre), new Mesh(mergeGeometries(face)!, this.alloy))
      return { spin, steer, front }
    }
    const profile = [[inner, -w * 0.8], [radius * 0.93, -w], [radius, -w * 0.62], [radius, w * 0.62], [radius * 0.93, w], [inner, w * 0.8], [inner, -w * 0.8]].map(([x, y]) => new Vector2(x, y))
    const tyre = new Mesh(new LatheGeometry(profile, 28).rotateZ(Math.PI / 2), this.tyre)
    const disc = [new CylinderGeometry(inner, inner, width * 0.34, 28).rotateZ(Math.PI / 2)]
    const face: BufferGeometry[] = [new TorusGeometry(inner * 0.96, radius * 0.035, 6, 28).rotateY(Math.PI / 2).translate(w * 0.84, 0, 0), new TorusGeometry(inner * 0.96, radius * 0.035, 6, 28).rotateY(Math.PI / 2).translate(-w * 0.84, 0, 0), new CylinderGeometry(inner * 0.24, inner * 0.24, width * 0.9, 12).rotateZ(Math.PI / 2)]
    if (plain) face.push(new CylinderGeometry(inner * 0.72, inner * 0.9, width * 0.72, 20).rotateZ(Math.PI / 2))
    else for (let i = 0; i < 5; i++) face.push(new BoxGeometry(width * 0.8, inner * 0.98, inner * 0.26).translate(0, inner * 0.49, 0).rotateX(i * Math.PI * 0.4))
    spin.add(tyre, new Mesh(mergeGeometries(disc)!, this.black), new Mesh(mergeGeometries(face.map((g) => g.index ? g.toNonIndexed() : g))!, this.alloy))
    return { spin, steer, front }
  }
  sign(text: string, width: number, height: number, at: [number, number, number], ry: number, background: string, ink: string) {
    const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!
    canvas.height = 64; canvas.width = Math.round(64 * width / height)
    c.fillStyle = background; c.fillRect(0, 0, canvas.width, 64); c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'
    let px = 46; do c.font = `700 ${px--}px "Instrument Sans Variable", "Segoe UI", sans-serif`; while (px > 12 && c.measureText(text).width > canvas.width - 16)
    c.fillText(text, canvas.width / 2, 34)
    const map = this.keep(new CanvasTexture(canvas)); map.colorSpace = SRGBColorSpace; map.anisotropy = 4
    this.add(new PlaneGeometry(width, height), this.keep(new MeshStandardMaterial({ map, roughness: 0.6 })), ...at, 0, ry)
  }
  rig(wheels: RideRig['wheels'], wheelRadius: number, headlights: RideRig['headlights']): RideRig {
    this.root.traverse((o) => { if (o instanceof Mesh) { o.castShadow = true; o.receiveShadow = true } })
    return { root: this.root, wheels, wheelRadius, lamps: this.lamps, headlights, dispose: () => { this.made.forEach((m) => m.dispose()); this.root.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose() }) } }
  }
}

/** Raises the lower edge of a body side into a round opening over each wheel. */
const arch = (z: number, floor: number, centres: number[], hub: number, r: number) => centres.reduce((y, c) => Math.abs(z - c) < r ? Math.max(y, hub + Math.sqrt(r * r - (z - c) ** 2)) : y, floor)

export type CarShape = 'hatch' | 'saloon' | 'suv'
interface Body { top: P2[]; tail: number; nose: number; half: number; belt: number; wheels: [number, number]; hub: number; /** Windscreen foot and top, rear glass top and foot, end of the side glass. */ glass: [number, number, number, number, number]; pillars: number[]; brake: number }
const bodies: Record<CarShape, Body> = {
  hatch: { top: [[-1.93, 0.74], [-1.86, 0.98], [-1.66, 1.2], [-1.36, 1.43], [-0.8, 1.52], [-0.15, 1.53], [0.3, 1.43], [1, 1.02], [1.35, 0.95], [1.72, 0.83], [1.88, 0.68], [1.93, 0.6]], tail: -1.93, nose: 1.93, half: 0.85, belt: 0.97, wheels: [1.22, -1.24], hub: 0.31, glass: [0.95, 0.36, -1.44, -1.74, -1.36], pillars: [-0.22, -1.02], brake: 0.665 },
  saloon: { top: [[-2.2, 0.72], [-2.14, 0.95], [-1.95, 1.03], [-1.5, 1.05], [-0.9, 1.41], [-0.5, 1.47], [-0.05, 1.47], [0.35, 1.37], [1.02, 0.99], [1.4, 0.92], [1.85, 0.8], [2.02, 0.66], [2.07, 0.58]], tail: -2.2, nose: 2.07, half: 0.86, belt: 0.95, wheels: [1.33, -1.3], hub: 0.31, glass: [0.97, 0.38, -0.93, -1.45, -1.18], pillars: [-0.2, -0.93], brake: 0.78 },
  suv: { top: [[-2.02, 0.8], [-1.97, 1.1], [-1.84, 1.42], [-1.66, 1.62], [-1, 1.7], [-0.2, 1.7], [0.22, 1.6], [0.8, 1.2], [1.3, 1.13], [1.8, 1.02], [1.98, 0.84], [2.03, 0.7]], tail: -2.02, nose: 2.03, half: 0.9, belt: 1.13, wheels: [1.27, -1.27], hub: 0.35, glass: [0.76, 0.27, -1.68, -1.88, -1.52], pillars: [-0.28, -1.08], brake: 0.95 },
}
/** Detail 2 is the car you drive. 1 and 0 are the same car for rows of parked ones, near and far. */
export function carBody(color: string, shape: CarShape = 'hatch', detail: 0 | 1 | 2 = 2): RideRig {
  const fine = detail === 2
  const { tail, nose, half, wheels, hub, glass, pillars, brake, ...body } = bodies[shape], kit = new Kit(color)
  const top = curve(body.top)
  const width = (z: number) => half * (1 - 0.2 * Math.abs(z / nose) ** 7) * (1 - 0.035 * Math.max(0, z) ** 2)
  const belt = (z: number) => Math.min(body.belt - z * 0.035, top(z) - 0.035)
  const section = (z: number): P2[] => {
    const w = width(z), t = top(z), b = belt(z), low = arch(z, hub - 0.11, wheels, hub, hub + 0.06), up = (f: number) => low + (b - low) * f
    const cabin = Math.min(1, Math.max(0, (t - b - 0.03) / 0.45)), roof = w * (0.9 - cabin * 0.2)
    const side: P2[] = [[w * 0.965, low], [w * 1.004, up(0.24)], [w * 1.012, up(0.55)], [w * 1, up(0.8)], [w * 0.985, up(0.93)], [w * 0.955, b], [roof + 0.035, t - 0.075 * cabin - 0.012], [roof - 0.02, t - 0.028 * cabin - 0.006], [roof * 0.6, t], [0, t + 0.014 * (1 + cabin)]]
    if (fine) return side
    // Fewer points up the side, squeezed above the wheel opening instead of bulging around it.
    const flat = (f: number) => Math.max(hub - 0.11 + (b - hub + 0.11) * f, low + 0.09 * f + 0.02)
    return [side[0], [w * 1.004, flat(0.2)], [w * 1.012, flat(0.6)], side[5], side[6], side[7], side[9]]
  }
  const [foot, screen, rearTop, rearFoot, end] = glass, side = fine ? 5 : 3, crown = fine ? 7 : 5
  const pillar = (z: number) => Math.abs(z - pillars[0]) < 0.045 || Math.abs(z - pillars[1]) < 0.035
  const cuts = [...pillars.flatMap((z, i) => i ? [z - 0.035, z + 0.035] : [z - 0.045, z + 0.045]), foot - 0.29, end, screen, foot, rearTop, rearFoot]
  const stations = fine ? range(tail, nose, 62) : detail ? [...range(tail, nose, 20), tail + 0.05, tail + 0.12, nose - 0.05, nose - 0.12, ...wheels.flatMap((c) => [-1, -0.94, -0.75, -0.4, 0, 0.4, 0.75, 0.94, 1].map((k) => c + k * (hub + 0.06)))] : [tail, tail + 0.07, tail + 0.3, nose - 0.35, nose - 0.13, nose, ...wheels.flatMap((c) => [-1, -0.8, 0, 0.8, 1].map((k) => c + k * (hub + 0.06)))]
  kit.root.add(loft([...stations, ...cuts], section, (z, k) => {
    if (k === 0) return 2
    if (k === side && z < foot - 0.29 && z > end && !pillar(z)) return 1
    if (k >= crown && ((z > screen && z < foot) || (z > rearFoot && z < rearTop))) return 1
    return 0
  }, [kit.paint, kit.glass, kit.black]))
  if (!fine) {
    // Bumpers, grille, lamps, plates and mirrors, kept to a few boxes.
    kit.box(kit.black, 1.36 * half / 0.85, 0.16, nose - tail - 0.4, 0, hub - 0.1, (nose + tail) / 2)
    for (const z of wheels) kit.box(kit.black, 1.3, 0.4, 0.72, 0, hub + 0.01, z)
    kit.box(kit.black, 1, 0.17, 0.05, 0, hub + 0.1, nose); kit.box(kit.black, 0.62, 0.06, 0.05, 0, top(nose - 0.05) - 0.1, nose - 0.03); kit.box(kit.black, 1.05, 0.17, 0.05, 0, hub + 0.06, tail)
    const plate = kit.keep(new MeshStandardMaterial({ color: '#e8e8e2', roughness: 0.6 }))
    kit.box(plate, 0.46, 0.1, 0.02, 0, hub + 0.11, nose + 0.025); kit.box(plate, 0.46, 0.1, 0.02, 0, brake - 0.07, tail - 0.002)
    for (const s of [1, -1]) {
      kit.lamp('head', '#f4f8ff', new SphereGeometry(0.1, detail ? 12 : 6, detail ? 8 : 4).scale(1.6, 0.6, 0.7), s * half * 0.57, top(nose - 0.12) - 0.1, nose - 0.115, s * 0.42); kit.lamp('brake', '#a10f12', new BoxGeometry(0.24, 0.17, 0.05), s * half * 0.65, brake, tail + 0.012)
      kit.add(new SphereGeometry(0.1, detail ? 10 : 6, detail ? 6 : 4).scale(0.95, 0.68, 0.55), kit.paint, s * (half + 0.07), body.belt + 0.05, foot - 0.33)
      kit.box(kit.black, 0.2, 0.035, 0.07, s * (half - 0.03), body.belt + 0.02, foot - 0.33)
    }
    return kit.rig(wheels.flatMap((z) => [1, -1].map((s) => kit.wheel(hub, 0.19, [s * (half - 0.15), hub, z], z > 0, !detail, detail ? 18 : 10))), hub, [])
  }
  // Panel gaps follow the body surface.
  const gaps: BufferGeometry[] = []
  for (const z of [0.62, -0.22, -1.0]) { const s = section(z).slice(1, 6), position: number[] = [], index: number[] = []; s.forEach(([x, y], i) => { position.push(x + 0.004, y, z - 0.006, x + 0.004, y, z + 0.006, -x - 0.004, y, z - 0.006, -x - 0.004, y, z + 0.006); if (i) { const a = i * 4 - 4; index.push(a, a + 4, a + 1, a + 1, a + 4, a + 5, a + 2, a + 3, a + 6, a + 3, a + 7, a + 6) } }); const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(position, 3)); g.setIndex(index); g.computeVertexNormals(); gaps.push(g) }
  kit.add(mergeGeometries(gaps)!, kit.black)
  kit.box(kit.black, 1.36, 0.16, 3.5, 0, 0.21, 0)
  for (const z of wheels) kit.box(kit.black, 1.3, 0.4, 0.72, 0, 0.32, z)
  kit.box(kit.black, 0.94, 0.17, 0.05, 0, 0.4, 1.93); kit.box(kit.black, 0.62, 0.06, 0.05, 0, 0.6, 1.9); kit.box(kit.black, 1.02, 0.17, 0.05, 0, 0.36, -1.925)
  for (const s of [1, -1]) {
    kit.lamp('head', '#f4f8ff', new SphereGeometry(0.1, 16, 10).scale(1.75, 0.62, 0.62), s * 0.52, 0.655, 1.83, s * 0.4)
    kit.lamp('brake', '#a10f12', new BoxGeometry(0.24, 0.17, 0.05).translate(0, 0, 0), s * 0.555, 0.665, -1.925)
    const side = s > 0 ? 'left' : 'right'
    kit.lamp(side, '#d9780e', new BoxGeometry(0.16, 0.035, 0.05), s * 0.6, 0.5, 1.87, s * 0.4); kit.lamp(side, '#d9780e', new BoxGeometry(0.24, 0.045, 0.05), s * 0.555, 0.55, -1.925)
    kit.add(new SphereGeometry(0.1, 12, 8).scale(0.95, 0.68, 0.55), kit.paint, s * 0.94, 1.02, 0.62)
    kit.box(kit.black, 0.2, 0.035, 0.07, s * 0.84, 0.985, 0.62)
  }
  kit.lamp('brake', '#a10f12', new BoxGeometry(0.34, 0.025, 0.03), 0, 1.45, -1.375)
  kit.pair(kit.black, 0.025, 0.028, 0.15, 0.858, 0.86, -0.08); kit.pair(kit.black, 0.025, 0.028, 0.15, 0.852, 0.88, -0.88)
  kit.box(kit.black, 1.02, 0.02, 0.1, 0, 1.47, -1.42, 0.2)
  kit.sign('SSN WORLD', 0.46, 0.1, [0, 0.41, 1.962], 0, '#f4f4f0', '#141414'); kit.sign('SSN WORLD', 0.46, 0.1, [0, 0.6, -1.937], Math.PI, '#f4f4f0', '#141414')
  return kit.rig(wheels.flatMap((z) => [1, -1].map((s) => kit.wheel(0.31, 0.19, [s * 0.745, hub, z], z > 0))), 0.31, [[-0.55, 0.65, 1.9], [0.55, 0.65, 1.9]])
}

function autoRickshaw(color: string): RideRig {
  const kit = new Kit(color), canopy = kit.keep(new MeshStandardMaterial({ color: '#1d1e1f', roughness: 0.86 })), seat = kit.keep(new MeshStandardMaterial({ color: '#5b1f22', roughness: 0.7 }))
  // Lower tub: a narrow nose over the single front wheel that widens to the passenger seat.
  const width = curve([[-1.3, 0.56], [-1.15, 0.64], [-0.2, 0.65], [0.35, 0.6], [0.85, 0.42], [1.2, 0.24], [1.3, 0.14]])
  const rim = curve([[-1.3, 0.92], [-1.1, 0.98], [-0.62, 0.98], [-0.5, 0.42], [0.55, 0.4], [0.68, 0.98], [0.9, 1], [1.12, 0.88], [1.3, 0.6]])
  const section = (z: number): P2[] => { const w = width(z), t = rim(z), low = z > 0.7 ? curve([[0.7, 0.3], [0.95, 0.5], [1.3, 0.52]])(z) : arch(z, 0.27, [-0.82], 0.21, 0.27); return [[w * 0.93, low], [w, low + (t - low) * 0.3], [w * 1.015, low + (t - low) * 0.75], [w * 0.98, t - 0.02], [w * 0.92, t], [0, t]] }
  kit.root.add(loft([...range(-1.3, 1.3, 44), -0.62, -0.5, 0.55, 0.68], section, (_, k) => k === 0 ? 1 : 0, [kit.paint, kit.black]))
  // Canopy: roof, closed back and the frame around the windscreen.
  const roofTop = curve([[-1.24, 1.28], [-1.14, 1.58], [-0.9, 1.7], [0, 1.74], [0.5, 1.7], [0.72, 1.6]])
  const roofWidth = curve([[-1.24, 0.55], [-0.9, 0.62], [0.3, 0.6], [0.72, 0.46]])
  kit.root.add(loft(range(-1.24, 0.72, 20), (z) => { const w = roofWidth(z), t = roofTop(z), drop = z < -0.55 ? 0.97 : t - 0.16; return [[w * 0.98, drop], [w, Math.max(drop, t - 0.2)], [w * 0.9, t - 0.05], [w * 0.5, t], [0, t + 0.01]] }, () => 0, [canopy, canopy], false))
  kit.box(canopy, 1.1, 0.66, 0.04, 0, 1.28, -1.22); kit.add(new PlaneGeometry(0.56, 0.24), kit.glass, 0, 1.36, -1.245, 0, Math.PI)
  const inside = canopy.clone(); inside.side = 1; kit.keep(inside)
  kit.root.add(loft(range(-1.22, 0.7, 12), (z) => { const w = roofWidth(z) - 0.02, t = roofTop(z) - 0.02; return [[w, t - 0.15], [w * 0.9, t - 0.05], [0, t]] }, () => 0, [inside], false))
  const pane = kit.keep(new MeshStandardMaterial({ color: '#9fb4bf', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2 }))
  kit.add(new PlaneGeometry(0.86, 0.6), pane, 0, 1.3, 0.755, -0.13); kit.pair(canopy, 0.035, 0.66, 0.035, 0.44, 1.3, 0.755, -0.13); kit.box(canopy, 0.9, 0.035, 0.035, 0, 1.6, 0.715)
  kit.pair(canopy, 0.035, 0.68, 0.035, 0.6, 1.3, -0.52); kit.box(canopy, 1.2, 0.03, 0.03, 0, 1.12, -0.52)
  kit.box(seat, 1.16, 0.14, 0.44, 0, 0.66, -0.86); kit.box(seat, 1.16, 0.42, 0.1, 0, 0.92, -1.08, -0.12); kit.box(seat, 0.5, 0.1, 0.34, 0, 0.55, -0.02); kit.box(kit.black, 0.44, 0.16, 0.3, 0, 0.44, -0.02)
  kit.add(new CylinderGeometry(0.018, 0.018, 0.62, 8), kit.black, 0, 1, 0.52, 0, 0, Math.PI / 2); kit.add(new CylinderGeometry(0.03, 0.03, 0.55, 8), kit.black, 0, 0.75, 0.6, 0.28)
  kit.add(new SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.72, 0.8, 1.35), kit.paint, 0, 0.32, 0.98)
  kit.add(new CylinderGeometry(0.105, 0.09, 0.07, 20).rotateX(Math.PI / 2), kit.alloy, 0, 0.78, 1.24); kit.lamp('head', '#fff7e4', new CylinderGeometry(0.088, 0.088, 0.03, 20).rotateX(Math.PI / 2), 0, 0.78, 1.28)
  for (const s of [1, -1]) { const side = s > 0 ? 'left' : 'right'; kit.lamp(side, '#d9780e', new SphereGeometry(0.035, 10, 8), s * 0.25, 0.8, 1.14); kit.lamp(side, '#d9780e', new BoxGeometry(0.09, 0.05, 0.03), s * 0.46, 0.66, -1.31); kit.lamp('brake', '#a10f12', new BoxGeometry(0.1, 0.08, 0.03), s * 0.46, 0.57, -1.31); kit.box(kit.black, 0.03, 0.11, 0.08, s * 0.56, 1.28, 0.8) }
  kit.sign('AUTO', 0.36, 0.1, [0, 0.46, -1.312], Math.PI, '#f2b705', '#141414'); kit.box(kit.alloy, 1.05, 0.05, 0.05, 0, 0.32, -1.32)
  const front = kit.wheel(0.205, 0.11, [0, 0.205, 1], true, true)
  return kit.rig([front, ...[1, -1].map((s) => kit.wheel(0.205, 0.12, [s * 0.53, 0.205, -0.82], false, true))], 0.205, [[0, 0.78, 1.34]])
}

function collegeBus(color: string): RideRig {
  const kit = new Kit(color), length = 4.7, blue = kit.keep(new MeshStandardMaterial({ color: '#1c5fa0', roughness: 0.4 })), roof = kit.keep(new MeshStandardMaterial({ color: '#f1efe8', roughness: 0.5 }))
  const wheels = [2.75, -2.35], width = (z: number) => 1.22 * (1 - 0.07 * Math.abs(z / length) ** 16)
  const top = curve([[-4.7, 2.7], [-4.55, 2.96], [-4, 3.04], [4, 3.04], [4.5, 2.98], [4.7, 2.75]])
  const section = (z: number): P2[] => { const w = width(z), t = top(z), low = arch(z, 0.42, wheels, 0.48, 0.58), mid = Math.max(low + 0.02, 1.02); return [[w * 0.985, low], [w, mid], [w, mid + 0.14], [w, 1.5], [w * 0.985, 1.54], [w * 0.965, 2.38], [w * 0.97, 2.44], [w * 0.955, t - 0.2], [w * 0.8, t - 0.05], [w * 0.4, t], [0, t + 0.015]] }
  const pillars = range(-4.15, 3.35, 6)
  kit.root.add(loft([...range(-length, length, 70), ...pillars.flatMap((p) => [p - 0.045, p + 0.045]), 4.45, 3.55], section, (z, k) => k === 1 ? 2 : k === 4 && z < 4.45 && z > -4.2 && !pillars.some((p) => Math.abs(p - z) < 0.045) ? 1 : k >= 8 ? 3 : 0, [kit.paint, kit.glass, blue, roof]))
  kit.box(kit.black, 2.2, 0.24, 9.1, 0, 0.44, 0); for (const z of wheels) kit.box(kit.black, 2, 0.62, 1.1, 0, 0.55, z)
  kit.box(kit.glass, 2.12, 1.12, 0.06, 0, 1.86, 4.69); kit.box(kit.paint, 0.05, 1.12, 0.07, 0, 1.86, 4.695); kit.box(kit.glass, 1.7, 0.62, 0.06, 0, 2, -4.69)
  kit.box(kit.black, 2.3, 0.26, 0.14, 0, 0.53, 4.7); kit.box(kit.black, 2.3, 0.26, 0.14, 0, 0.53, -4.7); kit.box(kit.black, 1.1, 0.22, 0.05, 0, 0.95, 4.7)
  kit.box(kit.black, 0.02, 1.86, 0.92, -1.225, 1.36, 3.98); kit.box(kit.glass, 0.025, 1.2, 0.36, -1.23, 1.62, 3.76); kit.box(kit.glass, 0.025, 1.2, 0.36, -1.23, 1.62, 4.18)
  for (const s of [1, -1]) {
    kit.lamp('head', '#f6f8ff', new CylinderGeometry(0.125, 0.125, 0.06, 20).rotateX(Math.PI / 2), s * 0.86, 0.96, 4.72); kit.lamp('brake', '#a10f12', new BoxGeometry(0.17, 0.3, 0.05), s * 0.95, 1.22, -4.71)
    const side = s > 0 ? 'left' : 'right'; kit.lamp(side, '#d9780e', new BoxGeometry(0.12, 0.12, 0.05), s * 1.02, 1.2, 4.7); kit.lamp(side, '#d9780e', new BoxGeometry(0.17, 0.13, 0.05), s * 0.95, 0.98, -4.71)
    kit.box(kit.black, 0.05, 0.34, 0.2, s * 1.42, 2.05, 4.62); kit.box(kit.black, 0.3, 0.035, 0.035, s * 1.3, 2.25, 4.66)
    kit.sign('SSN WORLD', 2.1, 0.3, [s * 1.224, 1.32, 0.3], s * Math.PI / 2, color, '#12305c')
  }
  kit.sign('COLLEGE BUS', 1.5, 0.24, [0, 2.62, 4.73], 0, '#f1efe8', '#12305c'); kit.sign('COLLEGE BUS', 1.5, 0.24, [0, 2.55, -4.73], Math.PI, '#f1efe8', '#12305c')
  return kit.rig(wheels.flatMap((z) => [1, -1].map((s) => kit.wheel(0.48, 0.3, [s * 1.04, 0.48, z], z > 0, true))), 0.48, [[-0.86, 0.96, 4.8], [0.86, 0.96, 4.8]])
}

async function raceCar(): Promise<RideRig> {
  const { scene } = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}vehicles/race-car-01.glb`)
  const root = new Group(), lamps: RideRig['lamps'] = { brake: [], head: [], left: [], right: [] }
  root.add(scene); root.updateMatrixWorld(true)
  root.traverse((o) => { if (!(o instanceof Mesh)) return; o.castShadow = o.receiveShadow = true; for (const m of [o.material].flat()) if (m instanceof MeshStandardMaterial) { litByLamps(m); if (/taillight/i.test(m.name) && !lamps.brake.includes(m)) lamps.brake.push(m); if (/headlight/i.test(m.name) && !lamps.head.includes(m)) lamps.head.push(m) } })
  const wheels = ['FL', 'FR', 'RL', 'RR'].flatMap((corner) => {
    const tyre = root.getObjectByName(`Wheel_${corner}`); if (!tyre) return []
    const steer = new Group(), spin = new Group(); new Box3().setFromObject(tyre, true).getCenter(steer.position)
    root.add(steer); steer.add(spin); steer.updateMatrixWorld(true); spin.attach(tyre)
    return [{ spin, steer, front: corner.startsWith('F') }]
  })
  return { root, wheels, wheelRadius: 0.34, lamps, headlights: [[-0.65, 0.55, 1.6], [0.65, 0.55, 1.6]], dispose: () => root.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose() }) }
}

export const buildRide = (ride: RideId, color: string) => ride === 'auto' ? autoRickshaw('#f2b41b') : ride === 'bus' ? collegeBus('#eeb51c') : carBody(color)

/** Autos and college buses keep their own yellow; only the hatchback takes the player's colour. */
export function useRide(ride: RideId, color: string): RideRig {
  const built = useMemo(() => buildRide(ride, color), [ride, color])
  const [racer, setRacer] = useState<RideRig>()
  useEffect(() => () => built.dispose(), [built])
  useEffect(() => {
    if (ride !== 'racer') { setRacer(undefined); return }
    let live = true, made: RideRig | undefined
    raceCar().then((rig) => { made = rig; if (live) setRacer(rig); else rig.dispose() }).catch(() => { /* The hatchback stays in its place. */ })
    return () => { live = false; made?.dispose() }
  }, [ride])
  return ride === 'racer' && racer ? racer : built
}

export function driveRig(rig: RideRig, state: { spin: number; steer: number; braking: boolean; night: boolean; time: number; signal: number }) {
  for (const wheel of rig.wheels) { wheel.steer.rotation.y = wheel.front ? state.steer : 0; wheel.spin.rotation.x = (wheel.spin.rotation.x + state.spin / rig.wheelRadius) % (Math.PI * 2) }
  const blink = state.time % 0.72 < 0.38 ? 2.6 : 0.08
  for (const m of rig.lamps.brake) m.emissiveIntensity = state.braking ? 3.2 : state.night ? 0.9 : 0.12
  for (const m of rig.lamps.head) m.emissiveIntensity = state.night ? 3.5 : 0.14
  for (const m of rig.lamps.left) m.emissiveIntensity = state.signal > 0 ? blink : 0.08
  for (const m of rig.lamps.right) m.emissiveIntensity = state.signal < 0 ? blink : 0.08
}
