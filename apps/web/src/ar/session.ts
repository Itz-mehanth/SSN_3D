import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineLoop, LineSegments, Matrix4, Mesh, MeshBasicMaterial, Plane, PlaneGeometry, Quaternion, Raycaster, Vector2, Vector3, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three'
import type { CampusModel } from './model'

const up = new Vector3(0, 1, 0)
const messages = {
  look: 'Move your phone slowly over a table or the floor',
  aim: 'Tap to place the campus',
  use: 'Drag to move it, pinch to resize, twist to turn',
}

/** Runs one WebXR visit: find a surface, place the model, then let fingers or controllers move it. */
export async function placeInRoom({ renderer, scene, camera, model, screen, onFrame, onPlace, onSpeed, onEnd }: {
  renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera; model: CampusModel; screen: HTMLElement
  onFrame: (seconds: number) => void; onPlace: () => void; onSpeed: (fps: number) => void; onEnd: () => void
}) {
  const session = await navigator.xr!.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'anchors', 'local-floor'], domOverlay: { root: screen } } as XRSessionInit)
  const hint = screen.querySelector<HTMLElement>('.hint')!
  let quiet = 0
  const say = (text: string, forMs = 0) => { hint.textContent = text; hint.classList.remove('quiet'); clearTimeout(quiet); if (forMs) quiet = window.setTimeout(() => hint.classList.add('quiet'), forMs) }

  screen.hidden = false
  screen.classList.remove('placed')
  say(messages.look)
  model.visible = false
  renderer.xr.enabled = true
  renderer.xr.setReferenceSpaceType('local')
  await renderer.xr.setSession(session)
  const space = renderer.xr.getReferenceSpace()!
  const viewer = await session.requestReferenceSpace('viewer')
  let source = await session.requestHitTestSource!({ space: viewer })

  const target = outline(model.footprint.width, model.footprint.depth)
  target.visible = false
  scene.add(target)
  // Where the surface is, and how far the visitor has pushed the model away from that spot.
  const spot = new Vector3(), offset = new Vector3(), hit = new Matrix4(), eye = new Vector3(), look = new Vector3(), q = new Quaternion(), s = new Vector3()
  let placed = false, found = false, anchor: XRAnchor | undefined, latest: XRHitTestResult | undefined, size = 1, yaw = 0, last = 0, waiting = 0

  // The camera and its tracking share the phone with us. If frames come late, draw fewer pixels first, then fewer
  // small trees. What a phone managed last time is where it starts next time.
  const pace = { from: 0, frames: 0, sharp: recall(), late: 0, told: false }
  const keepPace = (time: number, frame: XRFrame) => {
    if (!pace.from) { pace.from = time; pace.frames = 0; return }
    pace.frames++
    if (time - pace.from >= 900) {
      const fps = pace.frames / (time - pace.from) * 1000
      if (fps < 26 && placed) {
        if (pace.sharp > 0.5) pace.sharp = Math.max(0.5, pace.sharp * (fps < 18 ? 0.7 : 0.85))
        if (++pace.late > 2) model.light = true
      } else if (!pace.told && time > settled) { pace.told = true; onSpeed(fps) }
      pace.from = time; pace.frames = 0
    }
    if (pace.sharp < 1) for (const view of frame.getViewerPose(space)?.views ?? []) view.requestViewportScale?.(pace.sharp)
  }
  let settled = Infinity

  const place = () => {
    if (placed || !found) return
    placed = true
    offset.set(0, 0, 0)
    spot.copy(target.position)
    model.rotation.y = yaw = target.rotation.y
    model.scale.setScalar(size)
    model.position.copy(spot)
    model.visible = true
    target.visible = false
    model.unfold()
    onPlace()
    screen.classList.add('placed')
    say(messages.use, 6500)
    anchor = undefined
    const from = latest
    settled = last + 9000
    void from?.createAnchor?.()?.then((a) => { if (a && placed) { anchor = a; spot.copy(model.position).sub(offset); pinned = null } }, () => {})
  }
  const again = () => { if (!source) void session.requestHitTestSource!({ space: viewer })?.then((s) => { source = s }, () => {}); placed = false; found = false; waiting = 0; anchor?.delete(); anchor = undefined; model.visible = false; screen.classList.remove('placed'); say(messages.look) }
  /** Anchor position when it was made; the model follows any later correction by the phone. */
  let pinned: Vector3 | null = null

  // ---- fingers, on the page layer over the camera
  const ray = new Raycaster(), table = new Plane(), at = new Vector3(), ndc = new Vector2()
  const onTable = (x: number, y: number, out: Vector3) => {
    const xr = renderer.xr.getCamera(), view = xr.cameras[0] ?? xr
    ndc.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2)
    ray.ray.origin.setFromMatrixPosition(view.matrixWorld)
    ray.ray.direction.set(ndc.x, ndc.y, 0.5).applyMatrix4(inverse.copy(view.projectionMatrix).invert()).applyMatrix4(view.matrixWorld).sub(ray.ray.origin).normalize()
    table.setFromNormalAndCoplanarPoint(up, model.position)
    return ray.ray.intersectPlane(table, out)
  }
  const fingers = new Map<number, { x: number; y: number }>(), grab = new Vector3(), pair = { gap: 0, angle: 0, size: 1, yaw: 0 }
  const spread = () => { const [a, b] = [...fingers.values()]; return { gap: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(b.y - a.y, b.x - a.x) } }
  const regrip = () => {
    if (fingers.size === 1) { const [f] = fingers.values(); if (onTable(f.x, f.y, at)) grab.copy(offset).sub(at) }
    if (fingers.size === 2) Object.assign(pair, spread(), { size, yaw })
  }
  const down = (e: PointerEvent) => {
    if ((e.target as Element).closest('button')) return
    if (!placed) { place(); return }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); regrip()
  }
  const move = (e: PointerEvent) => {
    const f = fingers.get(e.pointerId)
    if (!f || !placed) return
    f.x = e.clientX; f.y = e.clientY
    if (fingers.size === 1 && onTable(f.x, f.y, at)) { at.add(grab); if (at.length() < 6) offset.set(at.x, 0, at.z) }
    else if (fingers.size === 2) {
      const now = spread()
      size = Math.min(8, Math.max(0.3, pair.size * now.gap / Math.max(20, pair.gap)))
      const twist = Math.atan2(Math.sin(now.angle - pair.angle), Math.cos(now.angle - pair.angle)) // stays right when the line between the fingers passes level
      yaw = pair.yaw -= twist
      pair.angle = now.angle
    }
  }
  const lift = (e: PointerEvent) => { if (fingers.delete(e.pointerId)) regrip() }
  const keep = (e: Event) => { if ((e.target as Element).closest('button')) e.preventDefault() }
  screen.addEventListener('pointerdown', down); screen.addEventListener('pointermove', move)
  screen.addEventListener('pointerup', lift); screen.addEventListener('pointercancel', lift)
  screen.addEventListener('beforexrselect', keep)

  // ---- headsets: point and pull the trigger, then hold it to carry the model
  let carrying: XRInputSource | null = null
  const pointed = (frame: XRFrame, input: XRInputSource, out: Vector3) => {
    const pose = frame.getPose(input.targetRaySpace, space)
    if (!pose) return null
    hit.fromArray(pose.transform.matrix)
    ray.ray.origin.setFromMatrixPosition(hit); ray.ray.direction.set(0, 0, -1).transformDirection(hit)
    table.setFromNormalAndCoplanarPoint(up, model.position)
    return ray.ray.intersectPlane(table, out)
  }
  session.addEventListener('selectstart', (e) => { if (placed && e.inputSource.targetRayMode !== 'screen' && pointed(e.frame, e.inputSource, at)) { carrying = e.inputSource; grab.copy(offset).sub(at) } })
  session.addEventListener('selectend', () => { carrying = null })
  session.addEventListener('select', (e) => { if (e.inputSource.targetRayMode !== 'screen' || !session.domOverlayState) place() })

  screen.querySelector<HTMLElement>('.leave')!.onclick = () => void session.end()
  screen.querySelector<HTMLElement>('[data-action="again"]')!.onclick = again

  renderer.setAnimationLoop((time, frame) => {
    const seconds = Math.min(0.1, last ? (time - last) / 1000 : 0)
    last = time
    if (frame) {
      const xr = renderer.xr.getCamera()
      eye.setFromMatrixPosition(xr.matrixWorld)
      if (!placed) {
        latest = source && frame.getHitTestResults(source)[0]
        const pose = latest?.getPose(space)
        let good = false
        if (pose) { hit.fromArray(pose.transform.matrix); good = hit.elements[5] > 0.8 } // level surfaces only
        if (good) { waiting = 0; hit.decompose(at, q, s) }
        else if ((waiting += seconds) > 7 && !found) { // nothing recognised: offer the floor in front instead of nothing at all
          look.set(0, 0, -1).transformDirection(xr.matrixWorld).setY(0).normalize()
          at.copy(eye).addScaledVector(look, 1.1); at.y = eye.y - 1.1; good = true; latest = undefined
        }
        if (good) {
          // Offer a size that fits the view from here: a tabletop up close, bigger across a floor.
          const fits = Math.min(1.7, Math.max(0.42, eye.distanceTo(at) * 0.52)) / model.footprint.width
          if (!found || Math.abs(Math.log(fits / size)) > 0.35) size = fits
          if (!found) { found = true; target.position.copy(at); target.scale.setScalar(size); say(messages.aim) }
          target.position.lerp(at, 1 - Math.exp(-seconds * 14))
          target.rotation.y = Math.atan2(eye.x - target.position.x, eye.z - target.position.z)
          target.scale.setScalar(target.scale.x + (size - target.scale.x) * (1 - Math.exp(-seconds * 10)))
        }
        target.visible = found
        ;(target.userData.pulse as (t: number) => void)(time / 1000)
      } else {
        // Looking for surfaces costs the phone work on every frame, so stop once the model is down.
        if (source && time > settled - 8000) { source.cancel(); source = undefined }
        if (anchor) {
          const pose = frame.trackedAnchors?.has(anchor) !== false && frame.getPose(anchor.anchorSpace, space)
          if (pose) { const p = pose.transform.position; at.set(p.x, p.y, p.z); if (!pinned) pinned = at.clone(); spot.add(at).sub(pinned); pinned.copy(at) }
        }
        if (carrying) {
          if (pointed(frame, carrying, at)) { at.add(grab); if (at.length() < 6) offset.set(at.x, 0, at.z) }
          const axes = carrying.gamepad?.axes
          if (axes && axes.length > 3) { yaw -= axes[2] * seconds * 1.6; size = Math.min(8, Math.max(0.3, size * (1 - axes[3] * seconds * 0.9))) }
        }
        const ease = 1 - Math.exp(-seconds * 18)
        model.position.lerp(at.copy(spot).add(offset), ease)
        model.rotation.y += (yaw - model.rotation.y) * ease
        model.scale.setScalar(model.scale.x + (size - model.scale.x) * ease)
      }
    }
    if (frame) keepPace(time, frame)
    onFrame(seconds)
    renderer.render(scene, camera)
  })

  session.addEventListener('end', () => {
    clearTimeout(quiet)
    source?.cancel()
    // A smooth visit earns a slightly sharper start next time.
    try { localStorage.setItem('ssn-ar-sharpness', String(Math.min(1, pace.sharp + (pace.late ? 0 : 0.12)))) } catch { /* private browsing */ }
    screen.removeEventListener('pointerdown', down); screen.removeEventListener('pointermove', move)
    screen.removeEventListener('pointerup', lift); screen.removeEventListener('pointercancel', lift)
    screen.removeEventListener('beforexrselect', keep)
    scene.remove(target)
    target.traverse((o) => { if (o instanceof Mesh || o instanceof LineLoop || o instanceof LineSegments) { o.geometry.dispose(); o.material.dispose() } })
    screen.hidden = true
    renderer.xr.enabled = false
    onEnd()
  }, { once: true })
}
const inverse = new Matrix4()
const recall = () => { try { return Math.min(1, Math.max(0.5, Number(localStorage.getItem('ssn-ar-sharpness')) || 1)) } catch { return 1 } }

