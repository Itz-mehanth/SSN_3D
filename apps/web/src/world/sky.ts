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
  /** Rain cloud cover, 0 to 1. */
  storm?: number
}

const c = (hex: string) => new Color(hex)
export const rigs: Record<Lighting, LightRig> = {
  // A clear Coromandel-coast morning: sun in the south-east, sea haze on the horizon.
  day: {
    sun: new Vector3(0.56, 0.62, 0.55).normalize(), sunColor: c('#ffeed0'), sunIntensity: 6.1,
    skyFill: c('#c4d9ee'), groundFill: c('#a39a6c'), fill: 0.92, fog: c('#b4c6d6'), fogDensity: 0.00054,
    zenith: c('#0d4aa8'), horizon: c('#9dc0dd'), glow: c('#fff1d0'), environment: 0.42, exposure: 0.95, night: 0,
  },
  sunset: {
    sun: new Vector3(-0.84, 0.34, 0.44).normalize(), sunColor: c('#ffb878'), sunIntensity: 5.4,
    skyFill: c('#b3b4d8'), groundFill: c('#a8876a'), fill: 2.1, fog: c('#e0a883'), fogDensity: 0.00042,
    zenith: c('#3a5a9c'), horizon: c('#f3b98a'), glow: c('#ff9a4c'), environment: 0.7, exposure: 1.0, night: 0.22,
  },
  night: {
    sun: new Vector3(-0.35, 0.72, -0.5).normalize(), sunColor: c('#9db9ff'), sunIntensity: 1.15,
    skyFill: c('#4a639c'), groundFill: c('#2a3242'), fill: 2.0, fog: c('#121f38'), fogDensity: 0.0006,
    zenith: c('#050a1a'), horizon: c('#1b2c4a'), glow: c('#6f8fd0'), environment: 0.45, exposure: 1.3, night: 1,
  },
}

/** The light part-way between two times of day, under a given amount of rain cloud. */
export function blendRig(from: LightRig, to: LightRig, k: number, storm: number): LightRig {
  const n = (a: number, b: number) => a + (b - a) * k, col = (a: Color, b: Color) => a.clone().lerp(b, k), night = n(from.night, to.night)
  const rig: LightRig = {
    sun: from.sun.clone().lerp(to.sun, k).normalize(), sunColor: col(from.sunColor, to.sunColor), sunIntensity: n(from.sunIntensity, to.sunIntensity) * (1 - storm * 0.78),
    skyFill: col(from.skyFill, to.skyFill), groundFill: col(from.groundFill, to.groundFill), fill: n(from.fill, to.fill) * (1 + storm * 0.25), fog: col(from.fog, to.fog), fogDensity: n(from.fogDensity, to.fogDensity) * (1 + storm * 5),
    zenith: col(from.zenith, to.zenith), horizon: col(from.horizon, to.horizon), glow: col(from.glow, to.glow).multiplyScalar(1 - storm * 0.8), environment: n(from.environment, to.environment) * (1 - storm * 0.3), exposure: n(from.exposure, to.exposure), night, storm,
  }
  const cloud = new Color('#8b99a6').multiplyScalar(1 - night * 0.93)
  rig.fog.lerp(cloud, storm * 0.85); rig.horizon.lerp(cloud, storm * 0.85); rig.zenith.lerp(cloud.clone().multiplyScalar(0.72), storm * 0.85); rig.skyFill.lerp(cloud, storm * 0.4)
  return rig
}

const fragment = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uSun, uZenith, uHorizon, uGlow, uFog;
  uniform float uTime, uNight, uClouds, uStorm;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float v = SKIPPED, a = .52; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < OCTAVES; i++) { v += a * noise(p); p = m * p; a *= .5; } return v; }
  void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.), s = max(dot(d, uSun), 0.);
    vec3 col = mix(uHorizon, uZenith, 1. - pow(1. - h, 2.6));
    col = mix(col, uFog, exp(-h * 16.));
    col += uGlow * (pow(s, 6.) * .16 + pow(s, 64.) * .35) * (1. - uNight * .8);
    if (uClouds > .5 && d.y > .015) {
      // Fair-weather cumulus on a flat deck, lit from the sun side by a second density tap.
      vec2 p = d.xz / (d.y + .12) * 1.15 + vec2(uTime * .0035, uTime * .0012);
      float n = fbm(p), cover = mix(smoothstep(.5, .74, n), smoothstep(.02, .3, n), uStorm) * smoothstep(.015, .16, d.y);
      float lit = clamp((n - fbm(p + uSun.xz * .22)) * 3.2 + .62, 0., 1.);
      vec3 shadeTone = mix(uHorizon, uZenith, .35) * .92, sunTone = mix(vec3(1.), uGlow, .45) * 1.12;
      vec3 cloud = mix(shadeTone, sunTone, lit * (1. - uStorm * .75)) * mix(1., .1, uNight) * (1. - uStorm * .42);
      col = mix(col, cloud + uGlow * pow(s, 8.) * .25 * (1. - uNight), cover * .9);
    }
    float disc = smoothstep(.99965, .99985, s);
    col += uGlow * disc * mix(9., 1.2, uNight);
    if (uNight > .5) { vec2 g = floor(d.xz / (d.y + .2) * 190.); float st = step(.9965, hash(g)); col += vec3(.75, .82, 1.) * st * smoothstep(.05, .4, d.y) * hash(g + 3.); }
    gl_FragColor = vec4(col, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

/** Fewer octaves of cloud on phones; the average of the missing ones keeps the same amount of sky covered. */
export function createSky(octaves = 5) {
  const uniforms = {
    uSun: { value: new Vector3(0, 1, 0) }, uZenith: { value: new Color() }, uHorizon: { value: new Color() },
    uGlow: { value: new Color() }, uFog: { value: new Color() }, uTime: { value: 0 }, uNight: { value: 0 }, uClouds: { value: 1 }, uStorm: { value: 0 },
  }
  const material = new ShaderMaterial({
    uniforms, side: BackSide, depthWrite: false, fog: false, fragmentShader: fragment,
    defines: { OCTAVES: octaves, SKIPPED: (0.26 * (2 ** (1 - octaves) - 2 ** -4)).toFixed(4) },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
  })
  const mesh = new Mesh(new SphereGeometry(1, 40, 24), material)
  mesh.frustumCulled = false
  // Last of the solid things, so clouds are only worked out where the sky can be seen.
  mesh.renderOrder = 1000
  return {
    mesh,
    apply(rig: LightRig) {
      uniforms.uSun.value.copy(rig.sun)
      uniforms.uZenith.value.copy(rig.zenith)
      uniforms.uHorizon.value.copy(rig.horizon)
      uniforms.uGlow.value.copy(rig.glow)
      uniforms.uFog.value.copy(rig.fog)
      uniforms.uNight.value = rig.night
      uniforms.uStorm.value = rig.storm ?? 0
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
  sky.mesh.material.depthTest = false
  sky.mesh.material.fragmentShader = fragment.replace('float disc = smoothstep(.99965, .99985, s);', 'float disc = 0.; if (d.y < 0.) col = mix(uFog, vec3(.16, .2, .09) * (1.1 - uNight), smoothstep(0., -.12, d.y));')
  scene.add(sky.mesh)
  const generator = new PMREMGenerator(gl)
  const target = generator.fromScene(scene, 0, 0.1, 10)
  sky.dispose()
  generator.dispose()
  return { texture: target.texture, dispose: () => target.dispose() }
}
