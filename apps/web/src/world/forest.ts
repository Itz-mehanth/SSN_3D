import {
  Color, DoubleSide, DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LinearFilter,
  LinearMipmapLinearFilter, LOD, Matrix4, Mesh, MeshDepthMaterial, MeshLambertMaterial, NoBlending, OrthographicCamera, PlaneGeometry, RGBADepthPacking, Scene, ShaderMaterial, Sphere,
  UniformsLib, UniformsUtils, Vector3, WebGLRenderTarget, type Camera, type PerspectiveCamera, type Texture, type WebGLRenderer,
} from 'three'
import { buildSpecies, speciesModels } from './tree-models'
import { lampGlsl, lampUniforms } from './night'
import { riseGlsl, riseUniforms } from './rise'
import { leafSky, type LightRig } from './sky'

export interface ForestQuality { near: number; mid: number; far: number; impostorSize: number; budget: [number, number] }
export const forestQuality: Record<'low' | 'balanced' | 'ultra', ForestQuality> = {
  low: { near: 0, mid: 36, far: 2200, impostorSize: 96, budget: [0, 260] },
  balanced: { near: 26, mid: 95, far: 3600, impostorSize: 144, budget: [150, 1100] },
  ultra: { near: 48, mid: 170, far: 4400, impostorSize: 176, budget: [420, 2600] },
}
const CELL = 40
const ELEVATIONS = [0.12, 0.62, 1.3]
/** Each far picture is taken from this many sides. With one side only, every distant tree seemed to turn along with the camera. */
export const AZIMUTHS = 6
/** The far pictures hold one view of each of a species' three shapes. */
const SHAPES = 3
/** All but the ultra setting picture one shape from four sides: a quarter of the work before the campus can open. */
const sheetOf = (few?: boolean) => few ? { sides: 4, shapes: 1 } : { sides: AZIMUTHS, shapes: SHAPES }
/** Pictures side by side in the sheet. */
const ACROSS = 32

/** Which of a species' three shapes stands at a place, 0 to 2. Near plants, their shadows and the far pictures all ask here, so a plant never changes figure. */
const shapeGlsl = /* glsl */ `
  float plantHash(vec2 at) { return fract(sin(dot(at, vec2(12.9898, 78.233))) * 43758.5453); }
  float plantShape(vec2 at) { return min(2., floor(fract(plantHash(at) * 7.) * 3.)); }
  /** Trees that stand together are of one kind and one age, so their green changes slowly over a few tens of metres and only a little from tree to tree. */
  float plantTint(vec2 at) {
    vec2 q = at / 34., i = floor(q), f = fract(q); f = f * f * (3. - 2. * f);
    float stand = mix(mix(plantHash(i), plantHash(i + vec2(1., 0.)), f.x), mix(plantHash(i + vec2(0., 1.)), plantHash(i + vec2(1., 1.)), f.x), f.y);
    return clamp(mix(stand, plantHash(at), .42), 0., 1.);
  }`
const shapeOf = (a: string, b: string, c: string) => `(plantShape(instanceMatrix[3].xz) < .5 ? ${a} : plantShape(instanceMatrix[3].xz) < 1.5 ? ${b} : ${c})`
const shapeAttributes = 'attribute vec3 shapeB, shapeC, normalB, normalC;'

const windGlsl = /* glsl */ `
  uniform float uWind;
  vec3 sway(vec3 root, float weight) {
    float phase = root.x * .06 + root.z * .045;
    float gust = sin(uWind * .9 + phase) + .45 * sin(uWind * 2.1 + phase * 2.3);
    return vec3(gust * .11, 0., cos(uWind * .75 + phase) * .07) * weight * weight;
  }`

/**
 * Colour of a crown as a camera sees it: after rain Chennai's trees are a deep, slightly blue green. The photographed leaves are drier than that. Each tree leans
 * towards one of four tones, and fine leaf noise breaks up the larger clusters the crowns are built from.
 */
