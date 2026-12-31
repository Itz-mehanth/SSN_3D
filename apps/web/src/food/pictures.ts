/** Small pictures of the food for the counters and the eating card, drawn from the same models that are held in the hand. */
import { Box3, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Sphere, Vector3, WebGLRenderer } from 'three'
import { buildFood } from './models.ts'

const size = 192
const cache = new Map<string, string>()
let renderer: WebGLRenderer | null = null, idle = 0

/** A picture of a dish with this share of it gone, as a data address; empty where the browser cannot draw one. */
export function foodPicture(id: string, gone = 0): string {
  const key = `${id}|${gone.toFixed(2)}`, found = cache.get(key)
  if (found !== undefined) return found
  let url = ''
  try {
    if (!renderer) { renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); renderer.setSize(size, size, false) }
    const scene = new Scene(), food = buildFood(id), camera = new PerspectiveCamera(28, 1, 0.01, 10)
    // Framed on the whole dish, so that the picture does not grow as it is eaten.
    const whole = new Box3().setFromObject(food.object).getBoundingSphere(new Sphere())
    camera.position.copy(whole.center).add(new Vector3(0.35, 0.62, 1).normalize().multiplyScalar(whole.radius / Math.sin(14 * Math.PI / 180) * 0.94))
    camera.lookAt(whole.center)
    const sun = new DirectionalLight('#fff4e0', 2.1); sun.position.set(1.5, 3, 2)
    scene.add(food.object, new HemisphereLight('#ffffff', '#8a7a68', 1.7), sun)
    food.left(gone)
    renderer.render(scene, camera)
    url = renderer.domElement.toDataURL('image/png')
    food.dispose()
  } catch { /* No second drawing surface: the menu still works, without pictures. */ }
  cache.set(key, url)
  // The drawing surface is given back once nothing has been asked for a while: phones allow only a few.
  if (typeof window !== 'undefined') { window.clearTimeout(idle); idle = window.setTimeout(() => { renderer?.dispose(); renderer?.forceContextLoss(); renderer = null }, 4000) }
  return url
}
