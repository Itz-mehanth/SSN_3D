import { BufferAttribute, BufferGeometry, Color, Matrix4, Points, ShaderChunk, ShaderMaterial, Vector3, Vector4, type DirectionalLight, type Texture } from 'three'
import { duskOf, type LightRig } from './sky.ts'

/**
 * Light and air: sunbeams, low haze, lamplight hanging in the night air, cloud shadows, and the small things that drift in all of it.
 * The finishing pass draws the first four from the depth the scene leaves behind; the drifting things are one draw call.
 * Low graphics and phones have none of it.
 */
export const LAMPS = 14, TREES = 16
const four = (n: number) => Array.from({ length: n }, () => new Vector4())

/** Read by the finishing pass and the drifting things, written by the world once a frame. */
export const airUniforms = {
  uAirSun: { value: new Vector3(0, 1, 0) }, uSunTone: { value: new Color() },
  /** x: sunbeams, y: how much of them shows where nothing breaks them up, z: haze at ground level per metre, w: height in metres over which it thins. */
  uAir: { value: new Vector4(0, 0.7, 0, 6) },
  uHaze: { value: new Color() }, uFogThickness: { value: 0 }, uCloudShade: { value: 0 }, uCloudTurn: { value: 0 }, uCloudMap: { value: null as Texture | null },
  tSunMap: { value: null as Texture | null }, uSunMatrix: { value: new Matrix4() },
  /** Nearest lamps: place, and how much of each shows. */
  uNearLamps: { value: four(LAMPS) }, uLampAir: { value: 0 },
  /** 1 once the lamps are fully on; the grade then parts warm lamplight from cool moonlight. */
  uDark: { value: 0 },
  /** 1 when the sun stands low, see duskOf. */
  uLow: { value: 0 },
}

export interface Air { beams: number; open: number; haze: number; hazeHeight: number; cloudShade: number; lampAir: number }
/** What the air does at a given time of day and amount of rain. */
export function airFor(rig: Pick<LightRig, 'night' | 'storm' | 'sun'>): Air {
  const storm = rig.storm ?? 0, clear = Math.max(0, 1 - storm * 1.6), dark = Math.min(1, Math.max(0, (rig.night - 0.3) / 0.5)), low = duskOf(rig)
  return {
    // Midday air is clear: a shaft shows under a canopy, but open air stays crisp. Near sunset the whole air glows.
    // Moonlight is far too weak to draw beams, and rain cloud takes the sun away.
    beams: (0.022 + low * 0.022) * (1 - dark) * clear, open: 0.12 + low * 0.12,
    haze: 0.0007 + low * 0.0006 + dark * 0.0016 + storm * 0.001, hazeHeight: 5 + dark,
    cloudShade: (0.72 - low * 0.35) * (1 - dark) * clear, lampAir: dark * (0.038 + storm * 0.05),
  }
}

/** How much of the sun the drifting cumulus hides from a place. The deck is the one in the sky, seen from the middle of campus. */
export const cloudGlsl = /* glsl */ `
  uniform sampler2D uCloudMap; uniform float uCloudTurn, uCloudShade; uniform vec3 uAirSun;
  float cloudOver(vec3 p) {
    if (uCloudShade < .01) return 0.;
    vec3 d = normalize(vec3(p.x, 0., p.z) + uAirSun * (420. / max(uAirSun.y, .3)));
    vec2 at = vec2(atan(d.z, d.x) * .1591549 + uCloudTurn, asin(d.y) * .6366198); float cover = 0.;
    // Six looks across the width of the sun's blur: a cloud half a kilometre up has no hard edge on the ground.
    for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472; cover += textureLod(uCloudMap, vec2(fract(at.x + cos(a) * .012), at.y + sin(a) * .03), 0.).r; }
    return smoothstep(.12, .95, cover / 6.) * uCloudShade;
  }`

