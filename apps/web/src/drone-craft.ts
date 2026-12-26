import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, type BufferGeometry, type Material } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export interface Craft { root: Group; props: Mesh[]; dispose: () => void }
/** A folding camera drone, drawn half as big again as a real one so it can be followed on screen. Its nose is +Z. */
export function buildDrone(): Craft {
  const root = new Group(), made: { dispose: () => void }[] = []
  const keep = <T extends { dispose: () => void }>(thing: T) => { made.push(thing); return thing }
  const add = (parts: BufferGeometry[], material: Material, at: [number, number, number] = [0, 0, 0]) => { const flat = parts.map((g) => g.toNonIndexed()), mesh = new Mesh(keep(mergeGeometries(flat)!), material); [...parts, ...flat].forEach((g) => g.dispose()); mesh.position.set(...at); mesh.castShadow = true; root.add(mesh); return mesh }
  const shell = keep(new MeshStandardMaterial({ color: '#d9dcdf', roughness: 0.38, metalness: 0.1 })), dark = keep(new MeshStandardMaterial({ color: '#23262b', roughness: 0.55 }))
  const lens = keep(new MeshStandardMaterial({ color: '#0b1016', roughness: 0.08, metalness: 0.4 })), blade = keep(new MeshStandardMaterial({ color: '#15171a', roughness: 0.6, transparent: true, opacity: 0.5, depthWrite: false }))
  const red = keep(new MeshStandardMaterial({ color: '#300', emissive: '#ff2a1a', emissiveIntensity: 2 })), green = keep(new MeshStandardMaterial({ color: '#030', emissive: '#2aff5a', emissiveIntensity: 2 }))
  add([new BoxGeometry(0.15, 0.075, 0.32), new BoxGeometry(0.11, 0.05, 0.24).translate(0, 0.055, -0.02), new SphereGeometry(0.074, 16, 10).scale(1, 0.52, 1.1).translate(0, 0.002, 0.16)], shell)
  const arms: BufferGeometry[] = [], hubs: [number, number, number][] = []
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const at: [number, number, number] = [x * 0.27, 0.05, z * 0.23]; hubs.push(at)
    arms.push(new BoxGeometry(0.25, 0.024, 0.034).rotateY(-x * z * 0.5).translate(x * 0.165, 0.012, z * 0.165), new CylinderGeometry(0.028, 0.032, 0.06, 12).translate(at[0], 0.03, at[2]), new BoxGeometry(0.014, 0.09, 0.014).translate(at[0], -0.045, at[2]))
  }
  add(arms, dark)
  add([new BoxGeometry(0.065, 0.055, 0.06).translate(0, -0.052, 0.17), new CylinderGeometry(0.021, 0.021, 0.02, 14).rotateX(Math.PI / 2).translate(0, -0.052, 0.207)], lens)
  add([new SphereGeometry(0.011, 8, 6).translate(-0.27, 0.0, 0.262)], red); add([new SphereGeometry(0.011, 8, 6).translate(0.27, 0.0, 0.262)], green)
  const props = hubs.map(([x, y, z]) => { const m = add([new BoxGeometry(0.3, 0.004, 0.026), new CylinderGeometry(0.15, 0.15, 0.002, 24)], blade, [x, y + 0.018, z]); m.castShadow = false; return m })
  root.scale.setScalar(1.5); root.visible = false
  return { root, props, dispose: () => made.forEach((m) => m.dispose()) }
}
