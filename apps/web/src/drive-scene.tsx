import { lowObstacles } from './low-obstacles'
import { worldLow } from './world/world'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { aimBeam } from './world/night'
import { Group, PerspectiveCamera, Vector3, Raycaster, type Object3D } from 'three'
import { arriveNear, driveStarts, facingFrom, findDriveSpawn, insideRing, makeDriveArea, makeRideHeight, stepDrive, makeWalkArea, stepWalk, stepToSeat, wantsUp, wayToSeat, type WalkState, type DriveState } from './drive-model'
import { beginPunch, createCombatState, punchTargets, stepCombat } from './combat-model'
import { DOWN_S, pushShare, tumble } from './multiplayer/clash'
import { RideableModel } from './rideable-models'
import { findRideableParking, cycleFootprint, followGround, rideableProfiles, setRideableOccupied, stepRideable, vehicleContains, vehicleFootprint, type RideableState, type RideableKind, type VehicleId } from './rideables'
import { CampusLife } from './life/campus-life'
import { live } from './life/live'
import { buildDrone } from './drone-craft'
import { RouteLine } from './wayfinding/route-line'
import { droneSight, launchDrone, settle, stepDrone, stepJump, type DroneState, type JumpState } from './play-model'
import { PlayerCharacter, type PlayerPose } from './player-character'
import { FoodCounters } from './food/counters'
import { food } from './food/store'
import type { CampusData, Place, Point } from './campus-scene'
import type { MultiplayerManager } from './multiplayer/network'
import type { MovementState } from './multiplayer/types'
import { advance, benchPlace, BOARDING_SPEED } from './multiplayer/riding'
import { seated as seatedPose } from './multiplayer/remote-players'
import { chairHeight } from './rider-pose'
import { furnish, type Fittings, type Seat } from './world/seating'
import { InVehicle } from './in-vehicle'
import { asRide, rides, type RideId } from './rides'
import { plazaHeight } from './world/landmarks'
import { footing as ground, groundHeights } from './world/footing'
import { cafeFloor } from './world/food-places'
import { forecourt, roadside, type Locality } from './world/locality'
import localityData from '../../../data/campus/locality.json'
import { driveRig, useRide } from './vehicle-models'

export type DriveAction = 'forward' | 'reverse' | 'left' | 'right' | 'brake' | 'handbrake'
export interface DriveControls {
  keys: Map<string, DriveAction>
  touches: Map<number, DriveAction>
  orbit: number
  pitch: number
  zoom: number
  interact?: number
  startOnFoot?: boolean
  ignition?: number
  rideables?: RideableState[]
  punch?: number
  sprint?: boolean
  stick?: {forward:number; lateral:number}
  /** Proportional steering from the touch bar, -1 to 1. */
  steer?: number
  /** Game controller: left stick, plus the triggers as one pedal axis. */
  pad?: {forward:number; lateral:number; pedal:number}
  /** Counts presses of the camera button. */
  camera?: number
  /** When the player last turned the camera by hand. */
  looked?: number
  ride?: RideId
  /** The mouse is captured, so it turns the camera without dragging. */
  locked?: boolean
  /** Told by the scene, so a controller's buttons can mean different things on foot and in the air. */
  walking?: boolean
  flying?: boolean
  /** Held down: look over the shoulder, zoom in. */
  behind?: boolean
  aim?: boolean
  /** The way of getting about that was just asked for. Kept until it can be done, for a few seconds. */
  want?: { how: 'walk' | 'cycle' | 'car' | 'drone'; until: number }
}
/** The highway verge between the gate and the bus stops, open to people on foot. */
const verge = roadside(localityData as unknown as Locality)
export interface DriveReport {
  mode?: 'walk' | 'drive'
  canEnter?: boolean
  vehicle?: VehicleId
  interactionVehicle?: VehicleId
  /** Riding in someone else's vehicle. */
  riding?: string
  /** Someone on foot could get in with this driver. */
  lift?: string
  /** Stamina, 0 to 100, for fights with other people. */
  energy?: number
  rpm?: number
  ignition?: boolean
  rideables?: { id: RideableKind; position: Point }[]
  airborne?: boolean
  doorMoving?: boolean
  /** A free chair or bench within reach, or the one being sat on. */
  seat?: 'free' | 'taken'
  speed: number
  distance: number
  position: Point | null
  yaw: number
  blocked: boolean
  throttle?: number
  braking?: boolean
  slipAngle?: number
  cameraDistance: number
  cameraOrbit: number
  walkHeading?: number
  /** Direction the camera faces. */
  heading?: number
  body?: RideId
  topSpeed?: number
  surface?: 'grass' | 'paving' | 'road'
  /** Flying the camera drone: metres above the ground under it. */
  drone?: number
  /** Looking through the player's own eyes. */
  firstPerson?: boolean
}
const feedback=(kind:string)=>window.dispatchEvent(new CustomEvent('ssn-game-feedback',{detail:kind}))
const defaultView = { orbit: 0.19, pitch: 0.11, distance: 5.8 }
const displayPoint = (x: number, z: number): Point => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]
const displayHeading = (angle: number) => Math.round(angle * 1000) / 1000
function parkingSide(pose: DriveState, vehicles: RideableState[]) {
  const nearby = vehicles.find(vehicle => Math.hypot(vehicle.x-pose.x,vehicle.z-pose.z) < 15)
  if (!nearby) return 1
  const lateral = (nearby.x-pose.x)*Math.cos(pose.yaw) - (nearby.z-pose.z)*Math.sin(pose.yaw)
  return lateral < 0 ? -1 : 1
}
export const idleDrive: DriveReport = { speed: 0, distance: 0, position: null, yaw: 0, blocked: false,
  cameraDistance: defaultView.distance, cameraOrbit: defaultView.orbit }

