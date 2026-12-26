import { HalfFloatType, Matrix4, Object3D, PerspectiveCamera, Texture, Vector3, WebGLRenderTarget, type Scene, type WebGLRenderer } from 'three'

/** Height of the water standing on roads and paths, in metres. */
export const PUDDLE_Y = 0.2

export interface MirrorUniforms { uMirror: { value: Texture | null }; uMirrorAt: { value: Matrix4 }; uMirrorOn: { value: number } }
export const mirrorUniforms = (): MirrorUniforms => ({ uMirror: { value: null }, uMirrorAt: { value: new Matrix4() }, uMirrorOn: { value: 0 } })

/** Is the eye low over open water, or within a stone's throw of its shore? */
export function overWater(shore: readonly (readonly [number, number])[], x: number, y: number, z: number) {
  if (y > 60 || shore.length < 3) return false
  let inside = false, near = Infinity
  for (let i = 0, j = shore.length - 1; i < shore.length; j = i++) {
    const [ax, az] = shore[i], [bx, bz] = shore[j], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    if ((az > z) !== (bz > z) && x < dx * (z - az) / dz + ax) inside = !inside
    near = Math.min(near, Math.hypot(x - ax - dx * t, z - az - dz * t))
  }
  return inside || near < 140
}
/** Is it worth drawing the scene a second time, upside down? Only near the ground, and only when it is wet or the lake lies there. */
export const mirrors = (wet: number, eye: number, water = false) => eye > PUDDLE_Y + 0.1 && (water ? eye < 60 : wet > 0.06 && eye < 30)

/** Places `mirror` below the water, looking up at what the eye would see reflected in it. */
export function reflect(eye: PerspectiveCamera, mirror: PerspectiveCamera, at: Matrix4) {
  const e = eye.matrixWorld.elements, flip = (x: number, y: number, z: number) => new Vector3(x, -y, z)
  mirror.position.set(e[12], 2 * PUDDLE_Y - e[13], e[14])
  mirror.up.copy(flip(e[4], e[5], e[6])).negate()
  mirror.lookAt(mirror.position.clone().sub(flip(e[8], e[9], e[10])))
  mirror.projectionMatrix.copy(eye.projectionMatrix)
  mirror.projectionMatrixInverse.copy(eye.projectionMatrixInverse)
  mirror.updateMatrixWorld()
  at.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse)
}

/** Planar reflection for rain puddles: a small upside-down picture of the campus, redrawn every other frame. */
export class PuddleMirror {
  private readonly camera = new PerspectiveCamera()
  private target: WebGLRenderTarget | null = null
  private frame = 0
  private readonly uniforms: MirrorUniforms
  constructor(uniforms: MirrorUniforms) { this.uniforms = uniforms }

  draw(gl: WebGLRenderer, scene: Scene, eye: PerspectiveCamera, wet: number, hide: (Object3D | null)[], water = false) {
    const { uMirror, uMirrorAt, uMirrorOn } = this.uniforms
    eye.updateMatrixWorld()
    if (!mirrors(wet, eye.matrixWorld.elements[13], water)) { uMirrorOn.value = 0; return }
    if (this.frame++ % 2 && uMirrorOn.value) return
    const width = Math.min(720, Math.round(gl.domElement.width * 0.45)), height = Math.max(1, Math.round(width * gl.domElement.height / Math.max(1, gl.domElement.width)))
    this.target ??= new WebGLRenderTarget(width, height, { type: HalfFloatType })
    if (this.target.width !== width || this.target.height !== height) this.target.setSize(width, height)
    reflect(eye, this.camera, uMirrorAt.value)
    const seen = hide.map((o) => o?.visible), to = gl.getRenderTarget(), shadows = gl.shadowMap.autoUpdate
    hide.forEach((o) => { if (o) o.visible = false })
    // The ground must not read the picture while it is being drawn.
    uMirror.value = null
    gl.shadowMap.autoUpdate = false
    gl.setRenderTarget(this.target)
    gl.clear()
    gl.render(scene, this.camera)
    gl.setRenderTarget(to)
    gl.shadowMap.autoUpdate = shadows
    hide.forEach((o, i) => { if (o) o.visible = seen[i]! })
    uMirror.value = this.target.texture
    uMirrorOn.value = 1
  }

  dispose() { this.target?.dispose(); this.uniforms.uMirror.value = null; this.uniforms.uMirrorOn.value = 0 }
}
