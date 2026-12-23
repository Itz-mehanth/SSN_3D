import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import {
  AnimationMixer, Box3, BoxGeometry, BufferAttribute, BufferGeometry, Color, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion,
  SkinnedMesh, SRGBColorSpace, TextureLoader, Vector3, type Material,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { studentMaterial } from '../player-character'
import { createRiderRig } from '../rider-pose'
import type { RideId } from '../rides'
import { buildRide, driveRig, type RideRig } from '../vehicle-models'
import { litByLamps } from '../world/night'
import { live } from './live'

type Bucket = 'paint' | 'gloss' | 'matte' | 'brake' | 'head' | 'wheel'
interface Baked { parts: Partial<Record<Bucket, BufferGeometry>>; wheels: { at: Vector3; front: boolean }[] }

/** Flattens a detailed vehicle into a few meshes, so any number of them can share the same draw calls. */
function bake(rig: RideRig): Baked {
  const sets = new Map<Bucket, { position: number[]; normal: number[]; color: number[] }>(), point = new Vector3(), normal = new Vector3(), color = new Color()
  const add = (mesh: Mesh, base: Matrix4, forced?: Bucket) => {
    const geometry = mesh.geometry, p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), index = geometry.index, materials = [mesh.material].flat() as Material[]
    const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: index ? index.count : p.count, materialIndex: 0 }]
    const matrix = new Matrix4().multiplyMatrices(base, mesh.matrixWorld), turn = new Matrix4().extractRotation(matrix)
    for (const group of groups) {
      const m = materials[group.materialIndex ?? 0]
      if (!(m instanceof MeshStandardMaterial) || m.map || m.transparent) continue
      const bucket: Bucket = forced ?? (m instanceof MeshPhysicalMaterial ? 'paint' : rig.lamps.brake.includes(m) ? 'brake' : rig.lamps.head.includes(m) ? 'head' : m.roughness < 0.5 ? 'gloss' : 'matte')
      const set = sets.get(bucket) ?? { position: [], normal: [], color: [] }; sets.set(bucket, set)
      color.copy(bucket === 'paint' ? new Color('#fff') : m.color)
      for (let i = group.start; i < group.start + group.count; i++) {
        const v = index ? index.getX(i) : i
        point.fromBufferAttribute(p, v).applyMatrix4(matrix); normal.fromBufferAttribute(n, v).applyMatrix4(turn).normalize()
        set.position.push(point.x, point.y, point.z); set.normal.push(normal.x, normal.y, normal.z); set.color.push(color.r, color.g, color.b)
      }
    }
  }
  rig.root.updateMatrixWorld(true)
  const spinning = new Set<Mesh>()
  rig.wheels.forEach((w, i) => { const inverse = w.spin.matrixWorld.clone().invert(); w.spin.traverse((o) => { if (o instanceof Mesh) { spinning.add(o); if (i === rig.wheels.length - 1) add(o, inverse, 'wheel') } }) })
  rig.root.traverse((o) => { if (o instanceof Mesh && !spinning.has(o)) add(o, new Matrix4()) })
  const parts: Baked['parts'] = {}
  for (const [bucket, set] of sets) { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(set.position), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(set.normal), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(set.color), 3)); parts[bucket] = g }
  return { parts, wheels: rig.wheels.map((w) => ({ at: w.steer.position.clone(), front: w.front })) }
}

/** A seated driver frozen into plain geometry: autos have no doors to hide an empty seat. */
function useDriver() {
  const base = `${import.meta.env.BASE_URL}characters/`
  const [body, idle] = useLoader(GLTFLoader, [`${base}kenney/models/character-medium.glb`, `${base}kenney/animations/idle.glb`])
  const map = useLoader(TextureLoader, `${base}students/adventurer.webp`)
  return useMemo(() => {
    map.flipY = false; map.colorSpace = SRGBColorSpace
    const model = clone(body.scene), root = new Group(), box = new Box3().setFromObject(model), scale = 1.72 / (box.max.y - box.min.y)
    model.scale.setScalar(scale); model.position.set(-(box.max.x + box.min.x) / 2 * scale, -box.min.y * scale, 0); root.add(model)
    const mixer = new AnimationMixer(model), clip = idle.animations.find((a) => /idle/i.test(a.name)); if (clip) { mixer.clipAction(clip).play(); mixer.update(0.3) }
    root.updateMatrixWorld(true); createRiderRig(model).apply(root, { id: 'auto', steer: 0, lean: 0, crank: 0, blend: 1 }); root.updateMatrixWorld(true)
    const position: number[] = [], uv: number[] = [], v = new Vector3()
    model.traverse((o) => { if (!(o instanceof SkinnedMesh)) return; o.skeleton.update(); const p = o.geometry.getAttribute('position'), t = o.geometry.getAttribute('uv'), index = o.geometry.index, count = index ? index.count : p.count; for (let i = 0; i < count; i++) { const k = index ? index.getX(i) : i; v.fromBufferAttribute(p, k); o.applyBoneTransform(k, v); v.applyMatrix4(o.matrixWorld); position.push(v.x, v.y, v.z); uv.push(t.getX(k), t.getY(k)) } })
    const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); geometry.computeVertexNormals()
    return { geometry, material: studentMaterial(map, { value: new Color('#b08a54') }) }
  }, [body, idle, map])
}

const matrix = new Matrix4(), local = new Matrix4(), position = new Vector3(), one = new Vector3(1, 1, 1), none = new Matrix4().makeScale(0, 0, 0), turn = new Quaternion(), euler = new Euler(), tone = new Color()

