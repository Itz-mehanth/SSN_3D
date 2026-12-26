import type { MirrorUniforms } from './puddles'
import { Color, MeshLambertMaterial, MeshStandardMaterial, Vector2, Vector3, Vector4, type Texture } from 'three'
import { wildGlsl } from './footing.ts'
import { lampGlsl, lampUniforms } from './night'
import { waveSpeed, waveTrains } from './water.ts'
import { riseGlsl, riseUniforms } from './rise'

export interface GroundShared {
  /** The low setting: the same colours with fewer steps for every pixel. */
  plain?: boolean
  cover: { value: Texture }
  /** What the land beyond the wall is, see build-world.mjs, and the square it covers. */
  land: { value: Texture }; landAt: { value: Vector4 }
  light: { value: Texture }
  detail: { value: Texture }
  asphalt: { value: Texture }
  paving: { value: Texture }
  lawn: { value: Texture }
  soil: { value: Texture }
  litter: { value: Texture }
  /** Relief from photographs: red plaster, green concrete, blue clay tiles. */
  walls: { value: Texture }
  extent: { value: Vector4 }
  /** x: distance where real-time shadows hand over to baked ones, y: night amount. */
  range: { value: Vector2 }
  sun: { value: Vector3 }
  bakedSun: { value: number }
  /** How wet the ground is, 0 to 1, and the sky colour that puddles reflect. */
  wet: { value: number }
  puddle: { value: Color }
  /** The upside-down picture that puddles show, see puddles.ts. */
  mirror: MirrorUniforms
}

const groundCommon = /* glsl */ `
  #ifdef PLAIN
    #define TWICE(map, a, b, k) texture2D(map, a).rgb
  #else
    #define TWICE(map, a, b, k) mix(texture2D(map, a).rgb, texture2D(map, b).rgb, k)
  #endif
  varying vec3 vWorld;
  uniform sampler2D uLand; uniform vec4 uLandAt;
  uniform sampler2D uCover, uLight, uDetail, uAsphalt, uPaving, uLawn, uSoil, uLitter;
  uniform vec4 uExtent; uniform vec2 uRange; uniform float uBakedSun, uWet; uniform vec3 uPuddle; uniform sampler2D uMirror; uniform mat4 uMirrorAt; uniform float uMirrorOn;
  vec2 mapUv(vec3 p) { return vec2((p.x - uExtent.x) / uExtent.z, 1. - (p.z - uExtent.y) / uExtent.w); }
  /** Baked canopy shade and building shadow, faded out where the shadow map takes over. */
  vec3 bakedLight(vec3 p) {
    vec2 uv = mapUv(p);
    if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) return vec3(1.);
    vec2 l = texture2D(uLight, uv).rg;
    float d = distance(cameraPosition, p), far = smoothstep(uRange.x * .72, uRange.x, d);
    float canopy = mix(1., l.r, mix(.5, 1., far)), castS = mix(1., l.g, far * uBakedSun);
    return mix(vec3(.13, .16, .17), vec3(1.), canopy) * mix(vec3(.3, .35, .43), vec3(1.), castS);
  }`

