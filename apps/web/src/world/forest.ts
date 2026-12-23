import {
  Color, DoubleSide, DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LinearFilter,
  LinearMipmapLinearFilter, Matrix4, Mesh, MeshDepthMaterial, MeshLambertMaterial, NoBlending, OrthographicCamera, PlaneGeometry, RGBADepthPacking, Scene, ShaderMaterial, Sphere,
  UniformsLib, UniformsUtils, Vector3, WebGLRenderTarget, type Camera, type PerspectiveCamera, type Texture, type WebGLRenderer,
} from 'three'
import { buildSpecies, speciesModels } from './tree-models'
import { lampGlsl, lampUniforms } from './night'
import { riseGlsl, riseUniforms } from './rise'
import type { LightRig } from './sky'

export interface ForestQuality { near: number; mid: number; far: number; impostorSize: number; budget: [number, number] }
export const forestQuality: Record<'low' | 'balanced' | 'ultra', ForestQuality> = {
  low: { near: 0, mid: 36, far: 2200, impostorSize: 128, budget: [0, 260] },
  balanced: { near: 26, mid: 95, far: 3600, impostorSize: 256, budget: [150, 1100] },
  ultra: { near: 48, mid: 170, far: 4400, impostorSize: 256, budget: [420, 2600] },
}
const CELL = 40
const ELEVATIONS = [0.09, 0.52, 0.96, 1.45]
const AZIMUTHS = 2

const windGlsl = /* glsl */ `
  uniform float uWind;
  vec3 sway(vec3 root, float weight) {
    float phase = root.x * .06 + root.z * .045;
    float gust = sin(uWind * .9 + phase) + .45 * sin(uWind * 2.1 + phase * 2.3);
    return vec3(gust * .11, 0., cos(uWind * .75 + phase) * .07) * weight * weight;
  }`

/**
 * Colour of a crown as a camera sees it: Chennai's trees read as deep olive, not lawn green. Each tree leans
 * towards one of four tones, and fine leaf noise breaks up the larger clusters the crowns are built from.
 */
const leafGlsl = /* glsl */ `
  float leafHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float leafNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(leafHash(i), leafHash(i + vec2(1., 0.)), f.x), mix(leafHash(i + vec2(0., 1.)), leafHash(i + vec2(1., 1.)), f.x), f.y); }
  vec3 leafTone(vec3 c, float tree, vec2 at) {
    float l = dot(c, vec3(.2126, .7152, .0722)), warm = smoothstep(.02, .12, c.r - c.g * .92) + smoothstep(.02, .1, c.b - c.g * .8);
    vec3 lean = tree < .34 ? vec3(.80, .80, .50) : tree < .62 ? vec3(.94, .88, .48) : tree < .88 ? vec3(.68, .72, .54) : vec3(1.22, .94, .46);
    vec3 olive = mix(vec3(l), c, .84) * lean * (.72 + .42 * fract(tree * 17.3)) * 1.16 / (1. + l * 2.2);
    float grain = leafNoise(at * 2.3) * .55 + leafNoise(at * 6.1) * .45;
    // Blossom keeps its own colour; only the leaves are graded.
    return mix(olive, c, clamp(warm, 0., 1.)) * (.34 + grain * grain * 2.3);
  }`

export interface ForestShared { atlas: Texture; wind: { value: number }; sun: { value: Vector3 }; sunLight: { value: Color } }

