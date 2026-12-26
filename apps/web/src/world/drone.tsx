import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { MOUSE, PerspectiveCamera, TOUCH, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { Place } from '../campus-scene'
import { BUILD_S, buildClock } from './rise'

interface Shot { target: Vector3; offset: Vector3 }
const shot = (x: number, y: number, z: number, distance: number, azimuth: number, elevation: number): Shot => ({
  target: new Vector3(x, y, z),
  offset: new Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).multiplyScalar(distance),
})
/** Hand-composed views; anything else gets a sensible three-quarter orbit. */
const shots: Record<string, Shot> = {
  home: shot(6, 16, -34, 262, 1.86, 0.27),
  'clock-tower': shot(34, 10, -60, 82, 1.35, 0.3),
  'water-fountain': shot(-24, 3, 58, 46, -0.9, 0.46),
  'main-entrance': shot(792, 5, 50, 62, 1.35, 0.17),
  // Outside the wall: the front of the cinema from above the road, and the whole park rather than one ride.
  'rakki-cinemas': shot(1090, 9, -170, 110, -1.7, 0.2),
  wonderla: shot(-2360, 32, 1050, 380, 1.15, 0.2),
  'vinayakar-temple': shot(746.5, 2.1, -11.5, 17.5, 0.88, 0.2),
  'central-library': shot(18, 4, 104, 74, 0.15, 0.36),
}

/** Nothing on campus reaches this high; the clock tower is the tallest at about 24 m. */
const CEILING = 32

/** Close to the clock tower, where the building starts. */
const opening = shot(33, 9, -61, 128, 2.62, 0.2)