/** Sun reaching the air along a sight line, and lamplight caught in it. Run at half size, with sixteen offsets in a four by four tile that the last pass averages out. */
export const airGlsl = /* glsl */ `
  uniform highp sampler2DShadow tSunMap; uniform mat4 uSunMatrix; uniform vec4 uAir; uniform vec4 uNearLamps[${LAMPS}]; uniform float uLampAir;
  float sunInAir(vec3 eye, vec3 dir, float len, float offset) {
    if (uAir.x < .002) return 0.;
    float far = min(len, 95.), stride = far / float(STEPS), sum = 0., all = 0.;
    vec3 at = (uSunMatrix * vec4(eye, 1.)).xyz, go = mat3(uSunMatrix) * dir;
    for (int i = 0; i < STEPS; i++) {
      float t = (float(i) + offset) * stride; vec3 q = at + go * t; vec2 edge = abs(q.xy - .5);
      float w = exp(-t * .018) * (.45 + .55 * exp(-max(eye.y + dir.y * t, 0.) * .12)); all += w;
      sum += max(edge.x, edge.y) < .495 && q.z < 1. ? w * textureLod(tSunMap, vec3(q.xy, q.z - .0008), 0.) : w;
    }
    return min(1., sum * stride * .018) * mix(uAir.y, 1., smoothstep(.12, .5, 1. - sum / all));
  }
  /** Exact glow of a point of light in even mist, up to the surface the eye meets, with a hood over it. */
  float lampInAir(vec3 eye, vec3 dir, float len) {
    if (uLampAir < .001) return 0.;
    float sum = 0.;
    for (int i = 0; i < ${LAMPS}; i++) {
      vec4 lamp = uNearLamps[i]; if (lamp.w < .01) continue;
      vec3 to = lamp.xyz - eye; float along = dot(to, dir); vec3 near = dir * clamp(along, 0., len) - to;
      float gap = length(near); if (gap > 4.6) continue;
      float h = max(length(dir * along - to), .16);
      sum += lamp.w * (atan((len - along) / h) + atan(along / h)) / h * mix(.16, 1., smoothstep(-.25, .75, -near.y / max(gap, .16))) * smoothstep(4.6, .4, gap);
    }
    return sum;
  }`

/** Applied to the finished picture: cloud shadow first, then everything that hangs between it and the eye. */
export const hazeGlsl = /* glsl */ `
  uniform vec3 uSunTone, uHaze; uniform vec4 uAir; uniform float uLampAir, uFogThickness;
  float forward(float c) { const float g = .6; return (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5); }
  vec3 throughAir(vec3 c, vec3 eye, vec3 dir, float len, bool sky, float sunlit, float lamplit) {
    float toSun = dot(dir, uAirSun);
    if (!sky) {
      c *= mix(vec3(1.), vec3(.36, .42, .52), cloudOver(eye + dir * len));
      // The far distance takes the colour of the sky it stands against, so it warms towards the sun.
      float f = len * uFogThickness; c += (1. - exp(-f * f)) * uSunTone * pow(max(toSun, 0.), 5.) * .025 * step(uCloudShade, .9);
    }
    float h = uAir.w, run = min(len, 2600.), rise = dir.y * run / h, optical = uAir.z * run * exp(-max(eye.y, 0.) / h) * (abs(rise) < 1e-3 ? 1. : (1. - exp(-clamp(rise, -40., 40.))) / rise);
    c = mix(c, uHaze + uSunTone * pow(max(toSun, 0.), 6.) * .03, min(.55, 1. - exp(-optical)));
    if (uAir.x > .002) c += uSunTone * uAir.x * sunlit * forward(toSun) * (1. - cloudOver(eye + dir * min(len, 30.)));
    return c + vec3(1., .70, .37) * lamplit * uLampAir;
  }`

/**
 * Sun shadows that are sharp where a thing stands and soften with the height of what casts them. The map can only answer "is anything in the way above this
 * height?", so it is asked twice: everything, tightly, and only what is more than three metres up, widely. The questions sit on a fixed grid, closer together than
 * the filter is wide, so walls show neither dots nor bands. A negative radius switches this on and carries those three metres in units of the map's depth;
 * every other light keeps three.js's own filter.
 */
const softShadow = /* glsl */ `if ( frustumTest && shadowRadius < 0. ) {
        vec2 texel = 1. / shadowMapSize; float high = shadowCoord.z + shadowRadius, all = 0., above = 0., wide = 0.;
        for ( int x = -1; x <= 1; x ++ ) for ( int y = -1; y <= 1; y ++ ) wide += textureLod( shadowMap, vec3( shadowCoord.xy + vec2( x, y ) * texel * 1.6, high ), 0. ) * ( x == 0 ? 2. : 1. ) * ( y == 0 ? 2. : 1. );
        if ( wide > 0. ) {
          for ( int i = 0; i < 4; i ++ ) all += textureLod( shadowMap, vec3( shadowCoord.xy + ( vec2( i & 1, i >> 1 ) - .5 ) * texel * 1.1, shadowCoord.z ), 0. );
          if ( all < 3.99 ) for ( int i = 0; i < 4; i ++ ) above += textureLod( shadowMap, vec3( shadowCoord.xy + ( vec2( i & 1, i >> 1 ) - .5 ) * texel * 1.1, high ), 0. );
        }
        shadow = ( above > .01 ? min( 1., all / above ) : 1. ) * wide / 16.;
      } else if ( frustumTest ) {`
