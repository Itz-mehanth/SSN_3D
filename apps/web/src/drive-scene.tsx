import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useLoader, useThree } from '@react-three/fiber'
import { Box3, Group, Mesh, PerspectiveCamera, Vector3, Raycaster, Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { findDriveSpawn, makeDriveArea, makeRideHeight, stepDrive, makeWalkArea, stepWalk, type WalkState, type DriveState } from './drive-model'
import { beginPunch, createCombatState, stepCombat, punchTargets } from './combat-model'
import { ParkedVehicles } from './parked-vehicles'
import { CampusPedestrians } from './campus-pedestrians'
import { PracticeRagdoll } from './practice-ragdoll'
import { PlayerCharacter, type PlayerPose } from './player-character'
import type { CampusData, Point } from './campus-scene'
import type { MultiplayerManager } from './multiplayer/network'
import type { MovementState } from './multiplayer/types'

export type DriveAction = 'forward' | 'reverse' | 'left' | 'right' | 'brake' | 'handbrake'
export interface DriveControls {
  keys: Map<string, DriveAction>
  touches: Map<number, DriveAction>
  orbit: number
  pitch: number
  zoom: number
  interact?: number
  punch?: number
  sprint?: boolean
  stick?: {forward:number; lateral:number}
}
export interface DriveReport {
  mode?: 'walk' | 'drive'
  canEnter?: boolean
  airborne?: boolean
  doorMoving?: boolean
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
}
const feedback=(kind:string)=>window.dispatchEvent(new CustomEvent('ssn-game-feedback',{detail:kind}))
const defaultView = { orbit: 0.19, pitch: 0.11, distance: 5.8 }
const displayPoint = (x: number, z: number): Point => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]
const displayHeading = (angle: number) => Math.round(angle * 1000) / 1000
export const idleDrive: DriveReport = { speed: 0, distance: 0, position: null, yaw: 0, blocked: false,
  cameraDistance: defaultView.distance, cameraOrbit: defaultView.orbit }
const carUrl = `${import.meta.env.BASE_URL}vehicles/race-car-01.glb`