function ground(shared: GroundShared, body: string, key: string, parameters = {}) {
  const material = new MeshLambertMaterial({ color: '#ffffff', ...parameters })
  if (shared.plain) material.defines = { PLAIN: 1 }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lampUniforms, shared.mirror, { uLand: shared.land, uLandAt: shared.landAt, uCover: shared.cover, uLight: shared.light, uDetail: shared.detail, uAsphalt: shared.asphalt, uPaving: shared.paving, uLawn: shared.lawn, uSoil: shared.soil, uLitter: shared.litter, uExtent: shared.extent, uRange: shared.range, uBakedSun: shared.bakedSun, uWet: shared.wet, uPuddle: shared.puddle })
    shader.vertexShader = 'varying vec3 vWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWorld = (modelMatrix * vec4(transformed, 1.)).xyz;')
    shader.fragmentShader = groundCommon + lampGlsl + '\nfloat ssnRelief = 0., ssnHard = 1.;\n' + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      { vec2 w = vWorld.xz; float dist = distance(cameraPosition, vWorld); vec3 base; ${body}
        diffuseColor.rgb *= base * bakedLight(vWorld) * (1. - uWet * .42); }`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      #ifndef PLAIN
      {
        // Stones and joints catch the sun close by; further off they are smaller than a pixel.
        float close = 1. - smoothstep(10., 34., length(vViewPosition));
        if (close > 0.) {
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
          normal = normalize(abs(det) * normal - sign(det) * close * (dFdx(ssnRelief) * r1 + dFdy(ssnRelief) * r2));
        }
      }
      #endif`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * lampLight(vWorld);
      if (uWet > .01) {
        // Rain fills the low patches first; at a shallow angle they mirror the sky.
        float pool = smoothstep(.62 - uWet * .3, .74, texture2D(uDetail, vWorld.xz / 23.).r * .6 + texture2D(uAsphalt, vWorld.xz / 9.).g * .4), hard = ssnHard;
        float graze = pow(1. - max(normalize(cameraPosition - vWorld).y, 0.), 4.);
        vec3 above = uPuddle; float shine = graze * (.16 + pool * .62);
        if (uMirrorOn > .5) {
          // Standing water shows the buildings, trees and lamps above it, upside down and slightly shaken.
          vec4 spot = uMirrorAt * vec4(vWorld, 1.); vec2 shake = (texture2D(uDetail, vWorld.xz / 2.7).rg - .5) * .014 + (texture2D(uAsphalt, vWorld.xz / 1.3).rg - .5) * .01 * (1. - pool);
          vec3 seen = texture2D(uMirror, spot.xy / spot.w + shake).rgb;
          above = min(seen, vec3(6.)); shine = mix(graze * .3, .1 + .85 * graze, pool);
        }
        totalEmissiveRadiance += above * uWet * hard * shine;
      }`)
  }
  material.customProgramCacheKey = () => `ssn-ground-${key}`
  return material
}

export function terrainMaterial(shared: GroundShared) {
  return ground(shared, /* glsl */ `
    vec2 uv = mapUv(vWorld);
    vec3 cover = texture2D(uCover, uv).rgb;
    vec3 near = texture2D(uDetail, w / 5.3).rgb, mid = texture2D(uDetail, w.yx / 37.).rgb, macro = texture2D(uDetail, w / 311.).rgb;
    float outside = step(uv.x, 0.) + step(1., uv.x) + step(uv.y, 0.) + step(1., uv.y);
    cover = mix(cover, vec3(.19, .25, 0.), min(1., outside));
    float detailFade = 1. - smoothstep(60., 260., dist);
    float g = mix(.5, near.r, detailFade), l = mix(.5, near.b, detailFade), s = mix(.5, near.g, detailFade);
    // Break the 1 m mask edge with ground texture so borders look grown, not drawn.
    float lawnMask = smoothstep(.32, .62, cover.r + (g - .5) * .35 + (mid.r - .5) * .25);
    float soilMask = smoothstep(.3, .7, cover.g + (s - .5) * .5 + (mid.g - .5) * .35);
    float paveMask = smoothstep(.45, .6, cover.b);
    vec3 lawn = mix(vec3(.062, .098, .028), vec3(.165, .205, .070), g * .7 + mid.r * .5 - .05);
    lawn = mix(lawn, vec3(.24, .225, .095), smoothstep(.5, .85, macro.r + mid.g * .35 - .1) * .55);
    // Photographed turf, laterite and leaf litter, each divided by its own average: the campus keeps its colours and gains real grain.
    vec2 turned = mat2(.8, .6, -.6, .8) * w;
    lawn *= mix(vec3(1.), TWICE(uLawn, w / 2.3, turned / 6.7, .4) / vec3(.309, .227, .100), .85);
    // Mowing passes on the pitches.
    lawn *= 1. + .05 * sign(sin(w.x * .7)) * detailFade;
    vec3 floorTone = mix(vec3(.085, .075, .036), vec3(.2, .165, .085), l);
    floorTone = mix(floorTone, vec3(.075, .115, .03), smoothstep(.42, .75, mid.r + g * .25 - .08));
    vec3 soil = mix(vec3(.33, .19, .1), vec3(.6, .43, .27), s * .65 + mid.g * .4);
    soil *= mix(vec3(1.), TWICE(uSoil, w / 1.9, turned / 5.3, .35) / vec3(.130, .048, .027), .8);
    floorTone *= mix(vec3(1.), TWICE(uLitter, w / 2.1, turned / 5.9, .35) / vec3(.060, .037, .0144), .8);
    vec3 scrub = mix(vec3(.075, .098, .035), vec3(.235, .205, .11), macro.g * .75 + mid.r * .55 - .16);
    // Beyond the wall the picture says what the land is; only country it does not cover is filled with a mix of plots and scrub.
    vec2 lu = vec2((w.x - uLandAt.x) / uLandAt.z, 1. - (w.y - uLandAt.y) / uLandAt.w); vec3 land = lu.x < 0. || lu.x > 1. || lu.y < 0. || lu.y > 1. ? vec3(0., 0., .3) : texture2D(uLand, lu).rgb;
    vec2 plot = mat2(.97, .24, -.24, .97) * w / vec2(82., 53.); plot.x += .5 * mod(floor(plot.y), 2.); vec2 id = floor(plot), pf = fract(plot);
    float pick = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453), bund = smoothstep(.0, .025, min(min(pf.x, 1. - pf.x), min(pf.y, 1. - pf.y)));
    vec3 field = pick < .28 ? vec3(.085, .135, .042) : pick < .46 ? vec3(.27, .215, .115) : pick < .6 ? vec3(.135, .16, .062) : pick < .7 ? vec3(.2, .155, .09) : scrub;
    field *= .82 + .36 * mid.r + .12 * sin(plot.y * 60. + mid.g * 4.) * detailFade;
    #ifdef PLAIN
    float dry = 1.;
    #else
    float dry = dot(texture2D(uLitter, turned / 5.9).rgb, vec3(9.)) * .5 + dot(texture2D(uLawn, w / 6.7).rgb, vec3(1.6)) * .5;
    #endif
    field *= mix(1., clamp(dry, .45, 1.7), .55 * detailFade); scrub *= mix(1., clamp(dry, .45, 1.7), .7 * detailFade);
    scrub = mix(scrub, mix(vec3(.09, .12, .035), field, bund), smoothstep(.36, .5, macro.b + pick * .25) * (1. - smoothstep(700., 2600., dist) * .85));
    float wetland = smoothstep(.6, .8, min(land.r, land.g)), salt = smoothstep(.6, .8, min(land.r, land.b)), rest = (1. - wetland) * (1. - salt);
    float sandy = smoothstep(.3, .62, land.r - max(land.g, land.b) + (mid.g - .5) * .3) * rest, woody = smoothstep(.3, .7, land.g - land.r + (mid.r - .5) * .6) * rest, farm = smoothstep(.5, .75, land.b - land.r) * rest, loose = smoothstep(.12, .26, land.b - land.r) * (1. - farm) * rest;
    // Open grass, never one green: dry crowns, burnt patches, and bushes that show as dark dots until they are smaller than a pixel.
    vec3 plain = mix(vec3(.078, .1, .036), vec3(.165, .158, .076), clamp(macro.g * .8 + mid.r * .5 - .16 + (g - .5) * .3, 0., 1.));
    plain = mix(plain, vec3(.165, .108, .062), smoothstep(.52, .74, texture2D(uDetail, w / 523.).b + (mid.g - .5) * .3) * .5);
    float speck = 1. - smoothstep(2., 9., length(fwidth(w)));
    plain = mix(plain, vec3(.045, .062, .022), smoothstep(.6, .72, texture2D(uDetail, w / 71.).g * .7 + mid.b * .3) * .55 * mix(.35, 1., speck));
    plain *= mix(1., clamp(dry, .45, 1.7), .7 * detailFade);
    scrub = mix(plain, scrub, loose * .4);
    scrub = mix(scrub, mix(vec3(.075, .1, .032), field, bund), farm);
    scrub = mix(scrub, mix(vec3(.036, .052, .018), vec3(.085, .1, .036), mid.r * .7 + g * .3), woody);
    scrub = mix(scrub, vec3(.47, .365, .235) * (.72 + .34 * mid.g + .24 * s) * mix(1., .86, smoothstep(.5, .8, macro.b)), sandy);
    scrub = mix(scrub, mix(vec3(.44, .405, .35), vec3(.25, .225, .165), smoothstep(.45, .65, macro.r * .5 + mid.b * .5)), salt);
    scrub = mix(scrub, vec3(.028, .045, .032), wetland);
    // Too far for real trees: hedgerows along the field edges, copses, and the pale roofs of distant villages.
    float away = smoothstep(500., 1300., dist);
    // Everything here is faded by its size on screen, or grazing views turn it into stripes.
    float footprint = length(fwidth(w));
    float dots = texture2D(uDetail, w / 247.).r * .55 + texture2D(uDetail, w.yx / 95.).b * .45, wood = texture2D(uDetail, w / 2300.).r * .6 + texture2D(uDetail, w.yx / 870.).g * .4;
    float edge = 1. - smoothstep(.0, .075, min(min(pf.x, 1. - pf.x) * 1.5, min(pf.y, 1. - pf.y)));
    float trees = mix(smoothstep(.50, .58, dots + (wood - .5) * .9 + edge * .16), smoothstep(.3, .75, .5 + (wood - .5) * 1.4), smoothstep(14., 60., footprint));
    scrub = mix(scrub, vec3(.030, .045, .022), trees * away * .92 * mix(.3, 1., loose) * (1. - sandy) * (1. - wetland) * (1. - salt) * (1. - farm * .7)) * mix(1., .72, smoothstep(1400., 3200., dist));
    // The car park: sun-greyed interlock paving, oil and tyre dust worn into the lanes.
    vec3 worn = texture2D(uAsphalt, w / 31.).rgb; float lanes = texture2D(uAsphalt, vec2(w.x / 9., w.y / 67.)).g;
    vec3 pave = vec3(.225, .205, .18) * (.8 + .4 * texture2D(uPaving, w / 7.).r) * (.62 + worn.g * .5 + lanes * .28);
    pave = mix(pave, vec3(.36, .27, .18), smoothstep(.56, .8, worn.b) * .35);
    base = floorTone;
    float wild = ${wildGlsl};
    base = mix(base, scrub, wild);
    base = mix(base, soil, soilMask * (1. - wild));
    base = mix(base, lawn, lawnMask * (1. - wild)); // Mown lawn never breaks out in the fields.
    base = mix(base, pave, paveMask);
    // Lawn and leaf litter soak rain up. The sky is far brighter than soil, so even a trace of mirror reads as a flood.
    ssnHard = mix(.005, 1., paveMask);`, 'terrain')
}

export function asphaltMaterial(shared: GroundShared) {
  return ground(shared, /* glsl */ `
    vec3 a = texture2D(uAsphalt, w / 3.1).rgb, b = texture2D(uAsphalt, w / 43.).rgb;
    float fade = 1. - smoothstep(40., 160., dist);
    float grit = mix(.5, a.r, fade); ssnRelief = a.r * .012;
    // Worn and dusty: from orbit the campus roads are a warm grey, a little under half as bright as the slabs beside them.
    base = vec3(.168, .148, .124) * (.72 + grit * .56) * (.78 + b.g * .5);
    // Dust washed in from the laterite verges, and darker patched repairs.
    base = mix(base, vec3(.24, .18, .12), smoothstep(.58, .9, b.b) * .32);
    base *= 1. - .16 * smoothstep(.62, .68, texture2D(uAsphalt, w.yx / 71.).g);`, 'asphalt', { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })
}

/** Bare laterite beside a highway, dusted over the edge of the tar. */
export function shoulderMaterial(shared: GroundShared) {
  return ground(shared, /* glsl */ `
    vec3 a = texture2D(uAsphalt, w / 2.3).rgb, b = texture2D(uAsphalt, w / 37.).rgb;
    base = vec3(.33, .235, .15) * (.7 + a.r * .45) * (.75 + b.g * .5);
    base = mix(base, vec3(.17, .17, .07), smoothstep(.55, .75, b.r) * .55);`, 'shoulder', { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 })
}

export function pavingMaterial(shared: GroundShared, tone: [number, number, number], tile: number, key: string, offset = -3) {
  return ground(shared, /* glsl */ `
    vec3 p = texture2D(uPaving, w / ${tile.toFixed(2)}).rgb; float fade = 1. - smoothstep(60., 220., dist);
    base = vec3(${tone.map((v) => v.toFixed(3)).join(',')}) * mix(1., .55 + p.r * .95, .35 + fade * .65) * (.88 + p.b * .24);
    ssnRelief = p.g * .003 + p.r * .004;
    base = mix(base, base * vec3(.62, .66, .5), (1. - p.g) * fade * .8);`, `paving-${key}`, { polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset * 4 })
}

/** Painted concrete of the ball courts: one cast floor with saw cuts far apart, paint rubbed thin where people run, dust blown in from the edges. */
export function courtMaterial(shared: GroundShared, tone: [number, number, number], key: string, offset = -3) {
  return ground(shared, /* glsl */ `
    vec3 a = texture2D(uAsphalt, w / 2.3).rgb, m = texture2D(uDetail, w / 13.).rgb, n = texture2D(uDetail, w.yx / 3.1).rgb; float fade = 1. - smoothstep(30., 140., dist);
    base = vec3(${tone.map((v) => v.toFixed(3)).join(',')}) * mix(1., .8 + a.r * .4, fade);
    float worn = smoothstep(.5, .78, m.r * .65 + n.g * .4); base = mix(base, vec3(.3, .27, .225) * (.8 + a.g * .4), worn * .42);
    base = mix(base, vec3(.42, .32, .2), smoothstep(.55, .8, m.b * .7 + n.b * .3) * .22);
    vec2 cut = abs(fract(w / 4.9 + .31) - .5) * 4.9; base *= 1. - .4 * fade * (1. - smoothstep(.006, .022, min(cut.x, cut.y)));
    ssnRelief = a.r * .002;`, `paint-${key}`, { polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset * 4 })
}

/** Pale interlock of the big lot and the gate parking. Satellite pictures from 2022 to 2026 show it even, so nothing here may gather into patches. */
export function yardMaterial(shared: GroundShared) {
  return ground(shared, /* glsl */ `
    vec3 p = texture2D(uPaving, w / 1.4).rgb, a = texture2D(uAsphalt, w / 29.).rgb; float fade = 1. - smoothstep(40., 160., dist);
    base = vec3(.325, .295, .25) * mix(1., .72 + p.r * .56, fade) * (.97 + a.g * .06);
    ssnRelief = p.g * .003;`, 'yard', { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 })
}

/** Lake margin: cracked mud behind, reeds in the wet. */
export function marshMaterial(shared: GroundShared, kind: 'mud' | 'reeds', offset: number) {
  return ground(shared, /* glsl */ `
    vec3 n = texture2D(uDetail, w / 9.).rgb, m = texture2D(uDetail, w.yx / 47.).rgb;
    base = ${kind === 'mud' ? 'mix(vec3(.15, .135, .075), vec3(.29, .235, .15), m.g * .8 + n.g * .4 - .15); base = mix(base, vec3(.105, .135, .045), smoothstep(.4, .62, m.r * .7 + n.r * .35))'
      : 'mix(vec3(.05, .072, .024), vec3(.155, .175, .062), n.r * .8 + m.r * .4 - .12); base = mix(base, vec3(.2, .17, .095), smoothstep(.56, .74, m.g) * .7)'};`, `marsh-${kind}`, { polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset * 6 })
}

/** One material for every generated structure. Surface ids select pattern and roughness. */
export function architectureMaterial(shared: GroundShared) {
  const material = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0 })
  if (shared.plain) material.defines = { STANDARD: '', PLAIN: 1 }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lampUniforms, riseUniforms, { uDetail: shared.detail, uAsphalt: shared.asphalt, uPaving: shared.paving, uWalls: shared.walls, uRange: shared.range })
    shader.vertexShader = `attribute vec4 tone; varying vec4 vTone; varying vec3 vWorld; varying vec3 vFace; varying vec2 vPattern;${riseGlsl}\n` + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y = .17 + (transformed.y - .17) * risen(uRiseWalls, position.xz);')
      .replace('#include <project_vertex>', '#include <project_vertex>\n vTone = vec4(tone.rgb * tone.rgb, floor(tone.a * 255. + .5)); vWorld = (modelMatrix * vec4(transformed, 1.)).xyz; vFace = normal; vPattern = uv;')
    shader.fragmentShader = /* glsl */ `varying vec4 vTone; varying vec3 vWorld; varying vec3 vFace; varying vec2 vPattern;
      uniform sampler2D uDetail, uAsphalt, uPaving, uWalls; uniform vec2 uRange; float ssnRough; float ssnMetal; float ssnGlow; float ssnHeight; float ssnOpen;
      ${lampGlsl}
` + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          float id = floor(vTone.a + .5); bool washed = id > 11.5 && id < 12.5, clad = id > 12.5; if (washed || clad) id = 0.; vec3 base = vTone.rgb; float dist = distance(cameraPosition, vWorld), fade = 1. - smoothstep(35., 140., dist);
          bool wall = abs(vFace.y) < .5;
          vec2 w = wall ? vec2(vWorld.x * abs(vFace.z) + vWorld.z * abs(vFace.x), vWorld.y) : vWorld.xz;
          ssnRough = .88; ssnMetal = 0.; ssnGlow = 0.; ssnHeight = 0.;
          // Trees and neighbours hide the sky low down, so a wall darkens towards its foot; a floor or a roof is open.
          ssnOpen = mix(1., mix(.58, 1., smoothstep(0., 11., vWorld.y)), 1. - abs(vFace.y));
          vec3 blot = texture2D(uAsphalt, w / 19.).rgb;
          float grain = mix(.5, texture2D(uAsphalt, w / 1.7).r, fade);
          if (id < 1.5) {
            // Monsoon-washed emulsion paint: fine grain, vertical streaks below ledges, splash at the foot.
            float skin = id < .5 ? texture2D(uWalls, w / 2.4).r : texture2D(uWalls, w / 2.1).g, soft = id < .5 ? texture2D(uWalls, w.yx / 9.7).r : .5;
            base *= mix(1., id < .5 ? .88 + skin * .24 : .7 + skin * .6, .3 + fade * .5) * (.95 + soft * .1); ssnHeight = skin * .006; ssnRough = .82 + skin * .14;
            base *= .97 + grain * .05 + (blot.g - .5) * .05;
            if (wall) {
              float streak = texture2D(uAsphalt, vec2(w.x / 2.3, w.y / 46.)).r * .6 + texture2D(uAsphalt, vec2(w.x / 7.1, w.y / 60.)).g * .4;
              base *= mix(vec3(1.), vec3(.72, .7, .64), smoothstep(.6, .86, streak) * .24);
              base = mix(base, vec3(.36, .26, .17), (1. - smoothstep(.15, 1., vWorld.y + blot.b * .7)) * .22);
              // Laterite thrown up by the rain: a rust line just above the ground, higher in some places than in others.
              base = mix(base, vec3(.40, .21, .10), (1. - smoothstep(.22, .42 + blot.r * .5, vWorld.y)) * (clad ? .62 : .3));
              if (washed) {
                // Dirt runs down from the ledge above this paint: thickest at the edge, in threads, gone within a metre and a half.
                float below = vPattern.y, thread = texture2D(uAsphalt, vec2(vPattern.x / 1.9 + w.y * .006, .37)).r * .55 + texture2D(uAsphalt, vec2(vPattern.x / .55, .71)).g * .45;
                float run = smoothstep(.47, .68, thread) * exp(-below / (.25 + 1.1 * thread)), damp_ = exp(-below / .1) * .5;
                base = mix(base, vec3(.17, .165, .14), clamp(run * .62 + damp_ * .45, 0., .7));
              }
              if (clad) {
                // Long level courses 1.45 m tall with a fine shadow joint; upright joints only show close by. Each sheet holds the light a little differently.
                vec2 sheet = vec2(vPattern.x / 4.6, vPattern.y / 1.45), e = (.5 - abs(fract(sheet) - .5)) * vec2(4.6, 1.45); vec2 px = max(fwidth(vPattern), vec2(1e-4));
                float level = 1. - smoothstep(.008, .008 + max(.012, px.y * 1.1), e.y), upright = 1. - smoothstep(.004, .004 + max(.008, px.x), e.x);
                float one = fract(sin(dot(floor(sheet), vec2(12.9898, 78.233))) * 43758.5453);
                base *= (.965 + one * .05) * (1. - level * .34 * clamp(.03 / px.y, .3, 1.)) * (1. - upright * .2 * clamp(.012 / px.x, 0., 1.)); ssnHeight -= level * .006; ssnRough = .62;
                // Rain runs off the top edge and dries in faint grey tongues.
                float tongue = texture2D(uAsphalt, vec2(vPattern.x / 3.1, .53)).b * .6 + texture2D(uAsphalt, vec2(vPattern.x / .8, .19)).r * .4;
                base *= mix(vec3(1.), vec3(.74, .73, .69), smoothstep(.5, .72, tongue) * smoothstep(7.9 - tongue * 5., 7.9, vPattern.y) * .5);
              }
              #ifndef PLAIN
              if (id < .5 && !clad) {
                // Brick courses telegraph through thin plaster, more in some stretches than others; low down a few have shed their skin.
                float seen = 1. - smoothstep(9., 30., dist); vec2 b = vec2(w.x / .235 + .5 * mod(floor(w.y / .085), 2.), w.y / .085), e = (.5 - abs(fract(b) - .5)) * vec2(.235, .085);
                float bed = smoothstep(.003, .012, min(e.x, e.y)), one = fract(sin(dot(floor(b), vec2(12.9898, 78.233))) * 43758.5453), thin = smoothstep(.35, .7, texture2D(uDetail, w / 6.3).g);
                base *= 1. - seen * (1. - bed) * (.03 + .06 * thin); ssnHeight += seen * bed * (.0008 + .0014 * thin);
                float bare = smoothstep(.71, .73, texture2D(uAsphalt, w / 3.7).b * .7 + texture2D(uDetail, w / 1.1).r * .3) * (1. - smoothstep(.7, 1.5, vWorld.y)) * (1. - smoothstep(30., 60., dist));
                base = mix(base, mix(vec3(.42, .39, .35), mix(vec3(.3, .115, .07), vec3(.46, .2, .12), one), bed), bare); ssnHeight -= bare * .004;
              }
              #endif
            }
            if (id > .5) base *= .9 + grain * .2;
          } else if (id < 2.5) { // clay pantiles
            float tile = texture2D(uWalls, vPattern / 2.).b;
            base *= mix(1., .55 + tile * .9, .35 + fade * .45) * (.8 + blot.g * .4); ssnHeight = tile * .02; ssnRough = .84;
            // Courses lap every 33 cm and rolls stand every 24 cm. Each is faded by its own size on screen, so a far roof still shows its rows and never shimmers.
            vec2 px = max(fwidth(vPattern), vec2(1e-4)), cell = vPattern / vec2(.24, .33), f = fract(cell);
            float rows = 1. - smoothstep(.14, .5, px.y), rolls = 1. - smoothstep(.07, .2, px.x);
            float lap = smoothstep(.0, .2, f.y) * (1. - .22 * f.y), roll = .5 + .5 * cos((f.x - .5) * 6.2832);
            base *= mix(1., .38 + .78 * lap, rows * .8) * mix(1., .72 + .4 * roll, rolls * .75); ssnHeight += (1. - f.y) * .018 + roll * .022;
            // Every tile was fired a little differently, and some were replaced last year; from afar the mix averages out.
            vec2 one = floor(vPattern / vec2(.24, .33)); float fired = fract(sin(dot(one, vec2(12.9898, 78.233))) * 43758.5453), kiln = fract(sin(dot(one, vec2(39.346, 11.135))) * 24634.6345);
            base *= mix(vec3(1.), mix(vec3(.62, .58, .56), vec3(1.26, 1.14, 1.02), fired) * mix(vec3(1.), vec3(1.2, 1.05, .9), step(.93, kiln)), 1. - smoothstep(.1, .45, px.y));
            // Rain darkens the tiles in tongues down the slope, moss holds on near the eave, dust greys the rest.
            float tongue = texture2D(uAsphalt, vec2(vPattern.x / 3.7, vPattern.y / 19. + blot.b * .1)).r;
            base = mix(base, vec3(.055, .05, .042), smoothstep(.45, .8, tongue * .6 + blot.r * .45) * .5);
            base = mix(base, vec3(.075, .085, .04), smoothstep(1.7, .1, vPattern.y + blot.g * 1.6) * .45);
            base = mix(base, vec3(.30, .235, .18), smoothstep(.45, .8, blot.b) * .28);
          } else if (id < 3.5) { // photovoltaic modules, 1 x 2 m with cells
            vec2 m = vec2(vPattern.x / 1.04, vPattern.y / 1.98), f = fract(m), c = fract(f * vec2(6., 10.)); float seam = 1. - smoothstep(70., 240., dist);
            float frame = step(.035, f.x) * step(f.x, .965) * step(.02, f.y) * step(f.y, .98), lines = step(.06, c.x) * step(.06, c.y);
            base = mix(vec3(.5), mix(vec3(.085, .11, .165), vec3(.03, .048, .098), mix(.8, lines, fade)), mix(.93, frame, seam)); ssnRough = .16; ssnMetal = .1;
          } else if (id < 4.5) { // profiled metal
            base *= .86 + .2 * smoothstep(.2, .5, abs(fract(vPattern.x * 2.6) - .5)); ssnRough = .5; ssnMetal = .25;
          } else if (id < 5.5) { vec3 p = texture2D(uPaving, vPattern / 4.8).rgb; base *= (.6 + p.r * .8) * mix(.72, 1., p.g); ssnRough = .85; }
          else if (id < 6.5) { vec3 p = texture2D(uPaving, w / vec2(1.9, 1.5)).rgb; base *= (.62 + p.r * .76) * mix(.6, 1., p.g); }
          else if (id < 7.5) { ssnGlow = 1.; }
          else if (id < 8.5) {
            // Terraces here are finished in square pressed tiles over lime concrete, cast in bays with tarred joints. Rain stands along the low lines and dries dark.
            float px = max(length(fwidth(w)), 1e-4), close = 1. - smoothstep(.05, .14, px);
            vec2 t = w / .3, tf = (.5 - abs(fract(t) - .5)) * .3, bay = w / vec2(3.6, 3.), bf = (.5 - abs(fract(bay) - .5)) * vec2(3.6, 3.);
            float grout = smoothstep(.004, .004 + max(.006, px), min(tf.x, tf.y)), joint = smoothstep(.025, .025 + max(.02, px * 1.2), min(bf.x, bf.y));
            float fired = fract(sin(dot(floor(t), vec2(12.9898, 78.233))) * 43758.5453), cast_ = fract(sin(dot(floor(bay), vec2(39.346, 11.135))) * 24634.6345);
            float stain = texture2D(uAsphalt, w / 27.).g * .55 + texture2D(uAsphalt, w.yx / 9.3).b * .45, run = texture2D(uAsphalt, vec2(w.x / 5., w.y / 31.)).g;
            base *= (.74 + blot.g * .34 + grain * .08) * (.9 + cast_ * .2);
            base *= mix(vec3(1.), mix(vec3(.9, .84, .78), vec3(1.1, 1.06, 1.), fired) * mix(.68, 1., grout), close);
            base = mix(base, base * vec3(.42, .39, .36), smoothstep(.5, .74, stain) * .62);
            base = mix(base, vec3(.33, .26, .185), smoothstep(.55, .8, run) * .22);
            base *= mix(.45, 1., mix(1., joint, clamp(.09 / px, .15, 1.))); ssnRough = .93; ssnHeight = (grout + joint) * .003 * close;
          }
          else if (id < 9.5) { base *= .75 + .5 * texture2D(uAsphalt, vec2(w.x * 2., w.y / 6.)).r; }
          else if (id < 10.5) { base *= .84 + grain * .16 + (blot.g - .5) * .22; }
          else { // sawn granite cladding: 1.1 x 0.8 m slabs, each its own shade, thin dark joints
            vec2 m = w / vec2(1.1, .8), f = fract(m), e = min(f, 1. - f) * vec2(1.1, .8); float seam = smoothstep(.006, .016, min(e.x, e.y)), one = fract(sin(dot(floor(m), vec2(12.9898, 78.233))) * 43758.5453);
            base *= (.84 + one * .22 + (grain - .5) * .22 + (blot.g - .5) * .16) * mix(1., .55 + .45 * seam, 1. - smoothstep(30., 110., dist)); ssnRough = .6; ssnHeight = seam * .004;
          }
          diffuseColor.rgb *= base;
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          float close = 1. - smoothstep(12., 45., length(vViewPosition));
          if (close > 0.) {
            vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
            normal = normalize(abs(det) * normal - sign(det) * close * (dFdx(ssnHeight) * r1 + dFdy(ssnHeight) * r2));
          }
        }`)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n irradiance *= ssnOpen; iblIrradiance *= ssnOpen;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = ssnRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = ssnMetal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vTone.rgb * ssnGlow * uRange.y * 3. + diffuseColor.rgb * lampLight(vWorld) * (.72 + .28 * vFace.y);')
  }
  material.customProgramCacheKey = () => 'ssn-architecture'
  return material
}

