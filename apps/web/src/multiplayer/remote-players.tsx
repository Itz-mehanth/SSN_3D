import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import { Box3, CanvasTexture, Group, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { PlayerCharacter, type PlayerPose } from '../player-character'
import type { MultiplayerManager } from './network'
import { lerpAngle } from './types'

const carUrl = `${import.meta.env.BASE_URL}vehicles/race-car-01.glb`
const TELEPORT_DISTANCE_M = 15

function makeLabelTexture(name: string, accent: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'rgba(24, 43, 36, 0.86)'
  ctx.beginPath()
  ctx.roundRect(10, 10, canvas.width - 20, canvas.height - 20, 22)
  ctx.fill()
  ctx.strokeStyle = 'rgba(235, 242, 224, 0.5)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(34, 32, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f5f6ee'
  ctx.font = '600 22px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(name.slice(0, 16), 50, 33, 182)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function RemoteVehicle({
  carGroupRef,
  wheelsRef,
  color,
}: {
  carGroupRef: React.RefObject<Group | null>
  wheelsRef: React.MutableRefObject<Group[]>
  color: string
}) {
  const { scene } = useLoader(GLTFLoader, carUrl)
  const { model, wheels } = useMemo(() => {
    const root = new Group()
    const body = scene.clone()
    root.add(body)
    root.updateMatrixWorld(true)
    root.traverse((obj) => {
      if (!(obj instanceof Mesh)) return
      obj.castShadow = true
      obj.receiveShadow = true
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      const next = mats.map((m) => {
        if (m instanceof MeshStandardMaterial && /body|paint|car/i.test(obj.name + ' ' + m.name)) {
          const copy = m.clone()
          copy.color.set(color)
          return copy
        }
        return m
      })
      obj.material = Array.isArray(obj.material) ? next : next[0]
    })
    const wheelList = ['FL', 'FR', 'RL', 'RR'].flatMap((corner) => {
      const tire = root.getObjectByName(`Wheel_${corner}`)
      if (!tire) return []
      const pivot = new Group()
      new Box3().setFromObject(tire, true).getCenter(pivot.position)
      root.add(pivot)
      pivot.attach(tire)
      return [pivot]
    })
    return { model: root, wheels: wheelList }
  }, [scene, color])

  useEffect(() => {
    wheelsRef.current = wheels
  }, [wheels, wheelsRef])

  return (
    <group ref={carGroupRef} visible={false}>
      <primitive object={model} />
    </group>
  )
}

function RemotePlayerItem({
  id,
  name,
  shirtColor,
  carColor,
  manager,
}: {
  id: string
  name: string
  shirtColor: string
  carColor: string
  manager: MultiplayerManager
}) {
  const poseRef = useRef<PlayerPose>({ x: 0, y: -100, z: 0, yaw: 0, speed: 0 })
  const carGroupRef = useRef<Group | null>(null)
  const wheelsRef = useRef<Group[]>([])
  const labelRef = useRef<import('three').Sprite>(null)
  const labelTexture = useMemo(() => makeLabelTexture(name, shirtColor), [name, shirtColor])

  useEffect(() => () => labelTexture.dispose(), [labelTexture])

  useFrame((_, delta) => {
    const remote = manager.players.get(id)
    if (!remote) return
    const dt = Math.min(delta, 0.1)
    const alpha = 1 - Math.exp(-dt * 12)
    const { target, current } = remote

    const dist = Math.hypot(target.x - current.x, target.z - current.z)
    if (dist > TELEPORT_DISTANCE_M) {
      current.x = target.x
      current.y = target.y
      current.z = target.z
      current.yaw = target.yaw
      current.speed = target.speed
    } else {
      current.x += (target.x - current.x) * alpha
      current.y += (target.y - current.y) * alpha
      current.z += (target.z - current.z) * alpha
      current.yaw = lerpAngle(current.yaw, target.yaw, alpha)
      current.speed += (target.speed - current.speed) * alpha
    }

    poseRef.current = {
      x: current.x,
      y: current.y,
      z: current.z,
      yaw: current.yaw,
      speed: current.speed,
      airborne: target.airborne,
      seated: target.seated,
    }

    const v = target.vehicle
    if (carGroupRef.current) {
      carGroupRef.current.visible = Boolean(v?.active)
      if (v?.active) {
        const vDist = Math.hypot(v.x - current.carX, v.z - current.carZ)
        if (vDist > TELEPORT_DISTANCE_M) {
          current.carX = v.x
          current.carY = v.y
          current.carZ = v.z
          current.carYaw = v.yaw
          current.carSpeed = v.speed
        } else {
          current.carX += (v.x - current.carX) * alpha
          current.carY += (v.y - current.carY) * alpha
          current.carZ += (v.z - current.carZ) * alpha
          current.carYaw = lerpAngle(current.carYaw, v.yaw, alpha)
          current.carSpeed += (v.speed - current.carSpeed) * alpha
        }
        carGroupRef.current.position.set(current.carX, current.carY + 0.002, current.carZ)
        carGroupRef.current.rotation.y = current.carYaw
        for (const wheel of wheelsRef.current) {
          wheel.rotation.x += (current.carSpeed * dt) / 0.34
        }
      }
    }

    if (labelRef.current) {
      const lx = target.mode === 'drive' && v?.active ? current.carX : current.x
      const ly = target.mode === 'drive' && v?.active ? current.carY + 2.2 : current.y + 2.25
      const lz = target.mode === 'drive' && v?.active ? current.carZ : current.z
      labelRef.current.position.set(lx, ly, lz)
      labelRef.current.visible = ly > -20
    }
  })

  return (
    <>
      <PlayerCharacter pose={poseRef} shirtColor={shirtColor} />
      <Suspense fallback={null}>
        <RemoteVehicle carGroupRef={carGroupRef} wheelsRef={wheelsRef} color={carColor} />
      </Suspense>
      <sprite ref={labelRef} scale={[2.3, 0.58, 1]} raycast={() => null}>
        <spriteMaterial map={labelTexture} transparent depthTest={false} />
      </sprite>
    </>
  )
}

export function RemotePlayers({
  manager,
  players,
}: {
  manager: MultiplayerManager
  players: { id: string; name: string; shirtColor: string }[]
}) {
  return (
    <>
      {players.map((p) => {
        const full = manager.players.get(p.id)
        const carColor = full?.target.appearance.carColor ?? '#2f6b88'
        return (
          <RemotePlayerItem
            key={p.id}
            id={p.id}
            name={p.name}
            shirtColor={p.shirtColor}
            carColor={carColor}
            manager={manager}
          />
        )
      })}
    </>
  )
}