const chunk = 'shadowmap_pars_fragment'
if (!ShaderChunk[chunk].includes('shadowRadius < 0.')) ShaderChunk[chunk] = ShaderChunk[chunk].replace('if ( frustumTest ) {', softShadow)
/** The shadow camera's depth decides how large three metres are. */
export const softRadius = (near: number, far: number) => -3 / (far - near)

/** Keeps the nearest few of many places, each in the same slot for as long as it stays, so nothing jumps when the order changes. `weight` fades to nothing at the edge. */
export class Nearest {
  slots: { item: number; weight: number }[]
  places: Float32Array // x, z
  range: number
  constructor(places: Float32Array, slots: number, range: number) { this.places = places; this.range = range; this.slots = Array.from({ length: slots }, () => ({ item: -1, weight: 0 })) }
  update(x: number, z: number) {
    const { places, slots, range } = this, found: { item: number; d: number }[] = []
    for (let i = 0; i * 2 < places.length; i++) { const dx = places[i * 2] - x, dz = places[i * 2 + 1] - z, d = dx * dx + dz * dz; if (d < range * range) found.push({ item: i, d: Math.sqrt(d) }) }
    found.sort((a, b) => a.d - b.d)
    const edge = found.length > slots.length ? found[slots.length].d : range, kept = new Map(found.slice(0, slots.length).map((f) => [f.item, f.d]))
    const weigh = (d: number) => Math.min(1, (1 - d / edge) * 4)
    for (const s of slots) { const d = kept.get(s.item); if (d === undefined) { s.item = -1; s.weight = 0 } else { s.weight = weigh(d); kept.delete(s.item) } }
    for (const [item, d] of kept) { const s = slots.find((k) => k.item < 0)!; s.item = item; s.weight = weigh(d) }
    return slots
  }
}

