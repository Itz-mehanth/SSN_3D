import { Component, useMemo, type ReactNode } from 'react'
import { useLoader } from '@react-three/fiber'
import { Mesh, MeshStandardMaterial } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { Point } from './campus-scene'

export interface BuildingModel {
  file: string
  label: string
  center: Point
  yaw: number
  pivot: [number, number, number]
  scale: [number, number, number]
  envelope: Point[]
  collisions?: Point[][]
  prefix?: string
  omit: string[]
}

export class ExteriorFallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export function CampusExterior({ placement }: { placement: BuildingModel }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}world/campus-models/${placement.file}`,
    (loader) => loader.setMeshoptDecoder(MeshoptDecoder))
  const model = useMemo(() => {
    const copy = scene.clone()
    copy.traverse((node) => {
      if (!(node instanceof Mesh)) return
      node.visible = (!placement.prefix || node.name.startsWith(placement.prefix)) && !placement.omit.includes(node.name)
      if (/career development|cdc/i.test(placement.label)) {
        const tune = (material: import('three').Material) => {
          if (!(material instanceof MeshStandardMaterial)) return material
          const name = node.name + ' ' + material.name
          if (!/glass|glazing|window/i.test(name)) return material
          const glass = material.clone()
          glass.color.set('#668bb0')
          glass.roughness = 0.16
          glass.metalness = 0.55
          glass.envMapIntensity = 1.15
          return glass
        }
        node.material = Array.isArray(node.material) ? node.material.map(tune) : tune(node.material)
      }
      node.castShadow = node.visible
      node.receiveShadow = node.visible
    })
    return copy
  }, [scene, placement])
  return (
    <group name={placement.label} position={[placement.center[0], 0.17, placement.center[1]]}
      rotation-y={placement.yaw} scale={placement.scale}>
      <primitive object={model} position={[-placement.pivot[0], -placement.pivot[1], -placement.pivot[2]]} />
    </group>
  )
}