export function CampusDrive({ data, destination, walkEntry, controls, reset, onReport, onZoom, night = false, quality = 'balanced', onRide, multiplayer, facing, goal }: {
  data: CampusData
  night?: boolean
  quality?: 'low' | 'balanced' | 'ultra'
  destination?: Point
  facing?: Point
  /** The place to draw directions to. */
  goal?: Place
  walkEntry?: Place['walkEntry']
  controls: RefObject<DriveControls>
  reset: number
  onReport: (report: DriveReport) => void
  onZoom: (zoom: number) => void
  onRide?: (ride: RideId) => void
  multiplayer?: MultiplayerManager
}) {
  const [ride, setRide] = useState<RideId>(() => asRide(controls.current.ride))
  const spec = rides[ride]
  const appearance = multiplayer?.getAppearance()
  const rig = useRide(ride, appearance?.carColor ?? '#2f6b88')
  const { camera, size, scene: world } = useThree()
  const cameraRay = useMemo(()=>new Raycaster(),[])
  const cameraOrigin = useMemo(()=>new Vector3(),[])
  const cameraDesired = useMemo(()=>new Vector3(),[])
  const cameraDirection = useMemo(()=>new Vector3(),[])
  const cameraSafeDistance = useRef(Infinity)
  const cameraInitialized = useRef(false)
  const smoothTarget = useMemo(() => new Vector3(), [])
  const playerGroup = useRef<Group>(null)
  useEffect(() => () => aimBeam(null), [])
  const shopFittings = useMemo<Fittings>(() => data.fittings ?? furnish({}), [data])
  const fits = useMemo(() => makeDriveArea(data.boundary.ring, [
    ...shopFittings.solids,
    ...(data.dividedRoad?.median ?? []),
    ...(data.landscape.pedestrianOnly ?? []),
    ...data.buildings.flatMap(({ polygons }) => polygons), ...(data.solid ?? []),
    ...data.scenicSpots.flatMap(({ model }) => (model.collisions ?? [model.envelope]).map(ring => [ring])),
  ],
    data.trunks ?? [], [forecourt]), [data, shopFittings])
  /** Walls and trunks. Furniture is left out, because the camera can look over it. */
  const wallFits = useMemo(() => makeWalkArea(data.boundary.ring, [
    ...(data.dividedRoad?.median ?? []),
    ...data.buildings.flatMap(({ polygons }) => polygons), ...(data.solid ?? []),
    ...data.scenicSpots.flatMap(({ id, model }) => id === 'clock-tower'
      ? [[Array.from({length:33},(_,i)=>{const a=i*Math.PI/16;return [model.center[0]+7*Math.cos(a),model.center[1]+7*Math.sin(a)] as Point})]]
      : id === 'water-fountain'
        ? [
          // Match the outside of the 3.86 m Sculta coping, including the rim.
          [Array.from({length:65},(_,i)=>{const a=i*Math.PI/32;return [model.center[0]+3.86*Math.cos(a),model.center[1]+3.86*Math.sin(a)] as Point})],
          ...Array.from({length:24},(_,k)=>{const a=(7.5+k*15)*Math.PI/180,cx=model.center[0]+11.55*Math.cos(a),cz=model.center[1]+11.55*Math.sin(a),r=0.25;return [[ [cx-r,cz-r],[cx+r,cz-r],[cx+r,cz+r],[cx-r,cz+r],[cx-r,cz-r] ] as Point[]]}),
          ...[ [5.5,6.2,0.23],[9.3,10.0,0.14],[12.9,13.6,0.105] ].flatMap(([r0,r1,gap])=>
            [0,1,2,3].map(q=>{const a0=q*Math.PI/2+gap,a1=(q+1)*Math.PI/2-gap,steps=10;const outer=Array.from({length:steps+1},(_,i)=>{const a=a0+(a1-a0)*i/steps;return [model.center[0]+r1*Math.cos(a),model.center[1]+r1*Math.sin(a)] as Point});const inner=Array.from({length:steps+1},(_,i)=>{const a=a1-(a1-a0)*i/steps;return [model.center[0]+r0*Math.cos(a),model.center[1]+r0*Math.sin(a)] as Point});return [[...outer,...inner,outer[0]]]})
          ),
        ]
        : (model.collisions ?? [model.envelope]).map(ring => [ring])),
    ...data.areas.filter(a => a.category === 'water').flatMap(a => a.polygons), ...verge.solid,
  ], data.trunks ?? [], [...verge.walk, ...(data.grounds ?? [])]), [data])
  const low = useMemo(() => lowObstacles(worldLow(data)), [data])
  /** Open to someone already on their way: `low.step` then decides about hedges and posts. */
  const openFits = useMemo(() => {
    const furniture = makeWalkArea(data.boundary.ring, shopFittings.solids, [], [...verge.walk, ...(data.grounds ?? [])])
    return (x: number, z: number) => wallFits(x, z) && furniture(x, z)
  }, [data, wallFits, shopFittings])
  /** Clear ground to stand on. */
  const walkFits = useMemo(() => (x: number, z: number) => openFits(x, z) && low.clear(x, z), [openFits, low])
  /** Where a car could stand, for directions by road. */
  const driveFits = useCallback((x: number, z: number) => fits({ x, z, yaw: 0 }), [fits])
  /** Long bodies are checked at several points along their length. */
  const fitsRide = (pose: Pick<DriveState, 'x' | 'z' | 'yaw'>, body: RideId) => {
    const reach = Math.max(0, rides[body].length / 2 - 1.9), count = Math.ceil(reach / 1.5)
    for (let i = -count; i <= count; i++) { const o = count ? reach * i / count : 0; if (!fits({ yaw: pose.yaw, x: pose.x + Math.sin(pose.yaw) * o, z: pose.z + Math.cos(pose.yaw) * o })) return false }
    return true
  }
  /** Motorcycles keep off the walks; a bicycle may go wherever its rider may walk. */
  const motorAccess = useMemo(() => makeWalkArea(data.boundary.ring,data.landscape.pedestrianOnly ?? [],[],[forecourt]),
    [data.boundary.ring,data.landscape.pedestrianOnly])
  const walker = useRef<WalkState>({ x:0,z:0,yaw:0,speed:0 })
  const pose = useRef<PlayerPose>({ x:0,y:-100,z:0,yaw:0,speed:0 })
  const walking = useRef(false)
  const lastInteract = useRef(0)
  const lastIgnition = useRef(0)
  const combat = useRef(createCombatState())
  const lastPunch = useRef(0)
  const jolt = useRef(0)
  const walkHeading = useRef(0)
  /** The camera's turn to watch a meal: which meal it has turned for, and how far round it is. */
  const watching = useRef({ meal: 0, on: false, mix: 0 })
  const walked = useRef(0)
  const jump = useRef<JumpState>({height:0,velocity:0,held:false})
  /** Walking round to a chair, sitting down, sitting, or getting up: `t` runs from 0 on foot beside it to 1 on the seat. */
  const sitting = useRef<{ seat: Seat; way: [number, number][]; stand: { x: number; z: number; yaw: number }; t: number; leaving: boolean; rested: boolean; x: number; z: number } | null>(null)
  const drone = useRef<DroneState | null>(null)
  /** Where the drone is filmed from. The walking camera moves the real one towards the pilot every frame, so flight keeps its own place. */
  const chase = useRef<Vector3 | null>(null)
  const craft = useMemo(buildDrone, [])
  useEffect(() => () => craft.dispose(), [craft])
  /** The highest solid thing at a point: the ground, or a roof. */
  const flightFloor = useMemo(() => {
    const roofs = (data.roofs ?? []).map(({ ring, top }) => ({ ring, top, x0: Math.min(...ring.map(p => p[0])), x1: Math.max(...ring.map(p => p[0])), z0: Math.min(...ring.map(p => p[1])), z1: Math.max(...ring.map(p => p[1])) }))
    const tower = data.scenicSpots.find(s => s.id === 'clock-tower')?.position
    return (x: number, z: number) => {
      let top = 0.2
      for (const r of roofs) if (r.top > top && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && insideRing(x, z, r.ring)) top = r.top
      return tower && Math.hypot(x - tower[0], z - tower[1]) < 3 ? 24 : top
    }
  }, [data])
  /** The drone may leave the campus a little, to look back at it. */
  const flightBounds = useMemo(() => { const xs = data.boundary.ring.map(p => p[0]), zs = data.boundary.ring.map(p => p[1]); return [Math.min(...xs) - 120, Math.max(...xs) + 120, Math.min(...zs) - 120, Math.max(...zs) + 120] }, [data.boundary.ring])
  /** Height of the feet and of the camera's subject, eased so steps are climbed instead of jumped up. */
  const footing = useRef(NaN)
  const shoulder = useRef(0)
  const dip = useRef(0)
  const wasBehind = useRef(false)
  const bob = useRef(0)
  const calm = useMemo(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const transition = useRef<{ vehicle: VehicleId; entering: boolean; elapsed: number; side: number; x: number; z: number } | null>(null)
  const rideHeight = useMemo(() => groundHeights(data).ride, [data])
  // Clock tower terraces are walkable stairs, not a single solid footprint.
  const walkHeight = useMemo(() => {
    const tower=data.scenicSpots.find(s=>s.id==='clock-tower'), cafe=data.scenicSpots.find(s=>s.id==='metro-cafe')
    const landingHeight = makeRideHeight([...(data.landscape.walkLandings ?? []), ...shopFittings.floors], [])
    return (x:number,z:number) => {
      let height=Math.max(rideHeight(x,z),landingHeight(x,z),ground.treads?.at(x,z)??0)
      if(tower)height=Math.max(height,plazaHeight(x-tower.position[0],z-tower.position[1]))
      if(cafe)height=Math.max(height,cafeFloor(x-cafe.position[0],z-cafe.position[1]))
      return height
    }
  }, [data.scenicSpots,data.landscape.walkLandings,rideHeight,shopFittings])
  // Each shoe finds its own ground.
  useEffect(() => { ground.at = walkHeight }, [walkHeight])
  const parkingAnchor = useMemo(() => {
    const [x, z] = data.pilot.center
    return findDriveSpawn(data.driveRoads, [x - 65, z - 73], fits, 'way/384463571')
  }, [data, fits])
  /** What people on foot look at when they arrive. */
  const facingRef = useRef(facing)
  facingRef.current = facing
  const starts = useMemo(() => {
    const exact = destination ? findDriveSpawn(data.driveRoads, destination, fits) : parkingAnchor
    return exact ? driveStarts(data.driveRoads, exact, fits) : []
  }, [data.driveRoads, destination, fits, parkingAnchor])
  const spawn = useMemo(() => starts[Math.floor(Math.random() * starts.length)] as DriveState | undefined, [starts])
  const startingRideables = useMemo(() => {
    if (!parkingAnchor) return []
    const roads = makeRideHeight([], data.routes.filter(route => route.kind === 'road')
      .map(route => ({ ...route, widthM: route.widthM + 1, height: 1 })))
    const paving = data.landscape.surfaces.filter(surface => surface.kind === 'paving').flatMap(surface => surface.polygons)
    const isPaved = (x:number, z:number) => paving.some(([outer,...holes]) =>
      insideRing(x,z,outer) && !holes.some(hole => insideRing(x,z,hole)))
    return findRideableParking(parkingAnchor, isPaved, walkFits, (x, z) => roads(x, z) === 0)
  }, [data, parkingAnchor, walkFits])
  const vehicles = useRef(controls.current.rideables ?? startingRideables)
  const occupied = useRef<VehicleId>('car')
  /** The vehicle we are a passenger in, as last seen. */
  const host = useRef<{ x: number; y: number; z: number; yaw: number; speed: number; ride: RideId; blocked: boolean; slipAngle: number } | null>(null)
  const inside = useRef<Object3D | null>(null)
  /** Being knocked about by another player: on foot, and the car. */
  const fall = useRef<{ t: number; vx: number; vz: number; down: boolean; hard: boolean } | null>(null)
  const shove = useRef({ vx: 0, vz: 0, spin: 0 })
  useEffect(() => () => multiplayer?.getOut(), [multiplayer])
  useEffect(() => {
    if (!multiplayer) return
    multiplayer.vehicleObjects.set(multiplayer.getLocalId(), rig.root)
    return () => { for (const [id, object] of multiplayer.vehicleObjects) if (object === rig.root) multiplayer.vehicleObjects.delete(id) }
  }, [multiplayer, rig])
  const state = useRef<DriveState>(null)
  useEffect(() => { if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { ssnDrive: { vehicles, occupied, walking, walker, car: state, controls, live, multiplayer } }) })
  const steerInput = useRef(0)
  const clock = useRef(0)
  const lastCamera = useRef(0)
  const cameraMode = useRef(0)
  const suspensionHeight = useRef(0)
  const suspensionVelocity = useRef(0)
  const bodyPitch = useRef(0)
  const bodyRoll = useRef(0)
  const wheelSteering = useRef(0)
  const cameraView = useRef({ ...defaultView })
  const reportClock = useRef(0)
  const lastReport = useRef(idleDrive)
  const target = useMemo(() => new Vector3(), [])
  useLayoutEffect(() => {
    if (!spawn) return
    multiplayer?.getOut(); host.current = null
    controls.current.rideables = vehicles.current
    state.current = { ...spawn }
    walking.current = false
    occupied.current = 'car'
    vehicles.current.forEach(vehicle => setRideableOccupied(vehicle, false))
    if (walkEntry && openFits(...walkEntry.position)) {
      const [x,z] = arriveNear(walkEntry.position, walkFits)
      walking.current = true
      walker.current = {x,z,yaw:walkEntry.yaw,speed:0}
      walkHeading.current = walkEntry.yaw
    } else if (controls.current.startOnFoot) {
      const targetPoint = facingRef.current
      const preferredSide = parkingSide(spawn, vehicles.current)
      for (const side of [preferredSide, -preferredSide]) {
        const x = spawn.x + Math.cos(spawn.yaw) * 1.7 * side
        const z = spawn.z - Math.sin(spawn.yaw) * 1.7 * side
        if (!walkFits(x, z)) continue
        const yaw = targetPoint ? Math.atan2(targetPoint[0] - x, targetPoint[1] - z) : spawn.yaw
        walking.current = true
        walker.current = { x, z, yaw, speed: 0 }
        walkHeading.current = yaw
        break
      }
      if (!walking.current && walkFits(spawn.x, spawn.z)) {
        const yaw = targetPoint ? Math.atan2(targetPoint[0] - spawn.x, targetPoint[1] - spawn.z) : spawn.yaw
        walking.current = true
        walker.current = { x: spawn.x, z: spawn.z, yaw, speed: 0 }
        walkHeading.current = yaw
      }
    }
    transition.current = null
    sitting.current = null
    walked.current = 0
    jump.current = {height:0,velocity:0,held:false}
    drone.current = null; footing.current = NaN
    lastInteract.current = controls.current.interact ?? 0
    lastIgnition.current = controls.current.ignition ?? 0
    combat.current = createCombatState()
    lastPunch.current = controls.current.punch ?? 0
    suspensionHeight.current = rideHeight(spawn.x, spawn.z)
    suspensionVelocity.current = 0
    bodyPitch.current = 0
    bodyRoll.current = 0
    cameraView.current = walkEntry && walking.current ? { orbit:0, pitch:0.24, distance:4.7 } : walking.current ? { ...defaultView } : { ...defaultView, distance: rides[asRide(controls.current.ride)].camera }
    cameraInitialized.current = false
    cameraSafeDistance.current = Infinity
    wheelSteering.current = 0
    const initialPosition = walking.current ? walker.current : spawn
    const initial: DriveReport = {
      ...idleDrive, mode: walking.current ? 'walk' : 'drive', vehicle: 'car',
      position: displayPoint(initialPosition.x, initialPosition.z), yaw: displayHeading(initialPosition.yaw),
    }
    lastReport.current = initial
    onReport(initial)
  }, [spawn, walkEntry, reset, onReport, rideHeight, walkFits, controls])

  useLayoutEffect(() => {
    if (!spawn || !(camera instanceof PerspectiveCamera)) return
    camera.fov = size.width >= size.height ? 57 : 66
    camera.near = 0.12
    camera.far = 3200
    camera.updateProjectionMatrix()
    onZoom(1)
  }, [spawn, camera, size.width, size.height, onZoom])

  useFrame(({ clock: frameClock }, delta) => {
    const car = state.current
    if (!car) return
    const input = controls.current
    const flying = drone.current
    input.walking = walking.current; input.flying = Boolean(flying)
    const actions = new Set([...input.keys.values(), ...input.touches.values()])
    const axis = (plus: DriveAction, minus: DriveAction) => Number(actions.has(plus)) - Number(actions.has(minus))
    const dt = Math.min(delta, 0.2)
    const previousX = car.x, previousZ = car.z
    const previousSpeed = car.speed
    const wasBlocked=car.blocked
    const previousYaw = car.yaw
    const steps = Math.max(1, Math.ceil(dt / 0.04))
    const stick = walking.current ? input.stick : undefined
    const pad = input.pad
    const throttle = walking.current ? stick?.forward ?? (axis('forward', 'reverse') || (pad?.forward ?? 0)) : axis('forward', 'reverse') || (pad?.pedal ?? 0)
    const wheel = walking.current ? stick?.lateral ?? (axis('left', 'right') || (pad?.lateral ?? 0)) : input.steer ?? (axis('left', 'right') || (pad?.lateral ?? 0))
    // Keys are on or off, so the wheel is turned over a moment instead of jumping to full lock.
    steerInput.current += Math.max(-dt * 6.5, Math.min(dt * 6.5, wheel - steerInput.current))
    const steering = walking.current ? wheel : steerInput.current
    // While the drone is up its pilot stands still.
    const stroll = flying ? 0 : throttle, sidestep = flying ? 0 : steering
    // Visiting a friend: on foot beside them, or straight into a free seat, with our own vehicle left on the nearest road.
    const friend = multiplayer?.visit ? multiplayer.players.get(multiplayer.visit) : undefined
    if (multiplayer?.visit && !transition.current && !fall.current?.down) {
      const id = multiplayer.visit
      multiplayer.visit = null
      if (friend) {
        const riding = friend.target.riding && multiplayer.players.get(friend.target.riding), driving = riding || (friend.target.mode === 'drive' && !friend.target.bike ? friend : undefined)
        const { x, z, yaw } = driving ? { x: driving.current.carX, z: driving.current.carZ, yaw: driving.current.carYaw } : friend.current
        const taken = [...multiplayer.players.values()].flatMap(({ target: { vehicle } }) => vehicle?.active ? [vehicle] : [])
        const parked = [0, 9, -9, 18, -18, 27, -27, 40, -40].map(along => findDriveSpawn(data.driveRoads, [x + Math.sin(yaw) * along, z + Math.cos(yaw) * along], fits))
          .find(spot => spot && Math.hypot(spot.x - x, spot.z - z) > 4 && taken.every(other => Math.hypot(other.x - spot.x, other.z - spot.z) > 6))
        live.place = { x, z, yaw, onFoot: true, beside: true, parked: parked ? { x: parked.x, z: parked.z, yaw: parked.yaw } : undefined }
        multiplayer.stamina.shelter(5)
        const lift = driving && multiplayer.lift(driving.id)
        if (lift && lift.free > 0) multiplayer.wish = driving.id
        else if (id === friend.id && driving) multiplayer.tell(`${friend.target.appearance.name} is driving. Wave them down!`)
      }
    }
    const place = live.place
    if (place && !transition.current) {
      // Jobs and campus security move the player; the camera starts again behind them.
      live.place = null; drone.current = null; input.want = undefined; footing.current = NaN
      multiplayer?.getOut(); host.current = null
      vehicles.current.forEach(vehicle => setRideableOccupied(vehicle, false))
      const stands = place.beside ? place.parked ?? { x: car.x, z: car.z, yaw: car.yaw } : place
      if (!place.onFoot || Math.hypot(place.x - car.x, place.z - car.z) > 30) Object.assign(car, { x: stands.x, z: stands.z, yaw: stands.yaw, speed: 0, slipAngle: 0, blocked: false })
      if (place.ride && place.ride !== ride) { input.ride = place.ride; onRide?.(place.ride); setRide(place.ride) }
      occupied.current = 'car'
      walking.current = place.onFoot
      if (place.onFoot) for (let i = 0; i < 24; i++) { const a = i * 2.4, r = 2.6 + i * 0.25, x = place.x + Math.sin(a) * r, z = place.z + Math.cos(a) * r; if (walkFits(x, z)) { const yaw = place.beside ? Math.atan2(place.x - x, place.z - z) : place.yaw; walker.current = { x, z, yaw, speed: 0 }; walkHeading.current = yaw; break } }
      suspensionHeight.current = rideHeight(car.x, car.z); cameraInitialized.current = false; cameraSafeDistance.current = Infinity
      Object.assign(cameraView.current, { orbit: 0, pitch: place.onFoot ? 0.24 : 0.13, distance: place.onFoot ? 4.7 : rides[place.ride ?? ride].camera })
    }
    const wanted = asRide(input.ride)
    if (wanted !== ride && Math.abs(car.speed) < 0.5 && !transition.current && fitsRide(car, wanted)) { setRide(wanted); if (!walking.current && !multiplayer?.riding && occupied.current === 'car') cameraView.current.distance = rides[wanted].camera }
    const rideable = vehicles.current.find(vehicle => vehicle.id === occupied.current)
    const ignition = input.ignition ?? 0
    if (ignition !== lastIgnition.current) {
      lastIgnition.current = ignition
      if (!walking.current && !transition.current && rideable?.id === 'motorcycle') {
        rideable.ignition = !rideable.ignition
        feedback(rideable.ignition ? 'mount' : 'dismount')
      }
    }
    const movingVehicle = rideable ?? car
    const nearestVehicle = () => {
      const w = walker.current
      let closest: { id: VehicleId; pose: DriveState } | undefined
      let nearest = 2.8
      for (const candidate of [{ id: 'car' as const, pose: car }, ...vehicles.current.map(vehicle => ({ id: vehicle.id, pose: vehicle }))]) {
        const along = (w.x - candidate.pose.x) * Math.sin(candidate.pose.yaw) + (w.z - candidate.pose.z) * Math.cos(candidate.pose.yaw), reach = candidate.id === 'car' ? Math.max(0, spec.length / 2 - 1.6) : 0
        const near = Math.max(-reach, Math.min(reach, along))
        const distance = Math.hypot(w.x - candidate.pose.x - Math.sin(candidate.pose.yaw) * near, w.z - candidate.pose.z - Math.cos(candidate.pose.yaw) * near)
        if (distance < nearest) {
          nearest = distance
          closest = candidate
        }
      }
      return closest
    }
    // Moving traffic blocks the way, but never traps: getting further from an overlapping car is always allowed.
    const clearOfTraffic = (px: number, pz: number, fromX: number, fromZ: number) => live.traffic.every(other => {
      if (!other.visible || Math.abs(other.x - px) > 8 || Math.abs(other.z - pz) > 8) return true
      const size = rides[other.ride]
      return !vehicleContains(other, px, pz, size.width, size.length, 0.12) || Math.hypot(other.x - px, other.z - pz) >= Math.hypot(other.x - fromX, other.z - fromZ) - 0.0001
    })
    const outsideVehicles = (px: number, pz: number, ignore?: VehicleId) =>
      (ignore === 'car' || !vehicleContains(car, px, pz, spec.width, spec.length, 0.26)) &&
      vehicles.current.every(vehicle => vehicle.id === ignore || !vehicleContains(
        vehicle, px, pz, rideableProfiles[vehicle.id].width, rideableProfiles[vehicle.id].length, 0.26))
    /** Other people's vehicles are solid, but nobody can be boxed in: moving out of an overlap is always allowed. */
    const clearOfPlayers = (px: number, pz: number, fromX: number, fromZ: number) => {
      if (multiplayer) for (const { id, current: { carX, carZ, carYaw }, target: { vehicle } } of multiplayer.players.values()) {
        if (!vehicle?.active || Math.abs(carX - px) > 8 || Math.abs(carZ - pz) > 8 || !multiplayer.clashes(id)) continue
        const size = rides[asRide(vehicle.vehicleId?.replace('ride-', ''))]
        if (vehicleContains({ x: carX, z: carZ, yaw: carYaw }, px, pz, size.width, size.length, 0.1) && Math.hypot(carX - px, carZ - pz) < Math.hypot(carX - fromX, carZ - fromZ) - 0.0001) return false
      }
      return true
    }
    /** The nearest person driving something with a free seat, slowly enough to step in. */
    const nearestLift = () => {
      let best: { id: string; distance: number } | undefined
      if (multiplayer && walking.current) for (const { id, current, target: { vehicle } } of multiplayer.players.values()) {
        if (!vehicle?.active || Math.abs(vehicle.speed) > BOARDING_SPEED || Math.abs(current.carX - walker.current.x) > 12 || Math.abs(current.carZ - walker.current.z) > 12) continue
        const lift = multiplayer.lift(id)
        if (!lift || lift.free < 1) continue
        const dx = walker.current.x - current.carX, dz = walker.current.z - current.carZ, sin = Math.sin(current.carYaw), cos = Math.cos(current.carYaw), body = rides[lift.ride]
        const distance = Math.hypot(Math.max(0, Math.abs(dx * cos - dz * sin) - body.width / 2), Math.max(0, Math.abs(dx * sin + dz * cos) - body.length / 2))
        if (distance < 2.4 && distance < (best?.distance ?? Infinity)) best = { id, distance }
      }
      return best
    }
    const climbIn = (id: string) => {
      if (!multiplayer?.getIn(id)) return
      vehicles.current.forEach(vehicle => setRideableOccupied(vehicle, false))
      occupied.current = 'car'; walking.current = false; transition.current = null; car.speed = 0; host.current = null
      cameraView.current = { orbit: 0, pitch: 0.16, distance: rides[multiplayer.seatOf(multiplayer.getLocalId())?.ride ?? 'hatch'].camera }
      feedback('door')
    }
    const climbOut = () => {
      const from = host.current
      multiplayer?.getOut(); host.current = null
      if (!from) return
      const { width, length } = rides[from.ride], cos = Math.cos(from.yaw), sin = Math.sin(from.yaw)
      const spots: [number, number][] = [-1, 1].flatMap(side => [0, 1.6, -1.6].map(along => [side * (width / 2 + 0.7), along] as [number, number])).concat([[0, -length / 2 - 0.7], [0, length / 2 + 0.7]])
      for (let i = 0; i < 60; i++) spots.push([Math.cos(i * 2.4) * (width / 2 + 1 + i * 0.3), Math.sin(i * 2.4) * (width / 2 + 1 + i * 0.3)])
      const found = spots.map(([side, along]) => ({ x: from.x + cos * side + sin * along, z: from.z - sin * side + cos * along })).find(({ x, z }) => walkFits(x, z) && outsideVehicles(x, z))
      // Nowhere to stand is next to impossible; the player's own car is always a safe place to be.
      if (found) { walking.current = true; walker.current = { ...found, yaw: from.yaw, speed: 0 }; walkHeading.current = from.yaw; Object.assign(cameraView.current, { orbit: 0, pitch: 0.24, distance: 4.7 }) }
      else cameraView.current = { orbit: 0, pitch: 0.13, distance: spec.camera }
      feedback('door')
    }
    if (multiplayer?.wish && !fall.current?.down) { const id = multiplayer.wish; multiplayer.wish = null; if (host.current) climbOut(); climbIn(id) }
    if (multiplayer?.riding) {
      const over = multiplayer.rideOver(), driver = multiplayer.players.get(multiplayer.riding.id), place = multiplayer.seatOf(multiplayer.getLocalId())
      if (driver && place) {
        advance(driver, delta, frameClock.elapsedTime, performance.now())
        const { carX, carY, carZ, carYaw, carSpeed } = driver.current
        host.current = { x: carX, y: carY, z: carZ, yaw: carYaw, speed: carSpeed, ride: place.ride, blocked: false, slipAngle: 0 }
      }
      if (over) { multiplayer.tell(over); climbOut() }
    } else host.current = null
    // Anything that moves the player elsewhere also takes them off their chair.
    if (sitting.current && (!walking.current || Math.hypot(walker.current.x - sitting.current.x, walker.current.z - sitting.current.z) > 0.01)) sitting.current = null
    const nearestSeat = () => {
      const w = walker.current
      let best: Seat | undefined, reach = 1
      for (const seat of shopFittings.seats) {
        const distance = Math.hypot(seat.x - w.x, seat.z - w.z)
        if (distance >= reach || [...(multiplayer?.players.values() ?? [])].some(({ current, target: other }) => other.seated && Math.hypot(current.x - seat.x, current.z - seat.z) < 0.4)) continue
        best = seat; reach = distance
      }
      return best
    }
    const clearGround = (x: number, z: number) => walkFits(x, z) && outsideVehicles(x, z)
    const standUp = () => {
      const s = sitting.current
      if (!s || s.leaving) return
      if (!s.t) { sitting.current = null; return }
      // Back beside the chair, or the nearest clear ground if something is there now.
      if (!clearGround(s.stand.x, s.stand.z)) for (let i = 0; i < 60; i++) {
        const a = i * 2.4, r = 0.6 + i * 0.04, x = s.seat.x + Math.sin(a) * r, z = s.seat.z + Math.cos(a) * r
        if (clearGround(x, z)) { s.stand = { ...s.stand, x, z }; break }
      }
      s.leaving = true
    }
    const chair = walking.current && !drone.current && !sitting.current && jump.current.height === 0 && !transition.current && !fall.current ? nearestSeat() : undefined
    const lift = walking.current && !sitting.current && jump.current.height === 0 && !transition.current ? nearestLift() : undefined
    // One key for each way of getting about. If something else has to end first, the wish is kept until it has.
    const want = input.want
    if (want && (performance.now() > want.until || fall.current?.down)) input.want = undefined
    else if (want && !transition.current && !host.current) {
      const at = walker.current, leave = () => { if (Math.abs((vehicles.current.find(v => v.id === occupied.current) ?? car).speed) < 0.8) input.interact = (input.interact ?? 0) + 1 }
      if (want.how !== 'drone' && drone.current) { drone.current = null; cameraInitialized.current = false; Object.assign(cameraView.current, { orbit: 0, pitch: 0.24, distance: 4.7 }); if (want.how === 'walk') input.want = undefined }
      else if (sitting.current) standUp()
      else if (want.how === 'walk') { if (walking.current) input.want = undefined; else leave() }
      else if (want.how === 'car') {
        if (!walking.current) { if (occupied.current === 'car') input.want = undefined; else leave() }
        else {
          input.want = undefined
          // It is brought to the nearest road, unless security is after its driver.
          const spot = live.heat > 0 || jump.current.height > 0 ? undefined : findDriveSpawn(data.driveRoads, [at.x, at.z], candidate => fitsRide(candidate, ride) && live.traffic.every(other => !other.visible || Math.hypot(other.x - candidate.x, other.z - candidate.z) > 7) && ![...(multiplayer?.players.values() ?? [])].some(other => other.target.vehicle?.active && Math.hypot(other.current.carX - candidate.x, other.current.carZ - candidate.z) < 7))
          if (spot) { live.place = { x: spot.x, z: spot.z, yaw: spot.yaw, onFoot: false }; feedback('door') }
        }
      } else if (want.how === 'cycle') {
        const bicycle = vehicles.current.find(v => v.id === 'bicycle')
        if (!bicycle) input.want = undefined
        else if (!walking.current) { if (occupied.current === 'bicycle') input.want = undefined; else leave() }
        else if (jump.current.height === 0) {
          input.want = undefined
          Object.assign(bicycle, { x: at.x, z: at.z, yaw: at.yaw, speed: 0, blocked: false, steer: 0, lean: 0, pitch: 0, suspensionHeight: undefined })
          setRideableOccupied(bicycle, true); occupied.current = 'bicycle'; walking.current = false
          walkHeading.current = at.yaw; Object.assign(cameraView.current, { orbit: 0, distance: rideableProfiles.bicycle.cameraDistance }); feedback('mount')
        }
      } else if (drone.current) input.want = undefined
      else if (!walking.current) leave()
      else if (jump.current.height === 0) {
        input.want = undefined
        const facing = walkHeading.current - cameraView.current.orbit
        walker.current.speed = 0; walkHeading.current = facing
        drone.current = launchDrone(at.x + Math.sin(facing) * 1.3, walkHeight(at.x, at.z) + 1.4, at.z + Math.cos(facing) * 1.3, facing)
        cameraMode.current = 0; Object.assign(cameraView.current, { orbit: 0, pitch: 0.2, distance: 3.6 }); feedback('mount')
      }
    }
    const interaction = input.interact ?? 0
    if (interaction !== lastInteract.current && drone.current) { lastInteract.current = interaction; input.want = { how: 'walk', until: performance.now() + 500 } }
    if (interaction !== lastInteract.current) {
      lastInteract.current = interaction
      const own = lift && nearestVehicle()
      if (fall.current?.down) { /* Flat on the ground. */ }
      else if (host.current) climbOut()
      else if (sitting.current) standUp()
      else if (chair) { const { x, z, yaw } = walker.current, seat = facingFrom(chair, { x, z }); sitting.current = { seat, way: wayToSeat({ x, z }, seat, clearGround), stand: { x, z, yaw }, t: 0, leaving: false, rested: false, x, z } }
      else if (lift && (!own || lift.distance + rides.hatch.width / 2 <= Math.hypot(walker.current.x - own.pose.x, walker.current.z - own.pose.z))) climbIn(lift.id)
      else if (transition.current) {
        // Ignore repeated interaction during a door sequence.
      } else if (walking.current) {
        const w = walker.current
        const nearby = nearestVehicle()
        if (jump.current.height === 0 && nearby) {
          const { x, z, yaw } = nearby.pose
          const side = (w.x-x)*Math.cos(yaw)-(w.z-z)*Math.sin(yaw)>=0 ? 1 : -1
          transition.current = { vehicle: nearby.id, entering:true, elapsed:0, side, x:w.x, z:w.z }
        }
      } else if (Math.abs(movingVehicle.speed)<0.8) {
        movingVehicle.speed = 0
        const { x, z, yaw } = movingVehicle
        const out = spec.width / 2 + 0.78, at = ride === 'bus' ? 3.9 : 0
        const offsets = rideable ? [[1,0.95,0],[-1,0.95,0],[1,1.35,0],[-1,1.35,0],[1,0,-1.6],[1,0,1.6]]
          : [[1,out,at],[-1,out,at],[1,out+.5,at],[-1,out+.5,at],[1,out,at-1.2],[-1,out,at-1.2],[1,out,at+1.2],[-1,out,at+1.2],[1,0,-spec.length/2-.5],[1,0,spec.length/2+.5]]
        const preferredSide = parkingSide(movingVehicle,vehicles.current.filter(vehicle => vehicle.id !== occupied.current))
        for (const [offsetSide, lateral, longitudinal] of offsets) {
          const side = offsetSide * preferredSide
          const px = x + Math.cos(yaw)*side*lateral + Math.sin(yaw)*longitudinal
          const pz = z - Math.sin(yaw)*side*lateral + Math.cos(yaw)*longitudinal
          if (!walkFits(px,pz) || !outsideVehicles(px,pz,occupied.current)) continue
          walker.current = {x:px,z:pz,yaw,speed:0}
          transition.current = { vehicle: occupied.current, entering:false, elapsed:0, side, x:px, z:pz }
          walkHeading.current = yaw
          cameraView.current.orbit = 0
          cameraView.current.pitch = 0.24
          cameraView.current.distance = 4.7
          break
        }
      }
    }
    // Two people who start in the same place: the one with the later id takes the nearest free one instead.
    if (multiplayer && car.distance < 0.5 && walked.current < 2 && !live.place) {
      const taken = [...multiplayer.players.values()].filter(({ target: { vehicle } }) => vehicle?.active).map(({ id, target: { vehicle } }) => ({ id, x: vehicle!.x, z: vehicle!.z }))
      if (taken.some(other => other.id < multiplayer.getLocalId() && Math.hypot(other.x - car.x, other.z - car.z) < 3.5)) {
        const free = starts.filter(spot => taken.every(other => Math.hypot(other.x - spot.x, other.z - spot.z) > 6)).sort((a, b) => Math.hypot(a.x - car.x, a.z - car.z) - Math.hypot(b.x - car.x, b.z - car.z))[0]
        if (free) {
          const w = walker.current, x = w.x + free.x - car.x, z = w.z + free.z - car.z
          if (walking.current && walkFits(x, z)) Object.assign(w, { x, z })
          Object.assign(car, { x: free.x, z: free.z, yaw: free.yaw, speed: 0 }); suspensionHeight.current = rideHeight(free.x, free.z); cameraInitialized.current = false
        }
      }
    }
    const carried = host.current
    // What other players did to us. Their browsers only claim it; `judge` has already checked that it can be true.
    multiplayer?.stamina.step(Math.min(delta, 1))
    if (multiplayer) for (const blow of multiplayer.blows.splice(0)) {
      if (blow.kind === 'crash') {
        const share = pushShare(blow.by, ride), push = shove.current
        push.vx = Math.max(-13, Math.min(13, push.vx + blow.vx * share)); push.vz = Math.max(-13, Math.min(13, push.vz + blow.vz * share))
        push.spin = Math.max(-1.3, Math.min(1.3, push.spin + (blow.vx * Math.cos(car.yaw) - blow.vz * Math.sin(car.yaw)) * share * 0.09))
        if (!walking.current && !carried && occupied.current === 'car') { car.speed *= 0.5; jolt.current = 0.3 }
        feedback('collision')
        continue
      }
      const bike = vehicles.current.find(vehicle => vehicle.id === occupied.current)
      if (carried || transition.current || fall.current?.down || multiplayer.stamina.protected || (!walking.current && !bike) || (bike && !walking.current && blow.kind === 'punch')) continue
      if (!walking.current && bike) {
        setRideableOccupied(bike, false); occupied.current = 'car'; walking.current = true
        walker.current = { x: bike.x + Math.cos(bike.yaw) * 0.9, z: bike.z - Math.sin(bike.yaw) * 0.9, yaw: bike.yaw, speed: 0 }; cameraView.current.distance = 4.7
      }
      if (sitting.current) { standUp(); Object.assign(walker.current, sitting.current.stand); sitting.current = null }
      const down = multiplayer.stamina.take(blow.kind, Math.hypot(blow.vx, blow.vz))
      fall.current = { t: 0, vx: blow.vx, vz: blow.vz, down, hard: blow.kind === 'run' }
      if (down) walker.current.yaw = Math.atan2(-blow.vx, -blow.vz)
      multiplayer.show({ hurt: multiplayer.fight.hurt + 1, down })
      feedback(blow.kind === 'run' ? 'collision' : 'hit')
    }
    if (fall.current && (!walking.current || carried)) { fall.current = null; multiplayer?.show({ down: false }) }
    const seen = carried ? rides[carried.ride] : spec
    const active = transition.current
    const transitionRideable = vehicles.current.find(vehicle => vehicle.id === active?.vehicle)
    const transitionVehicle = transitionRideable ?? car
    const transitionDuration = transitionRideable ? 0.65 : 1.5
    if(active && active.elapsed===0) feedback(transitionRideable ? (active.entering ? 'mount' : 'dismount') : 'door')
    if (active) {
      car.speed = 0
      active.elapsed += Math.max(0, delta)
      const t = Math.min(1,active.elapsed/transitionDuration)
      if (t>=1) {
        walking.current = !active.entering
        input.stick = undefined
        if (active.entering) {
          occupied.current = active.vehicle
          if (transitionRideable) {
            setRideableOccupied(transitionRideable, true)
            cameraView.current.distance = rideableProfiles[transitionRideable.id].cameraDistance
          } else cameraView.current = { orbit: 0, pitch: 0.13, distance: spec.camera }
        } else if (transitionRideable) setRideableOccupied(transitionRideable, false)
        walker.current = {x:active.x,z:active.z,yaw:transitionVehicle.yaw,speed:0}
        transition.current = null
      }
    } else if (carried) {
      car.speed = 0
      walked.current += Math.abs(carried.speed) * dt
    } else if (walking.current) {
      const w = walker.current
      const bx = w.x, bz = w.z, knocked = fall.current, sat = sitting.current
      if (sat) {
        if (wantsUp(sat, Math.hypot(throttle, steering) > 0.3 || actions.has('brake'))) standUp()
        if (sat.t || sat.leaving || (sitting.current && stepToSeat(w, sat, dt))) {
          if (!sat.t) sat.stand = { x: w.x, z: w.z, yaw: w.yaw }
          sat.t = Math.max(0, Math.min(1, sat.t + (sat.leaving ? -dt : dt) / 0.7))
          const e = sat.t * sat.t * (3 - 2 * sat.t)
          w.x = sat.stand.x + (sat.seat.x - sat.stand.x) * e; w.z = sat.stand.z + (sat.seat.z - sat.stand.z) * e; w.speed = 0
          if (sat.leaving && !sat.t) sitting.current = null
        }
        sat.x = w.x; sat.z = w.z
      } else if (knocked) {
        knocked.t += dt; w.speed = 0
        const x = w.x + knocked.vx * dt, z = w.z + knocked.vz * dt, slow = Math.exp(-dt * (knocked.down ? 2.6 : 6))
        if (openFits(x, z) && low.step(x, z, w)) { w.x = x; w.z = z } else { knocked.vx *= -0.3; knocked.vz *= -0.3 }
        knocked.vx *= slow; knocked.vz *= slow
        if (knocked.t > (knocked.down ? DOWN_S : 0.32)) { fall.current = null; if (knocked.down) { multiplayer?.stamina.stoodUp(); multiplayer?.show({ down: false }) } }
      } else for (let step=0;step<steps;step++) stepWalk(w,dt/steps,stroll,sidestep,walkHeading.current-cameraView.current.orbit,Boolean(input.sprint),
        (px,pz)=>openFits(px,pz)&&low.step(px,pz,w,jump.current.height)&&outsideVehicles(px,pz)&&clearOfTraffic(px,pz,w.x,w.z)&&clearOfPlayers(px,pz,w.x,w.z))
      walked.current += Math.hypot(w.x-bx,w.z-bz)
      car.speed = 0
    } else if (rideable) {
      const profile = rideableProfiles[rideable.id]
      const previous = Math.abs(rideable.speed)
      if (rideable.id === 'motorcycle' && !rideable.ignition && throttle > 0) { rideable.ignition = true; feedback('mount') }
      for (let step=0;step<steps;step++) stepRideable(rideable,dt/steps,throttle,steering,actions.has('brake') || actions.has('handbrake'),
        pose => vehicleFootprint(pose, rideable.id === 'bicycle' ? cycleFootprint.width : profile.width, rideable.id === 'bicycle' ? cycleFootprint.length : profile.length,
          (x,z) => openFits(x,z) && low.step(x,z,rideable) && (rideable.id === 'bicycle' || motorAccess(x,z)) && outsideVehicles(x,z,rideable.id) && clearOfTraffic(x,z,rideable.x,rideable.z) && clearOfPlayers(x,z,rideable.x,rideable.z) &&
            Math.abs(rideHeight(x,z) - rideHeight(rideable.x,rideable.z)) < 0.48))
      followGround(rideable,dt,rideable.id === 'bicycle' ? walkHeight : rideHeight)
      if (rideable.blocked && previous > 1.5) feedback('collision')
    } else {
      for (let step=0;step<steps;step++) stepDrive(car,dt/steps,throttle,steering,false,
        pose => fitsRide(pose, ride) && vehicleFootprint(pose, spec.width, spec.length, (x,z) => outsideVehicles(x,z,'car') && clearOfTraffic(x,z,car.x,car.z) && clearOfPlayers(x,z,car.x,car.z)),actions.has('handbrake') || actions.has('brake'), spec)
    }
    // Hitting other players with whatever we are driving.
    const wheels = walking.current || carried || transition.current ? null : rideable ? { ...rideable, speed: live.player.speed, ...rideableProfiles[rideable.id], halted: rideable.blocked } : { ...car, speed: car.blocked ? previousSpeed : car.speed, width: spec.width, length: spec.length, halted: car.blocked }
    if (wheels && multiplayer && Math.abs(wheels.speed) > 1.5) {
      const vx = Math.sin(wheels.yaw) * wheels.speed, vz = Math.cos(wheels.yaw) * wheels.speed, reach = { x: wheels.x + Math.sign(wheels.speed) * Math.sin(wheels.yaw) * 0.45, z: wheels.z + Math.sign(wheels.speed) * Math.cos(wheels.yaw) * 0.45, yaw: wheels.yaw }
      for (const { id, current, target: other } of multiplayer.players.values()) {
        if (!multiplayer.clashes(id)) continue
        if (other.mode === 'walk' && !other.riding && !other.down && Math.abs(wheels.speed) > 2.6 && vehicleContains(wheels, current.x, current.z, wheels.width, wheels.length, 0.35)) { if (multiplayer.strike(id, 'run', vx, vz)) feedback('hit') }
        else if (wheels.halted && other.vehicle?.active && Math.hypot(current.carX - reach.x, current.carZ - reach.z) < 12) {
          const size = rides[asRide(other.vehicle.vehicleId?.replace('ride-', ''))], theirs = { x: current.carX, z: current.carZ, yaw: current.carYaw }
          if (!vehicleFootprint(reach, wheels.width + 0.1, wheels.length + 0.1, (x, z) => !vehicleContains(theirs, x, z, size.width, size.length, 0.15)) || !vehicleFootprint(theirs, size.width, size.length, (x, z) => !vehicleContains(reach, x, z, wheels.width, wheels.length, 0.15))) multiplayer.strike(id, 'crash', vx, vz)
        }
      }
    }
    const push = shove.current
    if (Math.hypot(push.vx, push.vz) > 0.05 || Math.abs(push.spin) > 0.02) {
      const next = { x: car.x + push.vx * dt, z: car.z + push.vz * dt, yaw: car.yaw + push.spin * dt }
      if (fitsRide(next, ride)) Object.assign(car, next); else { push.vx *= -0.25; push.vz *= -0.25; push.spin = 0 }
      const slow = Math.exp(-dt * 2.4); push.vx *= slow; push.vz *= slow; push.spin *= slow
    }
    let impact = rideable?.blocked ? live.player.speed : 0
    if(car.blocked&&Math.abs(previousSpeed)>1.5&&!walking.current&&!rideable){
      feedback('collision'); impact = previousSpeed
      car.speed = -Math.sign(previousSpeed)*Math.min(2.4,Math.abs(previousSpeed)*0.24)
    }
    if (Math.abs(impact) < 2.5) impact = 0
    jolt.current = Math.max(jolt.current * Math.exp(-dt * 7), Math.min(0.32, Math.abs(impact) * 0.03))
    const { x, z, yaw } = car
    const ground = rideHeight(x, z)
    const suspensionSteps = Math.max(1, Math.ceil(dt / 0.01))
    const h = dt / suspensionSteps
    for (let i = 0; i < suspensionSteps; i++) {
      suspensionVelocity.current += (180 * (ground - suspensionHeight.current) - 24 * suspensionVelocity.current) * h
      suspensionHeight.current += suspensionVelocity.current * h
    }
    if (suspensionHeight.current < ground - 0.035) {
      suspensionHeight.current = ground - 0.035
      suspensionVelocity.current = Math.max(0, suspensionVelocity.current)
    }
    const acceleration = (car.speed - previousSpeed) / Math.max(dt, 0.001)
    const yawRate = Math.atan2(Math.sin(yaw - previousYaw), Math.cos(yaw - previousYaw)) / Math.max(dt, 0.001)
    const pitchTarget = Math.max(-0.055, Math.min(0.055, -acceleration * 0.004))
    const rollTarget = Math.max(-0.075, Math.min(0.075, yawRate * car.speed * 0.007))
    const blend = 1 - Math.exp(-dt * 9)
    bodyPitch.current += (pitchTarget - bodyPitch.current) * blend
    bodyRoll.current += (rollTarget - bodyRoll.current) * blend
    const driven = !walking.current && !rideable && !transition.current && !carried
    clock.current += dt
    const shake = driven && ride === 'auto' ? Math.sin(clock.current * 58) * 0.004 : 0
    rig.root.position.set(x, suspensionHeight.current + 0.002 + shake, z)
    rig.root.rotation.set(bodyPitch.current, yaw, bodyRoll.current * (ride === 'auto' ? 1.5 : 1), 'YXZ')
    const steerTarget = driven ? Math.max(-1, Math.min(1, steering)) * 0.52 / (1 + 0.85 * (Math.abs(car.speed) / 9.5) ** 2) : 0
    wheelSteering.current += (steerTarget - wheelSteering.current) * (1 - Math.exp(-dt * 12))
    const slowing = driven && (actions.has('brake') || actions.has('handbrake') || throttle * car.speed < -0.05)
    aimBeam(driven && night ? rig.root : null, rig.headlights, 1.7)
    driveRig(rig, { spin: car.speed * dt, steer: wheelSteering.current, braking: slowing, night, time: clock.current, signal: driven && Math.abs(steering) > 0.55 && Math.abs(car.speed) < 7 ? Math.sign(steering) : 0 })

    const view = cameraView.current
    view.orbit += input.orbit
    view.orbit = Math.atan2(Math.sin(view.orbit), Math.cos(view.orbit))
    const firstPerson = walking.current && !flying && !transition.current && !carried && cameraMode.current === 3
    view.pitch = Math.min(firstPerson ? 1.35 : Math.PI / 2 - 0.01, Math.max(firstPerson ? -1.2 : flying ? -1.35 : -0.08, view.pitch + input.pitch))
    view.distance = Math.min(95, Math.max(2.6, view.distance * Math.exp(input.zoom)))
    if ((input.camera ?? 0) !== lastCamera.current) {
      lastCamera.current = input.camera ?? 0
      cameraMode.current = (cameraMode.current + 1) % (walking.current ? 4 : 3)
      const base = flying ? 3.6 : walking.current ? 4.7 : rideable ? rideableProfiles[rideable.id].cameraDistance : seen.camera
      Object.assign(view, { orbit: 0, ...[{ distance: base, pitch: 0.18 }, { distance: base * 1.9, pitch: 0.3 }, { distance: Math.max(2.8, base * 0.62), pitch: 0.06 }, { distance: base, pitch: 0.04 }][cameraMode.current] })
      if (flying && cameraMode.current === 3) cameraMode.current = 0
    }
    // Once the player lets go, the camera drifts back behind whatever is moving.
    const free = performance.now() - (input.looked ?? 0) > 1400
    if (free && !walking.current && Math.abs(carried ? carried.speed : rideable ? rideable.speed : car.speed) > 1.5) view.orbit *= Math.exp(-dt * 1.7)
    // With the mouse captured the player aims the camera, so it never turns by itself.
    if (free && !input.locked && walking.current && walker.current.speed > 0.4) view.orbit -= Math.max(-1, Math.min(1, wheel)) * dt * 0.85
    input.orbit = 0
    input.pitch = 0
    input.zoom = 0
    const j = jump.current
    const pressed = actions.has('brake')
    if (walking.current && !transition.current) {
      const event = stepJump(j, dt, pressed && !flying, !fall.current && !sitting.current)
      if (event) feedback(event)
      if (event === 'land') dip.current = 0.11
    } else {j.height=0;j.velocity=0;j.held=pressed;j.early=0}
    const w = walker.current
    const onFoot = walking.current
    const ridden = onFoot || carried ? undefined : vehicles.current.find(vehicle => vehicle.id === occupied.current)
    const controlled = carried ?? ridden ?? car
    const px = onFoot ? w.x : controlled.x, pz = onFoot ? w.z : controlled.z
    const heading = onFoot ? walkHeading.current : controlled.yaw
    footing.current = onFoot ? settle(footing.current, walkHeight(px,pz), dt) : walkHeight(px,pz)
    pose.current = {x:px,y:onFoot?footing.current+j.height:-100,z:pz,yaw:w.yaw,speed:onFoot?w.speed:0,airborne:j.height>0,emote:multiplayer?.localEmote??null}
    if (onFoot && fall.current) {
      const { t, down, hard } = fall.current, lean = down ? tumble(t, hard) : { tilt: -0.3 * Math.sin(t / 0.32 * Math.PI), lift: 0 }
      pose.current.reactionTilt = lean.tilt; pose.current.y += lean.lift
    }
    if (sitting.current?.t) {
      const { t, seat } = sitting.current, e = t * t * (3 - 2 * t), y = pose.current.y
      Object.assign(pose.current, { y: y + (seat.y - chairHeight - y) * e, seated: e > 0.4, emote: null, ride: { id: 'chair', lean: 0, steer: 0, crank: 0, blend: e } })
    }
    if (ridden) {
      pose.current.y = (ridden.suspensionHeight ?? walkHeight(px,pz)) + rideableProfiles[ridden.id].wheelRadius * (1-Math.cos(ridden.lean))
      pose.current.yaw = ridden.yaw
      pose.current.seated = true
      pose.current.ride = { id:ridden.id, lean:ridden.lean, pitch:ridden.pitch, steer:ridden.steer, crank:ridden.crankAngle, blend:1 }
    }
    inside.current = null
    if (carried) {
      const place = multiplayer!.seatOf(multiplayer!.getLocalId()), object = multiplayer!.vehicleObjects.get(multiplayer!.riding?.id ?? '')
      if (place && object && carried.ride === 'auto') { inside.current = object; pose.current = { ...seatedPose('bench', benchPlace(place.index, place.count), carried), emote: pose.current.emote } }
    } else if (!onFoot && !ridden && ride === 'auto' && !transition.current) {
      Object.assign(pose.current, { y: suspensionHeight.current + 0.002, yaw: car.yaw, seated: true, ride: { id: 'auto', lean: 0, steer: wheelSteering.current * 0.8, crank: 0, blend: 1 } })
    }
    const punch = input.punch ?? 0
    if (!onFoot || flying || transition.current || j.height > 0 || fall.current || sitting.current) combat.current = createCombatState()
    else if (punch !== lastPunch.current && beginPunch(combat.current)) { feedback('punch'); multiplayer?.show({ punch: multiplayer.fight.punch + 1 }) }
    lastPunch.current = punch
    const hitWindow = stepCombat(combat.current, dt)
    if (hitWindow && onFoot) {
      live.punches.push({ x: w.x, z: w.z, yaw: w.yaw })
      if (multiplayer) {
        const others = [...multiplayer.players.values()].map(({ id, current, target: other }) => ({ id, x: current.x, z: current.z, enabled: other.mode === 'walk' && !other.riding && !other.bike && !other.down && multiplayer.clashes(id) }))
        for (const id of punchTargets(combat.current, w, others, () => true)) if (multiplayer.strike(id, 'punch', Math.sin(w.yaw) * 2.6, Math.cos(w.yaw) * 2.6)) feedback('hit')
      }
    }
    pose.current.punchPhase = combat.current.phase
    if (active && transition.current) {
      const t = Math.min(1,active.elapsed/transitionDuration)
      const progress = Math.max(0, Math.min(1, (t - 0.25) / 0.5))
      const travel = progress * progress * (3 - 2 * progress)
      const seated = active.entering ? travel : 1-travel
      const { x:tx, z:tz, yaw:tyaw } = transitionVehicle
      const offset = transitionRideable ? 0 : active.side * 0.35
      const sx = tx + Math.cos(tyaw)*offset
      const sz = tz - Math.sin(tyaw)*offset
      pose.current = {
        x:active.x+(sx-active.x)*seated, y:walkHeight(active.x,active.z)*(1-seated)+(rideHeight(tx,tz)+(transitionRideable ? 0 : 0.12))*seated,
        z:active.z+(sz-active.z)*seated, yaw:tyaw, speed:0, seated:seated>0.55,
        ride:transitionRideable ? {id:transitionRideable.id,lean:0,steer:transitionRideable.steer,crank:transitionRideable.crankAngle,blend:seated} : undefined,
      }
    }
    // Food in hand: the camera comes round to the front to show it. Walking off or looking about gives the view back.
    const meal = onFoot && !flying ? food.get().meal : null, watch = watching.current
    pose.current.meal = meal
    if (meal && watch.meal !== meal.started) {
      watch.meal = meal.started; watch.on = true
      if (!sitting.current) {
        const open = (yaw: number) => [0.8, 1.6, 2.4].every((d) => walkFits(w.x + Math.sin(yaw) * d, w.z + Math.cos(yaw) * d))
        w.yaw += [0, Math.PI, Math.PI / 2, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, Math.PI * 0.75, -Math.PI * 0.75].find((turn) => open(w.yaw + turn)) ?? 0
      }
    }
    if (!meal || Math.hypot(throttle, steering) > 0.2 || (input.looked ?? 0) > meal.started) watch.on = false
    watch.mix += ((watch.on ? 1 : 0) - watch.mix) * (1 - Math.exp(-dt * 5))
    if (watch.mix < 0.002) watch.mix = 0
    Object.assign(live.player, {
      x: px, z: pz, yaw: onFoot ? w.yaw : controlled.yaw, speed: onFoot ? w.speed : controlled.speed, mode: onFoot || carried ? 'walk' : ridden ? 'bike' : 'car', body: ride, slip: onFoot || ridden || carried ? 0 : car.slipAngle ?? 0,
      handbrake: driven && (actions.has('handbrake') || actions.has('brake')) && Math.abs(car.speed) > 2, steer: steering, blocked: controlled.blocked, airborne: j.height > 0, impact: Math.abs(impact), ready: true,
    })
    Object.assign(live.car, { x: car.x, z: car.z, yaw: car.yaw, speed: car.speed })
    if (multiplayer) {
      const p = pose.current
      const moveState: MovementState = carried ? 'idle' : !onFoot && !ridden
        ? 'drive'
        : p.airborne
          ? 'jump'
          : p.speed > 2.5
            ? 'run'
            : p.speed > 0.15
              ? 'walk'
              : 'idle'
      multiplayer.publishMovement({
        x: carried ? px : p.x,
        y: carried ? -100 : p.y,
        z: carried ? pz : p.z,
        yaw: carried ? 0 : p.yaw,
        speed: carried ? 0 : ridden ? ridden.speed : p.speed,
        bike: ridden ? { id: ridden.id, lean: Math.round(ridden.lean * 100) / 100, steer: Math.round(ridden.steer * 100) / 100, crank: Math.round(ridden.crankAngle * 100) / 100 } : undefined,
        mode: onFoot || ridden || carried ? 'walk' : 'drive',
        state: moveState,
        airborne: Boolean(p.airborne),
        seated: Boolean(p.seated),
        vehicle: {
          active: true,
          x,
          y: suspensionHeight.current,
          z,
          yaw,
          speed: car.speed,
          color: multiplayer.getAppearance().carColor,
          vehicleId: `ride-${ride}`,
        },
      })
    }
    const behind = Boolean(input.behind) && !flying
    if (behind !== wasBehind.current) { wasBehind.current = behind; cameraInitialized.current = false }
    const toFront = heading - walker.current.yaw - Math.PI - view.orbit
    const orbit = view.orbit + Math.atan2(Math.sin(toFront), Math.cos(toFront)) * watch.mix, pitch = view.pitch + (0.1 - view.pitch) * watch.mix
    const cameraYaw = heading - orbit + (behind ? Math.PI : 0)
    const viewportLead = Math.min(1, size.width / Math.max(1, size.height))
    const usual = onFoot ? view.distance * (input.aim ? 0.55 : 1) : view.distance * (1 + (1 - viewportLead) * 0.6)
    const followDistance = usual + (2.4 - usual) * watch.mix
    const planarDistance = Math.cos(pitch) * followDistance
    const lead = onFoot || behind ? 0 : Math.max(0, 1 - Math.abs(view.orbit) / 1.05) * (ridden ? 2.4 : 7) * Math.cos(view.pitch) ** 4 * viewportLead
    // On foot the camera looks past the right shoulder, so the player never hides what is ahead. It moves in where there is no room.
    const wide = onFoot && !behind && (input.locked || input.aim) ? (input.aim ? 0.62 : 0.48) * (1 - watch.mix) : 0
    const across = shoulder.current + (wide - shoulder.current) * (1 - Math.exp(-dt * 8)), shiftX = -Math.cos(cameraYaw) * across, shiftZ = Math.sin(cameraYaw) * across
    shoulder.current = !across || openFits(px + shiftX, pz + shiftZ) ? across : 0
    const sx = shoulder.current ? shiftX : 0, sz = shoulder.current ? shiftZ : 0
    dip.current *= Math.exp(-dt * 9)
    const feet = footing.current - (calm ? 0 : dip.current)
    cameraDesired.set(px + sx - Math.sin(cameraYaw) * planarDistance, Math.max(rideHeight(px - Math.sin(cameraYaw) * planarDistance, pz - Math.cos(cameraYaw) * planarDistance) + 0.12, (onFoot || ridden ? feet+1.5 : seen.eye) + Math.sin(pitch) * followDistance),
      pz + sz - Math.cos(cameraYaw) * planarDistance)
    cameraOrigin.set(px + sx, onFoot || ridden ? feet+(onFoot ? 1.45 : 1.15) : rideHeight(px,pz)+1.15, pz + sz)
    cameraDirection.copy(cameraDesired).sub(cameraOrigin)
    const desiredDistance=cameraDirection.length()
    cameraDirection.normalize()
    cameraRay.set(cameraOrigin,cameraDirection)
    cameraRay.camera=camera
    cameraRay.far=desiredDistance
    // Conservative footprint-based obstruction check; avoids full-scene mesh raycasts.
    let safeDistance = desiredDistance
    if (wallFits(cameraOrigin.x, cameraOrigin.z)) {
      const samples = Math.min(48, Math.max(1, Math.ceil(desiredDistance / 0.5)))
      for (let i = 1; i <= samples; i++) {
        const d = desiredDistance * i / samples
        if (!wallFits(cameraOrigin.x + cameraDirection.x * d, cameraOrigin.z + cameraDirection.z * d)) {
          safeDistance = Math.max(0.15, desiredDistance * (i - 1) / samples - 0.15)
          break
        }
      }
    }
    // Around a chair people move only a step or two, so the camera glides past a post or a trunk instead of jumping in front of it.
    const seated = sitting.current !== null
    cameraSafeDistance.current = Math.max(seated ? cameraSafeDistance.current - dt * 3 : 0, Math.min(safeDistance, cameraSafeDistance.current + dt * 5))
    cameraDesired.copy(cameraOrigin).addScaledVector(cameraDirection, cameraSafeDistance.current)
    const lookTarget = target.set(px + sx + Math.sin(heading) * lead, onFoot || ridden ? feet+1.25 : rideHeight(px,pz)+seen.eye + 0.1, pz + sz + Math.cos(heading) * lead)
    if (!cameraInitialized.current || camera.position.distanceTo(cameraDesired) > 120) {
      camera.position.copy(cameraDesired)
      smoothTarget.copy(lookTarget)
      cameraInitialized.current = true
    } else {
      if (safeDistance < desiredDistance && !seated) camera.position.copy(cameraDesired)
      // A captured mouse must turn the view at once; only a dragged or drifting camera glides.
      else camera.position.lerp(cameraDesired, 1 - Math.exp(-dt * (input.locked ? 45 : 12)))
      smoothTarget.lerp(lookTarget, 1 - Math.exp(-dt * (input.locked ? 45 : 16)))
    }
    if (camera instanceof PerspectiveCamera) {
      const baseFov = size.width >= size.height ? 57 : 66
      const speedBoost = input.aim && !behind ? -20 : calm ? 0 : flying ? Math.min(12, Math.hypot(flying.vx, flying.vz) * 0.5) : onFoot ? (walker.current.speed > 3 ? 5 : 0) : Math.min(9, Math.abs(controlled.speed) * (ridden ? 0.52 : 0.35))
      const nextFov = camera.fov + (baseFov + speedBoost - camera.fov) * (1 - Math.exp(-dt * 5))
      if (Math.abs(nextFov - camera.fov) > 0.01) {
        camera.fov = nextFov
        camera.updateProjectionMatrix()
      }
    }
    if (jolt.current > 0.004) { camera.position.x += (Math.random() - 0.5) * jolt.current; camera.position.y += (Math.random() - 0.5) * jolt.current }
    const cameraGround=walkHeight(camera.position.x,camera.position.z)
    camera.position.y=Math.max(camera.position.y,Number.isFinite(cameraGround)?cameraGround+.65:1.1,.85)
    if (firstPerson) {
      // Through the player's own eyes, with a slight nod at each step.
      bob.current += walker.current.speed * dt * 4.4
      const nod = calm || j.height > 0 ? 0 : Math.sin(bob.current) * Math.min(0.028, walker.current.speed * 0.008)
      camera.position.set(px + Math.sin(cameraYaw) * 0.12, feet + 1.62 + j.height + nod, pz + Math.cos(cameraYaw) * 0.12)
      smoothTarget.set(camera.position.x + Math.sin(cameraYaw) * Math.cos(view.pitch), camera.position.y - Math.sin(view.pitch), camera.position.z + Math.cos(cameraYaw) * Math.cos(view.pitch))
      cameraInitialized.current = false
    }
    if (playerGroup.current) playerGroup.current.visible = !firstPerson
    craft.root.visible = Boolean(flying) && cameraMode.current !== 2
    if (flying) {
      // The drone turns with the camera; the pilot stays where they stood.
      flying.yaw -= view.orbit; view.orbit = 0; view.distance = Math.min(9, view.distance)
      stepDrone(flying, dt, { forward: throttle, lateral: wheel, lift: Number(actions.has('brake')) - Number(actions.has('handbrake')) + (pad?.pedal ?? 0), fast: Boolean(input.sprint), sight: droneSight(view.pitch, [0.2, 0.3, 0.06][cameraMode.current] ?? 0.2) }, (x, z) => Math.max(flightFloor(x, z), walkHeight(x, z)),
        (x, z) => x > flightBounds[0] && x < flightBounds[1] && z > flightBounds[2] && z < flightBounds[3])
      craft.root.position.set(flying.x, flying.y, flying.z); craft.root.rotation.set(flying.pitch, flying.yaw, flying.roll, 'YXZ')
      craft.props.forEach((prop, i) => { prop.rotation.y = i % 3 ? flying.spin : -flying.spin })
      const sin = Math.sin(flying.yaw), cos = Math.cos(flying.yaw), eye = cameraMode.current === 2, back = eye ? -0.35 : view.distance
      cameraDesired.set(flying.x - sin * Math.cos(view.pitch) * back, flying.y + (eye ? -0.05 : 0.25 + Math.sin(view.pitch) * back), flying.z - cos * Math.cos(view.pitch) * back)
      cameraDesired.y = Math.max(cameraDesired.y, flightFloor(cameraDesired.x, cameraDesired.z) + 0.3)
      const from = chase.current ??= cameraDesired.clone()
      camera.position.copy(from.lerp(cameraDesired, eye || from.distanceTo(cameraDesired) > 40 ? 1 : 1 - Math.exp(-dt * 14)))
      smoothTarget.set(camera.position.x + sin * Math.cos(view.pitch), camera.position.y - Math.sin(view.pitch), camera.position.z + cos * Math.cos(view.pitch))
      cameraInitialized.current = false
    } else chase.current = null
    camera.lookAt(smoothTarget)
    reportClock.current += delta
    if (reportClock.current >= 0.12) {
      reportClock.current = 0
      const nearby = onFoot ? nearestVehicle() : undefined
      const groundHeight = rideHeight(px, pz)
      const report: DriveReport = {
        mode: onFoot ? 'walk' : 'drive',
        vehicle: onFoot ? undefined : occupied.current,
        interactionVehicle: onFoot ? nearby?.id : occupied.current,
        riding: multiplayer?.riding?.id,
        energy: multiplayer ? Math.round(multiplayer.stamina.value) : 100,
        lift: lift && (!nearby || lift.distance + rides.hatch.width / 2 <= Math.hypot(w.x - nearby.pose.x, w.z - nearby.pose.z)) ? lift.id : undefined,
        rpm: ridden && ridden.id === 'motorcycle' ? Math.round(ridden.rpm / 50) * 50 : undefined,
        ignition: ridden?.ignition,
        rideables: vehicles.current.map(vehicle => ({ id:vehicle.id, position:displayPoint(vehicle.x,vehicle.z) })),
        airborne: j.height > 0,
        doorMoving: !!transition.current,
        seat: flying ? undefined : sitting.current ? 'taken' : chair ? 'free' : undefined,
        canEnter: !transition.current && !fall.current?.down && (onFoot ? (!!nearby || !!lift || !!chair || !!sitting.current) && j.height === 0 : !!carried || Math.abs(controlled.speed)<0.8),
        speed: Math.round(Math.abs(flying ? Math.hypot(flying.vx, flying.vy, flying.vz) : onFoot ? w.speed : controlled.speed) * 3.6),
        distance: Math.round((car.distance + walked.current + vehicles.current.reduce((total, vehicle) => total + vehicle.distance, 0)) * 10) / 10,
        position: displayPoint(px, pz),
        yaw: displayHeading(onFoot ? w.yaw : controlled.yaw), blocked: !onFoot && controlled.blocked,
        drone: flying ? Math.max(0, Math.round(flying.y - 0.5)) : undefined,
        firstPerson: firstPerson || undefined,
        throttle: carried ? Math.min(1, Math.abs(carried.speed) / seen.top) : onFoot ? 0 : Math.round(Math.abs(throttle)*20)/20,
        braking: !onFoot && !carried && (actions.has('brake') || actions.has('handbrake') || throttle * controlled.speed < -0.05),
        slipAngle: onFoot || ridden ? 0 : Math.round(Math.abs(car.slipAngle ?? 0)*100)/100,
        body: carried?.ride ?? ride, topSpeed: Math.round((ridden ? rideableProfiles[ridden.id].speedLimit : seen.top) * 3.6),
        surface: groundHeight <= 0.175 ? 'grass' : groundHeight > 0.195 ? 'paving' : 'road',
        heading: displayHeading(cameraYaw),
        cameraDistance: Math.round(view.distance * 100) / 100,
        cameraOrbit: Math.round(view.orbit * 1000) / 1000,
        walkHeading: onFoot ? displayHeading(cameraYaw) : undefined,
      }
      const last = lastReport.current
      if (report.drone !== last.drone || report.firstPerson !== last.firstPerson || report.vehicle !== last.vehicle || report.interactionVehicle !== last.interactionVehicle || report.riding !== last.riding || report.energy !== last.energy || report.lift !== last.lift || report.rpm !== last.rpm || report.ignition !== last.ignition
        || report.airborne !== last.airborne || report.doorMoving !== last.doorMoving || report.mode !== last.mode || report.canEnter !== last.canEnter || report.seat !== last.seat || report.body !== last.body || report.surface !== last.surface || report.speed !== last.speed || report.distance !== last.distance || report.blocked !== last.blocked
        || report.yaw !== last.yaw || report.position?.[0] !== last.position?.[0] || report.position?.[1] !== last.position?.[1]
        || report.throttle !== last.throttle || report.braking !== last.braking || report.slipAngle !== last.slipAngle
        || report.cameraDistance !== last.cameraDistance || report.cameraOrbit !== last.cameraOrbit) {
        lastReport.current = report
        onReport(report)
      }
    }
  })

  return spawn ? <>
    <primitive object={rig.root} />
    <primitive object={craft.root} />
    <group ref={playerGroup}><InVehicle vehicle={inside}><PlayerCharacter pose={pose} avatar={appearance?.avatar} skinId={appearance?.skin} shirtColor={appearance?.shirtColor}/></InVehicle></group>
    <RouteLine {...{ data, goal, walkFits, driveFits, walkHeight, rideHeight }} onBicycle={() => occupied.current === 'bicycle'} />
    <FoodCounters height={walkHeight} />
    <CampusLife {...{ data, spawn, night, quality, walkFits, walkHeight, rideHeight }} staff={shopFittings.staff} carFits={(x, z, yaw) => fits({ x, z, yaw })} />
    {startingRideables.map(vehicle => <RideableModel key={vehicle.id} id={vehicle.id} vehicles={vehicles} height={vehicle.id === 'bicycle' ? walkHeight : rideHeight} />)}
  </> : null
}