const leafGlsl = /* glsl */ `
  float leafHash(vec3 p) { p = fract(p * vec3(.1031, .1130, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  /** In three dimensions: read from two, it smears into streaks down one side of every crown. */
  float leafNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    vec4 a = vec4(leafHash(i), leafHash(i + vec3(1., 0., 0.)), leafHash(i + vec3(0., 1., 0.)), leafHash(i + vec3(1., 1., 0.))), b = vec4(leafHash(i + vec3(0., 0., 1.)), leafHash(i + vec3(1., 0., 1.)), leafHash(i + vec3(0., 1., 1.)), leafHash(i + vec3(1.)));
    a = mix(a, b, f.z); a.xy = mix(a.xy, a.zw, f.y); return mix(a.x, a.y, f.x); }
  vec3 leafTone(vec3 c, float tree, vec3 at) {
    float l = dot(c, vec3(.2126, .7152, .0722)), warm = smoothstep(.02, .12, c.r - c.g * .92) + smoothstep(.02, .1, c.b - c.g * .8);
    // From blue-green through deep green to olive. A clipped hedge (2.) keeps a brighter green of its own.
    vec3 lean = tree > 1.5 ? vec3(.95, 1.12, .64) : mix(mix(vec3(.5, .8, .66), vec3(.62, .84, .52), smoothstep(.15, .5, tree)), vec3(.86, .9, .5), smoothstep(.55, .9, tree)) * (.66 + .28 * fract(tree * 17.3));
    vec3 olive = mix(vec3(l), c, .66) * lean * 1.16 / (1. + l * 2.2);
    #ifdef PLAIN
    float grain = .5;
    #else
    float grain = leafNoise(at * .9) * .6 + leafNoise(at * 2.7) * .4;
    #endif
    // Blossom keeps its own colour; only the leaves are graded.
    return mix(olive, c, clamp(warm, 0., 1.)) * (.76 + grain * .52);
  }
  float bloomPatch(vec2 at) { return fract(sin(dot(floor(at / 4.5 + .37), vec2(41.3, 17.9))) * 1731.7); }
  /** Bougainvillea here is deep magenta, a little redder in places. Ixora and bedding share a colour over patches of a few metres. A clipped hedge is yellow-green on top, where the light reaches new leaves, and dark at its foot. */
  vec3 plantColour(vec3 c, float palette, float drift, float ao) {
    if (palette > 4.5) return dot(c, vec3(.34, .5, .16)) * mix(vec3(.9, 1.1, .2), vec3(3.4, 2.75, .12), smoothstep(.35, 1., ao));
    if (palette > 3.5) return c * mix(vec3(.5, .66, .6), vec3(1.32, .98, .5), smoothstep(.4, 1.1, ao));
    float petal = smoothstep(.03, .14, max(c.r, c.b) - c.g), l = dot(c, vec3(.34, .5, .16));
    vec3 to = c;
    if (palette < 1.5) to = c * mix(vec3(.5, .24, .5), vec3(.6, .2, .4), drift);
    else if (palette < 2.5) to = drift < .5 ? c : drift < .74 ? l * vec3(3.3, 1.35, .16) : l * vec3(3., .95, 1.1);
    else to = drift < .3 ? c : drift < .62 ? l * vec3(3.3, 1.9, .1) : drift < .82 ? l * vec3(2.9, 2.7, 2.45) : l * vec3(2.6, .7, 1.7);
    return mix(c, to, petal);
  }`

export interface ForestShared { /** Fewer and simpler far pictures, for a quick start. */ few?: boolean; atlas: Texture; wind: { value: number }; sun: { value: Vector3 }; sunLight: { value: Color }; /** The low setting: the same colours with fewer steps for every pixel. */ plain?: boolean }

/** Alpha-tested leaves with crown-shaped normals and light bleeding through from behind. */
export function foliageMaterial(shared: ForestShared, instanced = true) {
  const material = new MeshLambertMaterial({ map: shared.atlas, alphaTest: 0.42, side: DoubleSide })
  if (shared.plain) material.defines = { PLAIN: 1 }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lampUniforms, riseUniforms, { uWind: shared.wind, uSun: shared.sun, uSunLight: shared.sunLight })
    shader.vertexShader = `attribute vec3 tone; ${instanced ? shapeAttributes : ''} varying vec3 vTone; varying float vDrift; varying vec3 vTint; varying vec3 vLeaf; varying float vTree; varying vec3 vLamp; ${windGlsl}\n${shapeGlsl}\n${leafGlsl}\n${lampGlsl}\n${riseGlsl}\n` + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = ${instanced ? shapeOf('normal', 'normalB', 'normalC') : 'normal'};`)
      .replace('#include <begin_vertex>', /* glsl */ `vec3 transformed = ${instanced ? shapeOf('position', 'shapeB', 'shapeC') : 'position'};
        vTone = tone; vTint = vec3(1.); vTree = .2; vLeaf = transformed; vDrift = 0.;
        ${instanced ? /* glsl */ `vec3 root = instanceMatrix[3].xyz;
        // Every metre of a hedge shares one green, or the run falls apart into separate bushes.
        vTree = tone.z > 3.5 ? 2. : plantTint(root.xz); vDrift = bloomPatch(root.xz); vLeaf = (instanceMatrix * vec4(transformed, 0.)).xyz + mod(root, 64.);` : ''}`)
      .replace('#include <project_vertex>', /* glsl */ `
        vec4 mvPosition = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          mvPosition.xyz *= risen(uRiseGreen, instanceMatrix[3].xz);
          mvPosition = instanceMatrix * mvPosition;
          mvPosition.xyz += sway(instanceMatrix[3].xyz, tone.y) * min(1.8, length(instanceMatrix[1].xyz) * .16);
        #endif
        vLamp = lampLight((modelMatrix * mvPosition).xyz);
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`)
    shader.fragmentShader = `varying vec3 vTone; varying float vDrift; varying vec3 vTint; varying vec3 vLeaf; varying float vTree; varying vec3 vLamp; uniform vec3 uSun; uniform vec3 uSunLight;\n${leafGlsl}\n` + shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n if (vTone.z > .5) diffuseColor.rgb = plantColour(diffuseColor.rgb, vTone.z, vDrift, vTone.x);\n diffuseColor.rgb = leafTone(diffuseColor.rgb, vTree, vLeaf) * 1.35 * vTone.x;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += min(diffuseColor.rgb, vec3(.35)) * vLamp * .75;')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n irradiance *= ${leafSky.toFixed(2)}; iblIrradiance *= ${leafSky.toFixed(2)};`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        vec3 sunView = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
        float through = pow(max(dot(normalize(-vViewPosition), sunView), 0.), 3.) * .72 + max(dot(-normal, sunView), 0.) * .22;
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.15, .45) * uSunLight * through * vTone.x * RECIPROCAL_PI;`)
  }
  material.customProgramCacheKey = () => `ssn-foliage-${instanced}`
  return material
}

/** Shadows of the same shape as the plant that casts them. */
export function foliageDepthMaterial(shared: ForestShared) {
  const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: shared.atlas, alphaTest: 0.42, side: DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `${shapeAttributes}\n${shapeGlsl}\n` + shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = ${shapeOf('position', 'shapeB', 'shapeC')};`)
  }
  material.customProgramCacheKey = () => 'ssn-foliage-depth'
  return material
}

