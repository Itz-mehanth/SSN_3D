/**
 * What keeps the campus running: the treatment works, the electric yard, two open wells and the open channels.
 * Places come from data/campus/utilities.json, which says for each where it was seen and what is guessed.
 */
import { BufferAttribute, BufferGeometry, MeshStandardMaterial } from 'three'
import { fence } from './amenities.ts'
import type { P2 } from './architecture.ts'
import type { Sink } from './landmarks.ts'
import { rgb, Surf, type Mesher, type SurfId, type V3 } from './mesher.ts'
import type { Lamp } from './night.ts'

type Box = [number, number, number, number]
export interface Channel { id: string; /** Green cover has closed over the water. */ weeds?: boolean; /** Closed with slabs people walk on. */ lid?: boolean; kind: 'lined' | 'earth'; half: number; bed: number; depth: number; line: P2[]; covers: { from: number; to: number; routes: string[] }[] }
interface Works {filters?: { plinth: Box; vessels: { label: string; at: P2; radius: number; height: number }[] }; 
  ground: P2[]; replaces: string[]
  tanks: { id: string; box: Box; height: number; across?: number[]; along?: number[]; water: 'dark' | 'brown' }[]
  clarifier: { at: P2; radius: number; height: number }
  house: { box: Box; height: number; tanks: P2[] }
}
interface Yard { ring: P2[]; /** White housings, new in the 2026 picture. */ containers?: Box[]; cabinets: Box[]; transformers: Box[]; gantry: P2[]; generators: Box[]; /** What the photograph of the sets shows. */ photo?: string }
interface Well { id: string; at: P2; radius: number; /** What the rim is made of, where a picture shows it. */ rim?: 'brick' }
/** Where a covered drain lets its water out: a small culvert mouth, facing the pond. */
export interface Outlet { at: P2; face: P2 }
export interface Utilities { channels: Channel[]; outlet?: Outlet; works: Works; yard: Yard; power: { units: string[] }; wells: Well[] }
/** A sheet of water: its outline, how high it stands, how far below the rim, and its colour. */
export interface Pool { ring: P2[]; y: number; depth: number; tint: 'dark' | 'brown'; /** Sheltered deep in its ring: hardly a ripple. */ still?: boolean }

const ground = 0.17, steel = rgb('#8f979b'), cast = rgb('#a5a198'), old = rgb('#8d8a80'), dark = rgb('#25282a'), pale = rgb('#cfccc0'), white = rgb('#e3e2dc'), pipe = rgb('#3f6f86'), rust = rgb('#6d4630'), green = rgb('#7f8d80'), porcelain = rgb('#5a2f22'), yellow = rgb('#c9a02c'), mustard = rgb('#c4983c'), tin = rgb('#9ba1a2'), silver = rgb('#c9ced0'), mesh = rgb('#1f7a55'), vessel = rgb('#2f7767'), white2 = rgb('#d9d8d0')
const noise = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v) }
const rect = ([x0, z0, x1, z1]: Box, grow = 0): P2[] => [[x0 - grow, z0 - grow], [x1 + grow, z0 - grow], [x1 + grow, z1 + grow], [x0 - grow, z1 + grow], [x0 - grow, z0 - grow]]
const round = ([x, z]: P2, r: number, n = 28): P2[] => Array.from({ length: n + 1 }, (_, i) => [x + Math.cos(i % n / n * Math.PI * 2) * r, z + Math.sin(i % n / n * Math.PI * 2) * r])

/** A square bar between two points, for frames, pipes and rails that run at any angle. */
export function bar(solid: Mesher, a: V3, b: V3, w: number, color: V3, surf: SurfId = Surf.metal, h = w) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, flat = Math.hypot(d[0], d[2])
  const side: V3 = flat > 1e-4 ? [-d[2] / flat, 0, d[0] / flat] : [1, 0, 0]
  const up: V3 = [(d[1] * side[2] - d[2] * side[1]) / l, (d[2] * side[0] - d[0] * side[2]) / l, (d[0] * side[1] - d[1] * side[0]) / l]
  const p = (o: V3, s: number, t: number): V3 => [o[0] + side[0] * s * w / 2 + up[0] * t * h / 2, o[1] + side[1] * s * w / 2 + up[1] * t * h / 2, o[2] + side[2] * s * w / 2 + up[2] * t * h / 2]
  for (const k of [1, -1]) {
    solid.quad(p(a, k, -1), p(b, k, -1), p(b, k, 1), p(a, k, 1), color, surf, [side[0] * k, side[1] * k, side[2] * k], [0.85, 0.85, 1, 1])
    const sky = up[1] * k > 0 ? 1 : 0.62
    solid.quad(p(a, -1, k), p(b, -1, k), p(b, 1, k), p(a, 1, k), color, surf, [up[0] * k, up[1] * k, up[2] * k], [sky, sky, sky, sky])
  }
}
const rail = (solid: Mesher, line: P2[], y: number, height = 1) => {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 1.6))
    for (const h of [height, height * 0.52]) bar(solid, [a[0], y + h, a[1]], [b[0], y + h, b[1]], 0.045, steel)
    for (let k = i === 1 ? 0 : 1; k <= n; k++) solid.cylinder(a[0] + (b[0] - a[0]) * k / n, y, a[1] + (b[1] - a[1]) * k / n, 0.026, 0.026, height, 6, steel, Surf.metal, false)
  }
}

/* ---------------------------------------------------------------- channels */

const steps = (line: P2[]) => { let run = 0; return line.map((p, i) => (run += i ? Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0)) }
export const channelLength = (c: Channel) => steps(c.line)[c.line.length - 1]
export function along(line: P2[], s: number) {
  const at = steps(line); let i = 1
  while (i < line.length - 1 && at[i] < s) i++
  const [a, b] = [line[i - 1], line[i]], l = at[i] - at[i - 1], t = (s - at[i - 1]) / l
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l }
}
/** Cross sections of a stretch: every bend, and every couple of metres between, each square to the mean of its two sides. */
function sections(c: Channel, from: number, to: number, each = 2.5) {
  const cuts = [...new Set([from, ...steps(c.line).filter((s) => s > from + 0.2 && s < to - 0.2), ...Array.from({ length: Math.max(0, Math.floor((to - from) / each)) }, (_, i) => from + (i + 1) * each).filter((s) => s < to - 0.4), to])].sort((a, b) => a - b)
  return cuts.map((s) => {
    const p = along(c.line, s), a = along(c.line, Math.max(0, s - 1.5)), b = along(c.line, Math.min(channelLength(c), s + 1.5)), l = Math.hypot(a.dx + b.dx, a.dz + b.dz) || 1
    return { s, x: p.x, z: p.z, dx: (a.dx + b.dx) / l, dz: (a.dz + b.dz) / l }
  })
}
export function openSpans(c: Channel): [number, number][] {
  if (c.lid) return []
  const out: [number, number][] = [], end = channelLength(c); let s = 0
  for (const { from, to } of c.covers) { if (from > s + 0.3) out.push([s, from]); s = to }
  if (end > s + 0.3) out.push([s, end])
  return out
}
export const channelRings = (c: Channel, spans: [number, number][], half: number): P2[][][] => spans.map(([from, to]) => {
  const cut = sections(c, Math.max(0, from), Math.min(channelLength(c), to)), side = (k: number): P2[] => cut.map((p) => [p.x - p.dz * half * k, p.z + p.dx * half * k]), ring = [...side(1), ...side(-1).reverse()]
  return [[...ring, ring[0]]]
})
/** The hollow itself: a flat strip whose material looks down into it. Each corner knows how far across and along it is. */
export function channelBed(c: Channel, y = 0.185) {
  const position: number[] = [], normal: number[] = [], across: number[] = [], way: number[] = [], index: number[] = []
  for (const [from, to] of openSpans(c)) {
    const cut = sections(c, from, to), base = position.length / 3
    for (const p of cut) for (const k of [-1, 0, 1]) { position.push(p.x - p.dz * c.half * k, y, p.z + p.dx * c.half * k); normal.push(0, 1, 0); across.push(c.half * k, p.s, p.s - from, to - p.s); way.push(p.dx, p.dz) }
    for (let i = 0; i + 1 < cut.length; i++) for (const k of [0, 1]) { const a = base + i * 3 + k; index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3) }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
  g.setAttribute('aAcross', new BufferAttribute(new Float32Array(across), 4)); g.setAttribute('aWay', new BufferAttribute(new Float32Array(way), 2)); g.setIndex(index)
  return g
}
/**
 * The ground is one flat sheet, so a ditch cannot be dug through it. The strip over a channel follows each line of sight
 * down to the bank, the bed or the water instead, and shades what it finds there.
 */
