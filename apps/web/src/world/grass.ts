import { BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshLambertMaterial, type Camera } from 'three'
import type { ForestShared } from './forest'
import type { GroundShared } from './materials'
import { lampGlsl, lampUniforms } from './night'

/**
 * A carpet of grass tufts that wraps around the camera. Placement, density and tint are read
 * from the ground map in the vertex shader, so it costs no CPU work and one draw call.
 */
export class GrassField extends Mesh<InstancedBufferGeometry, MeshLambertMaterial> {
  constructor(foliage: ForestShared, ground: GroundShared, count: number, radius: number) {
    const geometry = new InstancedBufferGeometry()
    const position: number[] = [], uv: number[] = [], index: number[] = []
    for (const a of [0.3, 1.9]) {
      const c = Math.cos(a) * 0.5, s = Math.sin(a) * 0.5, i = position.length / 3
      position.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s)
      uv.push(0.753, 0.252, 0.997, 0.252, 0.997, 0.498, 0.753, 0.498)
      index.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(position.map((_, i) => i % 3 === 1 ? 1 : 0)), 3))
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    geometry.setIndex(index)
    const seeds = new Float32Array(count * 4)
    let state = 77
    const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 }
    for (let i = 0; i < seeds.length; i++) seeds[i] = random()
    geometry.setAttribute('seed', new InstancedBufferAttribute(seeds, 4))
    geometry.instanceCount = count
    const material = new MeshLambertMaterial({ map: foliage.atlas, alphaTest: 0.4, side: DoubleSide })
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, lampUniforms, { uWind: foliage.wind, uCover: ground.cover, uExtent: ground.extent, uRadius: { value: radius } })
      shader.vertexShader = 'attribute vec4 seed; uniform float uWind, uRadius; uniform sampler2D uCover; uniform vec4 uExtent; varying vec3 vGrass, vLamp;\n' + lampGlsl + '\n' + shader.vertexShader
        .replace('#include <project_vertex>', /* glsl */ `
          float span = uRadius * 2.;
          vec2 at = (seed.xy - .5) * span;
          at += span * floor((cameraPosition.xz - at) / span + .5);
          vec3 cover = textureLod(uCover, vec2((at.x - uExtent.x) / uExtent.z, 1. - (at.y - uExtent.y) / uExtent.w), 0.).rgb;
          float d = distance(at, cameraPosition.xz);
          float lawn = smoothstep(.78, .92, cover.r + seed.w * .1), rough = step(cover.r, .16) * step(cover.g, .2) * step(cover.b, .06) * step(.55, seed.w);
          float keep = max(lawn, rough) * (1. - smoothstep(uRadius * .55, uRadius, d + seed.z * 6.));
          float tall = mix(.05, .11, seed.z) * mix(1., 4., rough * (1. - lawn)) * keep;
          float c = cos(seed.w * 6.283), s = sin(seed.w * 6.283);
          vec3 p = transformed; p.xz = mat2(c, -s, s, c) * p.xz * (.2 + seed.z * .16) * mix(1., 1.8, rough * (1. - lawn)) * step(.02, keep);
          p.y *= tall;
          float gust = sin(uWind * 1.7 + at.x * .32 + at.y * .21) + .5 * sin(uWind * 3.7 + at.y * 1.7);
          p.xz += vec2(.06, .03) * gust * uv.y * position.y * tall * 4.;
          vGrass = mix(vec3(.50, .56, .42), vec3(.86, .74, .56), seed.w) * mix(.6, 1., position.y);
          transformed = p + vec3(at.x, .165, at.y);
          vLamp = lampLight(transformed);
          vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
          gl_Position = projectionMatrix * mvPosition;`)
      shader.fragmentShader = 'varying vec3 vGrass, vLamp;\n' + shader.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vGrass;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vLamp;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
    }
    material.customProgramCacheKey = () => 'ssn-grass'
    super(geometry, material)
    this.frustumCulled = false
    this.receiveShadow = true
  }

  update(camera: Camera) { this.visible = camera.position.y < 14 }
  dispose() { this.geometry.dispose(); this.material.dispose() }
}
