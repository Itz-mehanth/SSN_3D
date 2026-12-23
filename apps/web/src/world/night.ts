import { Color, DataTexture, LinearFilter, Vector3, Vector4, type Material, type Object3D, type Texture } from 'three'

/**
 * Every lamp on campus, painted once into a map the size of the site. A surface reads its lamplight with one
 * texture lookup, so three hundred lamps cost the same as none and switching to night compiles nothing new.
 */
export interface Lamp { x: number; y: number; z: number; color: string; power: number; radius: number; /** How far up a wall the light climbs, in metres. */ reach: number }

const PEAK = 8, TALLEST = 40
export const lampUniforms = {
  uLamps: { value: null as Texture | null },
  uLampMap: { value: new Vector4(0, 0, 1, 1) },
  /** 0 by day, 1 once the lamps are fully on. */
  uLampsOn: { value: 0 },
  /** The visitor's headlights: position and strength, and the way they point. */
  uBeam: { value: new Vector4() },
  uAim: { value: new Vector3(0, 0, 1) },
}

export const lampGlsl = /* glsl */ `
  uniform sampler2D uLamps; uniform vec4 uLampMap, uBeam; uniform vec3 uAim; uniform float uLampsOn;
  vec3 lampLight(vec3 p) {
    if (uLampsOn < .01) return vec3(0.);
    vec4 l = textureLod(uLamps, (p.xz - uLampMap.xy) / uLampMap.zw, 0.);
    float climb = max(p.y - .2, 0.) / (l.a * ${TALLEST.toFixed(1)} + .5);
    vec3 light = l.rgb * l.rgb * ${PEAK.toFixed(1)} * exp(-climb * climb);
    if (uBeam.w > .01) {
      vec3 to = p - uBeam.xyz; float far = dot(to, to);
      light += vec3(1., .88, .68) * uBeam.w * smoothstep(.9, .99, dot(to, uAim) * inversesqrt(far + 1e-4)) / (1. + far * .011);
    }
    return light * uLampsOn;
  }`

export function bakeLamps(lamps: Lamp[], extent: Vector4) {
  const width = 1024, height = Math.round(width * extent.w / extent.z), sum = new Float32Array(width * height * 4), color = new Color()
  const sx = extent.z / width, sz = extent.w / height
  for (const lamp of lamps) {
    color.set(lamp.color)
    const cx = (lamp.x - extent.x) / sx - 0.5, cz = (lamp.z - extent.y) / sz - 0.5, rx = lamp.radius / sx, rz = lamp.radius / sz
    // The outermost texels stay black, because everything beyond the map repeats them.
    for (let j = Math.max(1, Math.ceil(cz - rz)); j <= Math.min(height - 2, cz + rz); j++) for (let i = Math.max(1, Math.ceil(cx - rx)); i <= Math.min(width - 2, cx + rx); i++) {
      const d2 = ((i - cx) * sx) ** 2 + ((j - cz) * sz) ** 2, edge = Math.max(0, 1 - d2 / lamp.radius ** 2)
      const e = lamp.power * lamp.y / (Math.PI * (lamp.y ** 2 + d2) ** 1.5) * edge * edge, at = (j * width + i) * 4
      sum[at] += e * color.r; sum[at + 1] += e * color.g; sum[at + 2] += e * color.b; sum[at + 3] += e * lamp.reach
    }
  }
  const data = new Uint8Array(sum.length)
  for (let i = 0; i < sum.length; i += 4) {
    const total = Math.max(sum[i], sum[i + 1], sum[i + 2])
    for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, Math.sqrt(sum[i + k] / PEAK) * 255)
    data[i + 3] = total > 1e-4 ? Math.min(255, sum[i + 3] / total / TALLEST * 255) : 40
  }
  const texture = new DataTexture(data, width, height)
  texture.minFilter = texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

/** Lets a character or a vehicle pick up lamplight, worked out per vertex. */
export function litByLamps<T extends Material>(material: T): T {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, gl) => {
    before.call(material, shader, gl)
    Object.assign(shader.uniforms, lampUniforms)
    shader.vertexShader = `${lampGlsl}\nvarying vec3 vLamp;\n` + shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
      {
        vec4 lit = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          lit = instanceMatrix * lit;
        #endif
        vLamp = lampLight((modelMatrix * lit).xyz) * (.7 + .3 * objectNormal.y);
      }`)
    shader.fragmentShader = 'varying vec3 vLamp;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vLamp;')
  }
  material.customProgramCacheKey = () => `${key}|lamps`
  return material
}

const front = new Vector3()
/** Points the visitor's headlights along their ride, or switches them off. */
export function aimBeam(root: Object3D | null, headlights: [number, number, number][] = [], strength = 0) {
  const { uBeam: { value: beam }, uAim: { value: aim } } = lampUniforms
  if (!root || !headlights.length) { beam.w = 0; return }
  front.set(0, headlights[0][1], headlights[0][2]).applyQuaternion(root.quaternion).add(root.position)
  aim.set(0, -0.045, 1).normalize().applyQuaternion(root.quaternion)
  // Set back a little, so the pool of light has width where it meets the road.
  beam.set(front.x - aim.x * 1.2, front.y, front.z - aim.z * 1.2, strength)
}
