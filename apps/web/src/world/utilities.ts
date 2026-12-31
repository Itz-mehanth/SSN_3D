/**
 * What keeps the campus running: the open wells and the open channels.
 * Places come from data/campus/utilities.json, which says for each where it was seen and what is guessed.
 */
import { BufferAttribute, BufferGeometry, MeshStandardMaterial } from 'three'
import { fence } from './amenities.ts'
import type { P2 } from './architecture.ts'
import type { Sink } from './landmarks.ts'
import { rgb, Surf, type Mesher, type SurfId, type V3 } from './mesher.ts'

export interface Channel { id: string; /** Green cover has closed over the water. */ weeds?: boolean; /** Closed with slabs people walk on. */ lid?: boolean; kind: 'lined' | 'earth'; half: number; bed: number; depth: number; line: P2[]; covers: { from: number; to: number; routes: string[] }[] }
interface Well { id: string; at: P2; radius: number; /** What the rim is made of, where a picture shows it. */ rim?: 'brick'; /** Closed with a cage of white bars. */ grille?: boolean }
/** Where a covered drain lets its water out: a small culvert mouth, facing the pond. */
export interface Outlet { at: P2; face: P2 }
export interface Utilities { channels: Channel[]; outlet?: Outlet; wells: Well[] }
/** A sheet of water: its outline, how high it stands, how far below the rim, and its colour. */
export interface Pool { ring: P2[]; y: number; depth: number }

const ground = 0.17, steel = rgb('#8f979b'), cast = rgb('#a5a198'), old = rgb('#8d8a80'), dark = rgb('#25282a'), pale = rgb('#cfccc0'), white = rgb('#e3e2dc'), pipe = rgb('#3f6f86'), rust = rgb('#6d4630'), green = rgb('#7f8d80'), porcelain = rgb('#5a2f22'), yellow = rgb('#c9a02c'), mustard = rgb('#c4983c'), tin = rgb('#9ba1a2'), silver = rgb('#c9ced0'), mesh = rgb('#1f7a55'), vessel = rgb('#2f7767'), white2 = rgb('#d9d8d0')
const noise = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v) }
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

export function wells(list: Well[], sinkAt: (p: P2) => Sink): Pool[] {
  return list.map(({ at: [x, z], radius: r, rim, grille }) => {
    const { solid } = sinkAt([x, z]), sides = 72, h = 0.75, red = rgb('#8a5747'), wall = rim ? red : old, top = rim ? rgb('#9a6a58') : pale, made = rim ? Surf.brick : Surf.concrete
    if (!rim) solid.cylinder(x, ground - 0.03, z, r + 0.35, r + 0.35, h + 0.03, sides, cast, Surf.concrete, false)
    for (let i = 0; i < sides; i++) {
      const a = i / sides * Math.PI * 2, b = (i + 1) / sides * Math.PI * 2, p = (q: number, t: number, y: number): V3 => [x + Math.cos(t) * q, ground + y, z + Math.sin(t) * q], m = (a + b) / 2, out: V3 = [Math.cos(m), 0, Math.sin(m)], s = 0.62 + 0.36 * noise(i * 2.7 + r), e = 0.62 + 0.36 * noise((i + 1) % sides * 2.7 + r)
      solid.quad(p(r, a, 0), p(r, b, 0), p(r, b, h), p(r, a, h), wall, rim ? Surf.brick : Surf.stone, [-out[0], 0, -out[2]], [0.3, 0.3, 0.85, 0.85])
      solid.quad(p(r, a, h), p(r + 0.35, a, h), p(r + 0.35, b, h), p(r, b, h), top, made, [0, 1, 0], [s, s, e, e])
      if (rim) solid.quad(p(r + 0.35, a, -0.03), p(r + 0.35, b, -0.03), p(r + 0.35, b, h), p(r + 0.35, a, h), red, Surf.brick, out, [0.6, 0.6, 1, 1])
    }
    if (grille) {
      // Bars both ways, bowed up a little in the middle, on a ring that sits on the wall.
      const up = (a: number, b: number): V3 => [x + a, ground + h + 0.06 + 0.7 * (1 - (a * a + b * b) / (r * r)), z + b], n = 32, on = (i: number): V3 => up(Math.cos(i / n * Math.PI * 2) * r, Math.sin(i / n * Math.PI * 2) * r)
      for (let i = 0; i < n; i++) bar(solid, on(i), on(i + 1), 0.16, white)
      const each = r / 6; for (let k = -5; k <= 5; k++) { const d = k * each, half = Math.sqrt(r * r - d * d), parts = Math.max(2, Math.round(half / 1.1)); for (let i = 0; i < parts; i++) { const s = -half + 2 * half * i / parts, e = s + 2 * half / parts; bar(solid, up(d, s), up(d, e), 0.09, white); bar(solid, up(s, d), up(e, d), 0.09, white) } }
    }
    return { ring: round([x, z], r, 72), y: ground + 0.05, depth: h - 0.05 }
  })
}

/* ---------------------------------------------------------- shared queries */

/** What nobody may walk or ride through. Channels are shut along their open lengths; the covers stay free. */
export function utilitySolids({ channels, wells: round2 }: Utilities): P2[][][] {
  return [
    ...channels.flatMap((c) => channelRings(c, openSpans(c), c.half + 0.24)),
    ...round2.map((w) => [round(w.at, w.radius + 0.35)]),
  ]
}
