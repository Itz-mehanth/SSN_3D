import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLRenderer } from 'three'

export type Lighting = 'day' | 'sunset' | 'night'

export interface LightRig {
  sun: Vector3
  sunColor: Color
  sunIntensity: number
  skyFill: Color
  groundFill: Color
  fill: number
  fog: Color
  fogDensity: number
  zenith: Color
  horizon: Color
  glow: Color
  environment: number
  exposure: number
  night: number
}

const c = (hex: string) => new Color(hex)
export const rigs: Record<Lighting, LightRig> = {
  // A clear Coromandel-coast morning: sun in the south-east, sea haze on the horizon.
  day: {
    sun: new Vector3(0.56, 0.62, 0.55).normalize(), sunColor: c('#fff1d6'), sunIntensity: 5.2,
    skyFill: c('#a9cdf2'), groundFill: c('#7d7a4c'), fill: 1.15, fog: c('#a9cbea'), fogDensity: 0.00026,
    zenith: c('#0d4aa8'), horizon: c('#8fc1ee'), glow: c('#fff1d0'), environment: 0.5, exposure: 0.95, night: 0,
  },
  sunset: {
    sun: new Vector3(-0.86, 0.27, 0.42).normalize(), sunColor: c('#ffb36b'), sunIntensity: 4.2,
    skyFill: c('#8fa3d6'), groundFill: c('#8d6f55'), fill: 1.15, fog: c('#e2b392'), fogDensity: 0.00055,
    zenith: c('#3a5a9c'), horizon: c('#f3b98a'), glow: c('#ff9a4c'), environment: 0.6, exposure: 0.95, night: 0.18,
  },
  night: {
    sun: new Vector3(-0.35, 0.72, -0.5).normalize(), sunColor: c('#8fb0ff'), sunIntensity: 0.55,
    skyFill: c('#31456f'), groundFill: c('#1b2230'), fill: 0.75, fog: c('#0d1628'), fogDensity: 0.0008,
    zenith: c('#050a1a'), horizon: c('#1b2c4a'), glow: c('#6f8fd0'), environment: 0.3, exposure: 1.15, night: 1,
  },
}

const fragment = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uSun, uZenith, uHorizon, uGlow, uFog;
  uniform float uTime, uNight, uClouds;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float v = 0., a = .52; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= .5; } return v; }
  void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.), s = max(dot(d, uSun), 0.);
    vec3 col = mix(uHorizon, uZenith, 1. - pow(1. - h, 2.6));
    col = mix(col, uFog, exp(-h * 16.));
    col += uGlow * (pow(s, 6.) * .16 + pow(s, 64.) * .35) * (1. - uNight * .8);
    if (uClouds > .5 && d.y > .015) {
      // Fair-weather cumulus on a flat deck, lit from the sun side by a second density tap.
      vec2 p = d.xz / (d.y + .12) * 1.15 + vec2(uTime * .0035, uTime * .0012);
      float n = fbm(p), cover = smoothstep(.5, .74, n) * smoothstep(.015, .16, d.y);
      float lit = clamp((n - fbm(p + uSun.xz * .22)) * 3.2 + .62, 0., 1.);
      vec3 shadeTone = mix(uHorizon, uZenith, .35) * .92, sunTone = mix(vec3(1.), uGlow, .45) * 1.12;
      vec3 cloud = mix(shadeTone, sunTone, lit) * mix(1., .1, uNight);
      col = mix(col, cloud + uGlow * pow(s, 8.) * .25 * (1. - uNight), cover * .9);
    }
    float disc = smoothstep(.99965, .99985, s);
    col += uGlow * disc * mix(9., 1.2, uNight);
    if (uNight > .5) { vec2 g = floor(d.xz / (d.y + .2) * 190.); float st = step(.9965, hash(g)); col += vec3(.75, .82, 1.) * st * smoothstep(.05, .4, d.y) * hash(g + 3.); }
    gl_FragColor = vec4(col, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export function createSky() {
  const uniforms = {
    uSun: { value: new Vector3(0, 1, 0) }, uZenith: { value: new Color() }, uHorizon: { value: new Color() },
    uGlow: { value: new Color() }, uFog: { value: new Color() }, uTime: { value: 0 }, uNight: { value: 0 }, uClouds: { value: 1 },
  }
  const material = new ShaderMaterial({
    uniforms, side: BackSide, depthWrite: false, depthTest: false, fog: false, fragmentShader: fragment,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
  })
  const mesh = new Mesh(new SphereGeometry(1, 40, 24), material)
  mesh.frustumCulled = false
  mesh.renderOrder = -1000
  return {
    mesh,
    apply(rig: LightRig) {
      uniforms.uSun.value.copy(rig.sun)
      uniforms.uZenith.value.copy(rig.zenith)
      uniforms.uHorizon.value.copy(rig.horizon)
      uniforms.uGlow.value.copy(rig.glow)
      uniforms.uFog.value.copy(rig.fog)
      uniforms.uNight.value = rig.night
    },
    tick(time: number) { uniforms.uTime.value = time },
    dispose() { mesh.geometry.dispose(); material.dispose() },
  }
}

/** Image-based light from the same sky the visitor sees, plus a green ground bounce. */
export function skyEnvironment(gl: WebGLRenderer, rig: LightRig): { texture: Texture; dispose: () => void } {
  const scene = new Scene()
  const sky = createSky()
  sky.apply(rig)
  // Reflection probes should not contain the raw sun disc; the directional light already does.
  sky.mesh.material.fragmentShader = fragment.replace('float disc = smoothstep(.99965, .99985, s);', 'float disc = 0.; if (d.y < 0.) col = mix(uFog, vec3(.16, .2, .09) * (1.1 - uNight), smoothstep(0., -.12, d.y));')
  scene.add(sky.mesh)
  const generator = new PMREMGenerator(gl)
  const target = generator.fromScene(scene, 0, 0.1, 10)
  sky.dispose()
  generator.dispose()
  return { texture: target.texture, dispose: () => target.dispose() }
}
