import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type Texture, type WebGLRenderer } from 'three'

import type { Lighting } from './clock.ts'
export type { Lighting }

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
  // Just after sunrise over the Bay of Bengal: a low rose-gold sun in the east-south-east, cool shade, and mist still lying on the ground.
  dawn: {
    sun: new Vector3(0.86, 0.26, 0.42).normalize(), sunColor: c('#ffcaa6'), sunIntensity: 4.9,
    skyFill: c('#b4bfe2'), groundFill: c('#9c9092'), fill: 1.85, fog: c('#bfb3bd'), fogDensity: 0.00085,
    zenith: c('#3a5f9c'), horizon: c('#c3b2be'), glow: c('#ffab7d'), environment: 0.5, exposure: 1.02, night: 0.16,
  },
  // A clear Coromandel-coast winter morning: sun low in the south-south-east, so long shadows run across the opening view instead of hiding behind what casts them, and blue sea haze on the horizon.
  // build-world.mjs reads this direction too, so the shadows painted into the ground always agree with the moving ones.
  day: {
    sun: new Vector3(0.38, 0.46, 0.8).normalize(), sunColor: c('#ffe6bf'), sunIntensity: 7.2,
    skyFill: c('#d2e0f0'), groundFill: c('#b8afa2'), fill: 1.9, fog: c('#9fbbdc'), fogDensity: 0.00054,
    zenith: c('#0d4aa8'), horizon: c('#9dc0dd'), glow: c('#fff1d0'), environment: 0.5, exposure: 0.98, night: 0,
  },
  sunset: {
    sun: new Vector3(-0.84, 0.3, 0.44).normalize(), sunColor: c('#ffc284'), sunIntensity: 6.4,
    skyFill: c('#9db2de'), groundFill: c('#a08a7c'), fill: 1.9, fog: c('#b0988a'), fogDensity: 0.00042,
    zenith: c('#1f4b8e'), horizon: c('#96a3ba'), glow: c('#ff9440'), environment: 0.5, exposure: 1.04, night: 0.22,
  },
  night: {
    sun: new Vector3(-0.35, 0.72, -0.5).normalize(), sunColor: c('#c3d0ee'), sunIntensity: 0.62,
    skyFill: c('#5c6a86'), groundFill: c('#4a443c'), fill: 0.62, fog: c('#151d2c'), fogDensity: 0.0006,
    zenith: c('#050a1a'), horizon: c('#263040'), glow: c('#6f8fd0'), environment: 0.4, exposure: 1.45, night: 1,
  },
}

/** A leaf passes on about as much of the light falling on its back as it throws back from its front, so a crown gets this much more out of the open sky than paint would. */
export const leafSky = 1.5
/** From the air the eye settles on sunlit roofs and paving, so shade reads deeper than it does to somebody standing in it. Less so under a low sun, when most of what can be seen is shade. */
export const skylight = (rig: Pick<LightRig, 'fill' | 'night' | 'sun'>, height: number) => { const up = Math.min(1, Math.max(0, (height - 12) / 60)); return rig.fill * (1 - 0.7 * up * up * (3 - 2 * up) * (1 - rig.night) * (1 - 0.65 * duskOf(rig))) }
/** How far the sun has sunk, 0 to 1. The moon does not count. */
export const duskOf = (rig: Pick<LightRig, 'sun' | 'night'>) => Math.min(1, Math.max(0, (0.42 - rig.sun.y) / 0.1)) * (1 - Math.min(1, Math.max(0, (rig.night - 0.3) / 0.5)))

