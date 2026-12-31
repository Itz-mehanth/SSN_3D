import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Object3D } from 'three'
import type { CampusData, Place } from '../campus-scene'
import { live } from '../life/live'
import { footData } from '../world/gate-works'
import { along, progress, Wayfinder, type Route, type Spot, type Way } from './finder'
import { setGuidance } from './store'

/** Arrows are laid this far apart, and only this far ahead. */
const gap = 3.2, ahead = 150, most = Math.ceil(ahead / gap) + 1
/** Straying farther than this from the route asks for a new one. */
const strayed = 7
/** Milliseconds of each frame given to a search, so that a long route never stalls the game. */
const budget = 6
/** With no arrows on the ground yet, somebody is waiting for them. */
const eager = 12

/** Finds the way to the chosen place, keeps it up to date as the player moves, and draws it on the ground. */
export function RouteLine({ data, goal, onBicycle, walkFits, driveFits, walkHeight, rideHeight }: {
  data: CampusData; goal?: Place
  /** A bicycle goes where walkers go; a car or motorcycle keeps to the roads. */
  onBicycle: () => boolean
  walkFits: (x: number, z: number) => boolean; driveFits: (x: number, z: number) => boolean
  walkHeight: (x: number, z: number) => number; rideHeight: (x: number, z: number) => number
}) {
  const finders = useMemo(() => {
    const ways = (routes: CampusData['routes'], price: (kind: 'road' | 'path') => number): Way[] =>
      routes.flatMap((r) => r.lines.map((line) => ({ line, width: r.widthM, cost: price(r.kind) })))
    let walk: Wayfinder | undefined, drive: Wayfinder | undefined
    return {
      walk: () => walk ??= new Wayfinder(data.boundary.bounds, walkFits, ways(footData(data).routes, () => 1), 2),
      // A vehicle keeps to the roads, and leaves them only to get somewhere no road goes.
      drive: () => drive ??= new Wayfinder(data.boundary.bounds, driveFits, ways(data.routes, (kind) => kind === 'road' ? 1 : 3), 6),
    }
  }, [data, walkFits, driveFits])
  const arrow = useMemo(() => {
    // A chevron lying flat, pointing along +Z.
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0.7, -0.7, 0, -0.25, -0.7, 0, -0.7, 0, 0, 0.7, -0.7, 0, -0.7, 0, 0, 0.25, 0, 0, 0.7, 0.7, 0, -0.7, 0.7, 0, -0.25, 0, 0, 0.7, 0, 0, 0.25, 0.7, 0, -0.7], 3))
    return geometry
  }, [])
  useEffect(() => () => arrow.dispose(), [arrow])
  const arrows = useRef<InstancedMesh>(null), end = useRef<Group>(null)
  const state = useRef<{
    route: Route | null; key: string; wait: number; tried: number; from: Spot; time: number
    /** The search still under way, and what it is for. */
    search: { run: Generator<undefined, Route | null>; key: string } | null
  }>({ route: null, key: '', wait: 0, tried: 0, from: [0, 0], time: 0, search: null })
  const dummy = useMemo(() => new Object3D(), [])
  const rest = useRef<Spot[]>([])
  useEffect(() => () => setGuidance(null), [])
  useEffect(() => { state.current.key = ''; state.current.wait = 0; state.current.search = null; if (!goal) { rest.current = []; setGuidance(null) } }, [goal, finders])

  useFrame((_, delta) => {
    const s = state.current, mesh = arrows.current, mark = end.current
    if (!mesh || !mark) return
    const p = live.player, driving = p.mode === 'car' || (p.mode === 'bike' && !onBicycle())
    const height = driving ? rideHeight : walkHeight
    s.time += delta; s.wait -= delta; s.tried -= delta
    const by = driving ? 'road' as const : 'path' as const, key = `${goal?.id}|${by}`
    if (s.search) {
      const until = performance.now() + (s.route ? budget : eager)
      let step = s.search.run.next()
      while (!step.done && performance.now() < until) step = s.search.run.next()
      if (step.done) { s.route = step.value; s.key = s.search.key; s.search = null; s.tried = 1.5; s.wait = 0 }
    }
    if (goal && p.ready && s.wait <= 0) {
      s.wait = 0.2
      const found = s.route && s.key === key ? progress(s.route.points, p.x, p.z) : null
      // Where no route reaches, the search is dear: don't repeat it until the player has moved on.
      const moved = s.tried <= 0 && Math.hypot(p.x - s.from[0], p.z - s.from[1]) > strayed
      const wanted = s.key !== key || (moved && (!found || found.off > strayed))
      if (wanted && s.search?.key !== key) {
        const target = driving ? goal.driveEntry ?? goal.position : goal.walkEntry?.position ?? goal.position
        s.search = { run: (driving ? finders.drive() : finders.walk()).search([p.x, p.z], target), key }
        s.from = [p.x, p.z]
      }
      if (found && s.route) {
        rest.current = found.rest
        setGuidance({ to: goal.id, rest: found.rest, left: found.left, next: along(found.rest, 9).at, reached: s.route.reached, by })
      } else { rest.current = []; setGuidance(null) }
    }
    const line = goal ? rest.current : []
    let count = 0
    if (line.length > 1) {
      // The arrows drift forward, so the direction reads at a glance.
      for (let d = 2 + (s.time * 2.2) % gap; d < ahead && count < most; d += gap) {
        const { at, yaw } = along(line, d), last = line.at(-1)!
        if (Math.hypot(at[0] - last[0], at[1] - last[1]) < 1) break
        dummy.position.set(at[0], height(...at) + 0.14, at[1]); dummy.rotation.set(0, yaw, 0)
        dummy.scale.setScalar(driving ? 1.4 : 0.8); dummy.updateMatrix(); mesh.setMatrixAt(count++, dummy.matrix)
      }
      const finish = line.at(-1)!
      mark.position.set(finish[0], height(...finish), finish[1])
    }
    mesh.count = count; mesh.instanceMatrix.needsUpdate = true
    mark.visible = line.length > 1
  })

  return <>
    <instancedMesh ref={arrows} args={[arrow, undefined, most]} frustumCulled={false} renderOrder={4}>
      <meshBasicMaterial color="#ffc400" side={DoubleSide} transparent opacity={0.92} depthWrite={false} polygonOffset polygonOffsetFactor={-4} toneMapped={false} />
    </instancedMesh>
    <group ref={end} visible={false}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.16, 0]}><ringGeometry args={[1.1, 1.6, 32]} /><meshBasicMaterial color="#ffc400" side={DoubleSide} toneMapped={false} /></mesh>
      <mesh position={[0, 6, 0]}><cylinderGeometry args={[0.18, 0.18, 12, 8, 1, true]} /><meshBasicMaterial color="#ffc400" transparent opacity={0.55} depthWrite={false} toneMapped={false} /></mesh>
    </group>
  </>
}
