import { BufferAttribute, DataTexture, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, MeshLambertMaterial, RGFormat, Vector2, Vector4, type Camera, type Object3D } from 'three'
import { live } from '../life/live.ts'
import { groundMask, wildGlsl, wildShare } from './footing.ts'
import type { ForestShared } from './forest'
import type { GroundShared } from './materials'
import { lampGlsl, lampUniforms } from './night.ts'

type P2 = [number, number]
/** Where the ground shader paints lawn: from half grown to full, and how much the ground texture frays its edge. ground.test.mjs keeps the two alike. */
export const turf = { from: 0.32, to: 0.62, near: 0.35, mid: 0.25 }
const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** The share of the lawn's blades that stand at a place, from the ground map there: 0 none, 1 a full lawn. */
export function lawnShare(r: number, g: number, b: number, near: number, mid: number) {
  return b > 0.45 ? 0 : step(turf.from, turf.to, r + (near - 0.5) * turf.near + (mid - 0.5) * turf.mid) * (1 - wildShare(r, g))
}

/** `reach` is how far from the camera a layer goes, `spread` how wide one tuft is, `width` how broad its blades are, all in metres, and `tall` how much longer they are than up close. */
export interface GrassLayer { tufts: number; blades: number; reach: number; spread: number; width: number; tall: number }
/** A thick carpet round the walker, and a thinner one of broader blades that carries it out to where the painted lawn is enough. */
export const grassLevels: Record<'low' | 'balanced' | 'ultra', GrassLayer[]> = {
  low: [{ tufts: 5600, blades: 6, reach: 7.5, spread: 0.17, width: 0.0052, tall: 1 }],
  balanced: [{ tufts: 24000, blades: 9, reach: 9.5, spread: 0.15, width: 0.0042, tall: 1 }, { tufts: 15000, blades: 7, reach: 26, spread: 0.36, width: 0.007, tall: 1.3 }],
  ultra: [{ tufts: 42000, blades: 9, reach: 12, spread: 0.15, width: 0.0038, tall: 1 }, { tufts: 32000, blades: 9, reach: 36, spread: 0.36, width: 0.007, tall: 1.3 }],
}
const steps = 12
/** What presses the grass down, nearest first: x, z, how far round, and how hard. */
export function pressing(x: number, z: number, into: Vector4[]) {
  const { player, people, traffic, car } = live, found: [number, number, number, number][] = []
  if (player.mode === 'walk') found.push([player.x, player.z, 0.34, player.airborne ? 0 : 1])
  for (const p of people) if (p.visible) found.push([p.x, p.z, 0.34, 1])
  for (const c of [car, ...traffic.filter((t) => t.visible)]) for (const s of [-0.9, 0.9]) found.push([c.x + Math.sin(c.yaw) * s, c.z + Math.cos(c.yaw) * s, 1.05, 0.85])
  found.sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z))
  into.forEach((v, i) => { const f = found[i]; if (f) v.set(...f); else v.set(0, 0, 0.1, 0) })
}

/**
 * Grass blades that wrap around the ground in front of the camera. Placement, height and colour are read
 * from the ground maps in the vertex shader, so it costs no CPU work and one draw call a layer, and it
 * melts into the painted lawn a few steps away.
 */
export class GrassField extends Group {
  private readonly mask: DataTexture
  private readonly at = { value: new Vector2() }
  private readonly pressed = { value: Array.from({ length: steps }, () => new Vector4()) }

  constructor(world: Object3D, foliage: ForestShared, ground: GroundShared, level: keyof typeof grassLevels, floors: P2[][][], trees: number[][]) {
    super()
    const { width, height, data } = groundMask(world, ground.extent.value, floors, trees, level === 'low' ? 1 : 2)
    this.mask = new DataTexture(data, width, height, RGFormat)
    this.mask.minFilter = this.mask.magFilter = LinearFilter; this.mask.unpackAlignment = 1; this.mask.needsUpdate = true
    for (const layer of grassLevels[level]) this.add(this.layer(layer, foliage, ground))
  }

