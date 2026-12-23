import { Color, MeshLambertMaterial, MeshStandardMaterial, Vector2, Vector3, Vector4, type Texture } from 'three'
import { lampGlsl, lampUniforms } from './night'
import { riseGlsl, riseUniforms } from './rise'

export interface GroundShared {
  cover: { value: Texture }
  light: { value: Texture }
  detail: { value: Texture }
  asphalt: { value: Texture }
  paving: { value: Texture }
  extent: { value: Vector4 }
  /** x: distance where real-time shadows hand over to baked ones, y: night amount. */
  range: { value: Vector2 }
  sun: { value: Vector3 }
  bakedSun: { value: number }
  /** How wet the ground is, 0 to 1, and the sky colour that puddles reflect. */
  wet: { value: number }
  puddle: { value: Color }
}

const groundCommon = /* glsl */ `
  varying vec3 vWorld;
  uniform sampler2D uCover, uLight, uDetail, uAsphalt, uPaving;
  uniform vec4 uExtent; uniform vec2 uRange; uniform float uBakedSun, uWet; uniform vec3 uPuddle;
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
  const soft = key === 'terrain'
  const material = new MeshLambertMaterial({ color: '#ffffff', ...parameters })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lampUniforms, { uCover: shared.cover, uLight: shared.light, uDetail: shared.detail, uAsphalt: shared.asphalt, uPaving: shared.paving, uExtent: shared.extent, uRange: shared.range, uBakedSun: shared.bakedSun, uWet: shared.wet, uPuddle: shared.puddle })
    shader.vertexShader = 'varying vec3 vWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWorld = (modelMatrix * vec4(transformed, 1.)).xyz;')
    shader.fragmentShader = groundCommon + lampGlsl + '\n' + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      { vec2 w = vWorld.xz; float dist = distance(cameraPosition, vWorld); vec3 base; ${body}
        diffuseColor.rgb *= base * bakedLight(vWorld) * (1. - uWet * .42); }`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * lampLight(vWorld);
      if (uWet > .01) {
        // Rain fills the low patches first; at a shallow angle they mirror the sky.
        float pool = smoothstep(.62 - uWet * .3, .74, texture2D(uDetail, vWorld.xz / 23.).r * .6 + texture2D(uAsphalt, vWorld.xz / 9.).g * .4), hard = ${soft ? '.12' : '1.'};
        float graze = pow(1. - max(normalize(cameraPosition - vWorld).y, 0.), 4.);
        totalEmissiveRadiance += uPuddle * uWet * hard * graze * (.16 + pool * .62);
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
    // Mowing passes on the pitches.
    lawn *= 1. + .05 * sign(sin(w.x * .7)) * detailFade;
    vec3 floorTone = mix(vec3(.085, .075, .036), vec3(.2, .165, .085), l);
    floorTone = mix(floorTone, vec3(.075, .115, .03), smoothstep(.42, .75, mid.r + g * .25 - .08));
    vec3 soil = mix(vec3(.33, .19, .1), vec3(.6, .43, .27), s * .65 + mid.g * .4);
    vec3 scrub = mix(vec3(.075, .098, .035), vec3(.235, .205, .11), macro.g * .75 + mid.r * .55 - .16);
    // Beyond the wall the plain is parcelled into paddies, fallow plots and thorn scrub.
    vec2 plot = mat2(.94, .34, -.34, .94) * w / vec2(118., 74.); plot.x += .5 * mod(floor(plot.y), 2.); vec2 id = floor(plot), pf = fract(plot);
    float pick = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453), bund = smoothstep(.0, .025, min(min(pf.x, 1. - pf.x), min(pf.y, 1. - pf.y)));
    vec3 field = pick < .28 ? vec3(.085, .135, .042) : pick < .46 ? vec3(.27, .215, .115) : pick < .6 ? vec3(.135, .16, .062) : pick < .7 ? vec3(.2, .155, .09) : scrub;
    field *= .82 + .36 * mid.r + .12 * sin(plot.y * 60. + mid.g * 4.) * detailFade;
    scrub = mix(scrub, mix(vec3(.09, .12, .035), field, bund), smoothstep(.36, .5, macro.b + pick * .25) * (1. - smoothstep(700., 2600., dist) * .85));
    // Too far for real trees: hedgerows along the field edges, copses, and the pale roofs of distant villages.
    float away = smoothstep(500., 1300., dist);
    // Everything here is faded by its size on screen, or grazing views turn it into stripes.
    float footprint = length(fwidth(w));
    float dots = texture2D(uDetail, w / 247.).r * .55 + texture2D(uDetail, w.yx / 95.).b * .45, wood = texture2D(uDetail, w / 2300.).r * .6 + texture2D(uDetail, w.yx / 870.).g * .4;
    float edge = 1. - smoothstep(.0, .075, min(min(pf.x, 1. - pf.x) * 1.5, min(pf.y, 1. - pf.y)));
    float trees = mix(smoothstep(.50, .58, dots + (wood - .5) * .9 + edge * .16), smoothstep(.3, .75, .5 + (wood - .5) * 1.4), smoothstep(14., 60., footprint));
    scrub = mix(scrub, vec3(.030, .045, .022), trees * away * .92) * mix(1., .72, smoothstep(1400., 3200., dist));
    // The car park: sun-greyed interlock paving, oil and tyre dust worn into the lanes.
    vec3 worn = texture2D(uAsphalt, w / 31.).rgb; float lanes = texture2D(uAsphalt, vec2(w.x / 9., w.y / 67.)).g;
    vec3 pave = vec3(.225, .205, .18) * (.8 + .4 * texture2D(uPaving, w / 7.).r) * (.62 + worn.g * .5 + lanes * .28);
    pave = mix(pave, vec3(.36, .27, .18), smoothstep(.56, .8, worn.b) * .35);
    base = floorTone;
    float wild = smoothstep(.1, .18, cover.r) * smoothstep(.14, .24, cover.g) * (1. - step(.6, cover.g)) * (1. - step(.45, cover.r));
    base = mix(base, scrub, wild);
    base = mix(base, soil, soilMask * (1. - wild));
    base = mix(base, lawn, lawnMask);
    base = mix(base, pave, paveMask);`, 'terrain')
}

export function asphaltMaterial(shared: GroundShared) {
  return ground(shared, /* glsl */ `
    vec3 a = texture2D(uAsphalt, w / 3.1).rgb, b = texture2D(uAsphalt, w / 43.).rgb;
    float fade = 1. - smoothstep(40., 160., dist);
    float grit = mix(.5, a.r, fade);
    base = vec3(.105, .107, .112) * (.72 + grit * .56) * (.78 + b.g * .5);
    // Dust washed in from the laterite verges, and darker patched repairs.
    base = mix(base, vec3(.24, .18, .12), smoothstep(.58, .9, b.b) * .32);
    base *= 1. - .16 * smoothstep(.62, .68, texture2D(uAsphalt, w.yx / 71.).g);`, 'asphalt', { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })
}

export function pavingMaterial(shared: GroundShared, tone: [number, number, number], tile: number, key: string, offset = -3) {
  return ground(shared, /* glsl */ `
    vec3 p = texture2D(uPaving, w / ${tile.toFixed(2)}).rgb; float fade = 1. - smoothstep(60., 220., dist);
    base = vec3(${tone.map((v) => v.toFixed(3)).join(',')}) * mix(1., .55 + p.r * .95, .35 + fade * .65) * (.88 + p.b * .24);
    base = mix(base, base * vec3(.62, .66, .5), (1. - p.g) * fade * .8);`, `paving-${key}`, { polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset * 4 })
}

/** Sun-greyed interlock where cars stand all day: tyre dust in the lanes, oil under the bays, laterite blown in. */
export function yardMaterial(shared: GroundShared) {
  return ground(shared, /* glsl */ `
    vec3 p = texture2D(uPaving, w / 1.4).rgb, a = texture2D(uAsphalt, w / 29.).rgb, b = texture2D(uAsphalt, vec2(w.x / 61., w.y / 8.)).rgb; float fade = 1. - smoothstep(40., 160., dist);
    base = vec3(.215, .2, .178) * mix(1., .6 + p.r * .8, fade) * (.6 + a.g * .5 + b.g * .3);
    base = mix(base, vec3(.33, .25, .17), smoothstep(.55, .82, a.b) * .4);
    base *= 1. - .3 * smoothstep(.66, .74, texture2D(uAsphalt, w / 5.3).b);`, 'yard', { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 })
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
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lampUniforms, riseUniforms, { uDetail: shared.detail, uAsphalt: shared.asphalt, uPaving: shared.paving, uRange: shared.range })
    shader.vertexShader = `attribute vec4 tone; varying vec4 vTone; varying vec3 vWorld; varying vec3 vFace; varying vec2 vPattern;${riseGlsl}\n` + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y = .17 + (transformed.y - .17) * risen(uRiseWalls, position.xz);')
      .replace('#include <project_vertex>', '#include <project_vertex>\n vTone = vec4(tone.rgb * tone.rgb, floor(tone.a * 255. + .5)); vWorld = (modelMatrix * vec4(transformed, 1.)).xyz; vFace = normal; vPattern = uv;')
    shader.fragmentShader = /* glsl */ `varying vec4 vTone; varying vec3 vWorld; varying vec3 vFace; varying vec2 vPattern;
      uniform sampler2D uDetail, uAsphalt, uPaving; uniform vec2 uRange; float ssnRough; float ssnMetal; float ssnGlow;
      ${lampGlsl}
` + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          float id = floor(vTone.a + .5); vec3 base = vTone.rgb; float dist = distance(cameraPosition, vWorld), fade = 1. - smoothstep(35., 140., dist);
          bool wall = abs(vFace.y) < .5;
          vec2 w = wall ? vec2(vWorld.x * abs(vFace.z) + vWorld.z * abs(vFace.x), vWorld.y) : vWorld.xz;
          ssnRough = .88; ssnMetal = 0.; ssnGlow = 0.;
          vec3 blot = texture2D(uAsphalt, w / 19.).rgb;
          float grain = mix(.5, texture2D(uAsphalt, w / 1.7).r, fade);
          if (id < 1.5) {
            // Monsoon-washed emulsion paint: fine grain, vertical streaks below ledges, splash at the foot.
            base *= .94 + grain * .08 + (blot.g - .5) * .07;
            if (wall) {
              float streak = texture2D(uAsphalt, vec2(w.x / 2.3, w.y / 46.)).r * .6 + texture2D(uAsphalt, vec2(w.x / 7.1, w.y / 60.)).g * .4;
              base *= mix(vec3(1.), vec3(.72, .7, .64), smoothstep(.56, .82, streak) * .42);
              base = mix(base, vec3(.36, .26, .17), (1. - smoothstep(.15, 1.3, vWorld.y + blot.b * .7)) * .3);
            }
            if (id > .5) base *= .9 + grain * .2;
          } else if (id < 2.5) { // clay pantiles
            float rows = fract(vPattern.y * 3.1), cols = abs(fract(vPattern.x * 4.2) - .5) * 2.;
            base *= mix(1., (.7 + .35 * rows) * (.78 + .3 * cols), .4 + fade * .6) * (.8 + blot.g * .45); ssnRough = .8;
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
            // Flat roofs: sun-bleached screed, dark where the monsoon stands, rust and dust below the tanks.
            float stain = texture2D(uAsphalt, w / 27.).g * .55 + texture2D(uAsphalt, w.yx / 9.3).b * .45, run = texture2D(uAsphalt, vec2(w.x / 5., w.y / 31.)).g;
            base *= .62 + blot.g * .5 + grain * .08;
            base = mix(base, vec3(.115, .095, .074), smoothstep(.44, .7, stain) * .78);
            base = mix(base, vec3(.33, .26, .185), smoothstep(.5, .78, run) * .45); ssnRough = .95;
          }
          else if (id < 9.5) { base *= .75 + .5 * texture2D(uAsphalt, vec2(w.x * 2., w.y / 6.)).r; }
          else { base *= .84 + grain * .16 + (blot.g - .5) * .22; }
          diffuseColor.rgb *= base;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = ssnRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = ssnMetal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vTone.rgb * ssnGlow * uRange.y * 3. + diffuseColor.rgb * lampLight(vWorld) * (.72 + .28 * vFace.y);')
  }
  material.customProgramCacheKey = () => 'ssn-architecture'
  return material
}

/** Tinted glazing. `tone.a` carries a per-pane random used for blinds and evening lights. */
export function glassMaterial(shared: GroundShared) {
  const material = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.07, metalness: 0.0, envMapIntensity: 2.1 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, riseUniforms, { uRange: shared.range })
    shader.vertexShader = `attribute vec4 tone; varying vec4 vTone; varying vec2 vPattern; varying vec3 vWorld;${riseGlsl}\n` + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y = .17 + (transformed.y - .17) * risen(uRiseWalls, position.xz);')
      .replace('#include <project_vertex>', '#include <project_vertex>\n vTone = vec4(tone.rgb * tone.rgb, tone.a); vPattern = uv; vWorld = (modelMatrix * vec4(transformed, 1.)).xyz;')
    shader.fragmentShader = 'varying vec4 vTone; varying vec2 vPattern; varying vec3 vWorld; uniform vec2 uRange; float ssnPane;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float r = vTone.a; ssnPane = r;
        vec3 inner = vTone.rgb * mix(.35, 1., vPattern.y);
        // Some rooms have cream blinds part-way down.
        float blind = step(.62, r) * step(1. - (fract(r * 7.3) * .75 + .1), vPattern.y);
        diffuseColor.rgb *= mix(inner, vec3(.4, .37, .3), blind * .75);`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        float lamp = step(.42, fract(ssnPane * 13.7)) * uRange.y;
        totalEmissiveRadiance += mix(vec3(1., .74, .42), vec3(.78, .9, 1.), step(.6, fract(ssnPane * 31.))) * lamp * (.35 + .5 * fract(ssnPane * 5.1)) * (.6 + .4 * vPattern.y);`)
  }
  material.customProgramCacheKey = () => 'ssn-glass'
  return material
}

export function waterMaterial(normals: Texture, time: { value: number }, tint = '#46606a') {
  const material = new MeshStandardMaterial({ color: new Color(tint), roughness: 0.12, metalness: 0.05, normalMap: normals, envMapIntensity: 1.6 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader = 'varying vec3 vWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWorld = (modelMatrix * vec4(transformed, 1.)).xyz;')
    shader.fragmentShader = 'varying vec3 vWorld; uniform float uTime;\n' + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec2 q = vWorld.xz; float dist = distance(cameraPosition, vWorld);
        vec2 a = texture2D(normalMap, q / 9. + vec2(uTime * .012, uTime * .007)).xy + texture2D(normalMap, q.yx / 23. - vec2(uTime * .008, uTime * .004)).xy - 1.;
        vec2 b = texture2D(normalMap, q / 90. + uTime * .001).xy * 2. - 1.;
        vec3 wave = normalize(vec3(a.x, 0., a.y) * mix(.22, .05, smoothstep(40., 500., dist)) + vec3(b.x, 0., b.y) * .03 + vec3(0., 1., 0.));
        normal = normalize((viewMatrix * vec4(wave, 0.)).xyz);`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        diffuseColor.rgb *= .5 + .62 * texture2D(normalMap, vWorld.xz / 260.).x + .4 * texture2D(normalMap, vWorld.zx / vec2(90., 420.)).y;`)
  }
  material.customProgramCacheKey = () => 'ssn-water'
  return material
}
