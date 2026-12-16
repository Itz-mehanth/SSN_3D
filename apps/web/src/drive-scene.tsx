import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import { Box3, Group, Mesh, PerspectiveCamera, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { findDriveSpawn, makeDriveArea, makeRideHeight, stepDrive, type DriveState } from './drive-model'
import type { CampusData, Point } from './campus-scene'

export type DriveAction = 'forward' | 'reverse' | 'left' | 'right' | 'brake'
export interface DriveControls {
  keys: Map<string, DriveAction>
  touches: Map<number, DriveAction>
  orbit: number
  pitch: number
  zoom: number
}
export interface DriveReport {
  speed: number
  distance: number
  position: Point | null
  yaw: number
  blocked: boolean
  cameraDistance: number
  cameraOrbit: number
}
const defaultView = { orbit: 0.19, pitch: 0.11, distance: 5.8 }
const displayPoint = (x: number, z: number): Point => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]
const displayHeading = (angle: number) => Math.round(angle * 1000) / 1000
export const idleDrive: DriveReport = { speed: 0, distance: 0, position: null, yaw: 0, blocked: false,
  cameraDistance: defaultView.distance, cameraOrbit: defaultView.orbit }
const carUrl = `${import.meta.env.BASE_URL}world/vehicles/campus-car.glb`

export function CampusDrive({ data, destination, controls, reset, onReport, onZoom }: {
  data: CampusData
  destination?: Point
  controls: RefObject<DriveControls>
  reset: number
  onReport: (report: DriveReport) => void
  onZoom: (zoom: number) => void
}) {
  const { scene } = useLoader(GLTFLoader, carUrl)
  const { camera, size } = useThree()
  const fits = useMemo(() => makeDriveArea(data.boundary.ring, [
    ...data.buildings.flatMap(({ polygons, model }) => model ? [...polygons, [model.envelope]] : polygons),
    ...data.scenicSpots.map(({ model }) => [model.envelope]),
  ],
    [...data.landscape.vegetation, ...data.landscape.campusVegetation, ...data.landscape.park.vegetation]
      .filter(({ kind }) => kind !== 'shrub').map(({ position }) => position)), [data])
  const rideHeight = useMemo(() => {
    const elevations = { asphalt: 0.44, paving: 0.46, kerb: 0.58, lawn: 0.19 }
    return makeRideHeight([
      ...data.landscape.surfaces.map(({ kind, polygons }) => ({ height: elevations[kind], polygons })),
      ...data.areas.map(({ polygons }) => ({ height: 0.16, polygons })),
    ], data.routes.map(({ kind, ...route }) => ({ ...route, height: kind === 'road' ? 0.435 : 0.38 })))
  }, [data])
  const spawn = useMemo(() => {
    const [x, z] = data.pilot.center
    return findDriveSpawn(data.driveRoads, destination ?? [x - 65, z - 73], fits,
      destination ? undefined : 'way/384463571')
  }, [data, destination, fits])
  const state = useRef<DriveState>(null)
  const suspensionHeight = useRef(0)
  const cameraView = useRef({ ...defaultView })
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
    suspensionHeight.current = rideHeight(spawn.x, spawn.z)
    cameraView.current = { ...defaultView }
    for (const wheel of wheels) wheel.rotation.x = 0
    const initial: DriveReport = { ...idleDrive, position: displayPoint(spawn.x, spawn.z), yaw: displayHeading(spawn.yaw) }
    lastReport.current = initial
    onReport(initial)
  }, [spawn, reset, onReport, wheels, rideHeight])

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
    const actions = new Set([...input.keys.values(), ...input.touches.values()])
    const axis = (plus: DriveAction, minus: DriveAction) => Number(actions.has(plus)) - Number(actions.has(minus))
    const dt = Math.min(delta, 0.2)
    const steps = Math.max(1, Math.ceil(dt / 0.04))
    const throttle = axis('forward', 'reverse')
    const steering = axis('left', 'right')
    for (let step = 0; step < steps; step++) {
      stepDrive(car, dt / steps, throttle, steering, actions.has('brake'), fits)
    }
    const { x, z, yaw } = car
    suspensionHeight.current += (rideHeight(x, z) - suspensionHeight.current) * (1 - Math.exp(-dt * 15))
    model.position.set(x, suspensionHeight.current + 0.002, z)
    model.rotation.y = yaw
    for (const wheel of wheels) wheel.rotation.x += car.speed * dt / 0.28

    const view = cameraView.current
    view.orbit += input.orbit
    view.orbit = Math.atan2(Math.sin(view.orbit), Math.cos(view.orbit))
    view.pitch = Math.min(1.46, Math.max(0.015, view.pitch + input.pitch))
    view.distance = Math.min(95, Math.max(3.6, view.distance * Math.exp(input.zoom)))
    input.orbit = 0
    input.pitch = 0
    input.zoom = 0
    const cameraYaw = yaw - view.orbit
    const planarDistance = Math.cos(view.pitch) * view.distance
    const lead = Math.max(0, 1 - Math.abs(view.orbit) / 1.05) * 7 * Math.cos(view.pitch) ** 4
    camera.position.set(x - Math.sin(cameraYaw) * planarDistance, 0.9 + Math.sin(view.pitch) * view.distance,
      z - Math.cos(cameraYaw) * planarDistance)
    camera.lookAt(target.set(x + Math.sin(yaw) * lead, 1.25, z + Math.cos(yaw) * lead))
    reportClock.current += delta
    if (reportClock.current >= 0.12) {
      reportClock.current = 0
      const report: DriveReport = {
        speed: Math.round(Math.abs(car.speed) * 3.6),
        distance: Math.round(car.distance * 10) / 10,
        position: displayPoint(x, z),
        yaw: displayHeading(yaw), blocked: car.blocked,
        cameraDistance: Math.round(view.distance * 100) / 100,
        cameraOrbit: Math.round(view.orbit * 1000) / 1000,
      }
      const last = lastReport.current
      if (report.speed !== last.speed || report.distance !== last.distance || report.blocked !== last.blocked
        || report.yaw !== last.yaw || report.position?.[0] !== last.position?.[0] || report.position?.[1] !== last.position?.[1]
        || report.cameraDistance !== last.cameraDistance || report.cameraOrbit !== last.cameraOrbit) {
        lastReport.current = report
        onReport(report)
      }
    }
  })

  return spawn ? <primitive object={model} /> : null
}
