import { BufferAttribute, BufferGeometry, Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3, type Camera, type Material } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { bake, type Bucket } from '../vehicle-bake'
import { carBody, type CarShape } from '../vehicle-models'
import { litByLamps } from './night'
import { riseGlsl, riseUniforms } from './rise'

export interface ParkedCar { x: number; z: number; yaw: number; paint: number; shape: CarShape }

const paints = ['#e9e9e6', '#efeeea', '#b7babd', '#c3c6c8', '#7b1f23', '#23303f', '#3e4348', '#d9d3c4', '#24506f', '#8b8f92'].map((c) => new Color(c))
/** Roughness, metalness and how much of the surface takes the car's own colour. */
const finish: Record<Bucket, [number, number, number]> = { paint: [0.24, 0.18, 1], gloss: [0.07, 0.4, 0], matte: [0.75, 0, 0], brake: [0.25, 0, 0], head: [0.12, 0.1, 0], wheel: [0.62, 0.15, 0] }
const up = new Vector3(0, 1, 0), size = new Vector3(1, 1, 1), at = new Vector3(), turn = new Quaternion(), matrix = new Matrix4()
const place = (car: ParkedCar, y: number) => matrix.compose(at.set(car.x, y, car.z), turn.setFromAxisAngle(up, car.yaw + Math.PI / 2), size)

/** One whole car in one geometry, wheels included, so a full row of a shape is a single draw call. */
function carGeometry(shape: CarShape, detail: 0 | 1) {
  const rig = carBody('#ffffff', shape, detail), { parts, wheels } = bake(rig)
  const position: number[] = [], normal: number[] = [], tone: number[] = [], kind: number[] = []
  const add = (bucket: Bucket, geometry: BufferGeometry, at = new Vector3()) => {
    const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), c = geometry.getAttribute('color')
    for (let i = 0; i < p.count; i++) { position.push(p.getX(i) + at.x, p.getY(i) + at.y, p.getZ(i) + at.z); normal.push(n.getX(i), n.getY(i), n.getZ(i)); tone.push(c.getX(i), c.getY(i), c.getZ(i)); kind.push(...finish[bucket]) }
  }
  for (const [bucket, geometry] of Object.entries(parts) as [Bucket, BufferGeometry][]) if (bucket === 'wheel') wheels.forEach((w) => add(bucket, geometry, w.at)); else add(bucket, geometry)
  Object.values(parts).forEach((g) => g.dispose()); rig.dispose()
  const loose = new BufferGeometry()
  for (const [name, values] of Object.entries({ position, normal, tone, kind })) loose.setAttribute(name, new BufferAttribute(new Float32Array(values), 3))
  const geometry = mergeVertices(loose, 1e-3); loose.dispose()
  return geometry
}

function bodywork(low: boolean) {
  const material = low ? new MeshStandardMaterial({ envMapIntensity: 1.25 }) : new MeshPhysicalMaterial({ envMapIntensity: 1.25, clearcoat: 1, clearcoatRoughness: 0.04 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, riseUniforms)
    shader.vertexShader = `attribute vec3 tone, kind, body; varying vec3 vTone, vKind;${riseGlsl}\n` + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed *= risen(uRiseGreen, instanceMatrix[3].xz); vTone = mix(tone, body, kind.z); vKind = kind;')
    shader.fragmentShader = 'varying vec3 vTone, vKind;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vTone;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vKind.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vKind.y;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= vKind.z;\n#endif')
  }
  material.customProgramCacheKey = () => 'ssn-parked'
  return litByLamps(material)
}

/** The daylight a car keeps off the ground under it. */
function shade() {
  const material = new MeshBasicMaterial({ color: '#07090b', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec2 vAt;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt = uv * 2. - 1.;')
    shader.fragmentShader = 'varying vec2 vAt;\n' + shader.fragmentShader.replace('#include <color_fragment>', 'vec2 e = smoothstep(vec2(1.), vec2(.52, .74), abs(vAt)); diffuseColor.a = .62 * e.x * e.y;')
  }
  material.customProgramCacheKey = () => 'ssn-parked-shade'
  return material
}

/** Every car standing in a marked bay. Collision reads the same list of bays. */
export class ParkedCars extends Group {
  private readonly rows: { cars: ParkedCar[]; near: InstancedMesh | null; far: InstancedMesh }[] = []
  private readonly seen = new Vector3(Infinity, 0, 0)

  constructor(readonly cars: ParkedCar[], private readonly ground: number, low: boolean) {
    super()
    const material = bodywork(low)
    for (const shape of ['hatch', 'saloon', 'suv'] as const) {
      const mine = cars.filter((c) => c.shape === shape)
      if (!mine.length) continue
      const level = (detail: 0 | 1) => {
        const geometry = carGeometry(shape, detail), mesh = new InstancedMesh(geometry, material, mine.length)
        geometry.setAttribute('body', new InstancedBufferAttribute(new Float32Array(mine.length * 3), 3))
        mine.forEach((car, i) => this.stand(mesh, i, car))
        mesh.castShadow = mesh.receiveShadow = true
        mesh.computeBoundingSphere()
        this.add(mesh)
        return mesh
      }
      this.rows.push({ cars: mine, near: low ? null : level(1), far: level(0) })
    }
    const patch = new InstancedMesh(new PlaneGeometry(2.3, 4.7).rotateX(-Math.PI / 2), shade(), cars.length)
    cars.forEach((car, i) => patch.setMatrixAt(i, place(car, ground + 0.028)))
    patch.computeBoundingSphere()
    this.add(patch)
  }

  private stand(mesh: InstancedMesh, i: number, car: ParkedCar) {
    const body = mesh.geometry.getAttribute('body') as InstancedBufferAttribute
    mesh.setMatrixAt(i, place(car, this.ground))
    paints[Math.floor(car.paint * paints.length)].toArray(body.array, i * 3)
    mesh.instanceMatrix.needsUpdate = body.needsUpdate = true
  }

  /** Full detail for the cars you can walk up to, the light version for the rest. */
  update(camera: Camera) {
    if (camera.position.distanceToSquared(this.seen) < 9) return
    this.seen.copy(camera.position)
    for (const { cars, near, far } of this.rows) {
      if (!near) continue
      let a = 0, b = 0
      for (const car of cars) if (Math.hypot(car.x - this.seen.x, this.seen.y, car.z - this.seen.z) < 26) this.stand(near, a++, car); else this.stand(far, b++, car)
      near.count = a; far.count = b; near.visible = a > 0; far.visible = b > 0
    }
  }

  dispose() { for (const c of this.children) { const mesh = c as InstancedMesh; mesh.geometry.dispose(); (mesh.material as Material).dispose(); mesh.dispose() } }
}
