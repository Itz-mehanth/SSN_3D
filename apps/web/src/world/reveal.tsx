import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { DepthTexture, Matrix4, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, SRGBColorSpace, UnsignedIntType, Vector2, Vector4, WebGLRenderTarget, type Texture } from 'three'
import { drawFrame } from './finish'
import { BUILD_S, buildClock, riseUniforms, settle } from './rise'

const smooth = (a: number, b: number, t: number) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x) }
/** Slow while the wave is among the buildings people know, then away over the fields. */
const spread = (from: number, to: number, reach: number, t: number) => { const x = Math.min(1, Math.max(0, (t - from) / (to - from))); return reach * (0.1 * x + 0.9 * x ** 4) }

const fragment = /* glsl */ `
  uniform sampler2D tColor, tDepth; uniform vec2 uPixel; uniform mat4 uToWorld; uniform vec3 uEye; uniform vec4 uTower; uniform vec3 uFront; uniform float uSky;
  varying vec2 vUv;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  /** A line at every multiple of 1, about a pixel wide at any distance, fading where lines would crowd together. */
  float ruled(float at) { float w = fwidth(at); return (1. - smoothstep(0., 1.4, abs(fract(at - .5) - .5) / max(w, 1e-5))) * (1. - smoothstep(.16, .42, w)); }
  void main() {
    vec3 real = texture2D(tColor, vUv).rgb;
    float d = texture2D(tDepth, vUv).r;
    vec3 night = mix(vec3(.030, .085, .190), vec3(.052, .135, .275), smoothstep(.1, .95, vUv.y));
    vec4 p = uToWorld * vec4(vec3(vUv, d) * 2. - 1., 1.); vec3 at = p.xyz / p.w;
    bool sky = d > .999999;
    float r = distance(at.xz, uTower.xy) + at.y * .5; if (r > 700.) r = 700. + (r - 700.) * .16;
    float far = distance(at, uEye);
    // Depth is a straight ramp across any flat surface, so a bend in it is an edge of the building.
    float gap = max(1. - d, 1e-7);
    float bend = abs(texture2D(tDepth, vUv + vec2(uPixel.x, 0.)).r + texture2D(tDepth, vUv - vec2(uPixel.x, 0.)).r - 2. * d) + abs(texture2D(tDepth, vUv + vec2(0., uPixel.y)).r + texture2D(tDepth, vUv - vec2(0., uPixel.y)).r - 2. * d);
    float edge = smoothstep(.0011, .006, bend / gap);
    float up = smoothstep(.45, 1.1, at.y);
    float ground = max(ruled(at.x / 10.) , ruled(at.z / 10.)) * .16 + max(ruled(at.x / 50.), ruled(at.z / 50.)) * .30;
    float lines = max(edge * .95, mix(ground, ruled(at.y / 3.3) * .42, up)) * exp(-far / 1100.);
    float drawn = sky ? 0. : smoothstep(0., 26., uFront.x - r);
    float pen = sky ? 0. : exp(-abs(uFront.x - r) / 7.) * exp(-r / 700.);
    vec3 plan = night + (up * .045 + .008 * sin(at.y)) * vec3(.5, .8, 1.) * drawn + vec3(.66, .85, 1.) * lines * drawn + vec3(.45, .75, 1.) * pen * .55;
    // The real campus arrives in small tiles, with a warm seam along the front.
    float tile = hash(floor(at.xz / 2.6) + floor(at.y / 3.3) * 7.1), arrived = sky ? uSky * 1.3 - vUv.y * .3 : (uFront.y - r + (tile - .5) * 22.) / 5.;
    float now = clamp(arrived, 0., 1.), seam = sky ? 0. : exp(-abs(uFront.y - r - 3.) / 6.5) * (.35 + .65 * tile);
    vec3 c = mix(plan, real, now) + vec3(1., .74, .30) * seam * .85 * uFront.z;
    gl_FragColor = vec4(c, 1.);
  }`

/** The opening: a blueprint of the campus draws itself, its buildings stand up, and a wave turns it real. */
export function Reveal({ rate = 1, delay = 0, skip, coarse, onTick, onDone }: { rate?: number; delay?: number; skip: boolean; coarse: boolean; onTick?: (t: number) => void; onDone: () => void }) {
  const { gl } = useThree()
  const time = useRef(-delay), frames = useRef(0), finished = useRef(false)
  const kit = useMemo(() => {
    const target = new WebGLRenderTarget(4, 4, { samples: coarse ? 0 : 4, depthTexture: new DepthTexture(4, 4, UnsignedIntType) })
    // Drawn exactly as it would be on screen, tone and all, so every material keeps the program it already has.
    target.texture.colorSpace = SRGBColorSpace
    target.texture.internalFormat = 'RGBA8'
    ;(target as WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true
    const material = new ShaderMaterial({
      depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tColor: { value: target.texture as Texture }, tDepth: { value: target.depthTexture }, uPixel: { value: new Vector2() }, uToWorld: { value: new Matrix4() }, uEye: { value: null }, uTower: { value: new Vector4() }, uFront: { value: null }, uSky: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: fragment,
    })
    const quad = new Mesh(new PlaneGeometry(2, 2), material), stage = new Scene()
    quad.frustumCulled = false; stage.add(quad)
    return { target, material, quad, stage, view: new OrthographicCamera(-1, 1, 1, -1, 0, 1), pixels: new Vector2() }
  }, [coarse])
  useEffect(() => () => { settle(); kit.target.depthTexture?.dispose(); kit.target.dispose(); kit.material.dispose(); kit.quad.geometry.dispose() }, [kit])
  const front = useMemo(() => new Vector4(), [])
  // After everything else, and in place of the usual drawing, for these few seconds only.
  useFrame(({ scene, camera }, delta) => {
    // The first frames are slow everywhere and shouldn't eat the start; after that a slow device skips ahead rather than dragging.
    const t = buildClock.t = time.current += Math.min(delta, frames.current++ < 5 ? 0.05 : 0.2) * rate * (skip && time.current < BUILD_S - 0.8 ? 5 : 1)
    onTick?.(t)
    const { uRiseWalls: { value: walls }, uRiseGreen: { value: green } } = riseUniforms
    walls.z = spread(0.3, 2.6, 2600, t) + 4 * smooth(0.3, 0.5, t)
    const real = spread(1.9, 5, 2700, t)
    green.z = real + 6
    const pixels = gl.getDrawingBufferSize(kit.pixels), { target, material: { uniforms: u } } = kit
    if (target.width !== pixels.x || target.height !== pixels.y) target.setSize(pixels.x, pixels.y)
    u.tDepth.value = drawFrame(gl, scene, camera, target)
    u.uPixel.value.set(1 / pixels.x, 1 / pixels.y)
    u.uToWorld.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse)
    u.uEye.value = camera.position
    u.uTower.value.copy(walls)
    u.uFront.value = front.set(spread(-0.5, 1.9, 2700, t), t < 1.9 ? -40 : real, smooth(1.9, 2.2, t) * (1 - smooth(4.5, 5.2, t)), 0)
    u.uSky.value = smooth(3.45, 4.7, t)
    gl.render(kit.stage, kit.view)
    if (t >= BUILD_S && !finished.current) { finished.current = true; settle(); onDone() }
  }, 1)
  return null
}
