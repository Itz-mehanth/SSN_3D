import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import {
  DepthTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, UnsignedIntType, Vector2, WebGLRenderTarget,
  type Camera, type Object3D, type PerspectiveCamera, type Texture, type WebGLRenderer,
} from 'three'
import { airGlsl, airUniforms, cloudGlsl, hazeGlsl } from './atmosphere'

/**
 * The last layer of the picture: shade where things touch, the air between things (`atmosphere.ts`), a halo round what is truly bright, one grade over all of it.
 * It reads the depth the scene leaves behind, so nothing is drawn twice. Low graphics and phones skip it.
 */
const vertex = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }'

const shadeFragment = /* glsl */ `
  uniform sampler2D tDepth; uniform mat4 uInverse, uCamera; uniform vec2 uPixel; uniform float uScale;
  varying vec2 vUv;
  ${airGlsl}
  vec3 place(vec2 uv) { vec4 p = uInverse * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2. - 1., 1.); return p.xyz / p.w; }
  // Red: shade where things touch. Green: sun in the air. Blue: lamplight in the air. The last two are kept as square roots.
  void main() {
    vec3 p = place(vUv), dir = mat3(uCamera) * normalize(p); vec2 cell = mod(floor(gl_FragCoord.xy), 4.);
    float offset = (mod(cell.x + cell.y * 2., 4.) * 4. + mod(cell.y + floor(cell.x * .5) * 2., 4.) + .5) / 16.;
    vec2 air = sqrt(vec2(sunInAir(uCamera[3].xyz, dir, length(p), offset), min(1., lampInAir(uCamera[3].xyz, dir, length(p)) * .05)));
    if (texture2D(tDepth, vUv).r > .999999) { gl_FragColor = vec4(1., air, 1.); return; }
    // The flatter neighbour on each axis belongs to the same surface.
    vec3 l = p - place(vUv - vec2(uPixel.x, 0.)), r = place(vUv + vec2(uPixel.x, 0.)) - p, d = p - place(vUv - vec2(0., uPixel.y)), u = place(vUv + vec2(0., uPixel.y)) - p;
    vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
    float reach = clamp(-p.z * .035, .45, 7.), turn = mod(dot(mod(floor(gl_FragCoord.xy), 4.), vec2(5., 11.)) * 7. + floor(mod(gl_FragCoord.y, 4.)) * 2., 16.) / 16. * 6.2832, sum = 0.;
    // Sixteen turns in a four by four tile, which the blur in the last pass averages out exactly.
    float across = min(reach * uScale / -p.z, .16);
    for (int i = 0; i < TAPS; i++) {
      float f = (float(i) + .5) / float(TAPS), a = turn + float(i) * 2.39996;
      vec3 v = place(vUv + vec2(cos(a), sin(a) * uPixel.y / uPixel.x) * across * f) - p;
      float dd = dot(v, v);
      sum += max(0., dot(v, n) - .012 * -p.z * .12 - .015) / (dd + .02) * max(0., 1. - dd / (reach * reach)) * sqrt(dd + .02);
    }
    gl_FragColor = vec4(max(0., 1. - sum * 2.1 / float(TAPS)), air, 1.);
  }`

/** Read from the bits themselves: compilers on Windows assume a number is never broken and quietly drop isnan(). */
const brokenGlsl = 'bool broken(vec3 c) { return any(greaterThanEqual(floatBitsToUint(c) & uvec3(0x7fffffffu), uvec3(0x7f800000u))); }'

const glowFragment = /* glsl */ `
  ${brokenGlsl}
  uniform sampler2D tMap; uniform vec2 uPixel; uniform float uFloor; varying vec2 vUv;
  vec3 take(vec2 o) { vec3 c = texture2D(tMap, vUv + o * uPixel).rgb; if (broken(c)) return vec3(0.); c = clamp(c, vec3(0.), vec3(24.)); if (uFloor > 0.) { float b = max(c.r, max(c.g, c.b)); c *= max(0., b - uFloor) / max(b, 1e-4); } return c; }
  void main() { gl_FragColor = vec4(take(vec2(0.)) * .25 + (take(vec2(1.4)) + take(vec2(-1.4)) + take(vec2(1.4, -1.4)) + take(vec2(-1.4, 1.4))) * .125 + (take(vec2(2.6, 0.)) + take(vec2(-2.6, 0.)) + take(vec2(0., 2.6)) + take(vec2(0., -2.6))) * .0625, 1.); }`

