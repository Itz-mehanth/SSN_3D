import { Component, useEffect, useMemo, type ReactNode } from 'react'
import { useLoader } from '@react-three/fiber'
import { Color, Mesh, MeshStandardMaterial, type Material } from 'three'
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
  const {model,ownedMaterials} = useMemo(() => {
    const copy = scene.clone()
    const ownedMaterials: Material[] = []
    const cache = new Map<Material, Map<string, Material>>()
    const warmStone = new Color('#e4d8c2')
    const glassTint = new Color('#7395ad')
    copy.traverse((node) => {
      if (!(node instanceof Mesh)) return
      node.visible = (!placement.prefix || node.name.startsWith(placement.prefix)) && !placement.omit.includes(node.name)
      const tune = (material: Material) => {
        if (!(material instanceof MeshStandardMaterial)) return material
        const name = (node.name + ' ' + material.name).toLowerCase()
        // Avoid modifying foliage, signage, solar panels, water or unknown materials.
        const protectedSurface = /leaf|foliage|flower|vine|bougainvillea|grass|lawn|water|solar|sign|logo|text/.test(name)
        const role = protectedSurface ? '' : /glass|glazing|window/.test(name) && !/frame|mullion/.test(name) ? 'glass'
          : /concrete|plaster|stucco|stone|cement/.test(name) ? 'stone'
          : /asphalt|paving|pavement/.test(name) ? 'paving' : ''
        if (!role) return material
        const variants = cache.get(material) ?? new Map<string, Material>()
        cache.set(material, variants)
        const existing = variants.get(role)
        if (existing) return existing
        const tuned = material.clone()
        if (role === 'glass') {
          if (!tuned.map) tuned.color.lerp(glassTint, /career development|cdc/i.test(placement.label) ? .45 : .18)
          tuned.roughness = Math.min(.38, Math.max(.19, tuned.roughness))
          tuned.metalness = Math.min(tuned.metalness, .28)
        } else {
          if (!tuned.map && role === 'stone') tuned.color.lerp(warmStone, .09)
          tuned.roughness = Math.max(tuned.roughness, role === 'stone' ? .78 : .88)
          tuned.metalness = Math.min(tuned.metalness, .05)
        }
        variants.set(role, tuned)
        ownedMaterials.push(tuned)
        return tuned
      }
      node.material = Array.isArray(node.material) ? node.material.map(tune) : tune(node.material)
      node.castShadow = node.visible
      node.receiveShadow = node.visible
    })
    return {model:copy,ownedMaterials}
  }, [scene, placement])
  useEffect(()=>()=>{for(const material of ownedMaterials)material.dispose()},[ownedMaterials])
  return (
    <group name={placement.label} position={[placement.center[0], 0.17, placement.center[1]]}
      rotation-y={placement.yaw} scale={placement.scale}>
      <primitive object={model} position={[-placement.pivot[0], -placement.pivot[1], -placement.pivot[2]]} />
    </group>
  )
}
