import './ar.css'
import { PerspectiveCamera, Scene, Timer, Vector3, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { moment, startAnalytics } from '../analytics'
import { CampusModel } from './model'

type Device = 'webxr' | 'quicklook' | 'viewer' | 'computer' | 'none'
const page = document.querySelector<HTMLElement>('#page')!, view = document.querySelector<HTMLCanvasElement>('#view')!, screen = document.querySelector<HTMLElement>('#ar')!
const button = document.querySelector<HTMLButtonElement>('.place')!, caption = button.querySelector('span')!, lead = document.querySelector<HTMLElement>('.lead')!
const root = new URL(import.meta.env.BASE_URL, location.href)

async function detect(): Promise<Device> {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  // Chrome and the other iPhone browsers can open Apple's viewer too, but don't say so.
  if (document.createElement('a').relList.supports?.('ar') || (ios && /CriOS|EdgiOS|FxiOS|GSA|DuckDuckGo/.test(navigator.userAgent))) return 'quicklook'
  if (await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false)) return 'webxr'
  if (/android/i.test(navigator.userAgent)) return 'viewer'
  return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches ? 'none' : 'computer'
}
const words: Record<Device, string> = {
  webxr: 'Point your camera at a table or the floor and SSN appears there in miniature. Walk around it and lean in close.',
  quicklook: 'Point your camera at a table or the floor and SSN appears there in miniature. Walk around it and lean in close.',
  viewer: 'Point your camera at a table or the floor and SSN appears there in miniature. Walk around it and lean in close.',
  computer: 'With a phone you can stand this model on your own desk and walk around it. Here, drag to turn it and scroll to zoom.',
  none: 'This browser can’t open AR. Try Safari on an iPhone or iPad, or Chrome on Android. You can still turn the model here.',
}

/** iPhone and iPad: Apple's own viewer opens over the page. */
function quickLook() {
  const link = document.createElement('a'), banner = new URLSearchParams({ callToAction: 'Explore', checkoutTitle: 'SSN World', checkoutSubtitle: 'Walk through the full-size campus', canonicalWebPageURL: new URL('ar/', root).href })
  link.rel = 'ar'
  link.href = `${new URL('ar/campus.usdz', root).href}#${banner.toString().replace(/\+/g, '%20')}`
  link.append(document.createElement('img')) // Safari opens the viewer directly only when the link holds an image
  link.addEventListener('message', (e) => { if ((e as MessageEvent).data === '_apple_ar_quicklook_button_tapped') location.assign(root) })
  link.click()
}
/** Android browsers without WebXR: hand the file to Google's viewer. */
function sceneViewer() {
  const query = new URLSearchParams({ file: new URL('ar/campus-android.glb', root).href, mode: 'ar_preferred', title: 'SSN World', link: root.href })
  location.href = `intent://arvr.google.com/scene-viewer/1.0?${query.toString().replace(/\+/g, '%20')}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(new URL('ar/?none', root).href)};end;`
}