/** Houses of the towns around: plain boxes, given windows, floor bands, a parapet and stains by the shader. */
export function townMaterial(shared: GroundShared) {
  const material = new MeshStandardMaterial({ roughness: 0.92 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uAsphalt: shared.asphalt, uRange: shared.range })
    shader.vertexShader = 'flat varying vec3 vSide, vSize; flat varying float vSeed; varying vec3 vSpot;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vSpot = position * vSize; vSide = normal; vSeed = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);`)
    shader.fragmentShader = 'flat varying vec3 vSide, vSize; flat varying float vSeed; varying vec3 vSpot; uniform sampler2D uAsphalt; uniform vec2 uRange; float ssnLit;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        ssnLit = 0.;
        vec3 blot = texture2D(uAsphalt, (vSpot.xz + vSpot.yy + vSeed * 60.) / 13.).rgb;
        if (vSide.y > .5) {
          vec2 edge = vSize.xz * .5 - abs(vSpot.xz);
          diffuseColor.rgb = mix(vec3(.30, .27, .23), diffuseColor.rgb, .25) * (.55 + blot.g * .8) * mix(1.25, .9, step(.35, min(edge.x, edge.y)));
        } else {
          float along = abs(vSide.x) > .5 ? vSpot.z : vSpot.x, wide = abs(vSide.x) > .5 ? vSize.z : vSize.x, bays = max(1., floor(wide / 2.9));
          vec2 cell = vec2((along / wide + .5) * bays, vSpot.y / 3.2), f = fract(cell), id = floor(cell);
          float chance = fract(sin(dot(id + vSeed * 37., vec2(41.3, 17.7))) * 9137.1), door = step(id.y, .5) * step(.8, chance);
          float open = step(.3, f.x) * step(f.x, .7) * step(mix(.3, .02, door), f.y) * step(f.y, .72) * step(.18, chance) * step(vSpot.y, vSize.y - .75);
          float shade = step(.24, f.x) * step(f.x, .76) * step(.72, f.y) * step(f.y, .77);
          float fine = 1. - smoothstep(.25, .6, max(fwidth(cell.x), fwidth(cell.y)));
          diffuseColor.rgb *= (.78 + blot.r * .4) * mix(1., .72, smoothstep(.9, 0., vSpot.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.035, .045, .05), mix(.16, open, fine) * .92);
          diffuseColor.rgb *= 1. - shade * fine * .25;
          ssnLit = open * step(.62, chance) * uRange.y;
        }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1., .72, .38) * ssnLit * .9;')
  }
  material.customProgramCacheKey = () => 'ssn-town'
  return material
}