export function channelMaterial(c: Channel, time: { value: number }) {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, envMapIntensity: 1 }), earth = c.kind === 'earth'
  m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -24
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader = 'attribute vec4 aAcross; attribute vec2 aWay; varying vec4 vAcross; varying vec2 vWay; varying vec3 vSpot;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vAcross = aAcross; vWay = aWay; vSpot = (modelMatrix * vec4(transformed, 1.)).xyz;')
    shader.fragmentShader = `varying vec4 vAcross; varying vec2 vWay; varying vec3 vSpot; uniform float uTime;
      float chHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float chNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(chHash(i), chHash(i + vec2(1., 0.)), f.x), mix(chHash(i + vec2(0., 1.)), chHash(i + 1.), f.x), f.y); }
      float chFbm(vec2 p) { return chNoise(p) * .55 + chNoise(p * 2.7 + 9.) * .3 + chNoise(p * 7.1 + 4.) * .15; }
      const float HALF = ${c.half.toFixed(3)}, BED = ${c.bed.toFixed(3)}, DEEP = ${c.depth.toFixed(3)}, LEVEL = ${(earth ? 0.55 : 0.93).toFixed(2)};
      vec3 chNormal; float chWet;\n` + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `
        vec2 way = normalize(vWay), over = vec2(-way.y, way.x);
        vec3 ray = normalize(vSpot - cameraPosition); float down = max(-ray.y, .03);
        float a = vAcross.x, s = vAcross.y, da = dot(ray.xz, over), ds = dot(ray.xz, way);
        float slope = (HALF - BED) / DEEP;
        // To the floor, to whichever bank it is heading for, and to the end wall under a cover.
        float tFloor = DEEP / down, side = da > 0. ? 1. : -1.;
        float tBank = (HALF - side * a) / max(abs(da) + slope * down, 1e-4), tEnd = (ds > 0. ? vAcross.w : vAcross.z) / max(abs(ds), 1e-4);
        float tWater = DEEP * LEVEL / down, t = min(tFloor, min(tBank, tEnd));
        float edge = .5 + .5 * chNoise(vec2(s * .7, 3.));
        // A shallow run of water wanders along the middle of a lined bed; an earth stream is wet from bank to bank.
        float hitA = a + da * tWater, run = ${earth ? '1.' : 'smoothstep(.05, -.05, abs(hitA - (chNoise(vec2(s * .16, 1.)) - .5) * .5) - .16 - .3 * chNoise(vec2(s * .33, 7.)))'};
        chWet = tWater < t + .001 ? run : 0.;
        if (chWet > .5) t = tWater;
        float depth = t * down, qa = a + da * t, qs = s + ds * t; vec3 tone; chNormal = vec3(0., 1., 0.);
        float grain = chFbm(vec2(qs * 1.3, qa * 1.3 + depth)), fine = chFbm(vec2(qs * 7., qa * 7. + depth * 7.));
        if (chWet > .5) {
          tone = ${c.weeds ? 'mix(mix(vec3(.050, .095, .022), vec3(.125, .165, .040), fine), vec3(.028, .034, .022), smoothstep(.60, .72, grain + .10 * fine))' : earth ? 'mix(vec3(.030, .038, .024), vec3(.062, .060, .036), grain)' : 'vec3(.045, .046, .038)'};
          float r = uTime * .25; chNormal = normalize(vec3((chNoise(vec2(qs * 3. - r * 3., qa * 5.)) - .5) * .09, 1., (chNoise(vec2(qs * 4. - r * 4., qa * 4. + 7.)) - .5) * .09));
        } else if (t >= tFloor - .002) {
          tone = ${earth ? 'vec3(.12, .085, .055)' : 'mix(vec3(.20, .19, .165), vec3(.34, .325, .285), smoothstep(.3, .7, grain))'} * (.75 + .5 * fine);
          ${earth ? '' : `// Silt gathers along the foot of the walls and leaves lie in it.
          tone = mix(tone, vec3(.13, .10, .065) * (.7 + .6 * fine), smoothstep(BED - .42, BED - .05, abs(qa) + (grain - .5) * .5));
          tone = mix(tone, vec3(.17, .14, .05), step(.93, chHash(floor(vec2(qs * 9., qa * 9.)))) * .7);`}
        } else if (tEnd <= tBank) { tone = vec3(.012); }
        else {
          chNormal = normalize(vec3(over.x * -side, slope + .06, over.y * -side));
          float low = depth / DEEP;
          ${earth ? `tone = mix(vec3(.21, .135, .080), vec3(.10, .072, .045), smoothstep(.15, .75, low + (grain - .5) * .4)) * (.7 + .6 * fine);
          tone = mix(tone, vec3(.062, .088, .026) * (.6 + .9 * fine), smoothstep(.62, .18, low + (grain - .5) * .9));`
          : `// Cast walls: a joint every three metres, damp and moss low down, runs of dirt from the coping.
          tone = vec3(.30, .285, .25) * (.72 + .5 * grain) * (.85 + .3 * fine);
          tone *= 1. - .45 * smoothstep(.45, .8, chNoise(vec2(qs * 3.1, 2.))) * (1. - low);
          tone = mix(tone, vec3(.075, .082, .045), smoothstep(.45, 1., low + (grain - .5) * .5) * .8);
          tone *= 1. - .6 * smoothstep(.03, .0, abs(fract(qs / 3.) - .5) * 3.);`}
        }
        // The deeper and the closer to a wall, the less sky reaches it.
        float lit = 1. - ${earth ? '.45' : '.62'} * smoothstep(0., 1., depth / DEEP) * (.55 + .45 * smoothstep(BED * .2, BED, abs(qa)));
        lit *= mix(.25, 1., smoothstep(0., 1.6, min(vAcross.z, vAcross.w)));
        diffuseColor.rgb = tone * lit;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = chWet > .5 ? ' + (c.weeds ? '.85' : '.1') + ' : .96;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(chNormal, 0.)).xyz);')
  }
  m.customProgramCacheKey = () => `ssn-channel-${c.id}`
  return m
}
/** The pavement on a closed drain: cast slabs laid across it, a dark joint between them, a flush kerb each side and a pair of lifting holes in every one. */
function lidSlabs(c: Channel, sinkAt: (p: P2) => Sink, low: boolean) {
  const y = 0.213, kerb = 0.14, dark = rgb('#2b2925')
  if (low) { for (const { from, to } of c.covers) { const cut = sections(c, from, to, 60); for (let i = 0; i + 1 < cut.length; i++) { const [p, q] = [cut[i], cut[i + 1]], at = (o: typeof p, r: number): V3 => [o.x - o.dz * r, y, o.z + o.dx * r]; sinkAt([p.x, p.z]).solid.quad(at(p, -c.half), at(q, -c.half), at(q, c.half), at(p, c.half), cast, Surf.concrete, [0, 1, 0]) } } return }
  for (const { from, to } of c.covers) {
    const cut = sections(c, from, to, 1.2)
    for (let i = 0; i + 1 < cut.length; i++) {
      const [p, q] = [cut[i], cut[i + 1]], { solid } = sinkAt([p.x, p.z]), at = (o: typeof p, r: number, trim: number, h = y): V3 => [o.x - o.dz * r + o.dx * trim, h, o.z + o.dx * r + o.dz * trim], up: V3 = [0, 1, 0], n = noise(p.s * 1.7), shade = 0.74 + 0.24 * n, gap = 0.012, r = c.half - kerb, one = (v: number): [number, number, number, number] => [v, v, v, v]
      solid.quad(at(p, -r, 0, y - 0.003), at(q, -r, 0, y - 0.003), at(q, r, 0, y - 0.003), at(p, r, 0, y - 0.003), dark, Surf.concrete, up)
      solid.quad(at(p, -r + gap, gap), at(q, -r + gap, -gap), at(q, r - gap, -gap), at(p, r - gap, gap), n > 0.86 ? pale : cast, Surf.concrete, up, one(shade))
      for (const k of [-1, 1]) {
        const e = c.half * k; solid.quad(at(p, r * k, 0), at(q, r * k, 0), at(q, e, 0), at(p, e, 0), old, Surf.concrete, up, one(0.9))
        solid.quad(at(p, e, 0, 0.1), at(q, e, 0, 0.1), at(q, e, 0), at(p, e, 0), old, Surf.concrete, [-p.dz * k, 0, p.dx * k], [0.6, 0.6, 0.9, 0.9])
        { const mid = { ...p, x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }, h = 0.55 * k; solid.quad(at(mid, h - 0.05, -0.02, y + 0.002), at(mid, h - 0.05, 0.02, y + 0.002), at(mid, h + 0.05, 0.02, y + 0.002), at(mid, h + 0.05, -0.02, y + 0.002), dark, Surf.concrete, up) }
      }
    }
  }
}
/** The mouth of the covered drain at the pond outside the gate: two wing walls, a slab over them and the dark behind. */
export function drainMouth({ at: [x, z], face: [fx, fz] }: Outlet, { solid }: Sink) {
  const yaw = -Math.atan2(fz, fx), p = (out: number, side: number): P2 => [x + fx * out - fz * side, z + fz * out + fx * side], put = (out: number, side: number, y: number, l: number, h: number, w: number, tone: V3) => { const [a, b] = p(out, side); solid.box(a, y, b, l, h, w, tone, Surf.concrete, yaw, { bottom: true }) }
  for (const k of [-1, 1]) put(-0.1, k * 0.95, 0, 1.5, 0.78, 0.22, cast)
  put(-0.2, 0, 0.72, 1.4, 0.18, 2.3, pale); put(-0.7, 0, 0, 0.12, 0.74, 1.7, rgb('#0f100f'))
}
/** Copings, covers and, on an earth bank, stones: what stands proud of the ground beside the hollow. */
export function channelEdges(c: Channel, sinkAt: (p: P2) => Sink, low = false) {
  for (const [from, to] of openSpans(c)) {
    const cut = sections(c, from, to)
    if (c.kind === 'lined') for (let i = 0; i + 1 < cut.length; i++) for (const k of [-1, 1]) {
      const { solid } = sinkAt([cut[i].x, cut[i].z]), inner = c.half - 0.02, outer = c.half + 0.24, top = ground + 0.17, shade = 0.8 + 0.2 * noise(i * 3 + k)
      const at = (p: typeof cut[0], r: number, y: number): V3 => [p.x - p.dz * r * k, y, p.z + p.dx * r * k], [p, q] = [cut[i], cut[i + 1]], out: V3 = [-p.dz * k, 0, p.dx * k]
      solid.quad(at(p, inner, top), at(q, inner, top), at(q, outer, top), at(p, outer, top), cast, Surf.concrete, [0, 1, 0], [shade, shade, shade * 0.93, shade * 0.93])
      solid.quad(at(p, outer, ground - 0.03), at(q, outer, ground - 0.03), at(q, outer, top), at(p, outer, top), old, Surf.concrete, out, [0.55, 0.55, 0.95, 0.95])
      solid.quad(at(p, inner, ground), at(q, inner, ground), at(q, inner, top), at(p, inner, top), old, Surf.concrete, [-out[0], 0, -out[2]], [0.5, 0.5, 0.85, 0.85])
    } else if (!low) for (const p of sections(c, from, to, 1.1)) for (const k of [-1, 1]) {
      const n = noise(p.s * 7 + k), r = c.half + (n - 0.35) * 0.7, size = 0.12 + 0.3 * noise(p.s * 3 + k * 2)
      if (n > 0.3) sinkAt([p.x, p.z]).solid.cylinder(p.x - p.dz * r * k, ground - 0.05, p.z + p.dx * r * k, size, size * 0.5, size * 0.6, 6, rgb(n > 0.65 ? '#7b6a55' : '#5f564a'), Surf.concrete)
    }
  }
  // Slabs across, level with the walk they carry, with a low upstand each side so nobody steps off.
  if (c.lid) return lidSlabs(c, sinkAt, low)
  for (const { from, to } of c.covers) {
    const cut = sections(c, Math.max(0, from), Math.min(channelLength(c), to), 1.2), reach = c.half + 0.3
    for (const p of [cut[0], cut[cut.length - 1]]) {
      const { solid } = sinkAt([p.x, p.z]), yaw = -Math.atan2(p.dz, p.dx)
      solid.box(p.x, ground - 0.02, p.z, 0.24, 0.42, reach * 2 + 0.3, cast, Surf.concrete, yaw)
      for (const k of [-1, 1]) solid.box(p.x - p.dz * reach * k, ground - 0.02, p.z + p.dx * reach * k, 0.36, 0.58, 0.36, pale, Surf.concrete, yaw)
    }
    for (let i = 0; i + 1 < cut.length; i++) {
      const [p, q] = [cut[i], cut[i + 1]], { solid } = sinkAt([p.x, p.z]), at = (o: typeof p, r: number, trim: number): V3 => [o.x - o.dz * r + o.dx * trim, ground + 0.012, o.z + o.dx * r + o.dz * trim], shade = 0.82 + 0.16 * noise(p.s)
      solid.quad(at(p, -reach, 0.015), at(q, -reach, -0.015), at(q, reach, -0.015), at(p, reach, 0.015), cast, Surf.concrete, [0, 1, 0], [shade, shade, shade, shade])
    }
  }
}

/* -------------------------------------------------------------- the works */

/** Cast wall with a coping: rain has run down it and the foot is damp. */
function wall(solid: Mesher, a: P2, b: P2, height: number, thick = 0.26, top = 0.36) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, n = Math.max(1, Math.round(l / 0.55)), yaw = -Math.atan2(dz, dx)
  for (const k of [-1, 1]) for (let i = 0; i < n; i++) {
    const at = (s: number, y: number): V3 => [a[0] + dx * s - dz * thick / 2 * k, ground + y, a[1] + dz * s + dx * thick / 2 * k], s0 = l * i / n, s1 = l * (i + 1) / n, out: V3 = [-dz * k, 0, dx * k]
    // Shades belong to the joints between strips, so the stains run into one another.
    const run = (j: number) => noise(a[0] + a[1] * 3 + j * 7.7 + k) > 0.66 ? 0.6 : 0.95, foot = (j: number) => 0.42 + 0.2 * noise(j * 5 + k), mid = (j: number) => 0.8 + 0.12 * noise(j * 2.2 + k), knee = (j: number) => height * (0.2 + 0.18 * noise(j * 4.1 + k))
    solid.quad(at(s0, -0.03), at(s1, -0.03), at(s1, knee(i + 1)), at(s0, knee(i)), cast, Surf.concrete, out, [foot(i), foot(i + 1), mid(i + 1), mid(i)])
    solid.quad(at(s0, knee(i)), at(s1, knee(i + 1)), at(s1, height), at(s0, height), cast, Surf.concrete, out, [mid(i), mid(i + 1), run(i + 1), run(i)])
  }
  solid.box((a[0] + b[0]) / 2, ground + height, (a[1] + b[1]) / 2, l + top, 0.1, top, pale, Surf.concrete, yaw, { bottom: true })
}
const lip = 0.45
/** Two upright pressure filters on legs, sand and carbon, piped one after the other, from the photograph in the college's compliance report. */
function filterTanks({ plinth: [x0, z0, x1, z1], vessels }: NonNullable<Works['filters']>, solid: Mesher, signs: Sink['signs']) {
  const floor = ground + 0.38
  solid.box((x0 + x1) / 2, ground - 0.02, (z0 + z1) / 2, x1 - x0, 0.4, z1 - z0, white2, Surf.concrete)
  for (const { label, at: [x, z], radius: r, height: h } of vessels) {
    const foot = floor + 0.42, neck = foot + h, front = z + r
    for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + k * Math.PI / 2, lx = x + Math.cos(a) * r * 0.72, lz = z + Math.sin(a) * r * 0.72; solid.cylinder(lx, floor, lz, 0.06, 0.06, 0.6, 10, vessel, Surf.metal, false); solid.box(lx, floor, lz, 0.2, 0.025, 0.2, vessel, Surf.metal) }
    // A straight shell between two dished ends.
    solid.cylinder(x, foot, z, r, r, h, 32, vessel, Surf.metal, false)
    for (const [y, way] of [[foot, -1], [neck, 1]] as const) for (let i = 0; i < 4; i++) { const p = i / 4 * Math.PI / 2, q = (i + 1) / 4 * Math.PI / 2, a = Math.cos(p) * r, b = Math.max(0.02, Math.cos(q) * r), ya = Math.sin(p) * r * 0.32, yb = Math.sin(q) * r * 0.32; if (way > 0) solid.cylinder(x, y + ya, z, a, b, yb - ya, 32, vessel, Surf.metal, i === 3); else solid.cylinder(x, y - yb, z, b, a, yb - ya, 32, vessel, Surf.metal, false) }
    solid.cylinder(x, neck + r * 0.3, z, 0.2, 0.2, 0.12, 16, vessel, Surf.metal); solid.cylinder(x, neck + r * 0.3 + 0.12, z, 0.27, 0.27, 0.04, 16, vessel, Surf.metal)
    // The side opening low down, bolted shut, and two lifting ears.
    tube(solid, [x + r * 0.9, foot + 0.35, z], [x + r + 0.2, foot + 0.35, z], 0.17, vessel, Surf.metal, 16); tube(solid, [x + r + 0.2, foot + 0.35, z], [x + r + 0.25, foot + 0.35, z], 0.24, vessel, Surf.metal, 16)
    for (const k of [-1, 1]) solid.box(x + k * (r + 0.06), neck - 0.15, z, 0.14, 0.16, 0.04, vessel, Surf.metal)
    // Face pipes: down from the head, across in two rows with valves, and out below.
    const face = front + 0.16, left = x - r * 0.62, right = x + r * 0.4
    tube(solid, [left, foot - 0.2, face], [left, neck - 0.25, face], 0.055, vessel); tube(solid, [left, neck - 0.25, face], [left, neck - 0.25, z], 0.055, vessel)
    tube(solid, [right, foot - 0.2, face], [right, foot + 1.15, face], 0.055, vessel); tube(solid, [x, foot - 0.2, z], [x, foot - 0.2, face], 0.055, vessel)
    for (const y of [foot - 0.2, foot + 0.55, foot + 1.15]) tube(solid, [left, y, face], [right, y, face], 0.055, vessel)
    for (const y of [foot + 0.55, foot + 1.15]) { solid.box(x, y - 0.09, face, 0.14, 0.18, 0.18, vessel, Surf.metal); solid.box(x, y, face + 0.13, 0.05, 0.04, 0.22, dark, Surf.metal) }
    solid.box(x, foot + 1.32, front + 0.005, 0.44, 0.3, 0.03, white, Surf.metal); signs.push({ text: label, position: [x, foot + 1.47, front + 0.025], yaw: 0, width: 0.4, height: 0.2, color: '#1c1c1c' })
  }
  // Pale plastic pipe from the first to the second, and away over the edge.
  const [a, b] = vessels, y = floor + 0.97, pa = a.at[1] + a.radius + 0.16, pb = b.at[1] + b.radius + 0.16, low = floor + 0.1, front = z1 - 0.25
  tube(solid, [a.at[0] + a.radius * 0.4, y, pa], [b.at[0] - b.radius * 0.62, y, pb], 0.05, pale); tube(solid, [b.at[0] + b.radius * 0.4, y, pb], [x1 - 0.2, y, pb], 0.07, pale); tube(solid, [x1 - 0.2, y + 0.05, pb], [x1 - 0.2, low, pb], 0.07, pale)
  tube(solid, [x0 + 0.3, low, front], [x1 + 0.2, low, front], 0.075, pale); tube(solid, [x1 + 0.2, low + 0.06, front], [x1 + 0.2, ground, front], 0.075, pale)
}

export function waterWorks(works: Works, { solid, signs }: Sink, low = false): Pool[] {
  const pools: Pool[] = []
  for (const { box: [x0, z0, x1, z1], height, across = [], along: rows = [], water } of works.tanks) {
    for (const [a, b] of [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]] as [P2, P2][]) wall(solid, a, b, height)
    for (const x of across) wall(solid, [x, z0], [x, z1], height); for (const z of rows) wall(solid, [x0, z], [x1, z], height)
    const xs = [x0, ...across, x1], zs = [z0, ...rows, z1]
    for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) pools.push({ ring: rect([xs[i - 1] + 0.1, zs[j - 1] + 0.1, xs[i] - 0.1, zs[j] - 0.1]), y: ground + height - lip - (i + j) % 2 * 0.06, depth: lip, tint: water })
    if (!low) rail(solid, rect([x0, z0, x1, z1]), ground + height + 0.1)
    // A ladder up the south wall.
    const lx = x0 + Math.min(1.2, (x1 - x0) / 3), lz = z1 + 0.24
    for (const k of [-0.2, 0.2]) solid.box(lx + k, ground, lz, 0.045, height + 1, 0.045, yellow, Surf.metal)
    for (let y = 0.3; y < height; y += 0.3) solid.box(lx, ground + y, lz, 0.4, 0.03, 0.03, yellow, Surf.metal)
  }
  // The round tank: a channel round its rim, and a bridge with the drive of the scraper at the middle.
  const { at: [cx, cz], radius: r, height: h } = works.clarifier, sides = 36
  for (let i = 0; i < sides; i++) {
    const a = i / sides * Math.PI * 2, b = (i + 1) / sides * Math.PI * 2, at = (q: number, t: number, y: number): V3 => [cx + Math.cos(t) * q, ground + y, cz + Math.sin(t) * q], m = (a + b) / 2, out: V3 = [Math.cos(m), 0, Math.sin(m)]
    solid.quad(at(r, a, h - 0.6), at(r, b, h - 0.6), at(r, b, h), at(r, a, h), old, Surf.concrete, [-out[0], 0, -out[2]], [0.4, 0.4, 0.8, 0.8])
    solid.quad(at(r - 0.04, a, h), at(r + 0.3, a, h), at(r + 0.3, b, h), at(r - 0.04, b, h), pale, Surf.concrete, [0, 1, 0])
    solid.quad(at(r - 0.3, a, h - 0.3), at(r - 0.24, a, h - 0.3), at(r - 0.24, b, h - 0.3), at(r - 0.3, b, h - 0.3), pale, Surf.concrete, [0, 1, 0])
  }
  solid.cylinder(cx, ground - 0.03, cz, r + 0.24, r + 0.24, h + 0.03, 48, cast, Surf.concrete, false)
  pools.push({ ring: round([cx, cz], r - 0.02), y: ground + h - lip, depth: lip, tint: 'dark' })
  for (const k of [-0.32, 0.32]) { bar(solid, [cx - r - 0.3, ground + h + 0.14, cz + k], [cx + r + 0.3, ground + h + 0.14, cz + k], 0.09, steel, Surf.metal, 0.16); rail(solid, [[cx - r - 0.3, cz + k], [cx + r + 0.3, cz + k]], ground + h + 0.2, 0.95) }
  solid.box(cx, ground + h + 0.2, cz, r * 2 + 0.6, 0.03, 0.62, old, Surf.metal, 0, { bottom: true }); solid.cylinder(cx, ground + h - 0.6, cz, 0.09, 0.09, 1.2, 10, steel, Surf.metal, false)
  solid.box(cx, ground + h + 0.23, cz, 0.42, 0.34, 0.42, pipe, Surf.metal); solid.cylinder(cx, ground + h + 0.57, cz, 0.15, 0.15, 0.36, 12, pipe, Surf.metal)
  // The pump house, with its two tanks on the roof.
  const [hx0, hz0, hx1, hz1] = works.house.box, high = works.house.height, mx = (hx0 + hx1) / 2, mz = (hz0 + hz1) / 2, wide = hx1 - hx0, deep = hz1 - hz0
  for (const [a, b] of [[[hx0, hz0], [hx1, hz0]], [[hx1, hz0], [hx1, hz1]], [[hx1, hz1], [hx0, hz1]], [[hx0, hz1], [hx0, hz0]]] as [P2, P2][]) wall(solid, a, b, high, 0.24, 0.24)
  solid.box(mx, ground + high, mz, wide + 0.7, 0.14, deep + 0.7, white, Surf.roof, 0, { bottom: true })
  for (const k of [-1, 1]) solid.box(mx, ground + high + 0.14, mz + k * (deep / 2 + 0.25), wide + 0.7, 0.32, 0.14, pale, Surf.concrete)
  for (const k of [-1, 1]) solid.box(mx + k * (wide / 2 + 0.25), ground + high + 0.14, mz, 0.14, 0.32, deep + 0.7, pale, Surf.concrete)
  for (const [x, z] of works.house.tanks) { solid.cylinder(x, ground + high + 0.14, z, 0.85, 0.85, 0.12, 20, old, Surf.concrete); solid.cylinder(x, ground + high + 0.26, z, 0.76, 0.74, 1.15, 24, dark, Surf.metal, false); solid.cylinder(x, ground + high + 1.41, z, 0.74, 0.26, 0.24, 24, dark, Surf.metal); solid.cylinder(x, ground + high + 1.65, z, 0.25, 0.24, 0.07, 16, dark, Surf.metal); for (const y of [0.35, 0.7, 1.05]) solid.cylinder(x, ground + high + 0.26 + y, z, 0.785, 0.785, 0.04, 24, dark, Surf.metal) }
  const face = hz0 - 0.14
  solid.box(mx - 1.6, ground, face, 1.24, 2.24, 0.05, pale, Surf.concrete); solid.box(mx - 1.6, ground, face - 0.03, 1.04, 2.12, 0.05, pipe, Surf.metal)
  for (const x of [mx + 0.7, mx + 2.3]) { solid.box(x, ground + 1.15, face, 1.1, 1, 0.05, pale, Surf.concrete); solid.box(x, ground + 1.22, face - 0.025, 0.96, 0.86, 0.03, dark, Surf.metal); for (let k = 0; k < 6; k++) solid.box(x, ground + 1.27 + k * 0.14, face - 0.06, 0.96, 0.05, 0.05, steel, Surf.metal) }
  // Pipes on saddles from tank to tank, with a valve wheel at each branch.
  const run: [P2, P2, number][] = [[[505.1, 146.6], [519.6, 146.6], 0.75], [[507.2, 146.6], [507.2, 165.4], 0.6], [[514.7, 146.6], [514.7, 154.6], 0.75], [[514.7, 150.4], [522, 150.4], 0.75], [[506.2, 150.3], [508.1, 150.3], 0.6]]
  for (const [a, b, y] of run) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l
    tube(solid, [a[0], ground + y, a[1]], [b[0], ground + y, b[1]], 0.13, pipe)
    for (let s = 0.8; s < l; s += 2.6) { solid.box(a[0] + dx * s, ground, a[1] + dz * s, 0.3, y - 0.1, 0.3, cast, Surf.concrete); tube(solid, [a[0] + dx * (s + 0.5), ground + y, a[1] + dz * (s + 0.5)], [a[0] + dx * (s + 0.57), ground + y, a[1] + dz * (s + 0.57)], 0.2, rust) }
    const v: P2 = [a[0] + dx * l * 0.62, a[1] + dz * l * 0.62]; solid.cylinder(v[0], ground + y, v[1], 0.05, 0.05, 0.5, 8, steel, Surf.metal, false); solid.cylinder(v[0], ground + y + 0.48, v[1], 0.19, 0.19, 0.03, 16, rgb('#a3281f'), Surf.metal)
  }
  if (works.filters) filterTanks(works.filters, solid, signs)
  for (const [x, z] of worksLamps) lampPost(solid, x, z, 5)
  return pools
}
const worksLamps: P2[] = [[507.3, 153.6], [521.2, 153.7]]
function lampPost(solid: Mesher, x: number, z: number, height: number) {
  solid.cylinder(x, ground, z, 0.16, 0.16, 0.12, 10, cast); solid.cylinder(x, ground, z, 0.06, 0.045, height, 10, steel, Surf.metal, false)
  solid.box(x, ground + height, z, 0.5, 0.09, 0.24, dark, Surf.metal); solid.box(x, ground + height - 0.02, z, 0.42, 0.02, 0.18, rgb('#fff0cf'), Surf.glow, 0, { bottom: true })
}
function tube(solid: Mesher, a: V3, b: V3, r: number, color: V3, surf: SurfId = Surf.metal, sides = 10) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), flat = Math.hypot(d[0], d[2]) || 1, upright = Math.hypot(d[0], d[2]) < 1e-4, s: V3 = upright ? [1, 0, 0] : [-d[2] / flat, 0, d[0] / flat], u: V3 = upright ? [0, 0, 1] : [(d[1] * s[2]) / l * -1, flat / l, (d[1] * s[0]) / l]
  for (let i = 0; i < sides; i++) {
    const dir = (t: number): V3 => [s[0] * Math.cos(t) + u[0] * Math.sin(t), u[1] * Math.sin(t) + s[1] * Math.cos(t), s[2] * Math.cos(t) + u[2] * Math.sin(t)], p = dir(i / sides * Math.PI * 2), q = dir((i + 1) / sides * Math.PI * 2), m = dir((i + 0.5) / sides * Math.PI * 2), on = (o: V3, n: V3): V3 => [o[0] + n[0] * r, o[1] + n[1] * r, o[2] + n[2] * r], shade = 0.75 + 0.25 * m[1]
    solid.quad(on(a, p), on(b, p), on(b, q), on(a, q), color, surf, m, [shade, shade, shade, shade])
    for (const [o, k] of [[a, -1], [b, 1]] as const) solid.quad(o, on(o, p), on(o, q), o, color, surf, [d[0] / l * k, d[1] / l * k, d[2] / l * k])
  }
}

/* ------------------------------------------------------- the power plant */

/** One plant unit: a white steel hall with louvred sides, a roller door, ridge vents and an exhaust. Read as a plant from students' words; fittings are estimates. */
export function powerHouse(ring: P2[], { solid, signs }: Sink) {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2, w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs), high = 4.1
  // The yard lies between the two rows, so each unit opens towards it.
  const way = z < 62 ? 1 : -1, face = z + way * d / 2, sheet = rgb('#e9ebea'), louvre = rgb('#8d979b'), shade = rgb('#5e676b'), dark = rgb('#2a2d2f')
  solid.box(x, 0.05, z, w + 0.9, 0.3, d + 0.9, cast, Surf.concrete); solid.box(x, 0.35, z, w - 0.1, 0.75, d - 0.1, pale, Surf.concrete); solid.box(x, 1.1, z, w - 0.16, high - 0.95, d - 0.16, sheet, Surf.metal)
  const eave = high + 0.15, ridge = eave + 0.75, hw = w / 2 + 0.3, hd = d / 2 + 0.35
  for (const k of [-1, 1]) {
    solid.quad([x - hw, eave, z + k * hd], [x + hw, eave, z + k * hd], [x + hw, ridge, z], [x - hw, ridge, z], rgb('#f3f4f2'), Surf.roof, [0, 0.98, 0.2 * k]); solid.quad([x - hw, eave - 0.02, z + k * hd], [x + hw, eave - 0.02, z + k * hd], [x + hw, ridge - 0.02, z], [x - hw, ridge - 0.02, z], shade, Surf.metal, [0, -0.98, -0.2 * k])
    solid.box(x, eave - 0.14, z + k * hd, hw * 2, 0.16, 0.1, louvre, Surf.metal); const gx = x + k * (w / 2 - 0.08), low: V3 = [gx, eave - 0.1, z - d / 2], far: V3 = [gx, eave - 0.1, z + d / 2], peak: V3 = [gx, ridge - 0.05, z]; solid.quad(low, far, peak, peak, sheet, Surf.metal, [k, 0, 0])
    // Air for the engines: a tall louvred opening in each end.
    solid.box(x + k * (w / 2 - 0.05), 1.25, z, 0.1, 2.2, d * 0.62, dark, Surf.metal); for (let i = 0; i < 12; i++) solid.box(x + k * (w / 2 + 0.02), 1.3 + i * 0.18, z, 0.1, 0.05, d * 0.6, louvre, Surf.metal, 0, { bottom: true })
  }
  const door = x - w * 0.2; solid.box(door, 0.35, face - way * 0.02, 3, 2.9, 0.08, louvre, Surf.metal); for (let i = 0; i < 14; i++) solid.box(door, 0.42 + i * 0.2, face + way * 0.03, 2.9, 0.03, 0.03, shade, Surf.metal)
  const small = x + w * 0.22; solid.box(small, 0.35, face - way * 0.02, 1, 2.1, 0.08, shade, Surf.metal); solid.box(small, 2.75, face - way * 0.02, 2.2, 0.75, 0.1, dark, Surf.metal); for (let i = 0; i < 4; i++) solid.box(small, 2.8 + i * 0.18, face + way * 0.04, 2.1, 0.05, 0.08, louvre, Surf.metal)
  solid.box(small + 1.1, 1.7, face + way * 0.02, 0.62, 0.46, 0.03, rgb('#e8b91e'), Surf.metal); signs.push({ text: 'DANGER', position: [small + 1.1, 1.93, face + way * 0.045], yaw: way > 0 ? 0 : Math.PI, width: 0.5, height: 0.13, color: '#1c1c1c' })
  for (const t of [-0.28, 0.05, 0.34]) { solid.cylinder(x + w * t, ridge - 0.1, z, 0.3, 0.3, 0.45, 12, louvre, Surf.metal); solid.cylinder(x + w * t, ridge + 0.35, z, 0.42, 0.12, 0.2, 12, shade, Surf.metal) }
  // Exhaust up the back wall.
  const back = z - way * (d / 2 + 0.2), ex = x + w * 0.3; solid.cylinder(ex, 2.6, back, 0.16, 0.16, 4.1, 12, shade, Surf.metal); for (const y of [3, 4.1]) solid.box(ex, y, back + way * 0.1, 0.42, 0.06, 0.3, louvre, Surf.metal); solid.box(ex, 2.3, back, 0.6, 0.42, 0.42, shade, Surf.metal)
}

/* ------------------------------------------------------- the electric yard */

const yardLamps: P2[] = [[434.6, 142.2], [452.9, 132.2]]
/** Brown discs on a stem. */
const insulator = (solid: Mesher, x: number, y: number, z: number, h: number) => { solid.cylinder(x, y, z, 0.035, 0.035, h, 8, porcelain, Surf.tile, false); for (let k = 0; k < 4; k++) solid.cylinder(x, y + h * (k + 0.4) / 4.4, z, 0.1, 0.05, 0.05, 12, porcelain, Surf.tile) }
export function electricYard(yard: Yard, { solid, signs }: Sink) {
  const ring = [...yard.ring, yard.ring[0]] as P2[]
  fence(ring, solid, 2.3, [], mesh)
  // A gate of two leaves in the west side, closed.
  const [gx, gz] = [yard.ring[0][0], (yard.ring[0][1] + yard.ring[3][1]) / 2]
  for (const k of [-2, 0, 2]) solid.cylinder(gx, ground, gz + k, 0.07, 0.07, 2.5, 10, steel, Surf.metal); for (const k of [-1, 1]) for (const y of [0.15, 1.1, 2.2]) solid.box(gx - 0.03, ground + y, gz + k, 0.05, 0.06, 1.9, steel, Surf.metal)
  signs.push({ text: 'DANGER', position: [gx - 0.09, ground + 1.62, gz + 1], yaw: -Math.PI / 2, width: 0.95, height: 0.34, color: '#c0251b' })
  // Kerb round the gravel, and a trench cover running past the units.
  for (let i = 1; i < ring.length; i++) { const [a, b] = [ring[i - 1], ring[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); solid.box((a[0] + b[0]) / 2, 0.1, (a[1] + b[1]) / 2, l + 0.2, 0.2, 0.2, cast, Surf.concrete, -Math.atan2(b[1] - a[1], b[0] - a[0])) }
  for (let x = 434.4; x < 456.6; x += 0.62) solid.box(x, ground, 141.6, 0.59, 0.05, 0.8, noise(x) > 0.5 ? cast : old, Surf.concrete)
  // Two white sets: a housing at each end and dark louvres between, on one plinth.
  for (const [x0, z0, x1, z1] of yard.containers ?? []) {
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, y = ground + 0.3, h = 2.6
    solid.box(x, ground, z, w, 0.3, d, cast); solid.box(x, y, z, w - 0.1, h - 0.5, d - 0.3, dark, Surf.metal)
    for (const k of [-1, 1]) { solid.box(x + k * (w / 2 - 1.3), y, z, 2.6, h, d - 0.04, white, Surf.metal); for (const e of [-1, 1]) for (let i = 0; i < 2; i++) { const px = x + k * (w / 2 - 1.3) + (i - 0.5) * 1.2; solid.box(px, y + 0.15, z + e * (d / 2 - 0.02), 1.1, h - 0.35, 0.03, pale, Surf.metal); solid.box(px + 0.4, y + 1.1, z + e * (d / 2 + 0.005), 0.05, 0.25, 0.04, dark, Surf.metal) } }
    for (let i = 0; i < 9; i++) for (const e of [-1, 1]) solid.box(x, y + 0.2 + i * 0.2, z + e * (d / 2 - 0.13), w - 5.3, 0.06, 0.06, steel, Surf.metal)
    solid.cylinder(x, y + h - 0.5, z, 0.12, 0.12, 1.1, 12, rust, Surf.metal, false)
  }
  for (const b of yard.cabinets) {
    const [x0, z0, x1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, h = 2.15
    solid.box(x, ground, z, w + 0.3, 0.22, d + 0.3, cast); solid.box(x, ground + 0.22, z, w, h, d, white, Surf.concrete); solid.box(x, ground + 0.22 + h, z, w + 0.14, 0.07, d + 0.14, pale, Surf.plaster, 0, { bottom: true })
    const doors = Math.max(1, Math.round(w / 0.8))
    for (let k = 0; k < doors; k++) for (const e of [-1, 1]) { const px = x0 + w * (k + 0.5) / doors; solid.box(px, ground + 0.34, z + e * (d / 2 + 0.012), w / doors - 0.06, h - 0.24, 0.024, pale, Surf.concrete); solid.box(px + w / doors * 0.34, ground + 1.2, z + e * (d / 2 + 0.04), 0.03, 0.2, 0.05, dark, Surf.metal); for (let j = 0; j < 4; j++) solid.box(px, ground + 0.5 + j * 0.07, z + e * (d / 2 + 0.03), w / doors * 0.6, 0.025, 0.02, old, Surf.metal) }
  }
  for (const [x0, z0, x1, z1] of yard.transformers) {
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, y = ground + 0.45
    // Bund, plinth, tank, cooling fins, oil drum and bushings.
    solid.box(x, ground, z, w + 1, 0.2, d + 0.9, cast); solid.box(x, ground + 0.2, z, w * 0.72, 0.25, d * 0.62, old)
    solid.box(x, y, z, w * 0.6, 1.55, d * 0.4, green, Surf.metal); solid.box(x, y + 1.55, z, w * 0.66, 0.08, d * 0.48, green, Surf.metal, 0, { bottom: true })
    for (const k of [-1, 1]) for (let i = 0; i < 13; i++) solid.box(x - w * 0.27 + w * 0.54 * i / 12, y + 0.2, z + k * d * 0.32, 0.03, 1.2, d * 0.22, green, Surf.metal)
    for (const k of [-1, 1]) for (const t of [0.24, 1.32]) tube(solid, [x - w * 0.28, y + t, z + k * d * 0.32], [x + w * 0.28, y + t, z + k * d * 0.32], 0.045, green)
    tube(solid, [x - w * 0.3, y + 2.15, z - d * 0.24], [x + w * 0.18, y + 2.15, z - d * 0.24], 0.2, green, Surf.metal, 16); for (const k of [-0.24, 0.12]) solid.box(x + w * k, y + 1.6, z - d * 0.24, 0.07, 0.4, 0.1, green, Surf.metal)
    for (let i = 0; i < 3; i++) { const bx = x - 0.5 + i * 0.5; insulator(solid, bx, y + 1.62, z + d * 0.1, 0.55); if (yard.gantry.length) bar(solid, [bx, y + 2.17, z + d * 0.1], [yard.gantry[0][0] + 0.7 + i * 0.9, ground + 3.5, yard.gantry[0][1]], 0.022, dark) }
  }
  const [a, b] = yard.gantry, top = ground + 4.1
  for (const [x, z] of [a, b]) { for (const [i, k] of [[-0.16, -0.16], [0.16, -0.16], [0.16, 0.16], [-0.16, 0.16]]) solid.box(x + i, ground, z + k, 0.05, 4.2, 0.05, steel, Surf.metal); for (let y = 0; y < 4; y += 0.5) for (const k of [-0.16, 0.16]) { bar(solid, [x - 0.16, ground + y, z + k], [x + 0.16, ground + y + 0.5, z + k], 0.03, steel); bar(solid, [x + k, ground + y, z + 0.16], [x + k, ground + y + 0.5, z - 0.16], 0.03, steel) } solid.box(x, ground - 0.02, z, 0.7, 0.25, 0.7, cast) }
  for (const y of [top - 0.1, top - 0.45]) bar(solid, [a[0] - 0.4, y, a[1]], [b[0] + 0.4, y, b[1]], 0.08, steel)
  for (let i = 0; i < 3; i++) { const x = a[0] + 0.7 + i * 0.9; insulator(solid, x, top - 1, a[1], 0.5); bar(solid, [x - 0.25, top - 1.02, a[1]], [x + 0.25, top - 1.02, a[1]], 0.05, steel) }
  for (const [x0, z0, x1, z1] of yard.generators) {
    // Two mustard housings side by side, louvred at the ends, under a tin roof on trusses. A silver pipe leaves each and joins one fat duct below the sheets.
    const d = (z1 - z0) / 2 - 0.25, duct = 3.45
    for (const z of [z0 + d / 2, z1 - d / 2]) {
      const x = (x0 + x1) / 2, w = x1 - x0, h = 1.95, y = ground + 0.35
      solid.box(x, ground, z, w + 0.2, 0.3, d + 0.2, cast); solid.box(x, ground + 0.3, z, w, 0.06, d, dark, Surf.metal); solid.box(x, y, z, w, h, d, mustard, Surf.metal); solid.box(x, y + h, z, w + 0.06, 0.05, d + 0.06, mustard, Surf.metal, 0, { bottom: true })
      for (const k of [-1, 1]) { for (let i = 0; i < 4; i++) { const px = x0 + w * (i + 0.5) / 4; solid.box(px, y + 0.12, z + k * (d / 2 + 0.01), w / 4 - 0.1, h - 0.26, 0.03, mustard, Surf.metal); solid.box(px + w / 10, y + 0.95, z + k * (d / 2 + 0.035), 0.12, 0.05, 0.03, dark, Surf.metal) } solid.box(x + k * (w / 2 + 0.005), y + 0.22, z, 0.02, 1.5, d * 0.78, dark, Surf.metal); for (let j = 0; j < 9; j++) solid.box(x + k * (w / 2 + 0.035), y + 0.26 + j * 0.16, z, 0.07, 0.085, d * 0.78, mustard, Surf.metal, 0, { bottom: true }) }
      tube(solid, [x1 - 1.4, y + h, z], [x1 - 1.4, duct, z], 0.14, silver, Surf.metal, 16)
    }
    const mid = (z0 + z1) / 2, up = x1 - 1.4, end = z1 + 0.55
    tube(solid, [up, duct, z0 + 0.3], [up, duct, end], 0.23, silver, Surf.metal, 18); tube(solid, [up, duct - 0.22, end], [up, 5.7, end], 0.2, silver, Surf.metal, 18)
    for (let z = z0 + 0.7; z < end; z += 0.8) tube(solid, [up, duct, z], [up, duct, z + 0.05], 0.25, steel, Surf.metal, 18)
    // The roof falls a little to both sides of its ridge; posts at the corners, a truss at each end and one in the middle.
    const rx0 = x0 - 0.45, rx1 = x1 + 0.65, rz0 = z0 - 0.75, rz1 = z1 + 0.95, eave = 4.05, ridge = 4.85
    for (const [a, na] of [[rz0, -1], [rz1, 1]] as const) for (const [lift, ny] of [[0, -1], [0.05, 1]] as const) {
      const count = Math.round((rx1 - rx0) / 0.22)
      for (let i = 0; i < count; i++) { const p = rx0 + (rx1 - rx0) * i / count, q = rx0 + (rx1 - rx0) * (i + 1) / count, k = i % 2 ? 0.82 : 1; solid.quad([p, eave + lift, a], [q, eave + lift, a], [q, ridge + lift, mid], [p, ridge + lift, mid], tin, Surf.metal, [0, ny * 0.95, na * ny * 0.3], ny > 0 ? [k, k, k, k] : [k * 0.6, k * 0.6, k * 0.6, k * 0.6]) }
    }
    for (const x of [rx0 + 0.15, (rx0 + rx1) / 2, rx1 - 0.15]) {
      if (x !== (rx0 + rx1) / 2) for (const z of [rz0 + 0.15, rz1 - 0.15]) solid.cylinder(x, ground, z, 0.075, 0.075, eave - ground, 10, dark, Surf.metal, false)
      bar(solid, [x, eave - 0.05, rz0], [x, eave - 0.05, rz1], 0.07, dark); for (const z of [rz0, rz1]) bar(solid, [x, eave - 0.04, z], [x, ridge - 0.06, mid], 0.07, dark)
      for (const t of [0.33, 0.67]) for (const z of [rz0, rz1]) bar(solid, [x, eave - 0.05, z + (mid - z) * t], [x, eave + (ridge - eave) * Math.min(1, t + 0.2) - 0.06, z + (mid - z) * Math.min(1, t + 0.2)], 0.045, dark)
    }
    for (const z of [rz0, rz1]) bar(solid, [rx0, eave - 0.05, z], [rx1, eave - 0.05, z], 0.08, dark)
  }
  for (const [x, z] of yardLamps) lampPost(solid, x, z, 5)
}

export function wells(list: Well[], sinkAt: (p: P2) => Sink): Pool[] {
  return list.map(({ at: [x, z], radius: r, rim }) => {
    const { solid } = sinkAt([x, z]), sides = 72, h = 0.75, red = rgb('#8a5747'), wall = rim ? red : old, top = rim ? rgb('#9a6a58') : pale, made = rim ? Surf.brick : Surf.concrete
    if (!rim) solid.cylinder(x, ground - 0.03, z, r + 0.35, r + 0.35, h + 0.03, sides, cast, Surf.concrete, false)
    for (let i = 0; i < sides; i++) {
      const a = i / sides * Math.PI * 2, b = (i + 1) / sides * Math.PI * 2, p = (q: number, t: number, y: number): V3 => [x + Math.cos(t) * q, ground + y, z + Math.sin(t) * q], m = (a + b) / 2, out: V3 = [Math.cos(m), 0, Math.sin(m)], s = 0.62 + 0.36 * noise(i * 2.7 + r), e = 0.62 + 0.36 * noise((i + 1) % sides * 2.7 + r)
      solid.quad(p(r, a, 0), p(r, b, 0), p(r, b, h), p(r, a, h), wall, rim ? Surf.brick : Surf.stone, [-out[0], 0, -out[2]], [0.3, 0.3, 0.85, 0.85])
      solid.quad(p(r, a, h), p(r + 0.35, a, h), p(r + 0.35, b, h), p(r, b, h), top, made, [0, 1, 0], [s, s, e, e])
      if (rim) solid.quad(p(r + 0.35, a, -0.03), p(r + 0.35, b, -0.03), p(r + 0.35, b, h), p(r + 0.35, a, h), red, Surf.brick, out, [0.6, 0.6, 1, 1])
    }
    return { ring: round([x, z], r, 72), y: ground + 0.05, depth: h - 0.05, tint: 'dark' as const, still: true }
  })
}

/* ---------------------------------------------------------- shared queries */

/** What nobody may walk or ride through. Channels are shut along their open lengths; the covers stay free. */
export function utilitySolids({ channels, works, yard, wells: round2 }: Utilities): P2[][][] {
  return [
    ...channels.flatMap((c) => channelRings(c, openSpans(c), c.half + 0.24)),
    ...works.tanks.map((t) => [rect(t.box, 0.2)]), [round(works.clarifier.at, works.clarifier.radius + 0.3)], ...(works.filters ? [[rect(works.filters.plinth, 0.2)]] : []), [rect(works.house.box, 0.2)],
    [[...yard.ring, yard.ring[0]]], ...round2.map((w) => [round(w.at, w.radius + 0.35)]),
  ]
}
export const utilityLamps = (): Lamp[] => [...worksLamps, ...yardLamps].map(([x, z]) => ({ x, y: 5, z, color: '#ffe3b8', power: 150, radius: 15, reach: 5 }))