const DUST = 900, LEAVES = 160, INSECTS = 224
/** Sunlit dust, falling leaves and petals, and insects round the lamps: each is only a number, and time decides where it is. */
function drifting() {
  const count = DUST + LEAVES + INSECTS, seed = new Float32Array(count * 3), kind = new Float32Array(count * 2)
  let state = 4711
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 }
  for (let i = 0; i < count; i++) {
    seed.set([random(), random(), random()], i * 3)
    const leaf = i - DUST, insect = leaf - LEAVES
    kind.set(insect >= 0 ? [2, insect % LAMPS] : leaf >= 0 ? [1, leaf % TREES] : [0, 0], i * 2)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(seed, 3)); geometry.setAttribute('kind', new BufferAttribute(kind, 2))
  const uniforms = {
    ...airUniforms, uTime: { value: 0 }, uPixels: { value: 900 }, uTrees: { value: four(TREES) }, uPetals: { value: Array.from({ length: TREES }, () => new Color()) }, uFill: { value: new Color() }, uDry: { value: 1 },
  }
  const material = new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, fog: false,
    vertexShader: /* glsl */ `
      attribute vec2 kind; uniform float uTime, uPixels, uDry, uLampAir; uniform vec4 uTrees[${TREES}], uNearLamps[${LAMPS}], uAir; uniform vec3 uPetals[${TREES}], uFill, uAirSun, uSunTone; uniform mat4 uSunMatrix;
      varying vec4 vTone; varying vec3 vTurn, vSunlit, vPlace;
      void main() {
        vec3 s = position, p; float size, strength; vTurn = vec3(1., 0., 1.); gl_Position = vec4(0., 0., 2., 1.); gl_PointSize = 1.; vTone = vec4(0.); vSunlit = vec3(0.); vPlace = vec3(0.);
        if (kind.x < .5) {
          if (uAir.x < .002) return;
          vec3 box = vec3(13., 5., 13.), drift = vec3(uTime * .16 + sin(uTime * .31 + s.x * 40.) * .3, sin(uTime * .23 + s.y * 50.) * .35 - uTime * .02, uTime * .09 + cos(uTime * .27 + s.z * 45.) * .3);
          p = (fract(s + (drift - cameraPosition) / box) - .5) * box + cameraPosition; size = .002 + .002 * s.y; strength = .7;
        } else if (kind.x < 1.5) {
          vec4 tree = uTrees[int(kind.y)]; if (tree.w <= 0.) return;
          // Each falls from its own spot in the crown, lies still for a while, then starts again elsewhere.
          float pace = .55 + s.y * .5, drop = tree.z * .62, cycle = drop / pace + 9., clock = uTime / cycle + s.z * 7., lap = floor(clock), age = fract(clock) * cycle, a = 6.283 * fract(s.x + lap * .618), r = tree.w * sqrt(fract(s.z * 3.7 + lap * .381));
          float down = min(age * pace, drop), falling = step(down, drop - .001), swing = down * 2.1 + s.x * 20.;
          p = vec3(tree.x + cos(a) * r + sin(swing) * .28 + down * .10, .24 + drop - down, tree.y + sin(a) * r + cos(swing * .8) * .22);
          strength = smoothstep(0., .5, age) * smoothstep(cycle, cycle - 1.5, age) * uDry; size = .032 + .022 * s.x;
          float spin = falling > .5 ? uTime * (1.2 + s.y * 1.6) + s.x * 9. : s.x * 9.; vTurn = vec3(cos(spin), sin(spin), falling > .5 ? .35 + .65 * abs(cos(spin * 1.7)) : .4);
          vTone.rgb = mix(uPetals[int(kind.y)], vec3(.27, .17, .055), step(.55, s.y));
        } else {
          vec4 lamp = uNearLamps[int(kind.y)]; if (uLampAir < .01 || lamp.w < .02 || uDry < .3) return;
          // Loops of unequal speed round the light, never quite the same path twice.
          float a = uTime * (1.6 + s.x * 2.4) * (s.y < .5 ? 1. : -1.) + s.z * 40., r = .18 + .55 * s.y * (.7 + .3 * sin(uTime * 1.7 + s.x * 30.));
          p = lamp.xyz + vec3(cos(a) * r, sin(a * 1.37 + s.x * 9.) * .3 - .05, sin(a * .83) * r); size = .011; strength = lamp.w; vTone.rgb = vec3(3.2, 2.3, 1.3);
        }
        vec4 v = viewMatrix * vec4(p, 1.); float z = -v.z; if (z < .35) return;
        float px = size * uPixels / z; strength *= min(1., px / 1.6);
        if (kind.x < 1.5) {
          vPlace = (uSunMatrix * vec4(p, 1.)).xyz; float toSun = max(dot(normalize(p - cameraPosition), uAirSun), 0.);
          if (kind.x < .5) { vSunlit = uSunTone * .45; strength *= pow(toSun, 4.); strength *= smoothstep(6.2, 3.6, z) * smoothstep(.5, 1.4, z); }
          else { vSunlit = vTone.rgb * uSunTone * .32; vTone.rgb *= uFill; strength *= smoothstep(26., 17., z); }
        }
        if (strength < .02) return;
        vTone.a = strength; gl_Position = projectionMatrix * v; gl_PointSize = max(1.6, px * 1.5);
      }`,
    fragmentShader: /* glsl */ `
      uniform highp sampler2DShadow tSunMap; varying vec4 vTone; varying vec3 vTurn, vSunlit, vPlace;
      void main() {
        float lit = vPlace.z > 0. ? textureLod(tSunMap, vec3(vPlace.xy, vPlace.z - .0004), 0.) : 0., dust = step(dot(vTone.rgb, vec3(1.)), 1e-5);
        vec2 q = (gl_PointCoord - .5) * 2.; q = mat2(vTurn.x, vTurn.y, -vTurn.y, vTurn.x) * q; q.y /= vTurn.z;
        float r = dot(q, q); gl_FragColor = vec4(vTone.rgb + vSunlit * lit, vTone.a * mix(1., lit, dust) * (1. - smoothstep(.45, 1., r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const points = new Points(geometry, material)
  points.frustumCulled = false; points.renderOrder = 6
  return { points, uniforms }
}

/** Trees in blossom drop petals of their own colour; the rest drop leaves. */
const petals: Record<string, string> = { gulmohar: '#c8261a', peltophorum: '#e0ac14', pungan: '#cdb6d8', alstonia: '#dfe3c4' }

export class Atmosphere {
  points: Points
  /** 0 switches the whole layer off, for comparing. */
  strength = 1
  private things = drifting()
  private lampPlaces: Float32Array
  private trees: Float32Array // x, z, height, half crown
  private tones: Color[] = []
  private nearLamps: Nearest
  private nearTrees: Nearest
  private air: Air = airFor({ night: 0, sun: new Vector3(0, 1, 0) })
  private from = new Vector3(1e9, 0, 0)
  private calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  /** `lamps`: x, y, z each. `forest` and `species`: the planting file as it was loaded. */
  constructor(lamps: number[], forest: Int16Array, species: string[], clouds: Texture) {
    this.lampPlaces = new Float32Array(lamps)
    this.nearLamps = new Nearest(new Float32Array(lamps.filter((_, i) => i % 3 !== 1)), LAMPS, 60)
    const trees: number[] = []
    for (let i = 0; i < forest.length; i += 6) if (forest[i + 2] > 400) {
      trees.push(forest[i] / 10, forest[i + 1] / 10, forest[i + 2] / 100, forest[i + 3] / 100 * 0.42)
      this.tones.push(new Color(petals[species[forest[i + 5]]] ?? '#59661f'))
    }
    this.trees = new Float32Array(trees)
    this.nearTrees = new Nearest(new Float32Array(trees.filter((_, i) => i % 4 < 2)), TREES, 30)
    this.points = this.things.points
    airUniforms.uCloudMap.value = clouds
  }

  apply(rig: LightRig) {
    this.air = airFor(rig)
    airUniforms.uLow.value = duskOf(rig)
    airUniforms.uDark.value = Math.min(1, Math.max(0, (rig.night - 0.3) / 0.5))
    airUniforms.uAirSun.value.copy(rig.sun); airUniforms.uSunTone.value.copy(rig.sunColor).multiplyScalar(rig.sunIntensity)
    airUniforms.uHaze.value.copy(rig.fog).lerp(rig.skyFill, 0.25 * (1 - rig.night))
    this.things.uniforms.uFill.value.copy(rig.skyFill).multiplyScalar(rig.fill * 0.3)
    this.things.uniforms.uDry.value = 1 - (rig.storm ?? 0)
  }

  /** `street`: somebody is on the ground. From the air there is nothing to see of beams, insects or leaves. */
  update(eye: Vector3, elapsed: number, sun: DirectionalLight, fogDensity: number, street: boolean, pixels: number) {
    const { air, strength, things } = this, u = airUniforms, map = sun.shadow.map?.depthTexture ?? null
    u.tSunMap.value = map; u.uSunMatrix.value = sun.shadow.matrix
    u.uAir.value.set(street && map ? air.beams * strength : 0, air.open, air.haze * strength, air.hazeHeight)
    u.uFogThickness.value = fogDensity * strength; u.uCloudShade.value = air.cloudShade * strength; u.uLampAir.value = street ? air.lampAir * strength : 0
    u.uCloudTurn.value = elapsed * 0.00022
    this.points.visible = street && !this.calm && strength > 0 && map !== null
    things.uniforms.uTime.value = elapsed; things.uniforms.uPixels.value = pixels
    if (!street || (eye.x - this.from.x) ** 2 + (eye.z - this.from.z) ** 2 < 0.04) return
    this.from.copy(eye)
    this.nearLamps.update(eye.x, eye.z).forEach(({ item, weight }, i) => { const at = u.uNearLamps.value[i]; if (item < 0) at.set(0, 0, 0, 0); else at.set(this.lampPlaces[item * 3], this.lampPlaces[item * 3 + 1], this.lampPlaces[item * 3 + 2], weight) })
    this.nearTrees.update(eye.x, eye.z).forEach(({ item }, i) => { const at = things.uniforms.uTrees.value[i]; if (item < 0) at.set(0, 0, 0, 0); else { at.fromArray(this.trees, item * 4); things.uniforms.uPetals.value[i].copy(this.tones[item]) } })
  }

  dispose() {
    this.points.geometry.dispose(); (this.points.material as ShaderMaterial).dispose()
    const u = airUniforms
    u.tSunMap.value = null; u.uAir.value.x = u.uAir.value.z = u.uCloudShade.value = u.uLampAir.value = u.uFogThickness.value = u.uDark.value = 0
  }
}