/** Tinted glazing. `tone.a` carries a per-pane random used for blinds and evening lights. */
export function glassMaterial(shared: GroundShared, rooms: boolean) {
  const material = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.07, metalness: 0.0, envMapIntensity: 2.1 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, riseUniforms, { uRange: shared.range, uDetail: shared.detail })
    shader.vertexShader = `attribute vec4 tone; varying vec4 vTone; varying vec2 vPattern; varying vec3 vWorld, vFace;${riseGlsl}\n` + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y = .17 + (transformed.y - .17) * risen(uRiseWalls, position.xz);')
      .replace('#include <project_vertex>', '#include <project_vertex>\n vFace = normal; vTone = vec4(tone.rgb * tone.rgb, tone.a); vPattern = uv; vWorld = (modelMatrix * vec4(transformed, 1.)).xyz;')
    shader.fragmentShader = 'varying vec4 vTone; varying vec2 vPattern; varying vec3 vWorld, vFace; uniform vec2 uRange; uniform sampler2D uDetail; float ssnPane; vec3 ssnRoom;\n  // No pane is quite flat or quite square in its frame, so neighbours never show the same piece of sky.\n  vec3 ssnSag(vec3 n) { float r = vTone.a; vec3 side = vec3(n.z, 0., -n.x); vec2 bow = (vPattern - .5) * .02 + (texture2D(uDetail, vWorld.xy / 2.3 + vWorld.zz / 2.3).rg - .5) * .012; return normalize(n + side * ((fract(r * 17.3) - .5) * .035 + bow.x) + vec3(0., (fract(r * 29.1) - .5) * .03 + bow.y, 0.)); }\n' + shader.fragmentShader
      .replace('#include <aomap_fragment>', /* glsl */ `#include <aomap_fragment>
        if (abs(vFace.y) < .5) {
          // The sky map holds no trees, so the tree line across the lawn is added where the sight line leaves the glass low.
          vec3 look = normalize(vWorld - cameraPosition), away = reflect(look, ssnSag(normalize(vFace))); float flat_ = max(length(away.xz), .05);
          vec3 there = vWorld + away * 26. / flat_; float along = dot(there, vec3(vFace.z, 0., -vFace.x));
          float crowns = 4.5 + 13. * texture2D(uDetail, vec2(along / 71., .37)).r + 2.4 * (texture2D(uDetail, vec2(along / 9., there.y / 9.)).g - .5);
          float tree = smoothstep(.5, -.5, there.y - crowns) * smoothstep(-1., 1.5, there.y), facing = pow(1. - abs(dot(look, normalize(vFace))), 5.);
          vec3 leaf = mix(vec3(.05, .085, .03), vec3(.2, .27, .09), texture2D(uDetail, vec2(along, there.y) / 5.).r) * (1. - uRange.y * .93);
          reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, leaf * (.16 + .84 * facing) * 1.6, tree * .85);
        }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float r = vTone.a; ssnPane = r;
        vec3 inner = vTone.rgb * mix(.35, 1., vPattern.y); ssnRoom = vec3(0.); float near = 0.;
        ${rooms ? /* glsl */ `near = 1. - smoothstep(45., 110., distance(cameraPosition, vWorld));
        if (near > 0. && abs(vFace.y) < .5) {
          // A room is worked out behind each pane: the sight line is followed to the first wall, floor or ceiling it meets.
          vec3 look = normalize(vWorld - cameraPosition), along = vec3(vFace.z, 0., -vFace.x), into = -vFace;
          float wide = clamp(fwidth(dot(vWorld, along)) / max(fwidth(vPattern.x), 1e-5), .6, 7.), tall = clamp(fwidth(vWorld.y) / max(fwidth(vPattern.y), 1e-5), .8, 4.);
          vec3 at = vec3((vPattern.x - .5) * wide, vPattern.y * tall, 0.), go = vec3(dot(look, along), look.y, max(dot(look, into), .02));
          float half_ = wide * .5 + .9 + r * .8, deep = 3.6 + r * 2.6, top = tall + .35, foot = -.9;
          vec3 t = vec3((go.x > 0. ? half_ - at.x : -half_ - at.x) / (abs(go.x) < 1e-3 ? 1e-3 : go.x), (go.y > 0. ? top - at.y : foot - at.y) / (abs(go.y) < 1e-3 ? 1e-3 : go.y), deep / go.z); t = abs(t);
          float reach = min(t.x, min(t.y, t.z)); vec3 hit = at + go * reach;
          vec3 paint = mix(vec3(.62, .58, .50), vec3(.46, .55, .58), step(.55, fract(r * 5.7)));
          vec3 seen = reach == t.y ? (go.y > 0. ? vec3(.66) + step(abs(hit.x), .1) * step(abs(fract(hit.z * .45) - .5), .28) * 1.6 : vec3(.26, .22, .18)) : reach == t.z ? paint * (hit.y < 1.1 && fract(hit.x * .55 + r) < .62 ? .38 : 1.) : paint * .8;
          ssnRoom = seen * exp(-hit.z * .34) * .34 * near;
        }` : ''}
        // Too far to work a room out, the pane keeps the mean light of one: some rooms bright, some dim, more of the ceiling seen from below.
        vec3 afar = mix(vec3(.050, .056, .060), vec3(.105, .102, .092), fract(r * 11.9)) * mix(.75, 1.25, vPattern.y);
        ssnRoom += afar * (1. - near);
        // Some rooms have cream blinds part-way down.
        // Blue curtain walls front one tall hall: no rooms or blinds of their own, only the sky in one sheet.
        float hall = step(.09, vTone.b);
        ssnRoom *= 1. - hall * .9; inner = mix(inner, vTone.rgb * (.5 + .12 * r), hall);
        float blind = (1. - hall) * step(.62, r) * step(1. - (fract(r * 7.3) * .75 + .1), vPattern.y);
        // Others have a curtain drawn to one side, hanging in folds.
        float drawn = fract(r * 23.7), from = drawn < .5 ? vPattern.x : 1. - vPattern.x, curtain = (1. - hall) * (1. - blind) * step(.55, fract(r * 41.3)) * step(from, .16 + .3 * fract(r * 3.9));
        float fold = 1. - .3 * (.5 + .5 * sin(vPattern.x * 74.)) * (1. - smoothstep(.02, .06, fwidth(vPattern.x)));
        ssnRoom *= 1. - max(blind, curtain);
        vec3 cloth = mix(vec3(.36, .33, .27), mix(vec3(.20, .25, .27), vec3(.30, .19, .13), step(.5, fract(r * 5.3))), curtain) * fold;
        // Dust gathers along the bottom edge and in the corners.
        vec2 rim = min(vPattern, 1. - vPattern); float dust = (smoothstep(.12, 0., rim.x) * .35 + smoothstep(.2, 0., vPattern.y) * .65) * (.4 + .6 * texture2D(uDetail, vWorld.xz / 1.7 + vWorld.yy / 1.7).r);
        diffuseColor.rgb *= mix(mix(inner, cloth, max(blind, curtain) * .8), vec3(.27, .25, .21), dust * .3);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n if (abs(vFace.y) < .5) normal = normalize((viewMatrix * vec4(ssnSag(normalize(vFace)), 0.)).xyz);')
      // A pane has two faces, and each sends back about 4 % of the light.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor = vec3(.08); material.specularColorBlended = vec3(.08);')
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        totalEmissiveRadiance += ssnRoom * vec3(.95, 1., 1.04) * (1. - uRange.y * .75);
        // The first rooms light up while the sun is still going down.
        float lamp = step(mix(.74, .42, smoothstep(.25, .9, uRange.y)), fract(ssnPane * 13.7)) * smoothstep(.02, .3, uRange.y) * mix(.62, 1., smoothstep(.25, .9, uRange.y));
        // One tall hall behind a curtain wall has one light, not a different one in every pane.
        lamp = mix(lamp, .3 * uRange.y, hall);
        totalEmissiveRadiance += mix(vec3(1., .74, .42), vec3(.78, .9, 1.), step(.6, fract(ssnPane * 31.))) * lamp * (.35 + .5 * fract(ssnPane * 5.1)) * (.6 + .4 * vPattern.y);`)
  }
  material.customProgramCacheKey = () => `ssn-glass-${rooms}`
  return material
}

