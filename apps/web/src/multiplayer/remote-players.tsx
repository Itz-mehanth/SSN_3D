import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, SRGBColorSpace, type Group, type Sprite } from 'three'
import { asRide, type RideId } from '../rides'
import { driveRig, useRide, type RideRig } from '../vehicle-models'
import { PlayerCharacter, type PlayerPose } from '../player-character'
import type { MultiplayerManager } from './network'
import { lerpAngle, type AvatarId, type KenneySkinId } from './types'

const TELEPORT_DISTANCE_M = 15

function makeLabelTexture(name: string, accent: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
  ctx.beginPath()
  ctx.roundRect(10, 10, canvas.width - 20, canvas.height - 20, 22)
  ctx.fill()
  ctx.strokeStyle = 'rgba(118, 97, 164, 0.35)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(34, 32, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#16243a'
  ctx.font = '600 22px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(name.slice(0, 16), 50, 33, 182)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const test = current ? `${current} ${word}` : word
    if (ctx.measureText(test).width <= maxWidth) {
      current = test
    } else {
      if (current) lines.push(current)
      current = word.length > 22 ? word.slice(0, 22) : word
      if (lines.length >= 2) break
    }
  }
  if (current && lines.length < 3) lines.push(current)
  return lines.length ? lines : [text.slice(0, 22)]
}

function makeBubbleTexture(text: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.font = '600 22px system-ui, "Noto Sans Tamil", "Nirmala UI", sans-serif'
  const lines = wrapTextLines(ctx, text, 328)
  const boxH = Math.min(108, 34 + lines.length * 26)
  const boxY = 104 - boxH

  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)'
  ctx.beginPath()
  ctx.roundRect(14, boxY, canvas.width - 28, boxH, 20)
  ctx.fill()
  ctx.strokeStyle = 'rgba(118, 97, 164, 0.45)'
  ctx.lineWidth = 2.5
  ctx.stroke()

  // Speech tail
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)'
  ctx.beginPath()
  ctx.moveTo(180, 104)
  ctx.lineTo(192, 120)
  ctx.lineTo(204, 104)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#16243a'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  lines.forEach((line, i) => {
    ctx.fillText(line, canvas.width / 2, boxY + 26 + i * 26, 336)
  })

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function RemoteVehicle({ carGroupRef, rigRef, ride, color }: {
  carGroupRef: React.RefObject<Group | null>
  rigRef: React.MutableRefObject<RideRig | null>
  ride: RideId
  color: string
}) {
  const rig = useRide(ride, color)
  rigRef.current = rig
  return <group ref={carGroupRef} visible={false}><primitive object={rig.root} /></group>
}