/** The model's own footprint, drawn on the surface so people can see whether it fits. */
function outline(width: number, depth: number) {
  const group = new Group(), w = width / 2, d = depth / 2, r = 0.022, points: number[] = []
  for (const [x, z, a] of [[w - r, d - r, 0], [-w + r, d - r, 1], [-w + r, -d + r, 2], [w - r, -d + r, 3]]) for (let i = 0; i <= 6; i++) { const t = (a + i / 6) * Math.PI / 2; points.push(x + Math.cos(t) * r, 0, z + Math.sin(t) * r) }
  const line = new LineLoop(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3)), new LineBasicMaterial({ color: '#ffffff', toneMapped: false }))
  const fill = new Mesh(new PlaneGeometry(width, depth).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false }))
  // An arrowhead on the side that will face the visitor.
  const front = new LineSegments(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([-0.03, 0, d - 0.045, 0, 0, d - 0.022, 0, 0, d - 0.022, 0.03, 0, d - 0.045], 3)), new LineBasicMaterial({ color: '#ffffff', toneMapped: false, blending: AdditiveBlending }))
  group.add(fill, line, front)
  group.userData.pulse = (t: number) => { (fill.material as MeshBasicMaterial).opacity = 0.16 + 0.08 * Math.sin(t * 3) }
  return group
}