const finalFragment = /* glsl */ `
  uniform sampler2D tColor, tDepth, tShade, tGlow0, tGlow1, tGlow2; uniform mat4 uInverse, uCamera; uniform vec2 uPixel; uniform float uGlow, uTime, uDark, uLow;
  varying vec2 vUv;
  ${brokenGlsl}
  ${cloudGlsl}
  ${hazeGlsl}
  vec3 place(vec2 uv) { vec4 p = uInverse * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2. - 1., 1.); return p.xyz / p.w; }
  void main() {
    vec3 c = texture2D(tColor, vUv).rgb;
    // One broken pixel in a leaf would otherwise light up as a white spot with a black heart.
    if (broken(c)) { c = texture2D(tColor, vUv + uPixel * 2.).rgb; if (broken(c)) c = vec3(0.); }
    float raw = texture2D(tDepth, vUv).r;
    vec3 p = place(vUv), sum = vec3(0.); float z = -p.z, weight = 0.; bool sky = raw > .999999;
    for (int x = -1; x <= 2; x++) for (int y = -1; y <= 2; y++) { vec2 at = vUv + (vec2(x, y) - .5) * uPixel * 2.; float w = exp(-abs(-place(at).z - z) / (z * .02 + .05)) + 1e-4; sum += texture2D(tShade, at).rgb * w; weight += w; }
    sum /= weight;
    // Seen from the air, whole courtyards and the gaps between crowns are corners, and only a few pixels wide: their shade is drawn a little deeper.
    sum.r = pow(sum.r, 1. + .9 * smoothstep(50., 170., z));
    // Shade is cool rather than black: skylight still reaches into corners.
    if (!sky) c *= mix(vec3(1.), mix(vec3(.17, .20, .26), vec3(1.), mix(1., sum.r, exp(-z * .0016))), .8);
    vec3 dir = mat3(uCamera) * normalize(p);
    c = throughAir(c, uCamera[3].xyz, dir, length(p), sky, sum.g * sum.g, sum.b * sum.b * 20.);
    c += (texture2D(tGlow0, vUv).rgb * .5 + texture2D(tGlow1, vUv).rgb * .3 + texture2D(tGlow2, vUv).rgb * .2) * uGlow;
    gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 g = gl_FragColor.rgb; float l = dot(g, vec3(.2126, .7152, .0722));
    g = mix(vec3(l), g, 1.12) * mix(vec3(.975, .995, 1.03), vec3(1.022, 1.004, .972), smoothstep(.1, .8, l));
    // Night: what the lamps reach turns amber, what they don't turns blue.
    float warm = smoothstep(-.03, .10, g.r - g.b);
    g *= mix(vec3(1.), mix(vec3(.88, .98, 1.15), vec3(1.05, 1., .90), warm), uDark * (1. - smoothstep(.75, 1., l) * .6));
    g = mix(g, g * g * (3. - 2. * g), mix(mix(.1, .34, smoothstep(12., 72., uCamera[3].y)), .04, uDark) * (1. - uLow * .75));
    vec2 q = vUv - .5; g *= 1. - dot(q, q) * .26;
    g += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .012;
    gl_FragColor = vec4(g, 1.);
  }`