/** The light part-way between two times of day, under a given amount of rain cloud. */
export function blendRig(from: LightRig, to: LightRig, k: number, storm: number): LightRig {
  const n = (a: number, b: number) => a + (b - a) * k, col = (a: Color, b: Color) => a.clone().lerp(b, k), night = n(from.night, to.night)
  const rig: LightRig = {
    sun: from.sun.clone().lerp(to.sun, k).normalize(), sunColor: col(from.sunColor, to.sunColor), sunIntensity: n(from.sunIntensity, to.sunIntensity) * (1 - storm * 0.78),
    skyFill: col(from.skyFill, to.skyFill), groundFill: col(from.groundFill, to.groundFill), fill: n(from.fill, to.fill) * (1 + storm * 0.25), fog: col(from.fog, to.fog), fogDensity: n(from.fogDensity, to.fogDensity) * (1 + storm * 5),
    zenith: col(from.zenith, to.zenith), horizon: col(from.horizon, to.horizon), glow: col(from.glow, to.glow).multiplyScalar(1 - storm * 0.8), environment: n(from.environment, to.environment) * (1 - storm * 0.3), exposure: n(from.exposure, to.exposure), night, storm,
  }
  const cloud = new Color('#8b99a6').multiplyScalar(1 - night * 0.9)
  rig.fog.lerp(cloud, storm * 0.85); rig.horizon.lerp(cloud, storm * 0.85); rig.zenith.lerp(cloud.clone().multiplyScalar(0.72), storm * 0.85); rig.skyFill.lerp(cloud, storm * 0.4)
  return rig
}