/** Alpha-tested leaves with crown-shaped normals and light bleeding through from behind. */
export function foliageMaterial(shared: ForestShared, instanced = true) {
  const material = new MeshLambertMaterial({ map: shared.atlas, alphaTest: 0.42, side: DoubleSide })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lampUniforms, riseUniforms, { uWind: shared.wind, uSun: shared.sun, uSunLight: shared.sunLight })
    shader.vertexShader = `attribute vec2 tone; varying vec2 vTone; varying vec3 vTint; varying vec3 vLeaf; varying float vTree; varying vec3 vLamp; ${windGlsl}\n${lampGlsl}\n${riseGlsl}\n` + shader.vertexShader
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vTone = tone; vTint = vec3(1.); vTree = .2; vLeaf = position;
        ${instanced ? /* glsl */ `vec3 root = instanceMatrix[3].xyz;
        float h = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
        vTree = h; vLeaf = (instanceMatrix * vec4(position, 0.)).xyz;` : ''}`)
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
    shader.fragmentShader = `varying vec2 vTone; varying vec3 vTint; varying vec3 vLeaf; varying float vTree; varying vec3 vLamp; uniform vec3 uSun; uniform vec3 uSunLight;\n${leafGlsl}\n` + shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = leafTone(diffuseColor.rgb, vTree, vLeaf.xz + vLeaf.y * vec2(.7, -.6)) * 1.35 * vTone.x;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vLamp;')
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        vec3 sunView = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
        float through = pow(max(dot(normalize(-vViewPosition), sunView), 0.), 3.) * .55 + max(dot(-normal, sunView), 0.) * .22;
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.15, .45) * uSunLight * through * vTone.x * RECIPROCAL_PI;`)
  }
  material.customProgramCacheKey = () => `ssn-foliage-${instanced}`
  return material
}

function depthMaterial(shared: ForestShared) {
  const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, map: shared.atlas, alphaTest: 0.42, side: DoubleSide })
  return material
}

/** Renders every species from four elevations once, so distant trees cost two triangles. */
function bakeImpostors(gl: WebGLRenderer, shared: ForestShared, names: string[], geometries: InstancedMesh['geometry'][], size: number) {
  const columns = ELEVATIONS.length * AZIMUTHS
  const target = new WebGLRenderTarget(columns * size, names.length * size, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 4, samples: 0 })
  const material = new ShaderMaterial({
    side: DoubleSide, uniforms: { map: { value: shared.atlas } }, blending: NoBlending,
    vertexShader: 'attribute vec2 tone; varying vec2 vUv; varying float vAo; void main() { vUv = uv; vAo = tone.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying float vAo; void main() { vec4 t = texture2D(map, vUv); if (t.a < .4) discard; gl_FragColor = vec4(sqrt(t.rgb * vAo), 1.); }',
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
      for (let a = 0; a < AZIMUTHS; a++) {
        const camera = new OrthographicCamera(-half, half, half, -half, 0.1, 200)
        const azimuth = a * 1.9
        camera.position.set(Math.cos(azimuth) * Math.cos(elevation) * 80, height / 2 + Math.sin(elevation) * 80, Math.sin(azimuth) * Math.cos(elevation) * 80)
        camera.lookAt(0, height / 2, 0)
        const x = (e * AZIMUTHS + a) * size, y = row * size
        target.viewport.set(x, y, size, size)
        target.scissor.set(x, y, size, size)
        target.scissorTest = true
        gl.setRenderTarget(target)
        gl.render(scene, camera)
      }
    })
    scene.remove(mesh)
  })
  target.viewport.set(0, 0, columns * size, names.length * size)
  target.scissorTest = false
  gl.setRenderTarget(previous.target)
  gl.setClearColor(previous.clear, previous.alpha)
  gl.autoClear = previous.auto
  material.dispose()
  return target
}