class Finish {
  /** How bright something must be before it glows. Sunlit walls stay under it. */
  floor = 3.2
  private readonly target: WebGLRenderTarget
  private readonly shade = new WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter })
  private readonly glow = [0, 1, 2].map(() => new WebGLRenderTarget(4, 4, { depthBuffer: false, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter }))
  private readonly stage = new Scene()
  private readonly view = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly quad: Mesh<PlaneGeometry, ShaderMaterial>
  private readonly passes: { shade: ShaderMaterial; glow: ShaderMaterial; final: ShaderMaterial }
  private readonly size = new Vector2()

  constructor(private readonly gl: WebGLRenderer, high: boolean) {
    this.target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: high ? 4 : 2, depthTexture: new DepthTexture(4, 4, UnsignedIntType) })
    const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>, toneMapped = false, defines = {}) => new ShaderMaterial({ vertexShader: vertex, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped })
    const depth = { value: this.target.depthTexture as Texture }, inverse = { value: new Matrix4() }, camera = { value: new Matrix4() }
    this.passes = {
      shade: pass(shadeFragment, { ...airUniforms, tDepth: depth, uInverse: inverse, uCamera: camera, uPixel: { value: new Vector2() }, uScale: { value: 1 } }, false, { TAPS: high ? 14 : 8, STEPS: high ? 14 : 8 }),
      glow: pass(glowFragment, { tMap: { value: null }, uPixel: { value: new Vector2() }, uFloor: { value: 0 } }),
      final: pass(finalFragment, { ...airUniforms, uCamera: camera, tColor: { value: this.target.texture }, tDepth: depth, tShade: { value: this.shade.texture }, tGlow0: { value: this.glow[0].texture }, tGlow1: { value: this.glow[1].texture }, tGlow2: { value: this.glow[2].texture }, uInverse: inverse, uPixel: { value: new Vector2() }, uGlow: { value: 0.55 }, uTime: { value: 0 } }, true),
    }
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.passes.final)
    this.quad.frustumCulled = false
    this.stage.add(this.quad)
  }

  private run(material: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.quad.material = material
    this.gl.setRenderTarget(to)
    this.gl.render(this.stage, this.view)
  }

  render(scene: Object3D, camera: Camera, to: WebGLRenderTarget | null) {
    const { gl, passes, size } = this, counting = gl.info.autoReset
    gl.getDrawingBufferSize(size)
    if (this.target.width !== size.x || this.target.height !== size.y) {
      this.target.setSize(size.x, size.y)
      this.shade.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2))
      this.glow.forEach((t, i) => t.setSize(Math.max(1, size.x >> (i * 2 + 2)), Math.max(1, size.y >> (i * 2 + 2))))
    }
    // Count the whole frame, not only its last pass.
    gl.info.autoReset = false; gl.info.reset()
    gl.setRenderTarget(this.target)
    gl.render(scene, camera)
    passes.shade.uniforms.uInverse.value.copy(camera.projectionMatrixInverse)
    passes.shade.uniforms.uCamera.value.copy(camera.matrixWorld)
    passes.shade.uniforms.uPixel.value.set(1 / size.x, 1 / size.y)
    passes.shade.uniforms.uScale.value = (camera as PerspectiveCamera).projectionMatrix.elements[0] / 2
    this.run(passes.shade, this.shade)
    this.glow.forEach((t, i) => {
      const from = i ? this.glow[i - 1] : this.target, u = passes.glow.uniforms
      u.tMap.value = from.texture; u.uPixel.value.set(1 / from.width, 1 / from.height); u.uFloor.value = i ? 0 : this.floor
      this.run(passes.glow, t)
    })
    passes.final.uniforms.uPixel.value.set(1 / size.x, 1 / size.y)
    passes.final.uniforms.uTime.value = performance.now() / 1000
    this.run(passes.final, to)
    gl.setRenderTarget(null)
    gl.info.autoReset = counting
    return this.target.depthTexture
  }

  dispose() {
    this.target.depthTexture?.dispose(); this.target.dispose(); this.shade.dispose(); this.glow.forEach((t) => t.dispose())
    Object.values(this.passes).forEach((m) => m.dispose()); this.quad.geometry.dispose()
  }
}

const active = new WeakMap<WebGLRenderer, Finish>()
export const isFinishing = (gl: WebGLRenderer) => active.has(gl)
export const setGlowFloor = (gl: WebGLRenderer, floor: number) => { const f = active.get(gl); if (f) f.floor = floor }

/** Draws the campus the way the visitor sees it, to the screen or into a target. Photos and the opening use it too. Hands back the depth of what it drew: with the finish on, `to` gets colours only. */
export function drawFrame(gl: WebGLRenderer, scene: Object3D, camera: Camera, to: WebGLRenderTarget | null = null) {
  const finish = active.get(gl)
  if (finish) return finish.render(scene, camera, to)
  gl.setRenderTarget(to); gl.render(scene, camera); gl.setRenderTarget(null)
  return to?.depthTexture ?? null
}

/** `idle` leaves the drawing to someone else, such as the opening. */
export function Finishing({ high, idle }: { high: boolean; idle: boolean }) {
  const gl = useThree((s) => s.gl)
  const finish = useMemo(() => { const made = new Finish(gl, high); active.set(gl, made); return made }, [gl, high])
  useEffect(() => { active.set(gl, finish); return () => { if (active.get(gl) === finish) active.delete(gl); finish.dispose() } }, [gl, finish])
  useFrame(({ scene, camera }) => { if (!idle) drawFrame(gl, scene, camera) }, 1)
  return null
}
