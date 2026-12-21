import { Component, useEffect, useMemo, type ReactNode } from 'react'
import { useLoader } from '@react-three/fiber'
import { Color, DataTexture, EquirectangularReflectionMapping, Mesh, MeshStandardMaterial, SRGBColorSpace, type Material } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { Point } from './campus-scene'
import { applyFountainFoliage, fountainFoliageTexture } from './fountain-foliage'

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
  glassMaterials?: string[]
}

// Small offline reflection for the CDC's tinted panes. The soft horizon and
// cloud bands give the opaque GLB glass a view-dependent response.
function campusGlassEnvironment() {
  const width = 256, height = 128
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) {
    const elevation = Math.sin(Math.PI * ((y + .5) / height - .5))
    const sky = Math.max(0, elevation)
    for (let x = 0; x < width; x++) {
      const angle = (x + .5) / width * Math.PI * 2
      const horizon = .02 + .015 * Math.sin(angle * 7) + .009 * Math.sin(angle * 19)
      const treeLine = Math.min(1, Math.max(0, (elevation - horizon) * 27))
      const cloud = Math.max(0, Math.cos(angle * 5 + sky * 13) * Math.sin(angle * 3 - sky * 17) - .22)
        * Math.min(1, sky * 7) * (1 - sky)
      const offset = (y * width + x) * 4
      pixels[offset] = 26 + treeLine * (78 - sky * 52 + cloud * 145)
      pixels[offset + 1] = 44 + treeLine * (105 - sky * 46 + cloud * 99)
      pixels[offset + 2] = 32 + treeLine * (181 + sky * 5 + cloud * 44)
      pixels[offset + 3] = 255
    }
  }
  const texture = new DataTexture(pixels, width, height)
  texture.mapping = EquirectangularReflectionMapping
  texture.colorSpace = SRGBColorSpace
  texture.needsUpdate = true
  return texture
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

export function CampusExterior({ placement, night = false }: { placement: BuildingModel; night?: boolean }) {
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}world/campus-models/${placement.file}`,
    (loader) => loader.setMeshoptDecoder(MeshoptDecoder))
  const {model,ownedMaterials,glazing,environment,foliageDetail} = useMemo(() => {
    const copy = scene.clone()
    const ownedMaterials: Material[] = []
    const cache = new Map<Material, Map<string, Material>>()
    const warmStone = new Color('#e4d8c2')
    const glassTint = new Color('#7395ad')
    const glazing: MeshStandardMaterial[] = []
    const environment = placement.glassMaterials?.length ? campusGlassEnvironment() : undefined
    const foliageDetail = /^ssn-(water-fountain|clock-tower)-sculta-/.test(placement.file) ? fountainFoliageTexture() : undefined
    const blueTint = new Color('#536591')
    copy.traverse((node) => {
      if (!(node instanceof Mesh)) return
      node.visible = (!placement.prefix || node.name.startsWith(placement.prefix)) && !placement.omit.includes(node.name)
      const tune = (material: Material) => {
        if (!(material instanceof MeshStandardMaterial)) return material
        const coatedGlass = placement.glassMaterials?.includes(material.name)
        const fountainPlant = foliageDetail && /^(leaf[1-4]|flower[1-4]?)$/.test(material.name)
        const name = (node.name + ' ' + material.name).toLowerCase()
        // Avoid modifying foliage, signage, solar panels, water or unknown materials.
        const protectedSurface = /leaf|foliage|flower|vine|bougainvillea|grass|lawn|water|solar|sign|logo|text/.test(name)
        const role = fountainPlant ? 'fountainPlant' : coatedGlass ? 'coatedGlass' : protectedSurface ? '' : /glass|glazing|window/.test(name) && !/frame|mullion/.test(name) ? 'glass'
          : /concrete|plaster|stucco|stone|cement/.test(name) ? 'stone'
          : /asphalt|paving|pavement/.test(name) ? 'paving' : ''
        if (!role) return material
        const variants = cache.get(material) ?? new Map<string, Material>()
        cache.set(material, variants)
        const existing = variants.get(role)
        if (existing) return existing
        const tuned = material.clone()
        if (role === 'fountainPlant' && foliageDetail) {
          applyFountainFoliage(tuned, foliageDetail)
        } else if (role === 'coatedGlass' && environment) {
          tuned.color.multiply(blueTint)
          tuned.roughness = .23
          tuned.metalness = .52
          tuned.envMap = environment
          glazing.push(tuned)
        } else if (role === 'glass') {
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
    return {model:copy,ownedMaterials,glazing,environment,foliageDetail}
  }, [scene, placement])
  useEffect(() => {
    for (const material of glazing) material.envMapIntensity = night ? .16 : 1.1
  }, [glazing, night])
  useEffect(() => () => {
    for (const material of ownedMaterials) material.dispose()
    environment?.dispose()
    foliageDetail?.dispose()
  }, [ownedMaterials, environment, foliageDetail])
  return (
    <group name={placement.label} position={[placement.center[0], 0.17, placement.center[1]]}
      rotation-y={placement.yaw} scale={placement.scale}>
      <primitive object={model} position={[-placement.pivot[0], -placement.pivot[1], -placement.pivot[2]]} />
    </group>
  )
}