/** Beds grouped by the garden they belong to. A fixed grid once cut the clock tower into four, and every quarter paid for its own draws. */
export function gardens<T extends { x: number; z: number }>(beds: T[]) {
  const sites: T[][] = []
  for (const b of beds) { const site = sites.find(([first]) => Math.hypot(first.x - b.x, first.z - b.z) < 72); if (site) site.push(b); else sites.push([b]) }
  return sites
}

/** The planting of one garden: full plants while the camera is near it, simple ones from further off. */
export class BedLevels extends LOD {
  constructor(private readonly full: InstancedMesh, private readonly simple: InstancedMesh, private readonly reach = 34) { super(); this.add(full, simple) }
  override update(camera: Camera) {
    const { center, radius } = this.full.boundingSphere!
    this.full.visible = scratch.setFromMatrixPosition(camera.matrixWorld).distanceTo(center) < radius + this.reach
    this.simple.visible = !this.full.visible
  }
}

/** The dark patch where a plant meets the ground: one soft quad each, all in one draw. Instances take the plant's own spot, width and depth. */
export function contactShade(capacity: number) {
  const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `varying vec2 vAt; varying float vFade; void main() { vAt = uv * 2. - 1.; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); vFade = 1. - smoothstep(55., 90., -p.z); gl_Position = projectionMatrix * p; }`,
    fragmentShader: /* glsl */ `varying vec2 vAt; varying float vFade; void main() { vec2 q = vAt * vAt; float d = sqrt(sqrt(dot(q * q, vec2(1.)))); gl_FragColor = vec4(.012, .014, .006, (1. - smoothstep(.45, 1., d)) * .62 * vFade); }`,
  })
  const mesh = new InstancedMesh(plane, material, Math.max(1, capacity))
  mesh.renderOrder = 1
  return mesh
}

