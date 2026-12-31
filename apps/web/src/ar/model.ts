import {
  AdditiveBlending, BoxGeometry, BufferAttribute, CanvasTexture, Color, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial,
  PlaneGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TextureLoader, Vector3, BufferGeometry, Float32BufferAttribute, type Camera, type Object3D, type Texture,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { placeNames, plateHigh, spot } from './names'

interface Life { centre: [number, number, number]; scale: number; lift: number; size: [number, number, number]; routes: number[][]; names: [string, number, number, number, string][]; lamps: number[] }
interface Loop { points: number[]; at: number[]; length: number }

const base = `${import.meta.env.BASE_URL}ar/`
const handheld = matchMedia('(pointer: coarse)').matches
/** Matches the painted light to daylight on a phone camera's picture. */
const tints: Record<string, Color> = { ground: new Color(1.16, 1.17, 1.1), upright: new Color(1.1, 1.09, 1.07), trees: new Color(1.5, 1.56, 1.2), small: new Color(1.5, 1.56, 1.2) }
const paints = ['#e9e9e6', '#efeeea', '#b7babd', '#7b1f23', '#23303f', '#d9d3c4', '#24506f', '#e9b411']

/** The scale model: 1 unit is 1 metre on the table, and the group stands on y = 0. */
export class CampusModel extends Group {
  readonly footprint: { width: number; depth: number }
  /** Everything placed in full-size campus metres. */
  private readonly campus = new Group()
  private readonly labels = new Group()
  private readonly plates: { sprite: Sprite; at: Vector3; lift: number; side: number }[] = []
  private readonly stems: BufferAttribute
  private spots: number[] = []
  private readonly glow: MeshBasicMaterial[] = []
  private readonly rise = { value: 1 }
  private readonly dark = { value: 0 }
  private readonly loops: Loop[]
  private readonly cars: InstancedMesh
  private readonly beams: InstancedMesh
  private readonly traffic: { loop: Loop; along: number; speed: number }[] = []
  private readonly shadow: Mesh
  private undergrowth?: Mesh
  night = 0
  private dusk = 0
  private risen = 1

  private constructor(parts: Object3D, life: Life, night: Texture) {
    super()
    const [cx, cy, cz] = life.centre, s = life.scale, ground = -cy * s
    this.footprint = { width: life.size[0], depth: life.size[2] }
    this.campus.scale.setScalar(s)
    this.campus.position.set(-cx * s, -cy * s, -cz * s)

    parts.updateMatrixWorld(true)
    parts.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const { name, map } = o.material as MeshBasicMaterial, e = o.matrixWorld.elements, level = (ground + 0.35 * s - e[13]) / e[5]
      const leafy = name === 'trees' || name === 'small'
      if (name === 'small') this.undergrowth = o
      map!.anisotropy = leafy ? 1 : handheld ? 2 : 4
      // Sun, sky and shadow are painted into the pictures already, so nothing here is lit again. That is most of what keeps a phone quick.
      o.material = this.painted(new MeshBasicMaterial({ name, map, color: tints[name] }), name === 'upright' ? night : undefined, `
          if (uRise < 1. && transformed.y > ${level.toFixed(6)}) {
            float reach = length(vec2(transformed.x * ${e[0].toExponential(5)} + ${e[12].toFixed(6)}, transformed.z * ${e[10].toExponential(5)} + ${e[14].toFixed(6)})) / ${(life.size[0] * 0.575).toFixed(4)};
            float k = clamp((uRise * 1.7 - reach * .7) / 1., 0., 1.), e = 1. - pow(1. - k, 3.); e *= 1. + .35 * sin(k * 3.1416) * (1. - k);
            transformed.y = ${level.toFixed(6)} + (transformed.y - ${level.toFixed(6)}) * max(e, .002);
          }`)
    })
    // Near things first, so what they hide is never drawn.
    parts.traverse((o) => { if (o instanceof Mesh) o.renderOrder = o.name === 'ground' ? 0.5 : o.name === 'upright' ? 0 : 0.25 })
    this.add(parts, this.campus)

    // ---- the table under it
    this.shadow = new Mesh(rim(life.size[0] * 1.5, life.size[2] * 1.9), new MeshBasicMaterial({ map: softBox(life.size[0] / (life.size[0] * 1.5), life.size[2] / (life.size[2] * 1.9)), transparent: true, depthWrite: false, toneMapped: false }))
    this.shadow.position.set(-0.012, 0.0006, -0.008)
    this.shadow.renderOrder = -1
    this.add(this.shadow)

    // ---- traffic
    this.loops = life.routes.map((flat) => {
      const at = [0], n = flat.length / 2
      for (let i = 1; i <= n; i++) { const j = i % n; at.push(at[i - 1] + Math.hypot(flat[j * 2] - flat[i * 2 - 2], flat[j * 2 + 1] - flat[i * 2 - 1])) }
      return { points: flat, at, length: at[n] }
    })
    this.loops.forEach((loop, k) => { const n = Math.max(2, Math.round(loop.length / 420)); for (let i = 0; i < n; i++) this.traffic.push({ loop, along: loop.length * (i + (k * 0.37) % 1) / n, speed: 13 + (k + i * 3) % 5 }) })
    const body = mergeGeometries([new BoxGeometry(2, 0.95, 4.4).translate(0, 0.8, 0), new BoxGeometry(1.8, 0.75, 2.3).translate(0, 1.6, -0.2)])!
    // Bright on top, dimmer down the sides, in place of a light.
    const facing = body.getAttribute('normal'), tone = new Float32Array(facing.count * 3)
    for (let i = 0; i < facing.count; i++) tone.fill(facing.getY(i) > 0.5 ? 1 : 0.5 + 0.16 * (facing.getX(i) + facing.getZ(i)), i * 3, i * 3 + 3)
    body.setAttribute('color', new BufferAttribute(tone, 3))
    this.cars = new InstancedMesh(body, this.painted(new MeshBasicMaterial({ vertexColors: true })), this.traffic.length)
    this.traffic.forEach((_, i) => this.cars.setColorAt(i, new Color(paints[(i * 5) % paints.length])))
    const light = radial()
    this.beams = new InstancedMesh(new PlaneGeometry(7, 16).rotateX(-Math.PI / 2).translate(0, 0.5, 9), this.lit(light, '#d8bf92'), this.traffic.length)
    this.cars.frustumCulled = this.beams.frustumCulled = false

    // ---- lamps
    const count = life.lamps.length / 3, matrix = new Matrix4()
    const pools = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.lit(light, '#c9791c'), count)
    for (let i = 0; i < count; i++) { const r = life.lamps[i * 3 + 2] ? 44 : 22; pools.setMatrixAt(i, matrix.makeScale(r, 1, r).setPosition(life.lamps[i * 3], 0.6, life.lamps[i * 3 + 1])) }
    pools.frustumCulled = false
    this.campus.add(this.cars, this.beams, pools)

    // ---- names
    for (const [text, x, y, z] of life.names) {
      const sprite = nameplate(text)
      this.plates.push({ sprite, at: new Vector3(x, y * life.lift, z), lift: 0, side: 0.5 })
      this.labels.add(sprite)
    }
    this.stems = new Float32BufferAttribute(new Float32Array(this.plates.length * 6), 3)
    const lines = new LineSegments(new BufferGeometry().setAttribute('position', this.stems), new LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, toneMapped: false }))
    lines.frustumCulled = false
    lines.renderOrder = 9
    this.labels.add(lines)
    this.campus.add(this.labels)
    this.tick(0)
  }

  static async load(progress: (done: number) => void) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const life = fetch(`${base}life.json`).then((r) => { if (!r.ok) throw new Error(`life.json ${r.status}`); return r.json() as Promise<Life> })
    const texture = new TextureLoader().loadAsync(`${base}night.webp`)
    const gltf = await loader.loadAsync(`${base}campus.glb`, (e) => { if (e.total) progress(Math.min(1, e.loaded / e.total)) })
    const night = await texture
    night.flipY = false
    night.colorSpace = SRGBColorSpace
    return new CampusModel(gltf.scene, await life, night)
  }

  /** A surface whose light is already in its picture. It darkens at dusk, when `glow` comes on. */
  private painted(material: MeshBasicMaterial, glow?: Texture, move = '') {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uRise: this.rise, uDark: this.dark, uGlow: { value: glow } })
      shader.vertexShader = 'uniform float uRise;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>${move}`)
      shader.fragmentShader = `uniform float uDark;\n${glow ? 'uniform sampler2D uGlow;\n' : ''}` + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        diffuseColor.rgb *= mix(vec3(1.), vec3(.105, .125, .16), uDark);
        ${glow ? 'diffuseColor.rgb += texture2D(uGlow, vMapUv).rgb * uDark * 1.9;' : ''}`)
    }
    material.customProgramCacheKey = () => `campus${move}${!!glow}`
    return material
  }

  private lit(map: Texture, color: string) {
    const material = new MeshBasicMaterial({ map, color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })
    this.glow.push(material)
    return material
  }

  get names() { return this.labels.visible }
  set names(show: boolean) { this.labels.visible = show }

  /** Skips the opening movement, for pictures and tests. */
  settle(night = this.night) { this.risen = 1; this.night = this.dusk = night; this.tick(0) }
  /** Leaves out the smaller trees and the moving cars, for phones that can't keep up. Buildings never change. */
  set light(on: boolean) { this.spare = on; if (this.undergrowth) this.undergrowth.visible = !on }
  private spare = false
  /** Flattens the campus and lets it grow again. */
  unfold() { this.risen = 0 }

  tick(seconds: number, eye?: Camera, pixelsHigh = 800) {
    this.risen = Math.min(1, this.risen + seconds / 2.4)
    this.rise.value = this.risen
    this.dusk += Math.sign(this.night - this.dusk) * Math.min(Math.abs(this.night - this.dusk), seconds / 1.2)
    this.dark.value = this.dusk
    for (const m of this.glow) { m.opacity = this.dusk; m.visible = this.dusk > 0.01 }
    const grown = this.risen > 0.96
    this.cars.visible = grown && !this.spare
    this.beams.visible = this.cars.visible && this.dusk > 0.01
    this.labels.children.forEach((l) => { l.visible = grown })
    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i], { points, at, length } = t.loop, n = points.length / 2
      t.along = (t.along + t.speed * seconds) % length
      let a = 0, b = n
      while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= t.along) a = m; else b = m }
      const j = (a + 1) % n, k = (t.along - at[a]) / (at[a + 1] - at[a] || 1), dx = points[j * 2] - points[a * 2], dz = points[j * 2 + 1] - points[a * 2 + 1]
      turn.makeRotationY(Math.atan2(dx, dz)).setPosition(points[a * 2] + dx * k, 0.2, points[a * 2 + 1] + dz * k)
      this.cars.setMatrixAt(i, turn); this.beams.setMatrixAt(i, turn)
    }
    this.cars.instanceMatrix.needsUpdate = this.beams.instanceMatrix.needsUpdate = true
    if (eye && this.labels.visible && grown) {
      // Names keep one size on screen. Where they would crowd, some stand on a longer stem and the least useful step aside.
      this.labels.getWorldScale(size)
      eye.getWorldPosition(from)
      const e = eye.projectionMatrix.elements, half = pixelsHigh / 2
      const seen = this.plates.map(({ sprite, at }) => {
        point.copy(at).applyMatrix4(this.labels.matrixWorld)
        const d = point.distanceTo(from), metre = 2 / e[5] * d / pixelsHigh / size.x, rise = Math.max(0.35, Math.hypot(point.x - from.x, point.z - from.z) / d)
        point.project(eye)
        return { x: point.x / e[0] * e[5] * half, y: point.y * half, wide: sprite.userData.wide * plateHigh as number, metre, rise }
      })
      this.spots = placeNames(seen, this.spots)
      this.plates.forEach((p, i) => {
        const { metre, rise } = seen[i], found = this.spots[i], { high, side } = spot(Math.max(0, found)), ease = p.lift ? Math.min(1, seconds * 9) : 1
        p.sprite.visible = found >= 0
        p.lift = found < 0 ? 0 : p.lift + (high - p.lift) * ease
        p.side += (side - p.side) * ease
        p.sprite.center.set(p.side, 0)
        const top = p.at.y + p.lift * metre / rise
        p.sprite.scale.set(plateHigh * metre * (p.sprite.userData.wide as number), plateHigh * metre, 1)
        p.sprite.position.set(p.at.x, top, p.at.z)
        this.stems.setXYZ(i * 2, p.at.x, p.at.y, p.at.z)
        this.stems.setXYZ(i * 2 + 1, p.at.x, found < 0 ? p.at.y : top, p.at.z)
      })
      this.stems.needsUpdate = true
    }
  }
}
const turn = new Matrix4(), size = new Vector3(), from = new Vector3(), point = new Vector3()

function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const }
function painted(c: HTMLCanvasElement) { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t }

function radial() {
  const [c, x] = canvas(64, 64), g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, '#fff'); g.addColorStop(0.25, '#8a8a8a'); g.addColorStop(0.6, '#262626'); g.addColorStop(1, '#000')
  x.fillStyle = g; x.fillRect(0, 0, 64, 64)
  return painted(c)
}
/** The part of a contact shadow that shows: a frame round the base, without the hidden middle or the invisible fringe. */
function rim(width: number, depth: number) {
  const at: number[] = [], uv: number[] = [], xs = [0.055, 0.21, 0.79, 0.945], ys = [0.075, 0.28, 0.72, 0.925]
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    if (i === 1 && j === 1) continue
    for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { at.push((xs[a] - 0.5) * width, 0, (0.5 - ys[b]) * depth); uv.push(xs[a], ys[b]) }
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(at, 3)).setAttribute('uv', new Float32BufferAttribute(uv, 2))
}
/** Contact shadow of a rectangle that fills the given part of the picture. */
function softBox(w: number, h: number) {
  const [c, x] = canvas(256, 192)
  for (const [blur, grow, alpha] of [[34, 6, 0.2], [14, 0, 0.26], [4, -1, 0.34]]) {
    x.shadowColor = `rgba(8,16,30,${alpha})`; x.shadowBlur = blur; x.shadowOffsetX = 1000; x.fillStyle = '#000'
    x.fillRect(128 - w * 128 - grow - 1000, 96 - h * 96 - grow, w * 256 + grow * 2, h * 192 + grow * 2)
  }
  const picture = x.getImageData(0, 0, 256, 192)
  for (let i = 3; i < picture.data.length; i += 4) picture.data[i] = Math.max(0, picture.data[i] - 5) // reaches nothing before the edge does
  x.putImageData(picture, 0, 0)
  return painted(c)
}
function nameplate(text: string) {
  const [probe, m] = canvas(1, 1), font = '650 44px "Instrument Sans Variable", system-ui, sans-serif'
  m.font = font
  const w = Math.ceil(m.measureText(text).width) + 48, [c, x] = canvas(w, 80)
  probe.width = 0
  x.beginPath(); x.roundRect(2, 2, w - 4, 76, 20); x.fillStyle = '#fff'; x.fill()
  x.font = font; x.fillStyle = '#12305c'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, 42)
  const s = new Sprite(new SpriteMaterial({ map: painted(c), depthTest: false, transparent: true, toneMapped: false }))
  s.center.set(0.5, 0)
  s.renderOrder = 10
  s.userData.wide = w / 80
  return s
}
