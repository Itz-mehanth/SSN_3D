import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import { Box3, Group, Mesh, PerspectiveCamera, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { findDriveSpawn, makeDriveArea, makeRideHeight, stepDrive, makeWalkArea, stepWalk, type WalkState, type DriveState } from './drive-model'
import { PlayerCharacter, type PlayerPose } from './player-character'
import type { CampusData, Point } from './campus-scene'

export type DriveAction = 'forward' | 'reverse' | 'left' | 'right' | 'brake'
export interface DriveControls {
  keys: Map<string, DriveAction>
  touches: Map<number, DriveAction>
  orbit: number
  pitch: number
  zoom: number
  interact?: number
  sprint?: boolean
}
export interface DriveReport {
  mode?: 'walk' | 'drive'
  canEnter?: boolean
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
  const walkFits = useMemo(() => makeWalkArea(data.boundary.ring, [
    ...data.buildings.flatMap(({ polygons, model }) => model ? [...polygons, [model.envelope]] : polygons),
    ...data.scenicSpots.map(({ model }) => [model.envelope]),
    ...data.areas.filter(a => a.category === 'water').flatMap(a => a.polygons),
  ], [...data.landscape.vegetation, ...data.landscape.campusVegetation, ...data.landscape.park.vegetation].filter(p => p.kind !== 'shrub').map(p => p.position)), [data])
  const walker = useRef<WalkState>({ x:0,z:0,yaw:0,speed:0 })
  const pose = useRef<PlayerPose>({ x:0,y:-100,z:0,yaw:0,speed:0 })
  const walking = useRef(false)
  const lastInteract = useRef(0)
  const walkHeading = useRef(0)
  const walked = useRef(0)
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
    walking.current = false
    walked.current = 0
    lastInteract.current = controls.current.interact ?? 0
    suspensionHeight.current = rideHeight(spawn.x, spawn.z)
    cameraView.current = { ...defaultView }
    for (const wheel of wheels) wheel.rotation.x = 0
    const initial: DriveReport = { ...idleDrive, position: displayPoint(spawn.x, spawn.z), yaw: displayHeading(spawn.yaw) }
    lastReport.current = initial
    onReport(initial)
  }, [spawn, reset, onReport, wheels, rideHeight, controls])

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
    const interaction = input.interact ?? 0
    if (interaction !== lastInteract.current) {
      lastInteract.current = interaction
      if (walking.current) {
        if (Math.hypot(walker.current.x-car.x, walker.current.z-car.z)<2.8) walking.current = false
      } else if (Math.abs(car.speed)<0.35) {
        for (const side of [1,-1]) {
          const px = car.x+Math.cos(car.yaw)*side*1.6
          const pz = car.z-Math.sin(car.yaw)*side*1.6
          if (!walkFits(px,pz)) continue
          walker.current = {x:px,z:pz,yaw:car.yaw,speed:0}
          walking.current = true
          walkHeading.current = car.yaw
          cameraView.current.orbit = 0
          cameraView.current.pitch = 0.24
          break
        }
      }
    }
    if (walking.current) {
      const w = walker.current
      const bx = w.x, bz = w.z
      for (let step=0;step<steps;step++) stepWalk(w,dt/steps,throttle,-steering,walkHeading.current-cameraView.current.orbit,Boolean(input.sprint),
        (px,pz)=>walkFits(px,pz)&&Math.hypot(px-car.x,pz-car.z)>1.5)
      walked.current += Math.hypot(w.x-bx,w.z-bz)
      car.speed = 0
    } else {
      for (let step=0;step<steps;step++) stepDrive(car,dt/steps,throttle,steering,actions.has('brake'),fits)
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
    const w = walker.current
    const onFoot = walking.current
    const px = onFoot ? w.x : x, pz = onFoot ? w.z : z
    const heading = onFoot ? walkHeading.current : yaw
    pose.current = {x:px,y:onFoot?rideHeight(px,pz):-100,z:pz,yaw:w.yaw,speed:onFoot?w.speed:0}
    const cameraYaw = heading - view.orbit
    const planarDistance = Math.cos(view.pitch) * view.distance
    const lead = onFoot ? 0 : Math.max(0, 1 - Math.abs(view.orbit) / 1.05) * 7 * Math.cos(view.pitch) ** 4
    camera.position.set(px - Math.sin(cameraYaw) * planarDistance, (onFoot ? rideHeight(px,pz)+1.5 : 0.9) + Math.sin(view.pitch) * view.distance,
      pz - Math.cos(cameraYaw) * planarDistance)
    camera.lookAt(target.set(px + Math.sin(heading) * lead, onFoot ? rideHeight(px,pz)+1.25 : 1.25, pz + Math.cos(heading) * lead))
    reportClock.current += delta
    if (reportClock.current >= 0.12) {
      reportClock.current = 0
      const report: DriveReport = {
        mode: onFoot ? 'walk' : 'drive',
        canEnter: onFoot ? Math.hypot(px-x,pz-z)<2.8 : Math.abs(car.speed)<0.35,
        speed: Math.round(Math.abs(onFoot ? w.speed : car.speed) * 3.6),
        distance: Math.round((car.distance + walked.current) * 10) / 10,
        position: displayPoint(px, pz),
        yaw: displayHeading(onFoot ? w.yaw : yaw), blocked: car.blocked,
        cameraDistance: Math.round(view.distance * 100) / 100,
        cameraOrbit: Math.round(view.orbit * 1000) / 1000,
      }
      const last = lastReport.current
      if (report.mode !== last.mode || report.canEnter !== last.canEnter || report.speed !== last.speed || report.distance !== last.distance || report.blocked !== last.blocked
        || report.yaw !== last.yaw || report.position?.[0] !== last.position?.[0] || report.position?.[1] !== last.position?.[1]
        || report.cameraDistance !== last.cameraDistance || report.cameraOrbit !== last.cameraOrbit) {
        lastReport.current = report
        onReport(report)
      }
    }
  })

  return spawn ? <><primitive object={model} /><PlayerCharacter pose={pose} /></> : null
}
