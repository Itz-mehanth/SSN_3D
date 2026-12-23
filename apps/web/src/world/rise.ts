import { Vector4 } from 'three'

/**
 * How far the campus has grown out from the clock tower, for the opening. Each is centre x and z, how far the wave has
 * got, and how wide it is, in metres. At rest the wave is far beyond everything, so nothing is changed by it.
 */
const FAR = 1e6
/** Seconds the opening takes at normal speed, and how far into it we are. The camera and the title follow the same clock. */
export const BUILD_S = 5.3
export const buildClock = { t: 0 }
export const riseUniforms = { uRiseWalls: { value: new Vector4(33, -61, FAR, 70) }, uRiseGreen: { value: new Vector4(33, -61, FAR, 34) } }
export const riseGlsl = /* glsl */ `
  uniform vec4 uRiseWalls, uRiseGreen;
  float risen(vec4 wave, vec2 p) { float t = clamp((wave.z - distance(p, wave.xy)) / wave.w, 0., 1.) - 1.; return 1. + 2.4 * t * t * t + 1.4 * t * t; }`
export function settle() { riseUniforms.uRiseWalls.value.z = riseUniforms.uRiseGreen.value.z = FAR }