function impostorMaterial(shared: ForestShared, map: Texture, rows: number) {
  return new ShaderMaterial({
    fog: true, side: DoubleSide,
    uniforms: UniformsUtils.merge([UniformsLib.fog, { map: { value: null }, uFill: { value: new Color() }, uGround: { value: new Color() } }]),
    vertexShader: /* glsl */ `
      attribute vec4 plant; // x, z, height, crown
      attribute vec3 kind; // species row, nominal height, nominal crown
      varying vec2 vUv; varying vec2 vCell; varying vec2 vCellB; varying float vBlend; varying vec3 vRight; varying vec3 vUp; varying vec3 vToward; varying float vTree; varying vec2 vSpan; varying vec3 vLamp;
      ${windGlsl}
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
        float hash = fract(sin(dot(plant.xy, vec2(12.9898, 78.233))) * 43758.5453);
        float at = elevation < ${ELEVATIONS[1]} ? (elevation - ${ELEVATIONS[0]}) / ${(ELEVATIONS[1] - ELEVATIONS[0]).toFixed(3)}
          : elevation < ${ELEVATIONS[2]} ? 1. + (elevation - ${ELEVATIONS[1]}) / ${(ELEVATIONS[2] - ELEVATIONS[1]).toFixed(3)} : 2. + (elevation - ${ELEVATIONS[2]}) / ${(ELEVATIONS[3] - ELEVATIONS[2]).toFixed(3)};
        at = clamp(at, 0., 3.);
        float a = floor(at), side = step(.5, fract(hash * 7.)) , mirror = fract(hash * 13.) < .5 ? 1. : 0.;
        vBlend = smoothstep(.25, .75, at - a);
        vCell = vec2(a * ${AZIMUTHS}. + side, kind.x);
        vCellB = vec2(min(a + 1., 3.) * ${AZIMUTHS}. + side, kind.x);
        vUv = vec2(mix(uv.x, 1. - uv.x, mirror), uv.y);
        float nominal = max(kind.y, kind.z) * .53, sx = plant.w / kind.z, sy = plant.z / kind.y;
        vec2 size = grown * nominal * vec2(sx, mix(sy, sx, pow(abs(sin(elevation)), 1.5)));
        vec3 world = center + right * position.x * 2. * size.x + up * position.y * 2. * size.y;
        world += sway(vec3(plant.x, 0., plant.y), uv.y) * min(1.8, plant.z * .16);
        vRight = right; vUp = up; vToward = toward;
        vLamp = lampLight(world);
        vTree = hash; vSpan = position.xy * 2. * size + hash * 40.;
        vec4 mvPosition = viewMatrix * vec4(world, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform vec3 uSun, uSunLight, uFill, uGround;
      varying vec2 vUv; varying vec2 vCell; varying vec2 vCellB; varying float vBlend; varying vec3 vRight; varying vec3 vUp; varying vec3 vToward; varying float vTree; varying vec2 vSpan; varying vec3 vLamp;
      ${leafGlsl}
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec2 grid = vec2(${ELEVATIONS.length * AZIMUTHS}., ${rows}.), q = clamp(vUv, .004, .996);
        vec4 t = mix(texture2D(map, (vCell + q) / grid), texture2D(map, (vCellB + q) / grid), vBlend);
        if (t.a < .38) discard;
        vec3 tone = t.rgb / t.a; vec3 albedo = leafTone(tone * tone, vTree, vSpan);
        vec2 p = vUv * 2. - 1.;
        vec3 n = normalize(vRight * p.x * .9 + vUp * p.y * .7 + vToward * sqrt(max(.2, 1. - dot(p, p) * .75)) + vec3(0., .55, 0.));
        float wrap = max((dot(n, uSun) + .06) / 1.06, 0.); wrap *= .55 + .6 * wrap;
        float through = pow(max(dot(-vToward, uSun), 0.), 3.) * .4;
        vec3 light = uSunLight * (wrap + through * vec3(1.05, 1.15, .45)) + mix(uGround, uFill, n.y * .5 + .5);
        // Crowns shade themselves and their neighbours, so each one falls away into dark at its skirt.
        float skirt = mix(.22, 1.06, smoothstep(-.85, .35, p.y + (1. - abs(p.x)) * .35));
        gl_FragColor = vec4(albedo * (light * skirt * RECIPROCAL_PI + vLamp), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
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
    this.count = bin.length / 6
    this.data = new Float32Array(bin.length)
    this.matrices = new Float32Array(this.count * 16)
    const totals = new Array(names.length).fill(0)
    const byCell = new Map<string, number[]>()
    const m = new Matrix4(), scale = new Matrix4()
    for (let i = 0; i < this.count; i++) {
      const x = bin[i * 6] / 10, z = bin[i * 6 + 1] / 10, h = bin[i * 6 + 2] / 100, c = bin[i * 6 + 3] / 100, yaw = bin[i * 6 + 4] / 1000, s = bin[i * 6 + 5]
      this.data.set([x, z, h, c, yaw, s], i * 6)
      totals[s]++
      m.makeRotationY(yaw).multiply(scale.makeScale(c, h, c)).setPosition(x, 0.17, z)
      m.toArray(this.matrices, i * 16)
      const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`
      ;(byCell.get(key) ?? byCell.set(key, []).get(key)!).push(i)
    }
    for (const [key, items] of byCell) {
      const [cx, cz] = key.split(',').map(Number)
      this.cells.push({ items, sphere: new Sphere(new Vector3((cx + 0.5) * CELL, 6, (cz + 0.5) * CELL), CELL * 0.72 + 9) })
    }
    this.material = foliageMaterial(shared)
    this.depth = depthMaterial(shared)
    const sources = names.map((name) => buildSpecies(name, 0))
    this.target = bakeImpostors(gl, shared, names, sources, quality.impostorSize)
    for (const level of [0, 1] as const) {
      this.meshes[level] = names.map((name, s) => {
        const geometry = level === 0 ? sources[s] : buildSpecies(name, 1)
        const capacity = Math.max(1, Math.min(totals[s], quality.budget[level]))
        const mesh = new InstancedMesh(geometry, this.material, capacity)
        mesh.instanceMatrix.setUsage(DynamicDrawUsage)
        mesh.count = 0
        mesh.frustumCulled = false
        mesh.castShadow = level === 0 || quality.near === 0 || speciesModels[name].height > 3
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
    const kind = new InstancedBufferAttribute(new Float32Array(this.count * 3), 3)
    plant.setUsage(DynamicDrawUsage)
    kind.setUsage(DynamicDrawUsage)
    geometry.setAttribute('plant', plant)
    geometry.setAttribute('kind', kind)
    geometry.instanceCount = 0
    const material = impostorMaterial(shared, this.target.texture, names.length)
    Object.assign(material.uniforms, lampUniforms, riseUniforms, { map: { value: this.target.texture }, uWind: shared.wind, uSun: shared.sun, uSunLight: shared.sunLight })
    this.impostors = new Mesh(geometry, material)
    this.impostors.frustumCulled = false
    this.add(this.impostors)
    this.nominal = names.map((name) => [speciesModels[name].height, speciesModels[name].crown])
  }

  private readonly nominal: number[][]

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
    const { plant, kind } = this.impostors.geometry.attributes as unknown as Record<string, InstancedBufferAttribute>
    let impostors = 0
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
        const level = range < near * bias ? 0 : range < mid * bias ? 1 : 2
        if (level < 2) {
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
        kind.array[impostors * 3] = s
        kind.array[impostors * 3 + 1] = this.nominal[s][0]
        kind.array[impostors * 3 + 2] = this.nominal[s][1]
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
    plant.clearUpdateRanges(); plant.addUpdateRange(0, impostors * 4); plant.needsUpdate = true
    kind.clearUpdateRanges(); kind.addUpdateRange(0, impostors * 3); kind.needsUpdate = true
    this.stats.near = counts[0].reduce((a, b) => a + b, 0)
    this.stats.mid = counts[1].reduce((a, b) => a + b, 0)
    this.stats.far = impostors
  }

  dispose() {
    this.meshes.flat().forEach((mesh) => { mesh.geometry.dispose(); mesh.dispose() })
    this.impostors.geometry.dispose()
    this.impostors.material.dispose()
    this.material.dispose()
    this.depth.dispose()
    this.target.dispose()
  }
}
const scratch = new Vector3(), heading = new Vector3(), projection = new Matrix4(), sphere = new Sphere()