  private layer({ tufts, blades, reach, spread, width, tall }: GrassLayer, foliage: ForestShared, ground: GroundShared) {
    const geometry = new InstancedBufferGeometry()
    let state = 77 + Math.round(reach * 13)
    const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 }
    // A handful of single-triangle blades. `position` is the root and height, `side` the half width and lean.
    const position: number[] = [], side: number[] = []
    for (let b = 0; b < blades; b++) {
      const a = b * 2.4 + random(), r = Math.sqrt((b + 0.5) / blades), face = random() * Math.PI, w = 0.75 + random() * 0.6, h = 0.55 + random() * 0.45, lean = a + (random() - 0.5) * 2.4
      for (const k of [-1, 1, 0]) { position.push(Math.cos(a) * r, k ? 0 : h, Math.sin(a) * r); side.push(...(k ? [Math.cos(face) * w * k, Math.sin(face) * w * k, 0, b / blades] : [0, 0, lean, b / blades])) }
    }
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(position.map((_, i) => i % 3 === 1 ? 1 : 0)), 3))
    geometry.setAttribute('side', new BufferAttribute(new Float32Array(side), 4))
    const seeds = new Float32Array(tufts * 4)
    for (let i = 0; i < seeds.length; i++) seeds[i] = random()
    geometry.setAttribute('seed', new InstancedBufferAttribute(seeds, 4))
    geometry.instanceCount = tufts
    const material = new MeshLambertMaterial({ side: DoubleSide })
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, lampUniforms, {
        uWind: foliage.wind, uCover: ground.cover, uLight: ground.light, uDetail: ground.detail, uTurf: ground.lawn, uExtent: ground.extent, uWet: ground.wet, uRange: ground.range, uBakedSun: ground.bakedSun, uPaved: { value: this.mask },
        uAt: this.at, uPressed: this.pressed, uLayer: { value: new Vector4(reach, spread, width, tall) },
      })
      shader.vertexShader = `attribute vec4 seed, side; uniform float uWind, uWet, uBakedSun; uniform vec2 uRange; uniform vec2 uAt; uniform vec4 uLayer, uExtent, uPressed[${steps}]; uniform sampler2D uCover, uLight, uDetail, uPaved, uTurf; varying vec3 vGrass, vLamp;\n` + lampGlsl + '\n' + shader.vertexShader
        .replace('#include <project_vertex>', /* glsl */ `
          float reach = uLayer.x, span = reach * 1.5;
          // The carpet lies ahead of the camera, where it can be seen, and stays put on the ground as it moves.
          vec2 middle = cameraPosition.xz + uAt * reach * .55, at = (seed.xy - .5) * span;
          at += span * floor((middle - at) / span + .5);
          float d = distance(at, cameraPosition.xz);
          vec4 seen = projectionMatrix * viewMatrix * vec4(at.x, .2, at.y, 1.);
          gl_Position = vec4(0., 0., 2., 1.);
          if (d > reach || seen.w < -.4 || abs(seen.x) > seen.w + 1.2) return;
          vec2 map = vec2((at.x - uExtent.x) / uExtent.z, 1. - (at.y - uExtent.y) / uExtent.w);
          vec3 cover = textureLod(uCover, map, 0.).rgb;
          vec2 hard = textureLod(uPaved, vec2(map.x, 1. - map.y), 0.).rg;
          if (hard.r > .5 || cover.b > .45) return;
          vec3 near = textureLod(uDetail, at / 5.3, 2.).rgb, mid = textureLod(uDetail, at.yx / 37., 1.).rgb, macro = textureLod(uDetail, at / 311., 0.).rgb;
          // The same edge, growth and dry patches as the ground shader, so blades stand exactly where lawn is painted.
          float wild = ${wildGlsl};
          float lawn = smoothstep(${turf.from}, ${turf.to}, cover.r + (near.r - .5) * ${turf.near} + (mid.r - .5) * ${turf.mid}) * (1. - wild);
          float rough = step(cover.r, .16) * step(cover.g, .2) * step(cover.b, .06) * step(.62, seed.w) * (1. - lawn);
          // Beside paving and round a trunk the mower misses a strip, and the grass there grows long and leans out.
          float strip = max(smoothstep(.02, .3, hard.r), hard.g) * smoothstep(.04, .14, cover.r) * (1. - wild), edge = strip;
          if (seed.z > max(max(lawn, rough), strip * .85)) return;
          float fade = 1. - smoothstep(reach * .62, reach * .98, d + (seed.w - .5) * reach * .28);
          if (fade < .03) return;
          float pick = fract(seed.w * 31.7 + side.w * 5.3), clump = near.b * .6 + mid.g * .4;
          float tall = mix(.038, .098, fract(seed.z * 5.1) * .5 + clump * .6) * uLayer.w * (1. + edge * (.7 + 1.9 * fract(seed.w * 9.1))) * mix(1., 3.4, rough) * mix(.35, 1., fade);
          float c = cos(seed.w * 6.283), s = sin(seed.w * 6.283); mat2 turn = mat2(c, -s, s, c);
          vec3 p = transformed; float up = step(.01, p.y), high = p.y;
          // Fallen leaves lie among the blades, thicker under the trees; clover makes low dark patches.
          vec2 l = textureLod(uLight, map, 0.).rg; float shade = 1. - l.r;
          float leaf = step(pick, .005 + .035 * shade), clover = (1. - leaf) * step(.70, mid.b * .6 + near.g * .4 + (pick - .5) * .16);
          vec2 lean = vec2(cos(side.z), sin(side.z)) * up;
          // Blades broaden with distance, so they stay thicker than a pixel instead of sparkling.
          p.xz = turn * (p.xz * uLayer.y * mix(.7, 1.2, seed.z) + side.xy * (1. - up) * (uLayer.z + d * .00105) * mix(1., 1.7, clover) * mix(1., 3.4, leaf));
          p.y *= tall * mix(1., .55, clover);
          float gust = sin(uWind * 1.7 + at.x * .32 + at.y * .21) + .5 * sin(uWind * 3.7 + at.y * 1.7);
          vec2 push = turn * lean * (.42 + edge * .35) + vec2(.16, .08) * gust;
          float flat_ = 0.;
          for (int i = 0; i < ${steps}; i++) { vec2 off = at + p.xz - uPressed[i].xy; float away = length(off), on = uPressed[i].w * (1. - smoothstep(uPressed[i].z * .45, uPressed[i].z, away)); flat_ = max(flat_, on); push += off / max(away, .02) * on * 1.3; }
          p.xz += push * tall * high; p.y *= 1. - flat_ * .82;
          if (leaf > .5) { p.xz = turn * (transformed.xz * uLayer.y * 1.3 + side.xy * (1. - up) * .011 + lean * .034); p.y = .006 + up * .012 * fract(seed.z * 17.); }
          vec2 turned = mat2(.8, .6, -.6, .8) * at;
          vec3 base = mix(vec3(.062, .098, .028), vec3(.165, .205, .070), near.r * .7 + mid.r * .5 - .05);
          base = mix(base, vec3(.24, .225, .095), smoothstep(.5, .85, macro.r + mid.g * .35 - .1) * .55);
          base *= mix(vec3(1.), mix(textureLod(uTurf, at / 2.3, 3.).rgb, textureLod(uTurf, turned / 6.7, 3.).rgb, .4) / vec3(.309, .227, .100), .7);
          base = mix(base, vec3(.10, .13, .045), rough);
          // Every blade its own green, straw here and there; dark where it leaves the soil and lit through at the tip.
          vec3 own = base * mix(vec3(.80, .90, .72), vec3(1.24, 1.12, .92), fract(seed.w * 7.3 + side.w * 3.1));
          own = mix(own, vec3(.34, .28, .13), step(.93, fract(seed.w * 13.7 + side.w * 2.7)) * .65);
          own = mix(own, base * vec3(.62, .95, .60), clover);
          vGrass = own * mix(.40, 1.75, up * mix(1., .75, flat_)) * mix(vec3(1.), vec3(.8, .82, .8), edge * (1. - up));
          vGrass = mix(base, vGrass, mix(.08, 1., fade));
          if (leaf > .5) vGrass = mix(vec3(.13, .085, .04), vec3(.29, .22, .085), fract(seed.z * 23. + side.w)) * mix(.75, 1.15, up);
          float far = smoothstep(uRange.x * .72, uRange.x, d), canopy = mix(1., l.r, mix(.5, 1., far)), castS = mix(1., l.g, far * uBakedSun);
          vGrass *= mix(vec3(.13, .16, .17), vec3(1.), canopy) * mix(vec3(.3, .35, .43), vec3(1.), castS) * (1. - uWet * .3);
          transformed = p + vec3(at.x, .168, at.y);
          vLamp = lampLight(transformed);
          vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
          gl_Position = projectionMatrix * mvPosition;`)
      shader.fragmentShader = 'varying vec3 vGrass, vLamp;\n' + shader.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = vGrass;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vLamp;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
    }
    material.customProgramCacheKey = () => 'ssn-grass'
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false; mesh.receiveShadow = true
    return mesh
  }

  update(camera: Camera) {
    this.visible = camera.position.y < 14
    if (!this.visible) return
    const e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1
    this.at.value.set(-e[8] / l, -e[10] / l)
    pressing(camera.position.x, camera.position.z, this.pressed.value)
  }
  dispose() { this.mask.dispose(); for (const mesh of this.children as Mesh<InstancedBufferGeometry, MeshLambertMaterial>[]) { mesh.geometry.dispose(); mesh.material.dispose() } }
}
