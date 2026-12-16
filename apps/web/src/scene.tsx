import { useLayoutEffect, useMemo } from 'react'
import { useLoader, useThree } from '@react-three/fiber'
import { Box3, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export type Preset = 'exported' | 'clay'
export interface MeshStats {
  meshes: number
  triangles: number
  materials: number
  size: number[]
}

export function clearFixture(url: string) {
  useLoader.clear(GLTFLoader, url)
}

export function FixtureScene({ url, preset, reset, onStats }: {
  url: string
  preset: Preset
  reset: number
  onStats: (stats: MeshStats) => void
}) {
  const { scene } = useLoader(GLTFLoader, url)
  const { camera, gl, invalidate, size } = useThree()
  const fixture = useMemo(() => {
    const model = scene.clone()
    const bounds = new Box3().setFromObject(model, true)
    const entries: { mesh: Mesh; material: Mesh['material'] }[] = []
    const materials = new Set<string>()
    let triangles = 0
    model.traverse((object) => {
      if (!(object instanceof Mesh)) return
      const { geometry, material } = object
      triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3
      for (const item of Array.isArray(material) ? material : [material]) materials.add(item.uuid)
      entries.push({ mesh: object, material })
      object.castShadow = true
      object.receiveShadow = true
    })
    return { model, bounds, entries, stats: {
      meshes: entries.length,
      triangles,
      materials: materials.size,
      size: bounds.getSize(new Vector3()).toArray(),
    } }
  }, [scene])

  useLayoutEffect(() => {
    const clay = preset === 'clay' ? new MeshStandardMaterial({ color: '#d4bd9c', roughness: 0.85 }) : undefined
    for (const { mesh, material } of fixture.entries) mesh.material = clay ?? material
    invalidate()
    return () => {
      for (const { mesh, material } of fixture.entries) mesh.material = material
      clay?.dispose()
    }
  }, [fixture, preset, invalidate])

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return
    const controls = new OrbitControls(camera, gl.domElement)
    controls.enablePan = false
    controls.maxPolarAngle = Math.PI / 2 - 0.03
    controls.target.copy(fixture.bounds.getCenter(new Vector3()))
    const direction = new Vector3(0.92, 0.57, 1.25).normalize()
    const right = new Vector3(0, 1, 0).cross(direction).normalize()
    const up = direction.clone().cross(right)
    const vertical = Math.tan(camera.fov * Math.PI / 360) * 0.78
    const horizontal = vertical * Math.max(1, size.width) / Math.max(1, size.height)
    const { min, max } = fixture.bounds
    let distance = 0
    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) {
          const corner = new Vector3(x, y, z).sub(controls.target)
          const frameDistance = Math.max(Math.abs(corner.dot(up)) / vertical, Math.abs(corner.dot(right)) / horizontal)
          distance = Math.max(distance, corner.dot(direction) + frameDistance)
        }
      }
    }
    const diameter = fixture.bounds.getSize(new Vector3()).length()
    camera.position.copy(controls.target).addScaledVector(direction, distance)
    controls.minDistance = diameter * 0.35
    controls.maxDistance = Math.max(diameter * 3.5, distance * 2)
    controls.update()
    controls.addEventListener('change', () => invalidate())
    invalidate()
    return () => controls.dispose()
  }, [camera, gl, fixture, reset, invalidate, size.width, size.height])

  useLayoutEffect(() => {
    onStats(fixture.stats)
  }, [fixture, onStats])

  const center = fixture.bounds.getCenter(new Vector3())
  return (
    <>
      <color attach="background" args={['#1e302f']} />
      <fog attach="fog" args={['#1e302f', 15, 34]} />
      <hemisphereLight args={['#e4f2eb', '#817a6e', 1.85]} />
      <directionalLight position={[3, 8, 6]} color="#fff1d7" intensity={2.1} castShadow
        shadow-mapSize={[1024, 1024]} shadow-camera-left={-8} shadow-camera-right={8}
        shadow-camera-top={8} shadow-camera-bottom={-8} shadow-normalBias={0.025} />
      <mesh rotation-x={-Math.PI / 2} position={[center.x, -0.025, center.z]} receiveShadow>
        <planeGeometry args={[90, 90]} />
        <meshStandardMaterial color="#263b38" roughness={1} />
      </mesh>
      <gridHelper args={[42, 42, '#667d72', '#526b61']} />
      <primitive object={fixture.model} />
    </>
  )
}