const fragment = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uSun, uZenith, uHorizon, uGlow, uFog;
  uniform float uTime, uNight, uStorm, uDusk; uniform sampler2D uClouds;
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
    col += uGlow * (pow(s, 6.) * mix(.16, .07, uDusk) + pow(s, 64.) * .35) * (1. - uNight * .8);
    // At dusk the light lies along the ground: a gold band under the sun, cooling round the horizon away from it.
    float side = dot(normalize(d.xz + 1e-5), normalize(uSun.xz)) * .5 + .5;
    col += (uGlow * pow(side, 4.) * .5 * exp(-h * 7.) - vec3(.08, .05, .0) * (1. - side) * exp(-h * 9.)) * uDusk;
    float cloudy = 0.;
    if (d.y > .004) {
      // Photographed cumulus, turning slowly overhead. The picture only says where cloud is and how brightly it is lit.
      vec2 at = vec2(fract(atan(d.z, d.x) * .1591549 + uTime * .00022), asin(d.y) * .6366198), deck = texture2D(uClouds, at).rg;
      // Far off the same clouds stand small in a row along the horizon, which is all the sky a view from the air has.
      float away = (1. - smoothstep(.07, .13, d.y)) * (1. - uDusk); vec2 row = texture2D(uClouds, vec2(fract(at.x * 3. + .37), .03 + at.y * 3.1)).rg;
      deck = mix(deck, row, away);
      float cover = deck.r * smoothstep(mix(.0, .012, away), mix(.09, .045, away), d.y) * .97, lit = deck.g;
      if (uStorm > .01) {
        vec2 p = d.xz / (d.y + .12) * 1.15 + vec2(uTime * .0035, uTime * .0012); float n = fbm(p);
        cover = mix(cover, smoothstep(.02, .3, n) * smoothstep(.015, .16, d.y), uStorm); lit = mix(lit, clamp((n - fbm(p + uSun.xz * .22)) * 3.2 + .62, 0., 1.), uStorm);
      }
      // Low sun paints only the lit side; the bellies keep the blue of the sky above.
      float low = clamp(1.25 - uGlow.b * 1.25, 0., 1.);
      vec3 shadeTone = mix(uHorizon, uZenith, .22 + low * .38) * .9, sunTone = mix(vec3(1.), uGlow, .4 + low * .5) * (1.25 + low * .35);
      vec3 cloud = mix(shadeTone, sunTone, lit * (1. - uStorm * .75)) * mix(1., .1, uNight) * (1. - uStorm * .42);
      if (uDusk > .01) {
        // Against a low sun a cloud is slate, with fire along the edge that faces the light and wherever it is thin enough to glow through.
        vec2 way = vec2(fract((atan(uSun.z, uSun.x) - atan(d.z, d.x)) * .1591549 + .5) - .5, asin(uSun.y) * .6366198 - at.y); way /= length(way) + .02;
        float rim = clamp((cover - texture2D(uClouds, vec2(fract(at.x + way.x * .008), at.y + way.y * .016)).r) * 1.7, 0., 1.), thin = cover * (1. - cover) * 4., near = pow(s, 3.);
        vec3 slate = mix(vec3(.24, .25, .33), vec3(.46, .33, .29), exp(-h * 5.)) * (.42 + lit * .55), fire = mix(vec3(.72, .34, .24), uGlow * 1.35 + vec3(.0, .08, .02), near);
        cloud = mix(cloud, mix(slate, fire, clamp(rim * (.5 + near) + thin * (.08 + near * .5) + lit * lit * lit * (.06 + near * .14), 0., 1.)), uDusk * (1. - uStorm));
      }
      col = mix(col, cloud + uGlow * pow(s, 8.) * .25 * (1. - uNight), cover * .92); cloudy = cover;
    }
    float disc = smoothstep(.99985, .99993, s) * (1. - min(1., cloudy * 1.1));
    col += uGlow * disc * mix(16., 1.6, uNight);
    if (uNight > .5) { vec2 q = d.xz / (1. + d.y) * 150., g = floor(q); float st = step(.985, hash(g)) * smoothstep(.16, .03, length(fract(q) - .5)); col += vec3(.75, .82, 1.) * st * smoothstep(.05, .4, d.y) * hash(g + 3.) * 1.4 * (1. - min(1., cloudy * 1.6)); }
    gl_FragColor = vec4(col, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef TONE_MAPPING
      // Straight to the screen, with no finishing pass to add grain: half a step of noise hides the steps in a smooth sky.
      gl_FragColor.rgb += (hash(gl_FragCoord.xy * .713) + hash(gl_FragCoord.yx * .391 + 7.) - 1.) / 255.;
    #endif
  }`

/** Fewer octaves of cloud on phones; the average of the missing ones keeps the same amount of sky covered. */
export function createSky(clouds: Texture, octaves = 5) {
  const uniforms = {
    uSun: { value: new Vector3(0, 1, 0) }, uZenith: { value: new Color() }, uHorizon: { value: new Color() },
    uGlow: { value: new Color() }, uFog: { value: new Color() }, uTime: { value: 0 }, uNight: { value: 0 }, uClouds: { value: clouds }, uStorm: { value: 0 }, uDusk: { value: 0 },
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
      uniforms.uDusk.value = duskOf(rig)
    },
    tick(time: number) { uniforms.uTime.value = time },
    dispose() { mesh.geometry.dispose(); material.dispose() },
  }
}

/** Image-based light from the same sky the visitor sees, plus the pale warm bounce of paving, plaster and sandy soil. */
export function skyEnvironment(gl: WebGLRenderer, rig: LightRig, clouds: Texture): { texture: Texture; dispose: () => void } {
  const scene = new Scene()
  const sky = createSky(clouds)
  sky.apply(rig)
  // Reflection probes should not contain the raw sun disc; the directional light already does.
  sky.mesh.material.depthTest = false
  sky.mesh.material.fragmentShader = fragment.replace('float disc = smoothstep(.99985, .99993, s) * (1. - min(1., cloudy * 1.1));', 'float disc = 0.; if (d.y < 0.) col = mix(uFog, vec3(.30, .275, .235) * (1.1 - uNight), smoothstep(0., -.12, d.y));')
  scene.add(sky.mesh)
  const generator = new PMREMGenerator(gl)
  const target = generator.fromScene(scene, 0, 0.1, 10)
  sky.dispose()
  generator.dispose()
  return { texture: target.texture, dispose: () => target.dispose() }
}