/** Renders every species from three elevations and six sides once, so distant trees cost two triangles. */
function bakeImpostors(gl: WebGLRenderer, shared: ForestShared, names: string[], geometries: InstancedMesh['geometry'][], size: number) {
  const { sides, shapes } = sheetOf(shared.few), cells = ELEVATIONS.length * sides * shapes, down = Math.ceil(names.length * cells / ACROSS)
  const target = new WebGLRenderTarget(ACROSS * size, down * size, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 4, samples: 0 })
  const material = new ShaderMaterial({
    side: DoubleSide, uniforms: { map: { value: shared.atlas }, shape: { value: 0 } }, blending: NoBlending,
    vertexShader: 'attribute vec3 tone, shapeB, shapeC, normalB, normalC; uniform float shape; varying vec2 vUv; varying float vAo; void main() { vUv = uv; float relief = smoothstep(-.35, .95, (shape < .5 ? normal : shape < 1.5 ? normalB : normalC).y); vAo = tone.x * mix(.34, 1.3, relief); gl_Position = projectionMatrix * modelViewMatrix * vec4(shape < .5 ? position : shape < 1.5 ? shapeB : shapeC, 1.); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying float vAo; void main() { vec4 t = texture2D(map, vUv); if (t.a < .4) discard; gl_FragColor = vec4(sqrt(min(vec3(1.), t.rgb * vAo)), 1.); }',
  })
  const scene = new Scene()
  const previous = { target: gl.getRenderTarget(), clear: gl.getClearColor(new Color()), alpha: gl.getClearAlpha(), auto: gl.autoClear }
  gl.autoClear = false
  gl.setRenderTarget(target)
  gl.setClearColor(new Color(0, 0, 0), 0)
  gl.clear()
  names.forEach((name, row) => {
    const { height, crown } = speciesModels[name]
    const half = Math.max(height, crown) * 0.53
    const mesh = new Mesh(geometries[row], material)
    mesh.scale.set(crown, height, crown)
    scene.add(mesh)
    ELEVATIONS.forEach((elevation, e) => {
      for (let shape = 0; shape < shapes; shape++) for (let a = 0; a < sides; a++) {
        material.uniforms.shape.value = shape
        const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 200)
        const azimuth = a * Math.PI * 2 / sides
        camera.position.set(Math.cos(azimuth) * Math.cos(elevation) * 80, height / 2 + Math.sin(elevation) * 80, Math.sin(azimuth) * Math.cos(elevation) * 80)
        camera.lookAt(0, height / 2, 0)
        const cell = row * cells + (e * shapes + shape) * sides + a, x = cell % ACROSS * size, y = Math.floor(cell / ACROSS) * size
        target.viewport.set(x, y, size, size)
        target.scissor.set(x, y, size, size)
        target.scissorTest = true
        gl.setRenderTarget(target)
        gl.render(scene, camera)
      }
    })
    scene.remove(mesh)
  })
  target.viewport.set(0, 0, ACROSS * size, down * size)
  target.scissorTest = false
  gl.setRenderTarget(previous.target)
  gl.setClearColor(previous.clear, previous.alpha)
  gl.autoClear = previous.auto
  material.dispose()
  return target
}