async function start() {
  const device = new URLSearchParams(location.search).has('none') ? 'none' : await detect()
  page.dataset.device = device
  lead.textContent = words[device]
  if (device === 'quicklook' || device === 'viewer') { button.disabled = false; caption.textContent = 'Place it in my room'; button.onclick = () => { moment(`/ar/opened/${device}`, '/ar/opened/[device]'); (device === 'quicklook' ? quickLook : sceneViewer)() } }

  let renderer: WebGLRenderer
  try { renderer = new WebGLRenderer({ canvas: view, antialias: true, alpha: true, powerPreference: 'high-performance' }) } catch { if (device === 'webxr') caption.textContent = 'This browser can’t show 3D'; if (device === 'computer') lead.textContent = 'Stand this model on your own desk with a phone, and walk around it.'; return }
  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.01, 60), handheld = matchMedia('(pointer: coarse)').matches

  await document.fonts.load('650 44px "Instrument Sans Variable"').catch(() => {})
  let model: CampusModel
  try { model = await CampusModel.load((done) => { if (device === 'webxr') { button.style.setProperty('--done', String(done)); caption.textContent = `Loading the model ${Math.round(done * 100)}%` } }) }
  catch (error) { console.error(error); lead.textContent = 'The model didn’t load. Check your connection and open this page again.'; if (device === 'webxr') caption.textContent = 'Not loaded'; return }
  scene.add(model)

  const orbit = new OrbitControls(camera, view)
  Object.assign(orbit, { enableDamping: true, dampingFactor: 0.07, enablePan: false, minPolarAngle: 0.25, maxPolarAngle: 1.5, minDistance: 0.35, maxDistance: 3.2, autoRotate: !matchMedia('(prefers-reduced-motion: reduce)').matches, autoRotateSpeed: 0.55 })
  orbit.addEventListener('start', () => { orbit.autoRotate = false })
  /** Leaves room for the words: beside the model on a wide screen, under it on a tall one. */
  const frame = (reset = false) => {
    const w = innerWidth, h = innerHeight, wide = w > h
    renderer.setPixelRatio(Math.min(devicePixelRatio, handheld ? 1.75 : 2)); renderer.setSize(w, h, false)
    camera.aspect = w / h
    const words_ = document.querySelector<HTMLElement>('.intro')!.getBoundingClientRect(), free = wide ? w - words_.right : words_.top
    camera.setViewOffset(w, h, wide ? -(w - free) / 2 : 0, wide ? 0 : (h - free) / 2 - 26, w, h)
    if (reset) {
      // As large as the free space allows. On a tall screen it is seen from the gate end, where its length runs up the screen.
      const polar = wide ? 1.08 : 0.98, turn = wide ? 0.34 : 1.16, room = wide ? [free - 90, h - 190] : [w - 34, free - 130], { width, depth } = model.footprint
      let reach = 1
      orbit.target.set(0, 0.02, 0.015)
      for (let i = 0; i < 12; i++) {
        camera.position.setFromSphericalCoords(reach, polar, turn).add(orbit.target); camera.lookAt(orbit.target); camera.updateMatrixWorld(true)
        const at = [-1, 1].flatMap((a) => [-1, 1].map((b) => new Vector3(a * width / 2, 0, b * depth / 2).applyMatrix4(camera.matrixWorldInverse))), tall = h / 2 / Math.tan(camera.fov * Math.PI / 360)
        reach *= Math.max(...at.map((p) => Math.max(Math.abs(p.x) * 2 / room[0], Math.abs(p.y) * 2 / room[1]) * tall / -p.z))
      }
      orbit.maxDistance = Math.max(3.2, reach * 1.2)
      camera.position.setFromSphericalCoords(reach, polar, turn).add(orbit.target)
    }
  }
  frame(true)
  addEventListener('resize', () => { if (!renderer.xr.isPresenting) frame(true) })

  const timer = new Timer()
  const shade = (seconds: number) => {
    const tall = renderer.xr.isPresenting ? innerHeight : view.clientHeight
    model.tick(seconds, renderer.xr.isPresenting ? renderer.xr.getCamera() : camera, tall)
  }
  const preview = (time: number) => {
    timer.update(time)
    orbit.update()
    shade(Math.min(0.1, timer.getDelta()))
    renderer.render(scene, camera)
  }
  model.unfold()
  if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { ssnAR: { model, camera, orbit, renderer, scene, shade } })
  renderer.setAnimationLoop(preview)
  view.classList.add('ready')

  const press = (name: 'names' | 'night', on: boolean) => {
    if (name === 'names') model.names = on; else { model.night = on ? 1 : 0; page.classList.toggle('night', on) }
    document.querySelectorAll(`[data-switch="${name}"]`).forEach((b) => b.setAttribute('aria-pressed', String(on)))
  }
  document.querySelectorAll<HTMLButtonElement>('[data-switch]').forEach((b) => b.addEventListener('click', () => press(b.dataset.switch as 'names' | 'night', b.getAttribute('aria-pressed') !== 'true')))

  if (device === 'webxr') {
    button.disabled = false
    caption.textContent = 'Place it in my room'
    button.onclick = async () => {
      button.disabled = true
      moment('/ar/opened/webxr', '/ar/opened/[device]')
      const { placeInRoom } = await session
      try {
        await placeInRoom({ renderer, scene, camera, model, screen, onPlace: () => moment('/ar/placed'), onSpeed: (fps) => moment(`/ar/speed/${fps >= 27 ? 'smooth' : fps >= 20 ? 'okay' : 'slow'}`, '/ar/speed/[result]'), onFrame: shade, onEnd: () => {
          model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); model.scale.setScalar(1); model.visible = true
          button.disabled = false
          frame(true); timer.reset(); renderer.setAnimationLoop(preview)
        } })
      } catch (error) {
        console.error(error)
        moment('/problem/ar-did-not-start', '/problem/[kind]')
        button.disabled = false
        lead.textContent = (error as Error).name === 'NotAllowedError' ? 'AR needs your camera. Allow it for this site, then try again.' : 'AR didn’t start. Close other apps that use the camera, then try again.'
        model.visible = true
        renderer.setAnimationLoop(preview)
      }
    }
  }
}
const session = import('./session')
startAnalytics()
void start()
