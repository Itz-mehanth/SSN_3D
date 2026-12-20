import { useMemo, type RefObject } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import { Group, Mesh } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { rideableProfiles, type RideableKind, type RideableState } from './rideables'

export function RideableModel({ id, vehicles, height }: {
  id: RideableKind
  vehicles: RefObject<RideableState[]>
  height: (x: number, z: number) => number
}) {
  const profile = rideableProfiles[id]
  const { scene } = useLoader(GLTFLoader, `${import.meta.env.BASE_URL}world/vehicles/${profile.model}`)
  const rig = useMemo(() => {
    const root = new Group()
    const body = scene.clone()
    root.add(body)
    body.traverse(part => {
      if (part instanceof Mesh) {
        part.castShadow = true
        part.receiveShadow = true
      }
    })

    const pivot = (name: string, parent: Group, x: number, y: number, z: number) => {
      const joint = new Group()
      joint.position.set(x, y, z)
      parent.add(joint)
      const part = root.getObjectByName(name)
      if (part) joint.attach(part)
      return joint
    }
    const steeringAxis = id === 'bicycle' ? 0.42 : 0.49
    const steering = pivot('front', root, 0, 0, steeringAxis)
    const front = pivot('wheel', steering, 0, profile.wheelRadius, profile.wheelbase / 2 - steeringAxis)
    const rear = pivot('rear', root, 0, profile.wheelRadius, -profile.wheelbase / 2)
    const crank = pivot('crank', root, 0, profile.peg[1], profile.peg[2])
    return { root, steering, front, rear, crank }
  }, [scene, id, profile])

  useFrame(() => {
    const vehicle = vehicles.current.find(item => item.id === id)
    rig.root.visible = Boolean(vehicle)
    if (!vehicle) return
    const lean = vehicle.occupied ? vehicle.lean : 0
    const ground = vehicle.suspensionHeight ?? height(vehicle.x,vehicle.z)
    rig.root.position.set(vehicle.x, ground + profile.wheelRadius * (1 - Math.cos(lean)), vehicle.z)
    rig.root.rotation.set(vehicle.pitch, vehicle.yaw, lean, 'YXZ')
    rig.steering.rotation.y = vehicle.steer
    rig.front.rotation.x = vehicle.wheelAngle
    rig.rear.rotation.x = vehicle.wheelAngle
    rig.crank.rotation.x = vehicle.crankAngle
  })
  return <primitive object={rig.root} />
}