export function DroneCamera({ view, focus, reset, building, onZoom }: { building: boolean; view: 'aerial' | 'plan' | 'landscape'; focus?: Place; reset: number; onZoom: (zoom: number) => void }) {
  const { camera, gl, size } = useThree()
  const controls = useRef<OrbitControls | null>(null)
  const flight = useRef<{ fromTarget: Vector3; fromOffset: Vector3; to: Shot; t: number; duration: number } | null>(null)
  const idle = useRef(0)
  const first = useRef(true)
  const calm = useMemo(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, [])

  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement)
    orbit.enableDamping = true
    orbit.dampingFactor = 0.07
    orbit.rotateSpeed = 0.55
    orbit.zoomSpeed = 0.8
    orbit.panSpeed = 0.9
    orbit.screenSpacePanning = false
    orbit.zoomToCursor = true
    orbit.minDistance = 16
    orbit.maxDistance = 1500
    orbit.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }
    orbit.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN }
    const touched = () => { flight.current = null; idle.current = -1e9; orbit.autoRotate = false }
    orbit.addEventListener('start', touched)
    controls.current = orbit
    return () => { orbit.dispose(); controls.current = null }
  }, [camera, gl])

  useEffect(() => {
    const orbit = controls.current
    if (!orbit || !(camera instanceof PerspectiveCamera)) return
    const portrait = size.width < size.height
    camera.fov = portrait ? 58 : 42
    camera.near = 1
    camera.far = 7000
    camera.updateProjectionMatrix()
    const top = view === 'plan'
    orbit.maxPolarAngle = top ? 0.02 : 1.5
    orbit.minPolarAngle = 0
    orbit.enableRotate = !top
    let to: Shot
    if (focus) to = shots[focus.id] ?? shot(focus.position[0], 6, focus.position[1], 105, 0.75, 0.5)
    else if (view === 'landscape') to = shots.home
    else to = view === 'plan' ? shot(20, 0, 20, portrait ? 2100 : 1250, 0, 1.5607) : shot(30, 0, 70, portrait ? 2300 : 1230, 0.3, 0.74)
    if (top && focus) to = shot(focus.position[0], 0, focus.position[1], 330, 0, 1.5607)
    // ?cam=x,y,z,tx,ty,tz reproduces an exact view, for sharing and visual review.
    const pose = first.current ? new URLSearchParams(location.search).get('cam')?.split(',').map(Number) : undefined
    if (pose?.length === 6 && pose.every(Number.isFinite)) {
      const target = new Vector3(pose[3], pose[4], pose[5])
      first.current = false
      idle.current = -1e9
      orbit.target.copy(target)
      camera.position.set(pose[0], pose[1], pose[2])
      orbit.update()
      onZoom(1)
      return
    }
    const reach = portrait && view === 'landscape' ? 1.35 : 1
    to = { target: to.target.clone(), offset: to.offset.clone().multiplyScalar(reach) }
    idle.current = 0
    if (first.current) {
      first.current = false
      // Arrive along the main road from Old Mahabalipuram Road, settling over the promenade.
      const start = calm || view !== 'landscape' || focus ? to : { target: new Vector3(-40, 0, 20), offset: new Vector3(760, 330, 120) }
      orbit.target.copy(start.target)
      camera.position.copy(start.target).add(start.offset)
      orbit.update()
      if (start === to) { onZoom(1); return }
    }
    flight.current = { fromTarget: orbit.target.clone(), fromOffset: camera.position.clone().sub(orbit.target), to, t: 0, duration: calm ? 0.01 : 2.6 }
    onZoom(1)
  }, [camera, view, focus, reset, size.width < size.height, onZoom, calm])

  // While the campus builds itself, the camera backs away from the tower to the usual view.
  useEffect(() => {
    const orbit = controls.current
    if (!orbit || !building) return
    const reach = size.width < size.height ? 1.35 : 1
    orbit.autoRotate = false
    orbit.target.copy(opening.target); camera.position.copy(opening.target).addScaledVector(opening.offset, reach); orbit.update()
    flight.current = { fromTarget: opening.target.clone(), fromOffset: opening.offset.clone().multiplyScalar(reach), to: { target: shots.home.target.clone(), offset: shots.home.offset.clone().multiplyScalar(reach) }, t: 0, duration: 0 }
    buildClock.t = 0
    // Only when a build starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [building])

  useFrame((_, delta) => {
    const orbit = controls.current
    if (!orbit) return
    const dt = Math.min(delta, 0.1), f = flight.current
    if (f) {
      f.t = f.duration ? Math.min(1, f.t + dt / f.duration) : Math.min(1, Math.max(0, buildClock.t / (BUILD_S * 0.97)))
      const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2
      orbit.target.lerpVectors(f.fromTarget, f.to.target, e)
      // Interpolate in spherical terms so long moves arc instead of cutting through the ground.
      const r = Math.exp(Math.log(f.fromOffset.length()) * (1 - e) + Math.log(f.to.offset.length()) * e)
      const lift = Math.min(60, f.fromTarget.distanceTo(f.to.target) * 0.12) * Math.sin(Math.PI * e)
      camera.position.copy(f.fromOffset).normalize().lerp(work.copy(f.to.offset).normalize(), e).normalize().multiplyScalar(r).add(orbit.target)
      camera.position.y += lift
      if (f.t >= 1) flight.current = null
    } else {
      idle.current += dt
      orbit.autoRotate = !calm && view === 'landscape' && idle.current > 2
      orbit.autoRotateSpeed = 0.22
    }
    orbit.update(dt)
    if (camera.position.y < 2.2) camera.position.y = 2.2
    // From high up, start drawing just above the tallest thing. A near plane left at 1 m wastes the depth
    // buffer on empty air, and paving a few centimetres above the lawn then flickers.
    if (camera instanceof PerspectiveCamera) {
      const corner = Math.tan(camera.fov * Math.PI / 360) * Math.hypot(1, camera.aspect)
      const near = Math.max(1, (camera.position.y - CEILING) / Math.hypot(1, corner))
      if (near !== camera.near) { camera.near = near; camera.updateProjectionMatrix() }
    }
  }, -2)
  return null
}
const work = new Vector3()