const WIND = 0.72
export function waterMaterial(normals: Texture, time: { value: number }, tint = '#46606a', ripple = 1, mirror?: MirrorUniforms) {
  const open = !!mirror, material = new MeshStandardMaterial({ color: new Color(tint), roughness: 0.1, metalness: 0.02, normalMap: normals, envMapIntensity: 1.5 })
  const f = (n: number) => n.toFixed(5), wind = `vec2(${f(Math.cos(WIND))}, ${f(Math.sin(WIND))})`
  // Each train fades out where a wave grows smaller than a pixel; what is lost there comes back as roughness.
  const trains = waveTrains.map(({ length, turn, slope }) => { const k = 2 * Math.PI / length, d = `vec2(${f(Math.cos(WIND + turn))}, ${f(Math.sin(WIND + turn))})`; return `{ float keep = 1. - smoothstep(.16, .5, pixel / ${f(length)}); slope += ${d} * cos(${f(k)} * dot(${d}, q) - ${f(k * waveSpeed(length))} * uTime + bend * ${f(2.2 + length)}) * ${f(slope)} * keep * gust; lost += ${f(slope)} * (1. - keep) * gust; }` }).join('\n        ')
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    if (mirror) Object.assign(shader.uniforms, mirror)
    shader.vertexShader = 'varying vec3 vWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWorld = (modelMatrix * vec4(transformed, 1.)).xyz;')
    shader.fragmentShader = `varying vec3 vWorld; uniform float uTime; vec3 ssnWave = vec3(0., 1., 0.);\n${open ? 'uniform sampler2D uMirror; uniform mat4 uMirrorAt; uniform float uMirrorOn;\n' : ''}` + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec2 q = vWorld.xz, wind = ${wind}, across = vec2(-wind.y, wind.x); float dist = distance(cameraPosition, vWorld);
        vec2 a = texture2D(normalMap, q / 2.7 - wind * uTime * ${open ? '.16' : '.03'}).xy + texture2D(normalMap, q.yx / 7.9 - (wind + across * .5).yx * uTime * ${open ? '.07' : '.014'}).xy - 1.;
        vec2 slope = a * mix(.13, .03, smoothstep(30., 420., dist)), wide = texture2D(normalMap, q / 90. - wind * uTime * .008).xy * 2. - 1.; slope += wide * .02;
        ${open ? `
        // Gusts wander over the lake: dark ruffled patches, and slicks between them where it lies almost still.
        float pixel = max(length(dFdx(q)), length(dFdy(q))), lost = 0.;
        float gust = .22 + 1.05 * smoothstep(.4, .62, texture2D(normalMap, q / 210. - wind * uTime * .006).x * .6 + texture2D(normalMap, q.yx / 83. - wind.yx * uTime * .017).y * .4);
        float bend = dot(texture2D(normalMap, q / 31. - wind * uTime * .012).xy + texture2D(normalMap, q.yx / 13.).yx * .5, vec2(1.3, 1.7));
        slope *= .45 + .55 * gust;
        ${trains}
        roughnessFactor = clamp(roughnessFactor + lost * 1.1, .05, .42);` : ''}
        ssnWave = normalize(vec3(slope.x, 0., slope.y) * ${ripple.toFixed(2)} + vec3(0., 1., 0.));
        normal = normalize((viewMatrix * vec4(ssnWave, 0.)).xyz);`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        diffuseColor.rgb *= .5 + .62 * texture2D(normalMap, vWorld.xz / 260.).x + .4 * texture2D(normalMap, vWorld.zx / vec2(90., 420.)).y;`)
    if (open) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
        if (uMirrorOn > .5) {
          vec4 spot = uMirrorAt * vec4(vWorld, 1.); vec3 toEye = normalize(cameraPosition - vWorld);
          float ssnFresnel = .02 + .98 * pow(1. - clamp(dot(toEye, ssnWave), 0., 1.), 5.);
          // Waves smear a reflection up and down far more than sideways.
          vec2 at = spot.xy / spot.w + ssnWave.xz * vec2(.16, .34); vec3 seen = (textureLod(uMirror, at, 0.).rgb * 2. + textureLod(uMirror, at + vec2(0., .012), 0.).rgb + textureLod(uMirror, at - vec2(0., .012), 0.).rgb) * .25;
          outgoingLight = mix(outgoingLight, seen, clamp(ssnFresnel * 1.15, 0., .82) * smoothstep(0., .03, min(min(at.x, 1. - at.x), min(at.y, 1. - at.y)) + .02));
        }
        #include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => `ssn-water-${ripple}-${open}`
  return material
}