export function CampusDrive({ data, destination, controls, reset, onReport, onZoom, night = false, multiplayer }: {
  data: CampusData
  night?: boolean
  destination?: Point
  controls: RefObject<DriveControls>
  reset: number
  onReport: (report: DriveReport) => void
  onZoom: (zoom: number) => void
  multiplayer?: MultiplayerManager
}) {
  const { scene } = useLoader(GLTFLoader, carUrl)
  const { camera, size, scene: world } = useThree()
  const cameraRay = useMemo(()=>new Raycaster(),[])
  const cameraOrigin = useMemo(()=>new Vector3(),[])
  const cameraDesired = useMemo(()=>new Vector3(),[])
  const cameraDirection = useMemo(()=>new Vector3(),[])
  const cameraSafeDistance = useRef(Infinity)
  const cameraInitialized = useRef(false)
  const smoothTarget = useMemo(() => new Vector3(), [])
  const playerGroup = useRef<Group>(null)
  const headlightTarget = useMemo(()=>{const o=new Object3D();o.position.set(0,.1,18);return o},[])
  const fits = useMemo(() => makeDriveArea(data.boundary.ring, [
    ...(data.dividedRoad?.median ?? []),
    ...data.buildings.flatMap(({ polygons, model }) => model ? (model.collisions ? [...polygons, ...model.collisions.map(ring => [ring])] : [...polygons, [model.envelope]]) : polygons),
    ...data.scenicSpots.flatMap(({ model }) => (model.collisions ?? [model.envelope]).map(ring => [ring])),
  ],
    [...data.landscape.vegetation, ...data.landscape.campusVegetation, ...data.landscape.park.vegetation]
      .filter(({ kind }) => kind !== 'shrub').map(({ position }) => position)), [data])
  const walkFits = useMemo(() => makeWalkArea(data.boundary.ring, [
    ...(data.dividedRoad?.median ?? []),
    ...data.buildings.flatMap(({ polygons, model }) => model ? (model.collisions ? [...polygons, ...model.collisions.map(ring => [ring])] : [...polygons, [model.envelope]]) : polygons),
    ...data.scenicSpots.flatMap(({ id, model }) => id === 'clock-tower'
      ? [[Array.from({length:33},(_,i)=>{const a=i*Math.PI/16;return [model.center[0]+6.48*Math.cos(a),model.center[1]+6.48*Math.sin(a)] as Point})]]
      : id === 'water-fountain'
        ? [
          [Array.from({length:33},(_,i)=>{const a=i*Math.PI/16;return [model.center[0]+3.5*Math.cos(a),model.center[1]+3.5*Math.sin(a)] as Point})],
          ...Array.from({length:24},(_,k)=>{const a=(7.5+k*15)*Math.PI/180,cx=model.center[0]+11.55*Math.cos(a),cz=model.center[1]+11.55*Math.sin(a),r=0.25;return [[ [cx-r,cz-r],[cx+r,cz-r],[cx+r,cz+r],[cx-r,cz+r],[cx-r,cz-r] ] as Point[]]}),
          ...[ [5.5,6.2,0.23],[9.3,10.0,0.14],[12.9,13.6,0.105] ].flatMap(([r0,r1,gap])=>
            [0,1,2,3].map(q=>{const a0=q*Math.PI/2+gap,a1=(q+1)*Math.PI/2-gap,steps=10;const outer=Array.from({length:steps+1},(_,i)=>{const a=a0+(a1-a0)*i/steps;return [model.center[0]+r1*Math.cos(a),model.center[1]+r1*Math.sin(a)] as Point});const inner=Array.from({length:steps+1},(_,i)=>{const a=a1-(a1-a0)*i/steps;return [model.center[0]+r0*Math.cos(a),model.center[1]+r0*Math.sin(a)] as Point});return [[...outer,...inner,outer[0]]]})
          ),
        ]
        : (model.collisions ?? [model.envelope]).map(ring => [ring])),
    ...data.areas.filter(a => a.category === 'water').flatMap(a => a.polygons),
  ], [...data.landscape.vegetation, ...data.landscape.campusVegetation, ...data.landscape.park.vegetation].filter(p => p.kind !== 'shrub').map(p => p.position)), [data])
  const walker = useRef<WalkState>({ x:0,z:0,yaw:0,speed:0 })
  const pose = useRef<PlayerPose>({ x:0,y:-100,z:0,yaw:0,speed:0 })
  const walking = useRef(false)
  const lastInteract = useRef(0)
  const combat = useRef(createCombatState())
  const lastPunch = useRef(0)
  const practiceAvatarGroup = useRef<Group>(null)
  const practicePose = useRef<PlayerPose>({x:0,y:-100,z:0,yaw:0,speed:0})
  const practice = useRef({health:100,recovery:0,dx:0,dz:0,vehicleContact:false})
  const walkHeading = useRef(0)
  const walked = useRef(0)
  const jump = useRef({height:0,velocity:0,held:false})
  const transition = useRef<{ entering: boolean; elapsed: number; side: number; x: number; z: number } | null>(null)
  const rideHeight = useMemo(() => {
    const elevations = { asphalt: 0.44, paving: 0.46, grooved: 0.475, kerb: 0.58, lawn: 0.19 }
    return makeRideHeight([
      ...data.landscape.surfaces.map(({ kind, polygons }) => ({ height: elevations[kind], polygons })),
      ...data.areas.map(({ polygons }) => ({ height: 0.16, polygons })),
    ], data.routes.map(({ kind, ...route }) => ({ ...route, height: kind === 'road' ? 0.435 : 0.38 })))
  }, [data])
  // Clock tower terraces are walkable stairs, not a single solid footprint.
  const walkHeight = (x:number,z:number) => {
    const tower=data.scenicSpots.find(s=>s.id==='clock-tower')
    const radius=tower?Math.hypot(x-tower.position[0],z-tower.position[1]):Infinity
    const radii=[27,26.35,25.7,25.05,24.4,23.75,20.8,20.15,19.5,18.85,18.2,17.55,14.5,13.85,13.2,12.55,11.9,11.25]
    let height=rideHeight(x,z)
    radii.forEach((r,i)=>{if(radius<=r)height=Math.max(height,.17+(i===0?.18:.34+(i-1)*.16))})
    return height
  }
  const spawn = useMemo(() => {
    const [x, z] = data.pilot.center
    return findDriveSpawn(data.driveRoads, destination ?? [x - 65, z - 73], fits,
      destination ? undefined : 'way/384463571')
  }, [data, destination, fits])
  const state = useRef<DriveState>(null)
  const suspensionHeight = useRef(0)
  const suspensionVelocity = useRef(0)
  const bodyPitch = useRef(0)
  const bodyRoll = useRef(0)
  const wheelSteering = useRef(0)
  const cameraView = useRef({ ...defaultView })
  const reportClock = useRef(0)
  const lastReport = useRef(idleDrive)
  const target = useMemo(() => new Vector3(), [])
  const { model, wheels, doors } = useMemo(() => {
    const model = new Group()
    const body = scene.clone()
    body.scale.setScalar(1.0)
    model.add(body)
    model.updateMatrixWorld(true)
    model.traverse((object) => {
      if (object instanceof Mesh) {
        object.castShadow = true
        object.receiveShadow = true
      }
    })
    const wheels = ['FL','FR','RL','RR'].flatMap(corner=>{
      const tire=model.getObjectByName(`Wheel_${corner}`)
      if(!tire)return []
      const pivot=new Group()
      new Box3().setFromObject(tire,true).getCenter(pivot.position)
      const steeringPivot = new Group()
      steeringPivot.position.copy(pivot.position)
      model.add(steeringPivot)
      steeringPivot.add(pivot)
      pivot.position.set(0, 0, 0)
      steeringPivot.updateMatrixWorld(true)
      pivot.attach(tire)
      return [{ spin: pivot, steer: steeringPivot, front: corner.startsWith('F') }]
    })
    const doors = [-1,1].map(side => {
      const panel = model.getObjectByName(side<0?'door_l':'door_r')
      if (!panel) return null
      const center = new Box3().setFromObject(panel,true).getCenter(new Vector3())
      const pivot = new Group()
      pivot.position.copy(center)
      pivot.position.z += 0.61
      model.add(pivot)
      pivot.attach(panel)
      return pivot
    })
    return { model, wheels, doors }
  }, [scene])

  useLayoutEffect(() => {
    if (!spawn) return
    state.current = { ...spawn }
    walking.current = false
    transition.current = null
    doors.forEach(door => { if (door) door.rotation.y = 0 })
    walked.current = 0
    jump.current = {height:0,velocity:0,held:false}
    lastInteract.current = controls.current.interact ?? 0
    combat.current = createCombatState()
    practice.current = {health:100,recovery:0,dx:0,dz:0,vehicleContact:false}
    practicePose.current.y = -100
    for (let i=0;i<16;i++) {
      const a=i*Math.PI/8, x=spawn.x+Math.sin(a)*5,z=spawn.z+Math.cos(a)*5
      if(walkFits(x,z)){practicePose.current={x,y:walkHeight(x,z),z,yaw:a+Math.PI,speed:0};break}
    }
    lastPunch.current = controls.current.punch ?? 0
    suspensionHeight.current = rideHeight(spawn.x, spawn.z)
    suspensionVelocity.current = 0
    bodyPitch.current = 0
    bodyRoll.current = 0
    cameraView.current = { ...defaultView }
    cameraInitialized.current = false
    cameraSafeDistance.current = Infinity
    wheelSteering.current = 0
    for (const wheel of wheels) { wheel.spin.rotation.x = 0; wheel.steer.rotation.y = 0 }
    const initial: DriveReport = { ...idleDrive, position: displayPoint(spawn.x, spawn.z), yaw: displayHeading(spawn.yaw) }
    lastReport.current = initial
    onReport(initial)
  }, [spawn, reset, onReport, wheels, doors, rideHeight, controls])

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
    const previousX = car.x, previousZ = car.z
    const previousSpeed = car.speed
    const wasBlocked=car.blocked
    const previousYaw = car.yaw
    const steps = Math.max(1, Math.ceil(dt / 0.04))
    const throttle = input.stick?.forward ?? axis('forward', 'reverse')
    const steering = input.stick?.lateral ?? axis('left', 'right')
    const interaction = input.interact ?? 0
    if (interaction !== lastInteract.current) {
      lastInteract.current = interaction
      if (transition.current) {
        // Ignore repeated interaction during a door sequence.
      } else if (walking.current) {
        const w = walker.current
        const side = (w.x-car.x)*Math.cos(car.yaw)-(w.z-car.z)*Math.sin(car.yaw)>=0?1:-1
        if (jump.current.height===0 && Math.hypot(w.x-car.x,w.z-car.z)<2.8) transition.current={entering:true,elapsed:0,side,x:w.x,z:w.z}
      } else if (Math.abs(car.speed)<0.8) {
        car.speed = 0
        for (const [side, lateral, longitudinal] of [[1,1.6,0],[-1,1.6,0],[1,2.1,0],[-1,2.1,0],[1,1.6,-1.2],[-1,1.6,-1.2],[1,1.6,1.2],[-1,1.6,1.2],[1,0,-2.3],[1,0,2.3]]) {
          const px = car.x+Math.cos(car.yaw)*side*lateral+Math.sin(car.yaw)*longitudinal
          const pz = car.z-Math.sin(car.yaw)*side*lateral+Math.cos(car.yaw)*longitudinal
          if (!walkFits(px,pz)) continue
          walker.current = {x:px,z:pz,yaw:car.yaw,speed:0}
          transition.current = {entering:false,elapsed:0,side,x:px,z:pz}
          walkHeading.current = car.yaw
          cameraView.current.orbit = 0
          cameraView.current.pitch = 0.24
          break
        }
      }
    }
    const active = transition.current
    if(active && active.elapsed===0)feedback('door')
    if (active) {
      car.speed = 0
      active.elapsed += dt
      const t = Math.min(1,active.elapsed/1.5)
      const doorProgress = Math.max(0, Math.min(1, t / 0.25, (1 - t) / 0.25))
      const opening = doorProgress * doorProgress * (3 - 2 * doorProgress)
      const door = doors[active.side<0?0:1]
      if (door) door.rotation.y = -active.side*opening*1.05
      if (t>=1) {
        walking.current = !active.entering
        walker.current = {x:active.x,z:active.z,yaw:car.yaw,speed:0}
        transition.current = null
      }
    } else if (walking.current) {
      const w = walker.current
      const bx = w.x, bz = w.z
      for (let step=0;step<steps;step++) stepWalk(w,dt/steps,throttle,steering,walkHeading.current-cameraView.current.orbit,Boolean(input.sprint),
        (px,pz)=>walkFits(px,pz)&&Math.hypot(px-car.x,pz-car.z)>1.5)
      walked.current += Math.hypot(w.x-bx,w.z-bz)
      car.speed = 0
    } else {
      for (let step=0;step<steps;step++) stepDrive(car,dt/steps,throttle,steering,actions.has('brake'),fits,actions.has('handbrake'))
    }
    if(car.blocked&&!wasBlocked&&Math.abs(previousSpeed)>1.5&&!walking.current)feedback('collision')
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
    model.position.set(x, suspensionHeight.current + 0.002, z)
    model.rotation.set(bodyPitch.current, yaw, bodyRoll.current, 'YXZ')
    const steerTarget = walking.current || transition.current ? 0 : Math.max(-1, Math.min(1, steering)) * 0.52 / (1 + 0.85 * (Math.abs(car.speed) / 9.5) ** 2)
    wheelSteering.current += (steerTarget - wheelSteering.current) * (1 - Math.exp(-dt * 12))
    for (const wheel of wheels) {
      wheel.steer.rotation.y = wheel.front ? wheelSteering.current : 0
      wheel.spin.rotation.x = (wheel.spin.rotation.x + car.speed * dt / 0.34) % (2 * Math.PI)
    }

    const view = cameraView.current
    view.orbit += input.orbit
    view.orbit = Math.atan2(Math.sin(view.orbit), Math.cos(view.orbit))
    view.pitch = Math.min(Math.PI / 2 - 0.01, Math.max(-0.08, view.pitch + input.pitch))
    view.distance = Math.min(95, Math.max(3.6, view.distance * Math.exp(input.zoom)))
    input.orbit = 0
    input.pitch = 0
    input.zoom = 0
    const j = jump.current
    const wasAirborne=j.height>0
    const pressed = actions.has('brake')
    if (walking.current && !transition.current) {
      if (pressed && !j.held && j.height===0) {j.velocity=4.2;feedback('jump')}
      for(let i=0;i<steps;i++) {
        const h = dt / steps
        j.height = Math.max(0, j.height + j.velocity * h - 0.5 * 9.81 * h * h)
        j.velocity = j.height > 0 ? j.velocity - 9.81 * h : 0
      }
    } else {j.height=0;j.velocity=0}
    if(wasAirborne&&j.height===0&&walking.current&&!transition.current)feedback('land')
    j.held=pressed
    const w = walker.current
    const onFoot = walking.current
    const px = onFoot ? w.x : x, pz = onFoot ? w.z : z
    const heading = onFoot ? walkHeading.current : yaw
    pose.current = {x:px,y:onFoot?walkHeight(px,pz)+j.height:-100,z:pz,yaw:w.yaw,speed:onFoot?w.speed:0,airborne:j.height>0,emote:multiplayer?.localEmote??null}
    const punch = input.punch ?? 0
    if (!onFoot || transition.current || j.height > 0) combat.current = createCombatState()
    else if (punch !== lastPunch.current && beginPunch(combat.current)) feedback('punch')
    lastPunch.current = punch
    const hitWindow = stepCombat(combat.current, dt)
    const npc = practicePose.current, reaction = practice.current
    if (npc.y > -20) {
      // Swept arcade contact proxy; only the local fictional practice NPC reacts.
      const mx=x-previousX,mz=z-previousZ
      const travelSq=mx*mx+mz*mz
      const t=travelSq>1e-8?Math.max(0,Math.min(1,((npc.x-previousX)*mx+(npc.z-previousZ)*mz)/travelSq)):0
      const contact=Math.hypot(npc.x-previousX-mx*t,npc.z-previousZ-mz*t)<1.6
      if (!onFoot && !transition.current && contact && !reaction.vehicleContact && reaction.recovery<=0 && travelSq>1e-8) {
        const strength=Math.min(1,Math.abs(car.speed)/9.5)
        reaction.health=Math.max(0,reaction.health-Math.round(10+30*strength))
        reaction.recovery=reaction.health===0?2:.35
        const distance=Math.sqrt(travelSq)
        reaction.dx=mx/distance*(1+2*strength);reaction.dz=mz/distance*(1+2*strength)
      }
      reaction.vehicleContact=contact
      if (hitWindow && onFoot && punchTargets(combat.current,w,[{id:'practice',x:npc.x,z:npc.z,enabled:reaction.recovery<=0}],target=>{
        for(let i=1;i<=5;i++) if(!walkFits(w.x+(target.x-w.x)*i/5,w.z+(target.z-w.z)*i/5)) return false
        return true
      }).length) {
        feedback('hit')
        reaction.health=Math.max(0,reaction.health-20)
        reaction.recovery=reaction.health===0?2:0.35
        reaction.dx=Math.sin(w.yaw)*2;reaction.dz=Math.cos(w.yaw)*2
      }
      if(reaction.recovery>0){
        const nx=npc.x+reaction.dx*dt,nz=npc.z+reaction.dz*dt
        if(walkFits(nx,nz)){npc.x=nx;npc.z=nz;npc.y=walkHeight(nx,nz)}
        reaction.dx*=Math.exp(-dt*8);reaction.dz*=Math.exp(-dt*8)
        reaction.recovery=Math.max(0,reaction.recovery-dt)
        if(reaction.recovery===0 && reaction.health===0)reaction.health=100
      }
      const remaining = reaction.recovery
      // Stylized whole-body fall: ease down, hold, then ease upright.
      const fall = reaction.health===0 ? Math.min(1,(2-remaining)/.28,remaining/.55) : 0
      const stagger = reaction.health>0 ? Math.sin(Math.PI*Math.min(1,remaining/.35))*.24 : 0
      const amount = Math.max(0,fall)
      npc.reactionTilt = -Math.PI/2 * amount - stagger
      npc.y = walkHeight(npc.x,npc.z) + .14*amount
      npc.speed=remaining>0 ? 0 : Math.hypot(reaction.dx,reaction.dz)
      npc.yaw=Math.atan2(w.x-npc.x,w.z-npc.z)
    }
    if(practiceAvatarGroup.current) practiceAvatarGroup.current.visible = !(reaction.health===0 && reaction.recovery>.55)
    pose.current.punchPhase = combat.current.phase
    if (active && transition.current) {
      const t = Math.min(1,active.elapsed/1.5)
      const progress = Math.max(0, Math.min(1, (t - 0.25) / 0.5))
      const travel = progress * progress * (3 - 2 * progress)
      const seated = active.entering ? travel : 1-travel
      const sx = x + Math.cos(yaw)*active.side*0.35
      const sz = z - Math.sin(yaw)*active.side*0.35
      pose.current = {x:active.x+(sx-active.x)*seated,y:walkHeight(active.x,active.z)*(1-seated)+(rideHeight(x,z)+0.12)*seated,z:active.z+(sz-active.z)*seated,yaw,speed:0,seated:seated>0.55}
    }
    if (multiplayer) {
      const p = pose.current
      const moveState: MovementState = !onFoot
        ? 'drive'
        : p.airborne
          ? 'jump'
          : p.speed > 2.5
            ? 'run'
            : p.speed > 0.15
              ? 'walk'
              : 'idle'
      multiplayer.publishMovement({
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        speed: p.speed,
        mode: onFoot ? 'walk' : 'drive',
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
        },
      })
    }
    const cameraYaw = heading - view.orbit
    const planarDistance = Math.cos(view.pitch) * view.distance
    const lead = onFoot ? 0 : Math.max(0, 1 - Math.abs(view.orbit) / 1.05) * 7 * Math.cos(view.pitch) ** 4
    cameraDesired.set(px - Math.sin(cameraYaw) * planarDistance, Math.max(rideHeight(px - Math.sin(cameraYaw) * planarDistance, pz - Math.cos(cameraYaw) * planarDistance) + 0.12, (onFoot ? walkHeight(px,pz)+1.5 : 0.9) + Math.sin(view.pitch) * view.distance),
      pz - Math.cos(cameraYaw) * planarDistance)
    cameraOrigin.set(px, onFoot ? walkHeight(px,pz)+1.45 : rideHeight(px,pz)+1.15, pz)
    cameraDirection.copy(cameraDesired).sub(cameraOrigin)
    const desiredDistance=cameraDirection.length()
    cameraDirection.normalize()
    cameraRay.set(cameraOrigin,cameraDirection)
    cameraRay.camera=camera
    cameraRay.far=desiredDistance
    // Conservative footprint-based obstruction check; avoids full-scene mesh raycasts.
    let safeDistance = desiredDistance
    if (walkFits(cameraOrigin.x, cameraOrigin.z)) {
      const samples = Math.min(48, Math.max(1, Math.ceil(desiredDistance / 0.5)))
      for (let i = 1; i <= samples; i++) {
        const d = desiredDistance * i / samples
        if (!walkFits(cameraOrigin.x + cameraDirection.x * d, cameraOrigin.z + cameraDirection.z * d)) {
          safeDistance = Math.max(0.15, desiredDistance * (i - 1) / samples - 0.15)
          break
        }
      }
    }
    cameraSafeDistance.current = Math.min(safeDistance, cameraSafeDistance.current + dt * 5)
    cameraDesired.copy(cameraOrigin).addScaledVector(cameraDirection, cameraSafeDistance.current)
    const lookTarget = target.set(px + Math.sin(heading) * lead, onFoot ? walkHeight(px,pz)+1.25 : rideHeight(px,pz)+1.25, pz + Math.cos(heading) * lead)
    if (!cameraInitialized.current || camera.position.distanceTo(cameraDesired) > 120) {
      camera.position.copy(cameraDesired)
      smoothTarget.copy(lookTarget)
      cameraInitialized.current = true
    } else {
      if (safeDistance < desiredDistance) camera.position.copy(cameraDesired)
      else camera.position.lerp(cameraDesired, 1 - Math.exp(-dt * 12))
      smoothTarget.lerp(lookTarget, 1 - Math.exp(-dt * 16))
    }
    if (camera instanceof PerspectiveCamera) {
      const baseFov = size.width >= size.height ? 57 : 66
      const speedBoost = onFoot ? 0 : Math.min(9, Math.abs(car.speed) * 0.35)
      const nextFov = camera.fov + (baseFov + speedBoost - camera.fov) * (1 - Math.exp(-dt * 5))
      if (Math.abs(nextFov - camera.fov) > 0.01) {
        camera.fov = nextFov
        camera.updateProjectionMatrix()
      }
    }
    const cameraGround=walkHeight(camera.position.x,camera.position.z)
    camera.position.y=Math.max(camera.position.y,Number.isFinite(cameraGround)?cameraGround+.65:1.1,.85)
    camera.lookAt(smoothTarget)
    reportClock.current += delta
    if (reportClock.current >= 0.12) {
      reportClock.current = 0
      const report: DriveReport = {
        mode: onFoot ? 'walk' : 'drive',
        airborne: j.height > 0,
        doorMoving: !!transition.current,
        canEnter: !transition.current && (onFoot ? Math.hypot(px-x,pz-z)<2.8 : Math.abs(car.speed)<0.8),
        speed: Math.round(Math.abs(onFoot ? w.speed : car.speed) * 3.6),
        distance: Math.round((car.distance + walked.current) * 10) / 10,
        position: displayPoint(px, pz),
        yaw: displayHeading(onFoot ? w.yaw : yaw), blocked: car.blocked,
        throttle: onFoot ? 0 : Math.round(Math.abs(throttle)*20)/20,
        braking: !onFoot && (actions.has('brake') || actions.has('handbrake')),
        slipAngle: onFoot ? 0 : Math.round(Math.abs(car.slipAngle ?? 0)*100)/100,
        cameraDistance: Math.round(view.distance * 100) / 100,
        cameraOrbit: Math.round(view.orbit * 1000) / 1000,
      }
      const last = lastReport.current
      if (report.airborne !== last.airborne || report.doorMoving !== last.doorMoving || report.mode !== last.mode || report.canEnter !== last.canEnter || report.speed !== last.speed || report.distance !== last.distance || report.blocked !== last.blocked
        || report.yaw !== last.yaw || report.position?.[0] !== last.position?.[0] || report.position?.[1] !== last.position?.[1]
        || report.throttle !== last.throttle || report.braking !== last.braking || report.slipAngle !== last.slipAngle
        || report.cameraDistance !== last.cameraDistance || report.cameraOrbit !== last.cameraOrbit) {
        lastReport.current = report
        onReport(report)
      }
    }
  })

  const localAppearance = multiplayer?.getAppearance()
  return spawn ? <><primitive object={model}>{night&&<><primitive object={headlightTarget}/><spotLight position={[-.65,.55,1.6]} target={headlightTarget} color="#fff1cf" intensity={85} distance={28} angle={.36} penumbra={.65}/><spotLight position={[.65,.55,1.6]} target={headlightTarget} color="#fff1cf" intensity={85} distance={28} angle={.36} penumbra={.65}/></>}</primitive><group ref={playerGroup}><PlayerCharacter pose={pose} avatar={localAppearance?.avatar} skinId={localAppearance?.skin} shirtColor={localAppearance?.shirtColor}/></group><group ref={practiceAvatarGroup}><PlayerCharacter pose={practicePose} avatar="kenney-medium" /></group><PracticeRagdoll pose={practicePose} reaction={practice} /><CampusPedestrians spawn={spawn} fits={walkFits} height={walkHeight} vehicle={state} /><ParkedVehicles spawn={spawn} fits={walkFits} height={walkHeight} data={data} /></> : null
}
