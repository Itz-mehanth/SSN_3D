import { BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, DoubleSide, Mesh, MeshStandardMaterial, SphereGeometry, Vector3, type Object3D } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { KenneySkinId } from './multiplayer/types'

type Piece = { bone: string; geometry: () => BufferGeometry[]; color?: string; at: [number, number, number]; lap?: boolean }
const at = (g: BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z)
const hair = { 'skater-feminine': '#15100f', 'cyborg-feminine': '#1c1210' }

/** Bags, long hair and coat tails. Sizes are metres, measured from the named bone, facing +Z. */
const backpack = (color: string): Piece[] => [
  { bone: 'Chest', color, at: [0, 0.06, -0.17], geometry: () => [new SphereGeometry(0.16, 14, 10).scale(0.95, 1.28, 0.56), at(new BoxGeometry(0.2, 0.15, 0.05), 0, -0.09, -0.085)] },
]
const skirt = (length: number, flare: number, color?: string): Piece => ({ bone: 'Hips', color, lap: true, at: [0, 0.135, 0.01], geometry: () => [new CylinderGeometry(0.158, 0.17 + flare, length, 24, 9, true).scale(1.14, 1, 0.98).translate(0, -length / 2, 0)] })
const pieces: Record<KenneySkinId, Piece[]> = {
  'skater-masculine': backpack('#2d3b52'),
  'skater-feminine': [skirt(0.5, 0.1), { bone: 'Head', color: hair['skater-feminine'], at: [0, 0, 0], geometry: () => [0, 1, 2, 3, 4, 5].map((i) => at(new SphereGeometry(0.052 - i * 0.004, 10, 7).scale(1, 1.05, 0.85), Math.sin(i * 2.6) * 0.006, 0.06 - i * 0.068, -0.165 + (i < 2 ? i * 0.004 : 0.008))) }],
  adventurer: [],
  'cyborg-feminine': [...backpack('#8c2f4b'), { bone: 'Head', color: hair['cyborg-feminine'], at: [0, 0, 0], geometry: () => [at(new SphereGeometry(0.055, 10, 8), 0, 0.27, -0.17), at(new CapsuleGeometry(0.042, 0.2, 4, 10).rotateX(0.25), 0, 0.15, -0.235)] }],
  'criminal-masculine': [skirt(0.52, 0.085, '#eef1f4')],
}

/** The same cloth on someone seated: along the thighs to the knee, then hanging in front of the chair. Below the waist only, facing +Z. */
export function lap(standing: ArrayLike<number>) {
  const waist = 0.09, thigh = 0.28, slope = 0.24, bend = 0.06, seated = new Float32Array(standing.length)
  // The middle of the cloth and the way it runs, step by step from the waist to the hem.
  const line: { y: number; z: number; a: number }[] = [{ y: 0, z: 0, a: Math.PI / 2 }], step = 0.01
  const ease = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t) }
  for (let d = step; d < 0.8; d += step) {
    const last = line[line.length - 1], a = Math.PI / 2 + (slope - Math.PI / 2) * ease((d - waist + bend) / (2 * bend)) + (Math.PI / 2 - slope) * ease((d - waist - thigh + bend) / (2 * bend))
    line.push({ y: last.y - Math.sin(a) * step, z: last.z + Math.cos(a) * step, a })
  }
  for (let i = 0; i < standing.length; i += 3) {
    const d = Math.max(0, -standing[i + 1]), { y, z, a } = line[Math.min(line.length - 1, Math.round(d / step))]
    // Cloth over a lap is flatter than cloth around standing legs, and no wider than the knees.
    const flat = 1 - 0.42 * ease(d / 0.16), across = standing[i + 2] * flat
    seated[i] = standing[i] * (1 - 0.18 * ease((d - 0.1) / 0.3)); seated[i + 1] = y + Math.cos(a) * across; seated[i + 2] = z + Math.sin(a) * across
  }
  return seated
}

/** Attaches an outfit's extra shapes to the skeleton while it is still in its rest pose. */
export function dress(model: Object3D, skin: KenneySkinId, cloth: Color) {
  const made: { dispose: () => void }[] = [], laps: Mesh[] = [], origin = new Vector3()
  model.updateMatrixWorld(true)
  for (const piece of pieces[skin] ?? []) {
    const bone = model.getObjectByName(piece.bone)
    if (!bone) continue
    const geometry = mergeGeometries(piece.geometry())!, material = new MeshStandardMaterial({ roughness: 0.86, side: DoubleSide })
    if (piece.color) material.color.set(piece.color)
    else material.color = cloth // Shared, so it follows the player's colour.
    if (piece.lap) {
      const bent = geometry.clone().setAttribute('position', new BufferAttribute(lap(geometry.getAttribute('position').array), 3))
      bent.computeVertexNormals()
      geometry.morphAttributes = { position: [bent.getAttribute('position') as BufferAttribute], normal: [bent.getAttribute('normal') as BufferAttribute] }
      bent.dispose()
    }
    const mesh = new Mesh(geometry, material)
    if (piece.lap) laps.push(mesh)
    bone.getWorldPosition(origin)
    mesh.position.set(...piece.at).add(origin); mesh.castShadow = true
    model.add(mesh); mesh.updateMatrixWorld(true)
    // `model` is scaled, so place the mesh in world space first and let attach() work out the rest.
    model.remove(mesh); mesh.updateMatrixWorld(true); bone.attach(mesh)
    made.push(geometry, material)
  }
  return { sit: (amount: number) => { for (const mesh of laps) mesh.morphTargetInfluences![0] = amount }, dispose: () => made.forEach((m) => m.dispose()) }
}