function impostorMaterial(shared: ForestShared, map: Texture, rows: number) {
  const { sides, shapes } = sheetOf(shared.few), cells = ELEVATIONS.length * sides * shapes
  return new ShaderMaterial({
    fog: true, side: DoubleSide, ...(shared.plain && { defines: { PLAIN: 1 } }),
    uniforms: UniformsUtils.merge([UniformsLib.fog, { map: { value: null }, uFill: { value: new Color() }, uGround: { value: new Color() } }]),
    vertexShader: /* glsl */ `
      attribute vec4 plant; // x, z, height, crown
      attribute vec4 kind; // species row, nominal height, nominal crown, palette
      attribute float turn;
      varying vec2 vUv; varying vec2 vCell; varying vec2 vBlend; varying vec4 vTurn; varying vec4 vTilt; varying vec2 vView; varying float vDeep; varying vec3 vRight; varying vec3 vUp; varying vec3 vToward; varying float vTree; varying vec2 vSpan; varying vec3 vLamp; varying vec2 vPaint;
      ${windGlsl}
      ${shapeGlsl}
      ${leafGlsl}
      ${lampGlsl}
      ${riseGlsl}
      #include <fog_pars_vertex>
      void main() {
        float grown = risen(uRiseGreen, plant.xy);
        vec3 center = vec3(plant.x, .17 + plant.z * .5 * grown, plant.y);
        vec3 toward = normalize(cameraPosition - center);
        float elevation = asin(clamp(toward.y, -1., 1.));
        vec3 right = normalize(vec3(toward.z, 0., -toward.x) + vec3(1e-4, 0., 0.));
        vec3 up = cross(toward, right);
        float hash = plantHash(plant.xy); vPaint = vec2(kind.w, bloomPatch(plant.xy));
        float at = clamp(elevation < ${ELEVATIONS[1]} ? (elevation - ${ELEVATIONS[0]}) / ${(ELEVATIONS[1] - ELEVATIONS[0]).toFixed(3)} : 1. + (elevation - ${ELEVATIONS[1]}) / ${(ELEVATIONS[2] - ELEVATIONS[1]).toFixed(3)}, 0., 1.999);
        float level = floor(at);
        // Which two of the six pictured sides the camera stands between. The tree's own turn counts, so it keeps its place while the camera goes round it.
        float round = (atan(toward.z, toward.x) + turn) / ${(Math.PI * 2 / sides).toFixed(6)}, first = floor(round), part = round - first;
        vBlend = vec2(smoothstep(.25, .75, at - level), smoothstep(.2, .8, part));
        float base = kind.x * ${cells}. + ${shapes > 1 ? 'plantShape(plant.xy)' : '0.'} * ${sides}. + level * ${sides * shapes}.;
        vCell = vec2(base + mod(first, ${sides}.), base + mod(first + 1., ${sides}.));
        vec2 delta = vec2(part, part - 1.) * ${(Math.PI * 2 / sides).toFixed(6)};
        vTurn = vec4(cos(delta.x), sin(delta.x), cos(delta.y), sin(delta.y)); vView = vec2(toward.y, sqrt(max(0., 1. - toward.y * toward.y)));
        float low = level < .5 ? ${ELEVATIONS[0]} : ${ELEVATIONS[1]}, high = level < .5 ? ${ELEVATIONS[1]} : ${ELEVATIONS[2]}; vTilt = vec4(sin(low), cos(low), sin(high), cos(high));
        vUv = uv; vDeep = kind.z * .5 / (max(kind.y, kind.z) * .53);
        float nominal = max(kind.y, kind.z) * .53, sx = plant.w / kind.z, sy = plant.z / kind.y;
        vec2 size = grown * nominal * vec2(sx, mix(sy, sx, pow(abs(sin(elevation)), 1.5)));
        vec3 world = center + right * position.x * 2. * size.x + up * position.y * 2. * size.y;
        world += sway(vec3(plant.x, 0., plant.y), uv.y) * min(1.8, plant.z * .16);
        vRight = right; vUp = up; vToward = toward;
        vLamp = lampLight(world);
        vTree = kind.w > 3.5 ? 2. : plantTint(plant.xy); vSpan = position.xy * 2. * size + hash * 40.;
        vec4 mvPosition = viewMatrix * vec4(world, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform vec3 uSun, uSunLight, uFill, uGround;
      varying vec2 vUv; varying vec2 vCell; varying vec2 vBlend; varying vec4 vTurn; varying vec4 vTilt; varying vec2 vView; varying float vDeep; varying vec3 vRight; varying vec3 vUp; varying vec3 vToward; varying float vTree; varying vec2 vSpan; varying vec3 vLamp; varying vec2 vPaint;
      ${leafGlsl}
      /** 1 for trees, 0 for beds and hedges. */
      float kind3(float palette) { return 1. - step(.5, palette); }
      #include <common>
      #include <fog_pars_fragment>
      /** The picture of one side, read as if painted on the rounded crown, so leaves slide past each other as the camera goes round. */
      vec4 seen(float cell, vec2 p, float d, vec2 turned, vec2 tilt) {
        vec2 q = vec2(p.x * turned.x + (p.y * vView.x - d * vView.y) * turned.y,
          -p.x * tilt.x * turned.y + p.y * (vView.x * tilt.x * turned.x + vView.y * tilt.y) + d * (vView.x * tilt.y - vView.y * tilt.x * turned.x));
        cell = floor(cell + .5); q = clamp(q * .5 + .5, .012, .988);
        return texture2D(map, (vec2(mod(cell, ${ACROSS}.), floor(cell / ${ACROSS}.)) + q) / vec2(${ACROSS}., ${Math.ceil(rows * cells / ACROSS)}.));
      }
      void main() {
        vec2 p = vUv * 2. - 1.; float d = vDeep * sqrt(max(0., 1. - p.x * p.x / (vDeep * vDeep) - p.y * p.y)) * mix(smoothstep(-.6, -.1, p.y), 1., vView.x);
        #ifdef PLAIN
        // One picture, the nearest of the four, instead of a blend.
        float up = step(.5, vBlend.x) * ${sides * shapes}.; vec2 tilt = vBlend.x < .5 ? vTilt.xy : vTilt.zw;
        vec4 t = vBlend.y < .5 ? seen(vCell.x + up, p, d, vTurn.xy, tilt) : seen(vCell.y + up, p, d, vTurn.zw, tilt); float ragged = 0.;
        #else
        vec4 t = mix(mix(seen(vCell.x, p, d, vTurn.xy, vTilt.xy), seen(vCell.y, p, d, vTurn.zw, vTilt.xy), vBlend.y),
          mix(seen(vCell.x + ${sides * shapes}., p, d, vTurn.xy, vTilt.zw), seen(vCell.y + ${sides * shapes}., p, d, vTurn.zw, vTilt.zw), vBlend.y), vBlend.x);
        // Sprays of leaves stand out from the edge by a metre or so, differently on every tree.
        float ragged = kind3(vPaint.x) * smoothstep(.45, 1., length(p)) * leafNoise(vec3(vSpan * .8, vTree * 31.));
        #endif
        if (t.a < .38 + ragged * .5) discard;
        vec3 tone = t.rgb / t.a; tone *= tone; if (vPaint.x > .5) tone = plantColour(tone, vPaint.x, vPaint.y, .55 + vUv.y * .5); vec3 albedo = leafTone(tone, vTree, vec3(vSpan, vTree * 9.));
        // The light and dark of single boughs is in the picture; this only turns the whole crown gently towards the sun.
        vec3 n = normalize(vRight * p.x * .55 + vUp * p.y * .4 + vToward * .8 + vec3(0., .6, 0.));
        float wrap = max((dot(n, uSun) + .06) / 1.06, 0.); wrap *= .55 + .6 * wrap;
        float through = pow(max(dot(-vToward, uSun), 0.), 3.) * .4;
        vec3 sunny = uSunLight * (wrap + through * vec3(1.05, 1.15, .45)), sky = mix(uGround, uFill, n.y * .5 + .5);
        // Crowns shade themselves and their neighbours, so each one falls away into dark at its skirt.
        float skirt = mix(.36, 1.06, smoothstep(-.85, .35, p.y + (1. - abs(p.x)) * .35));
        // Sprays catch the sun one by one with near black between them. Too small to see from very far, where the pattern would only shimmer.
        #ifdef PLAIN
        skirt *= .82;
        #else
        float size = max(fwidth(vSpan.x), fwidth(vSpan.y)), bough = leafNoise(vec3(vSpan * 1.05, vTree * 53.)), spray = leafNoise(vec3(vSpan * 2.9, vTree * 71.));
        float broken = mix(1., .42 + .84 * smoothstep(.15, .85, bough) + .75 * (spray - .35) * (1. - smoothstep(.16, .42, size)), kind3(vPaint.x) * (1. - smoothstep(.5, 1.5, size)));
        skirt *= max(.14, broken);
        #endif
        // Skylight reaches between the boughs from every side, so it is broken up far less than the sun is.
        gl_FragColor = vec4(albedo * (sunny * skirt + sky * ${leafSky.toFixed(2)} * mix(skirt, 1., .4)) * RECIPROCAL_PI + min(albedo, vec3(.35)) * vLamp * .75, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
}

/** Direction of the row each hedge plant stands in, from its nearest neighbour of the same height, so a row becomes one clipped run. Single plants have none. */
export function hedgeRuns(bin: ArrayLike<number>, species: number) {
  const runs = new Map<number, number>(), grid = new Map<string, number[]>(), key = (x: number, z: number) => `${Math.floor(x / 15)},${Math.floor(z / 15)}`
  const hedges = Array.from({ length: bin.length / 6 }, (_, i) => i).filter((i) => bin[i * 6 + 5] === species)
  for (const i of hedges) { const k = key(bin[i * 6], bin[i * 6 + 1]); (grid.get(k) ?? grid.set(k, []).get(k)!).push(i) }
  for (const i of hedges) {
    const x = bin[i * 6], z = bin[i * 6 + 1]
    let best = 14, yaw: number | undefined
    for (let u = -15; u <= 15; u += 15) for (let v = -15; v <= 15; v += 15) for (const j of grid.get(key(x + u, z + v)) ?? []) {
      const dx = bin[j * 6] - x, dz = bin[j * 6 + 1] - z, d = Math.hypot(dx, dz)
      if (j !== i && d > 0 && d < best && bin[j * 6 + 2] === bin[i * 6 + 2]) { best = d; yaw = Math.atan2(-dz, dx) }
    }
    if (yaw !== undefined) runs.set(i, yaw)
  }
  return runs
}

/** The avenue's cycads stand in a planted strip: ixora close to each one and low bedding flowers in the soil between them. Rows are laid out like forest.bin. */
export function underCycads(bin: ArrayLike<number>, names: string[]) {
  const cycad = names.indexOf('cycad'), ixora = names.indexOf('flower'), bedding = names.indexOf('bedding'), rows: number[] = []
  const at = Array.from({ length: bin.length / 6 }, (_, i) => i).filter((i) => bin[i * 6 + 5] === cycad).map((i) => [bin[i * 6], bin[i * 6 + 1]])
  for (const [i, [x, z]] of at.entries()) for (const [u, v] of at.slice(i + 1)) {
    // Neighbours along one strip only; positions are in tenths of a metre.
    const length = Math.hypot(u - x, v - z), steps = Math.floor(length / 5)
    if (length > 90) continue
    for (let k = 2; k <= steps - 2; k++) {
      const t = k / steps, off = Math.sin(k * 9.1 + x) * 1.6, tall = Math.min(k, steps - k) === 2 && i % 4 !== 3, size = 1 + Math.sin(k * 5.3 + z) * 0.16
      rows.push(x + (u - x) * t - (v - z) / length * off, z + (v - z) * t + (u - x) / length * off, (tall ? 52 : 34) * size, (tall ? 78 : 58) * size, (k * 2399) % 6283, tall ? ixora : bedding)
    }
  }
  return rows.map(Math.round)
}

/** All planting on campus: real geometry close by, impostors beyond, chosen on the CPU per view change. */
export class Forest extends Group {
  readonly count: number
  private readonly data: Float32Array // x, z, height, crown, yaw, species
  private readonly matrices: Float32Array
  private readonly cells: { items: number[]; sphere: Sphere }[] = []
  private readonly meshes: InstancedMesh[][] = [[], []]
  private readonly impostors: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private readonly target: WebGLRenderTarget
  private readonly material: MeshLambertMaterial
  private readonly depth: MeshDepthMaterial
  private readonly last = { position: new Vector3(1e9, 0, 0), direction: new Vector3() }
  private readonly frustum = new Frustum()
  readonly stats = { near: 0, mid: 0, far: 0 }

  constructor(gl: WebGLRenderer, bin: Int16Array, names: string[], private shared: ForestShared, private quality: ForestQuality) {
    super()
    names = names.includes('bedding') ? names : [...names, 'bedding']
    this.names = names
    bin = Int16Array.from([...bin, ...underCycads(bin, names)])
    this.count = bin.length / 6
    this.data = new Float32Array(bin.length)
    this.matrices = new Float32Array(this.count * 16)
    const totals = new Array(names.length).fill(0)
    const byCell = new Map<string, number[]>()
    const m = new Matrix4(), scale = new Matrix4()
    const hedge = names.indexOf('hedge'), runs = hedgeRuns(bin, hedge)
    for (let i = 0; i < this.count; i++) {
      const x = bin[i * 6] / 10, z = bin[i * 6 + 1] / 10, h = bin[i * 6 + 2] / 100, c = bin[i * 6 + 3] / 100, s = bin[i * 6 + 5], yaw = runs.get(i) ?? bin[i * 6 + 4] / 1000
      this.data.set([x, z, h, c, yaw, s], i * 6)
      totals[s]++
      // Clipped nearly level, never exactly, so overlapping lengths do not flicker.
      const hand = s === hedge ? 1 + Math.sin(i * 12.9) * 0.035 : 1
      m.makeRotationY(yaw).multiply(scale.makeScale(c, h * hand, c * hand)).setPosition(x, 0.17, z)
      m.toArray(this.matrices, i * 16)
      const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`
      ;(byCell.get(key) ?? byCell.set(key, []).get(key)!).push(i)
    }
    for (const [key, items] of byCell) {
      const [cx, cz] = key.split(',').map(Number)
      this.cells.push({ items, sphere: new Sphere(new Vector3((cx + 0.5) * CELL, 6, (cz + 0.5) * CELL), CELL * 0.72 + 9) })
    }
    this.material = foliageMaterial(shared)
    this.depth = foliageDepthMaterial(shared)
    // Below ultra the far pictures are taken from the simpler models, or the campus takes seconds longer to open.
    const simple = names.map((name) => buildSpecies(name, 1)), sources = quality.near === 0 ? simple : names.map((name) => buildSpecies(name, 0))
    this.target = bakeImpostors(gl, shared, names, shared.few ? simple : sources, quality.impostorSize)
    for (const level of [0, 1] as const) {
      this.meshes[level] = names.map((name, s) => {
        const geometry = level === 0 ? sources[s] : simple[s]
        const capacity = Math.max(1, Math.min(totals[s], quality.budget[level]))
        const mesh = new InstancedMesh(geometry, this.material, capacity)
        mesh.instanceMatrix.setUsage(DynamicDrawUsage)
        mesh.count = 0
        mesh.frustumCulled = false
        mesh.castShadow = name !== 'bedding' && level === 0 || quality.near === 0 || speciesModels[name].height > 3
        mesh.receiveShadow = true
        mesh.customDepthMaterial = this.depth
        this.add(mesh)
        return mesh
      })
    }
    const geometry = new InstancedBufferGeometry()
    const quad = new PlaneGeometry(1, 1)
    geometry.index = quad.index
    geometry.setAttribute('position', quad.getAttribute('position'))
    geometry.setAttribute('uv', quad.getAttribute('uv'))
    const plant = new InstancedBufferAttribute(new Float32Array(this.count * 4), 4)
    const kind = new InstancedBufferAttribute(new Float32Array(this.count * 4), 4)
    plant.setUsage(DynamicDrawUsage)
    kind.setUsage(DynamicDrawUsage)
    geometry.setAttribute('plant', plant)
    geometry.setAttribute('kind', kind)
    geometry.setAttribute('turn', new InstancedBufferAttribute(new Float32Array(this.count), 1).setUsage(DynamicDrawUsage))
    geometry.instanceCount = 0
    const material = impostorMaterial(shared, this.target.texture, names.length)
    Object.assign(material.uniforms, lampUniforms, riseUniforms, { map: { value: this.target.texture }, uWind: shared.wind, uSun: shared.sun, uSunLight: shared.sunLight })
    this.impostors = new Mesh(geometry, material)
    this.impostors.frustumCulled = false
    this.add(this.impostors)
    this.nominal = names.map((name) => [speciesModels[name].height, speciesModels[name].crown, speciesModels[name].palette ?? 0])
    this.contact = contactShade(quality.budget[0] + quality.budget[1])
    this.contact.instanceMatrix.setUsage(DynamicDrawUsage)
    this.contact.frustumCulled = false
    this.add(this.contact)
  }

  private readonly names: string[]
  private readonly nominal: number[][]
  private readonly contact: InstancedMesh

  setLight(rig: LightRig) {
    this.impostors.material.uniforms.uFill.value.copy(rig.skyFill).multiplyScalar(rig.fill)
    this.impostors.material.uniforms.uGround.value.copy(rig.groundFill).multiplyScalar(rig.fill)
  }

  invalidate() { this.last.position.set(1e9, 0, 0) }

  update(camera: Camera) {
    const position = camera.getWorldPosition(scratch), direction = camera.getWorldDirection(heading)
    const step = Math.max(1.2, position.y * 0.02)
    if (position.distanceToSquared(this.last.position) < step * step && direction.dot(this.last.direction) > 0.9992) return
    this.last.position.copy(position)
    this.last.direction.copy(direction)
    camera.updateMatrixWorld()
    projection.multiplyMatrices((camera as PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(projection)
    const { near, mid, far } = this.quality
    const counts = this.meshes.map((level) => level.map(() => 0))
    const { plant, kind, turn } = this.impostors.geometry.attributes as unknown as Record<string, InstancedBufferAttribute>
    let impostors = 0, shaded = 0
    for (const cell of this.cells) {
      const distance = cell.sphere.center.distanceTo(position) - cell.sphere.radius
      if (distance > far) continue
      // Keep a ring around the visitor regardless of view so off-screen trees still cast shadows.
      sphere.copy(cell.sphere)
      sphere.radius += 6 + distance * 0.02
      if (distance > 38 && !this.frustum.intersectsSphere(sphere)) continue
      for (const i of cell.items) {
        const d = i * 6, x = this.data[d], z = this.data[d + 1], h = this.data[d + 2], s = this.data[d + 5]
        const range = Math.hypot(x - position.x, z - position.z, Math.max(0, position.y - h))
        // Small plants step down sooner than canopy trees.
        const bias = h < 1.4 ? 0.62 : 1
        let level = range < near * bias ? 0 : range < mid * bias ? 1 : 2
        // With the detailed set full, a near plant takes the simpler model, not a flat picture.
        if (level === 0 && counts[0][s] >= this.meshes[0][s].instanceMatrix.count) level = 1
        if (level < 2) {
          if (range < 90 && shaded < this.contact.instanceMatrix.count) {
            const { hedge, shrub } = speciesModels[this.names[s]], wide = this.data[d + 3] * (hedge ? 1.12 : shrub ? 0.82 : 0.16)
            this.contact.setMatrixAt(shaded++, patch.makeRotationY(this.data[d + 4]).scale(stretch.set(wide, 1, wide)).setPosition(x, 0.19, z))
          }
          const mesh = this.meshes[level][s], n = counts[level][s]
          if (n < mesh.instanceMatrix.count) {
            mesh.instanceMatrix.array.set(this.matrices.subarray(i * 16, i * 16 + 16), n * 16)
            counts[level][s]++
            continue
          }
        }
        if (h < 1.4 && range > 420) continue
        plant.array[impostors * 4] = x
        plant.array[impostors * 4 + 1] = z
        plant.array[impostors * 4 + 2] = h
        plant.array[impostors * 4 + 3] = this.data[d + 3]
        turn.array[impostors] = this.data[d + 4]
        kind.array[impostors * 4] = s
        kind.array[impostors * 4 + 1] = this.nominal[s][0]
        kind.array[impostors * 4 + 2] = this.nominal[s][1]
        kind.array[impostors * 4 + 3] = this.nominal[s][2]
        impostors++
      }
    }
    this.meshes.forEach((level, l) => level.forEach((mesh, s) => {
      mesh.count = counts[l][s]
      mesh.visible = mesh.count > 0
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
      mesh.instanceMatrix.needsUpdate = true
    }))
    this.impostors.geometry.instanceCount = impostors
    this.contact.count = shaded
    this.contact.visible = shaded > 0
    this.contact.instanceMatrix.needsUpdate = true
    plant.clearUpdateRanges(); plant.addUpdateRange(0, impostors * 4); plant.needsUpdate = true
    turn.clearUpdateRanges(); turn.addUpdateRange(0, impostors); turn.needsUpdate = true
    kind.clearUpdateRanges(); kind.addUpdateRange(0, impostors * 4); kind.needsUpdate = true
    this.stats.near = counts[0].reduce((a, b) => a + b, 0)
    this.stats.mid = counts[1].reduce((a, b) => a + b, 0)
    this.stats.far = impostors
  }

  dispose() {
    this.meshes.flat().forEach((mesh) => { mesh.geometry.dispose(); mesh.dispose() })
    this.contact.geometry.dispose(); (this.contact.material as ShaderMaterial).dispose(); this.contact.dispose()
    this.impostors.geometry.dispose()
    this.impostors.material.dispose()
    this.material.dispose()
    this.depth.dispose()
    this.target.dispose()
  }
}
const scratch = new Vector3(), heading = new Vector3(), projection = new Matrix4(), sphere = new Sphere(), patch = new Matrix4(), stretch = new Vector3()
