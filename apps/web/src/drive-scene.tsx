import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import { Box3, Group, Mesh, PerspectiveCamera, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { carPose, makeDriveSpawn, stepDrive, type DriveRoad, type DriveState, type Turn } from './drive-model'
import type { Point } from './campus-scene'

export type Pedal = 'forward' | 'reverse' | 'brake'
export interface DriveControls {
  keys: Set<string>
  touches: Map<number, Pedal>
  turn: Turn | null
}
export interface DriveReport {
  speed: number
  distance: number
  turn: Turn | null
  ended: boolean
}
export const idleDrive: DriveReport = { speed: 0, distance: 0, turn: null, ended: false }
const carUrl = `${import.meta.env.BASE_URL}world/vehicles/campus-car.glb`

export function CampusDrive({ roads, anchor, controls, reset, onReport, onZoom }: {
  roads: DriveRoad[]
  anchor: Point
  controls: RefObject<DriveControls>
  reset: number
  onReport: (report: DriveReport) => void
  onZoom: (zoom: number) => void
}) {
  const { scene } = useLoader(GLTFLoader, carUrl)
  const { camera, size } = useThree()
  const spawn = useMemo(() => makeDriveSpawn(roads, [anchor[0] - 65, anchor[1] - 73], 'way/384463571'), [roads, anchor])
  const state = useRef<DriveState>(null)
  const heading = useRef(0)
  const reportClock = useRef(0)
  const lastReport = useRef(idleDrive)
  const target = useMemo(() => new Vector3(), [])
  const { model, wheels } = useMemo(() => {
    const model = scene.clone()
    model.updateMatrixWorld(true)
    model.traverse((object) => {
      if (object instanceof Mesh) {
        object.castShadow = true
        object.receiveShadow = true
      }
    })
    const wheels = ['fl', 'fr', 'rl', 'rr'].flatMap((corner) => {
      const tire = model.getObjectByName(`wheel_${corner}`)
      const hub = model.getObjectByName(`hub_${corner}`)
      if (!tire || !hub) return []
      const pivot = new Group()
      new Box3().setFromObject(tire, true).getCenter(pivot.position)
      model.add(pivot)
      pivot.attach(tire)
      pivot.attach(hub)
      return [pivot]
    })
    return { model, wheels }
  }, [scene])

  useLayoutEffect(() => {
    if (!spawn) return
    state.current = { ...spawn }
    const pose = carPose(spawn)
    heading.current = pose.yaw
    for (const wheel of wheels) wheel.rotation.x = 0
    lastReport.current = idleDrive
    onReport(idleDrive)
  }, [spawn, reset, onReport, wheels])

  useLayoutEffect(() => {
    if (!spawn || !(camera instanceof PerspectiveCamera)) return
    camera.fov = size.width >= size.height ? 57 : 66
    camera.updateProjectionMatrix()
    onZoom(1)
  }, [spawn, camera, size.width, size.height, onZoom])

  useFrame((_, delta) => {
    const car = state.current
    if (!car) return
    const input = controls.current
    const touch = [...input.touches.values()]
    const forward = input.keys.has('KeyW') || input.keys.has('ArrowUp') || touch.includes('forward')
    const reverse = input.keys.has('KeyS') || input.keys.has('ArrowDown') || touch.includes('reverse')
    const brake = input.keys.has('Space') || touch.includes('brake')
    const throttle = Number(forward) - Number(reverse)
    const dt = Math.min(delta, 0.05)
    input.turn = stepDrive(car, dt, throttle, brake, input.turn)
    const { x, z, yaw } = carPose(car)
    const turn = Math.atan2(Math.sin(yaw - heading.current), Math.cos(yaw - heading.current))
    heading.current += turn * (1 - Math.exp(-dt * 9))
    model.position.set(x, 0.442, z)
    model.rotation.y = heading.current
    for (const wheel of wheels) wheel.rotation.x += car.speed * dt / 0.28
    const dx = Math.sin(heading.current)
    const dz = Math.cos(heading.current)
    camera.position.set(x - dx * 5.7 + dz * 1.15, 1.55, z - dz * 5.7 - dx * 1.15)
    camera.lookAt(target.set(x + dx * 10 + dz * 0.45, 1.52, z + dz * 10 - dx * 0.45))
    reportClock.current += dt
    if (reportClock.current >= 0.12) {
      reportClock.current = 0
      const report = {
        speed: Math.round(Math.abs(car.speed) * 3.6),
        distance: Math.round(car.distance * 10) / 10,
        turn: input.turn, ended: car.ended,
      }
      const last = lastReport.current
      if (report.speed !== last.speed || report.distance !== last.distance || report.turn !== last.turn || report.ended !== last.ended) {
        lastReport.current = report
        onReport(report)
      }
    }
  })

  return spawn ? <primitive object={model} /> : null
}