function RemotePlayerItem({
  id,
  name,
  avatar,
  skinId,
  shirtColor,
  carColor,
  manager,
  onSelectPlayer,
}: {
  id: string
  name: string
  avatar: AvatarId
  skinId: KenneySkinId
  shirtColor: string
  carColor: string
  manager: MultiplayerManager
  onSelectPlayer?: (id: string) => void
}) {
  const poseRef = useRef<PlayerPose>({ x: 0, y: -100, z: 0, yaw: 0, speed: 0 })
  const carGroupRef = useRef<Group | null>(null)
  const rigRef = useRef<RideRig | null>(null)
  const [ride, setRide] = useState<RideId>('hatch')
  const labelRef = useRef<Sprite>(null)
  const bubbleRef = useRef<Sprite>(null)
  const bubbleTextRef = useRef('')
  const bubbleTexRef = useRef<CanvasTexture | null>(null)
  const labelTexture = useMemo(() => makeLabelTexture(name, shirtColor), [name, shirtColor])

  useEffect(() => () => {
    labelTexture.dispose()
    bubbleTexRef.current?.dispose()
  }, [labelTexture])

  useFrame(({ camera }, delta) => {
    const remote = manager.players.get(id)
    if (!remote) return
    const dt = Math.min(delta, 0.1)
    const alpha = 1 - Math.exp(-dt * 12)
    const { target, current } = remote
    // Updates can be a second or more apart in a full room, so people keep going the way they were heading in between.
    const ahead = Math.min(1.3, (performance.now() - remote.lastSeenAt) / 1000)
    const step = Math.abs(target.speed) > 0.05 ? target.speed * ahead : 0, tx = target.x + Math.sin(target.yaw) * step, tz = target.z + Math.cos(target.yaw) * step

    const dist = Math.hypot(tx - current.x, tz - current.z)
    if (dist > TELEPORT_DISTANCE_M) {
      current.x = tx
      current.y = target.y
      current.z = tz
      current.yaw = target.yaw
      current.speed = target.speed
    } else {
      current.x += (tx - current.x) * alpha
      current.y += (target.y - current.y) * alpha
      current.z += (tz - current.z) * alpha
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
      emote: remote.activeEmote,
    }

    const v = target.vehicle
    if (carGroupRef.current) {
      carGroupRef.current.visible = Boolean(v?.active)
      if (v?.active) {
        const vStep = Math.abs(v.speed) > 0.05 ? v.speed * ahead : 0, vx = v.x + Math.sin(v.yaw) * vStep, vz = v.z + Math.cos(v.yaw) * vStep
        const vDist = Math.hypot(vx - current.carX, vz - current.carZ)
        if (vDist > TELEPORT_DISTANCE_M) {
          current.carX = vx
          current.carY = v.y
          current.carZ = vz
          current.carYaw = v.yaw
          current.carSpeed = v.speed
        } else {
          current.carX += (vx - current.carX) * alpha
          current.carY += (v.y - current.carY) * alpha
          current.carZ += (vz - current.carZ) * alpha
          current.carYaw = lerpAngle(current.carYaw, v.yaw, alpha)
          current.carSpeed += (v.speed - current.carSpeed) * alpha
        }
        carGroupRef.current.position.set(current.carX, current.carY + 0.002, current.carZ)
        carGroupRef.current.rotation.y = current.carYaw
        if (rigRef.current) driveRig(rigRef.current, { spin: current.carSpeed * dt, steer: 0, braking: false, night: false, time: 0, signal: 0 })
        const theirs = asRide(v.vehicleId?.replace('ride-', ''))
        if (theirs !== ride) setRide(theirs)
      }
    }

    const lx = target.mode === 'drive' && v?.active ? current.carX : current.x
    const ly = target.mode === 'drive' && v?.active ? current.carY + 2.25 : current.y + 2.25
    const lz = target.mode === 'drive' && v?.active ? current.carZ : current.z
    const camDist = Math.hypot(camera.position.x - lx, camera.position.z - lz)

    if (labelRef.current) {
      labelRef.current.position.set(lx, ly, lz)
      labelRef.current.visible = ly > -20 && camDist < 55
    }

    if (bubbleRef.current) {
      const bubble = manager.speechBubbles.get(id)
      const now = Date.now()
      const show = Boolean(bubble && bubble.expiresAt > now && camDist <= 38)
      bubbleRef.current.visible = show && ly > -20
      if (show && bubble) {
        if (bubbleTextRef.current !== bubble.text) {
          bubbleTextRef.current = bubble.text
          bubbleTexRef.current?.dispose()
          const tex = makeBubbleTexture(bubble.text)
          bubbleTexRef.current = tex
          bubbleRef.current.material.map = tex
          bubbleRef.current.material.needsUpdate = true
        }
        const remaining = (bubble.expiresAt - now) / 1000
        bubbleRef.current.material.opacity = Math.min(1, remaining / 1.2)
        bubbleRef.current.position.set(lx, ly + 0.72, lz)
      }
    }
  })

  return (
    <group onClick={onSelectPlayer ? (e) => { e.stopPropagation(); onSelectPlayer(id) } : undefined}>
      <PlayerCharacter pose={poseRef} avatar={avatar} skinId={skinId} shirtColor={shirtColor} />
      <Suspense fallback={null}>
        <RemoteVehicle carGroupRef={carGroupRef} rigRef={rigRef} ride={ride} color={carColor} />
      </Suspense>
      <sprite ref={labelRef} scale={[2.3, 0.58, 1]} raycast={() => null}>
        <spriteMaterial map={labelTexture} transparent depthTest={false} />
      </sprite>
      <sprite ref={bubbleRef} scale={[3.2, 1.06, 1]} visible={false} raycast={() => null}>
        <spriteMaterial transparent depthTest={false} />
      </sprite>
    </group>
  )
}

export function RemotePlayers({
  manager,
  players,
  onSelectPlayer,
}: {
  manager: MultiplayerManager
  players: {
    id: string
    name: string
    avatar: AvatarId
    skin: KenneySkinId
    shirtColor: string
    carColor: string
  }[]
  onSelectPlayer?: (id: string) => void
}) {
  return (
    <>
      {players.map((p) => (
        <RemotePlayerItem
          key={p.id}
          id={p.id}
          name={p.name}
          avatar={p.avatar}
          skinId={p.skin}
          shirtColor={p.shirtColor}
          carColor={p.carColor}
          manager={manager}
          onSelectPlayer={onSelectPlayer}
        />
      ))}
    </>
  )
}