export function TrafficView({ height, night, shadows }: { height: (x: number, z: number) => number; night: boolean; shadows: boolean }) {
  const driver = useDriver(), group = useRef<Group>(null), blink = useRef(0)
  const fleet = useMemo(() => {
    const materials: Record<Bucket, Material> = {
      paint: litByLamps(new MeshStandardMaterial({ roughness: 0.32, metalness: 0.15 })), gloss: litByLamps(new MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.4 })), matte: litByLamps(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })),
      brake: new MeshBasicMaterial({ color: '#ff2a22' }), head: new MeshBasicMaterial({ color: '#fff6dc' }), wheel: litByLamps(new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.15 })),
    }
    const kinds = (['hatch', 'auto', 'bus'] as RideId[]).flatMap((ride) => {
      const cars = live.traffic.filter((c) => c.ride === ride && !c.security); if (!cars.length) return []
      const rig = buildRide(ride, '#ffffff'), { parts, wheels } = bake(rig); rig.dispose()
      const meshes = (Object.keys(parts) as Bucket[]).map((bucket) => {
        const mesh = new InstancedMesh(parts[bucket]!, materials[bucket], cars.length * (bucket === 'wheel' ? wheels.length : 1)); mesh.frustumCulled = false; mesh.castShadow = shadows && bucket !== 'brake' && bucket !== 'head' && bucket !== 'gloss'; mesh.receiveShadow = bucket === 'paint'
        if (bucket === 'paint') cars.forEach((c, i) => mesh.setColorAt(i, tone.set(ride === 'auto' ? '#f2b41b' : ride === 'bus' ? '#eeb51c' : c.color)))
        if (bucket === 'brake') cars.forEach((_, i) => mesh.setColorAt(i, tone.set('#333')))
        return { bucket, mesh }
      })
      if (ride === 'auto') { const mesh = new InstancedMesh(driver.geometry, driver.material, cars.length); mesh.frustumCulled = false; meshes.push({ bucket: 'matte', mesh }) }
      return [{ ride, cars, wheels, meshes, radius: ride === 'bus' ? 0.48 : ride === 'auto' ? 0.205 : 0.31 }]
    })
    const patrol = buildRide('hatch', '#f2f4f5')
    const lights = [-1, 1].map((s) => { const m = new Mesh(new BoxGeometry(0.42, 0.11, 0.2), new MeshStandardMaterial({ color: s < 0 ? '#c4161c' : '#1547c9', emissive: s < 0 ? '#ff1d1d' : '#2f6bff', emissiveIntensity: 0.3 })); m.position.set(s * 0.24, 1.6, -0.35); patrol.root.add(m); return m.material as MeshStandardMaterial })
    const stripe = litByLamps(new MeshStandardMaterial({ color: '#12305c', roughness: 0.5 })); for (const s of [-1, 1]) { const m = new Mesh(new BoxGeometry(0.012, 0.15, 1.95), stripe); m.position.set(s * 0.866, 0.68, -0.2); patrol.root.add(m) }
    return { kinds, patrol, lights, materials, stripe }
  }, [driver, shadows])
  useEffect(() => () => { fleet.kinds.forEach((k) => k.meshes.forEach(({ mesh }) => { mesh.geometry.dispose(); mesh.dispose() })); Object.values(fleet.materials).forEach((m) => m.dispose()); fleet.patrol.dispose(); fleet.lights.forEach((m) => m.dispose()); fleet.stripe.dispose() }, [fleet])

  useFrame(({ camera }, dt) => {
    blink.current += dt
    for (const kind of fleet.kinds) {
      kind.cars.forEach((car, i) => {
        // A car right on top of the camera would fill the screen with its inside.
        if (car.visible && Math.hypot(car.x - camera.position.x, car.z - camera.position.z) > (car.ride === 'bus' ? 4.6 : 2.3)) { position.set(car.x, height(car.x, car.z) + (car.ride === 'auto' ? Math.sin(blink.current * 55 + i) * 0.003 : 0), car.z); matrix.compose(position, turn.setFromEuler(euler.set(0, car.yaw, -car.steer * car.speed * 0.012, 'YXZ')), one) } else matrix.copy(none)
        for (const { bucket, mesh } of kind.meshes) {
          if (bucket !== 'wheel') { mesh.setMatrixAt(i, matrix); if (bucket === 'brake') mesh.setColorAt(i, tone.setScalar(car.braking ? 1 : night ? 0.45 : 0.22)); continue }
          kind.wheels.forEach((w, k) => { local.compose(w.at, turn.setFromEuler(euler.set((car.spin / kind.radius) % (Math.PI * 2), w.front ? car.steer : 0, 0, 'YXZ')), one); mesh.setMatrixAt(i * kind.wheels.length + k, local.premultiply(matrix)) })
        }
      })
      for (const { mesh } of kind.meshes) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true }
    }
    ;(fleet.materials.head as MeshBasicMaterial).color.setScalar(night ? 1 : 0.75)
    const guard = live.traffic.find((c) => c.security), { patrol, lights } = fleet
    patrol.root.visible = Boolean(guard?.visible)
    if (guard?.visible) {
      patrol.root.position.set(guard.x, height(guard.x, guard.z), guard.z); patrol.root.rotation.y = guard.yaw
      driveRig(patrol, { spin: guard.speed * dt, steer: guard.steer, braking: guard.braking, night, time: blink.current, signal: 0 })
      const on = live.heat >= 2; lights[0].emissiveIntensity = on && blink.current % 0.5 < 0.25 ? 6 : 0.3; lights[1].emissiveIntensity = on && blink.current % 0.5 >= 0.25 ? 6 : 0.3
    }
  })
  return <group ref={group}>{fleet.kinds.flatMap((k) => k.meshes.map(({ bucket, mesh }, i) => <primitive key={`${k.ride}-${bucket}-${i}`} object={mesh} dispose={null} />))}<primitive object={fleet.patrol.root} dispose={null} /></group>
}
