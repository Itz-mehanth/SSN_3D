import { BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector3, type Material } from 'three'
import type { RideRig } from './vehicle-models'

export type Bucket = 'paint' | 'gloss' | 'matte' | 'brake' | 'head' | 'wheel'
export interface Baked { parts: Partial<Record<Bucket, BufferGeometry>>; wheels: { at: Vector3; front: boolean }[] }

/** Flattens a detailed vehicle into a few meshes, so any number of them can share the same draw calls. */
export function bake(rig: RideRig): Baked {
  const sets = new Map<Bucket, { position: number[]; normal: number[]; color: number[] }>(), point = new Vector3(), normal = new Vector3(), color = new Color()
  const add = (mesh: Mesh, base: Matrix4, forced?: Bucket) => {
    const geometry = mesh.geometry, p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), index = geometry.index, materials = [mesh.material].flat() as Material[]
    const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: index ? index.count : p.count, materialIndex: 0 }]
    const matrix = new Matrix4().multiplyMatrices(base, mesh.matrixWorld), turn = new Matrix4().extractRotation(matrix)
    for (const group of groups) {
      const m = materials[group.materialIndex ?? 0] ?? materials[0] // a box has six groups even with one material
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
