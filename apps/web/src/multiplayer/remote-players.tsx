import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, SRGBColorSpace, type Group, type Object3D, type Sprite } from 'three'
import { asRide, type RideId } from '../rides'
import { driveRig, useRide, type RideRig } from '../vehicle-models'
import { PlayerCharacter, type PlayerPose } from '../player-character'
import type { MultiplayerManager } from './network'
import { beginPunch, createCombatState, stepCombat } from '../combat-model'
import { InVehicle } from '../in-vehicle'
import { RideableModel } from '../rideable-models'
import { makeRideable, rideableProfiles, type RideableKind, type RideableState } from '../rideables'
import { tumble } from './clash'
import { advance, benchPlace } from './riding'
import type { AvatarId, KenneySkinId } from './types'

const flat = () => 0.19
const hidden: PlayerPose = { x: 0, y: -100, z: 0, yaw: 0, speed: 0 }
/** Sitting in an open vehicle, measured from its middle. */
export const seated = (id: 'auto' | 'bench', x: number, at: { x: number; z: number }): PlayerPose => ({ x, y: 0, z: 0, yaw: 0, speed: 0, seated: true, at: { x: at.x, z: at.z }, ride: { id, lean: 0, steer: 0, crank: 0, blend: 1 } })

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
  const inside = useRef<Object3D | null>(null)
  const bikeState = useRef<RideableState[]>([])
  const [bike, setBike] = useState<RideableKind | null>(null)
  const fists = useRef(createCombatState())
  /** How far they have sat down, from 0 to 1. */
  const settled = useRef(0)
  const swung = useRef<number | undefined>(undefined)
  const heard = useRef<number | undefined>(undefined)
  const carGroupRef = useRef<Group | null>(null)
  const rigRef = useRef<RideRig | null>(null)
  const [ride, setRide] = useState<RideId>('hatch')
  const labelRef = useRef<Sprite>(null)
  const bubbleRef = useRef<Sprite>(null)
  const bubbleTextRef = useRef('')
  const bubbleTexRef = useRef<CanvasTexture | null>(null)
  const company = manager.ridersOf(id).length
  const labelTexture = useMemo(() => makeLabelTexture(company ? `${name.slice(0, 12)} +${company}` : name, shirtColor), [name, shirtColor, company])
  useEffect(() => () => { manager.vehicleObjects.delete(id) }, [manager, id])

  useEffect(() => () => {
    labelTexture.dispose()
    bubbleTexRef.current?.dispose()
  }, [labelTexture])

  useFrame(({ camera, clock }, delta) => {
    const remote = manager.players.get(id)
    if (!remote) return
    advance(remote, delta, clock.elapsedTime, performance.now())
    const { target, current } = remote, v = target.vehicle, theirs = asRide(v?.vehicleId?.replace('ride-', '')), driving = target.mode === 'drive' && Boolean(v?.active)
    if (carGroupRef.current) {
      carGroupRef.current.visible = Boolean(v?.active)
      if (v?.active) {
        carGroupRef.current.position.set(current.carX, current.carY + 0.002, current.carZ)
        carGroupRef.current.rotation.y = current.carYaw
        if (rigRef.current) driveRig(rigRef.current, { spin: current.carSpeed * Math.min(delta, 0.1), steer: Math.max(-0.5, Math.min(0.5, (remote.turn ?? 0) * 0.35)), braking: false, night: false, time: 0, signal: 0 })
        if (theirs !== ride) setRide(theirs)
        if (manager.vehicleObjects.get(id) !== carGroupRef.current) manager.vehicleObjects.set(id, carGroupRef.current)
      }
    }

    // People in cars and buses are behind dark glass. An auto is open, so everyone in it can be seen.
    const place = target.riding ? manager.seatOf(id) : null, host = place ? manager.vehicleObjects.get(place.host) : undefined
    let lx = current.x, ly = current.y + 2.25, lz = current.z
    inside.current = null
    if (target.riding) {
      const open = host && place!.ride === 'auto'
      if (open) inside.current = host
      poseRef.current = open ? seated('bench', benchPlace(place!.index, place!.count), host.position) : { ...hidden }
      if (host) { lx = host.position.x; ly = host.position.y + 2.25 + 0.5 * (place!.index + 1); lz = host.position.z } else ly = -100
    } else if (driving) {
      if (theirs === 'auto' && carGroupRef.current) { inside.current = carGroupRef.current; poseRef.current = seated('auto', 0, carGroupRef.current.position) } else poseRef.current = { ...hidden }
      lx = current.carX; ly = current.carY + (theirs === 'bus' ? 3.7 : 2.25); lz = current.carZ
    } else {
      const now = performance.now(), b = target.bike, felt = (now - (remote.hurtAt ?? -1e9)) / 1000
      poseRef.current = { x: current.x, y: current.y, z: current.z, yaw: current.yaw, speed: b ? 0 : current.speed, airborne: target.airborne, seated: target.seated, emote: remote.activeEmote }
      settled.current = target.seated && !b ? Math.min(1, settled.current + delta / 0.4) : 0
      if (b) {
        bikeState.current[0] = { ...makeRideable(b.id, current), occupied: true, lean: b.lean, steer: b.steer, wheelAngle: ((bikeState.current[0]?.wheelAngle ?? 0) + current.speed * delta / rideableProfiles[b.id].wheelRadius) % (Math.PI * 2), crankAngle: b.crank, suspensionHeight: current.y }
        poseRef.current.ride = { id: b.id, lean: b.lean, steer: b.steer, crank: b.crank, blend: 1 }
      } else if (target.seated) {
        Object.assign(poseRef.current, { speed: 0, emote: null, ride: { id: 'chair', lean: 0, steer: 0, crank: 0, blend: settled.current * settled.current * (3 - 2 * settled.current) } })
      } else if (target.down) {
        const { tilt, lift } = tumble((now - (remote.downAt ?? now - 1000)) / 1000, true)
        Object.assign(poseRef.current, { reactionTilt: tilt, y: current.y + lift, speed: 0 })
      } else if (felt < 0.32) poseRef.current.reactionTilt = -0.3 * Math.sin(felt / 0.32 * Math.PI)
      if (remote.punchAt !== swung.current) { swung.current = remote.punchAt; beginPunch(fists.current) }
      stepCombat(fists.current, delta)
      poseRef.current.punchPhase = fists.current.phase
      if (felt < 0.32 && Math.hypot(camera.position.x - current.x, camera.position.z - current.z) < 26 && heard.current !== remote.hurtAt) { heard.current = remote.hurtAt; window.dispatchEvent(new CustomEvent('ssn-game-feedback', { detail: 'hit' })) }
    }
    if ((target.bike?.id ?? null) !== bike) { bikeState.current = []; setBike(target.bike?.id ?? null) }
    const camDist = Math.hypot(camera.position.x - lx, camera.position.z - lz)

    if (labelRef.current) {
      labelRef.current.position.set(lx, ly, lz)
      labelRef.current.visible = !target.riding && ly > -20 && camDist < 55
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
      <InVehicle vehicle={inside}><PlayerCharacter pose={poseRef} avatar={avatar} skinId={skinId} shirtColor={shirtColor} /></InVehicle>
      {bike && <Suspense fallback={null}><RideableModel id={bike} vehicles={bikeState} height={flat} /></Suspense>}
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
