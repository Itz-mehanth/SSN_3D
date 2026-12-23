import { BufferAttribute, DataTexture, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, MeshLambertMaterial, RedFormat, type Camera, type Object3D, type Vector4 } from 'three'
import type { ForestShared } from './forest'
import type { GroundShared } from './materials'
import { lampGlsl, lampUniforms } from './night'

/** One value per metre: where kerbs, paths, courts and plazas lie on the ground, so no blade grows through them. */
function pavedMap(world: Object3D, extent: Vector4) {
  const width = 2048, height = Math.round(width * extent.w / extent.z), canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const c = canvas.getContext('2d', { willReadFrequently: true })!, texture = new DataTexture(new Uint8Array(width * height), width, height, RedFormat)
  c.fillStyle = '#fff'
  world.traverse((o) => {
    if (!(o instanceof Mesh) || 'isInstancedMesh' in o || [o.material].flat()[0].customProgramCacheKey().includes('terrain')) return
    const index = o.geometry.index, p = o.geometry.getAttribute('position')
    if (!index) return
    const across = (v: number) => (p.getX(v) - extent.x) / extent.z * width, down = (v: number) => (p.getZ(v) - extent.y) / extent.w * height
    for (let i = 0; i < index.count; i += 3) {
      const u = index.getX(i), y = p.getY(u)
      if (y < 0.166 || y > 0.42) continue
      const v = index.getX(i + 1), w = index.getX(i + 2)
      if (Math.abs(p.getY(v) - y) > 0.05 || Math.abs(p.getY(w) - y) > 0.05) continue
      c.beginPath(); c.moveTo(across(u), down(u)); c.lineTo(across(v), down(v)); c.lineTo(across(w), down(w)); c.fill()
    }
  })
  const pixels = c.getImageData(0, 0, width, height).data, data = texture.image.data as Uint8Array
  for (let i = 0; i < data.length; i++) data[i] = pixels[i * 4 + 3]
  texture.minFilter = texture.magFilter = LinearFilter; texture.unpackAlignment = 1; texture.needsUpdate = true
  return texture
}

/**
 * A carpet of grass blades that wraps around the camera. Placement, height and colour are read
 * from the ground maps in the vertex shader, so it costs no CPU work and one draw call, and it
 * melts into the painted lawn a few steps away.
 */
export class GrassField extends Mesh<InstancedBufferGeometry, MeshLambertMaterial> {
  private readonly paved: DataTexture

  constructor(world: Object3D, foliage: ForestShared, ground: GroundShared, count: number, radius: number) {
    const geometry = new InstancedBufferGeometry()
    let state = 77
    const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 }
    // A handful of single-triangle blades. `position` is the root and height, `side` the half width and lean.
    const position: number[] = [], side: number[] = []
    for (let b = 0; b < 7; b++) {
      const a = b * 2.4 + random(), r = Math.sqrt((b + 0.5) / 7) * 0.5, face = random() * Math.PI, w = 0.8 + random() * 0.5, h = 0.6 + random() * 0.4, lean = a + (random() - 0.5) * 2
      for (const k of [-1, 1, 0]) { position.push(Math.cos(a) * r, k ? 0 : h, Math.sin(a) * r); side.push(...(k ? [Math.cos(face) * w * k, Math.sin(face) * w * k, 0, 0] : [0, 0, Math.cos(lean), Math.sin(lean)])) }
    }
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(position.map((_, i) => i % 3 === 1 ? 1 : 0)), 3))
    geometry.setAttribute('side', new BufferAttribute(new Float32Array(side), 4))
    const seeds = new Float32Array(count * 4)
    for (let i = 0; i < seeds.length; i++) seeds[i] = random()
    geometry.setAttribute('seed', new InstancedBufferAttribute(seeds, 4))
    geometry.instanceCount = count
    const paved = pavedMap(world, ground.extent.value)
    const material = new MeshLambertMaterial({ side: DoubleSide })
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, lampUniforms, { uWind: foliage.wind, uCover: ground.cover, uLight: ground.light, uDetail: ground.detail, uExtent: ground.extent, uWet: ground.wet, uPaved: { value: paved }, uRadius: { value: radius } })
      shader.vertexShader = 'attribute vec4 seed, side; uniform float uWind, uRadius, uWet; uniform sampler2D uCover, uLight, uDetail, uPaved; uniform vec4 uExtent; varying vec3 vGrass, vLamp;\n' + lampGlsl + '\n' + shader.vertexShader
        .replace('#include <project_vertex>', /* glsl */ `
          float span = uRadius * 2.;
          vec2 at = (seed.xy - .5) * span;
          at += span * floor((cameraPosition.xz - at) / span + .5);
          float d = distance(at, cameraPosition.xz);
          // Most tufts are behind the camera, out of reach or on paving: drop them before any real work.
          vec4 seen = projectionMatrix * viewMatrix * vec4(at.x, .2, at.y, 1.);
          gl_Position = vec4(0., 0., 2., 1.);
          if (d > uRadius || seen.w < -.4 || abs(seen.x) > seen.w + 1.2) return;
          vec2 map = vec2((at.x - uExtent.x) / uExtent.z, 1. - (at.y - uExtent.y) / uExtent.w);
          vec3 cover = textureLod(uCover, map, 0.).rgb;
          float paved = textureLod(uPaved, vec2(map.x, 1. - map.y), 0.).r;
          if (paved > .5 || (cover.r < .1 && cover.g > .25) || cover.b > .7) return;
          vec3 near = textureLod(uDetail, at / 5.3, 3.).rgb, mid = textureLod(uDetail, at.yx / 37., 2.).rgb, macro = textureLod(uDetail, at / 311., 0.).rgb;
          // The same edge, growth and dry patches as the ground shader, so tufts stand only where lawn is painted.
          float lawn = smoothstep(.5, .75, cover.r + (near.r - .5) * .35 + (mid.r - .5) * .25), rough = step(cover.r, .16) * step(cover.g, .2) * step(cover.b, .06) * step(.55, seed.w) * (1. - lawn);
          float keep = max(lawn, rough) * (1. - smoothstep(.05, .5, paved)) * (1. - smoothstep(uRadius * .45, uRadius * .98, d + (seed.z - .5) * uRadius * .3));
          if (keep < .02) return;
          // Mown to a few centimetres, a little longer in patches and wild under the trees.
          float tall = mix(.05, .135, seed.z * .6 + mid.g * .4) * mix(1., 4.2, rough) * keep;
          float c = cos(seed.w * 6.283), s = sin(seed.w * 6.283);
          vec3 p = transformed; mat2 turn = mat2(c, -s, s, c);
          // Blades widen a little with distance so they stay thicker than a pixel instead of sparkling.
          p.xz = turn * (p.xz * mix(.17, .27, seed.z) * mix(1., 1.8, rough) + side.xy * (.0062 + d * .0013));
          p.y *= tall;
          float gust = sin(uWind * 1.7 + at.x * .32 + at.y * .21) + .5 * sin(uWind * 3.7 + at.y * 1.7);
          p.xz += (turn * side.zw * .55 + vec2(.2, .1) * gust * position.y) * tall;
          vec3 turf = mix(vec3(.062, .098, .028), vec3(.165, .205, .070), near.r * .7 + mid.r * .5 - .05);
          turf = mix(turf, vec3(.24, .225, .095), smoothstep(.5, .85, macro.r + mid.g * .35 - .1) * .55);
          turf = mix(turf, vec3(.10, .13, .045), rough);
          // Dark at the root, sunlit at the tip; a few straw blades in every square metre.
          vGrass = turf * mix(.6, 1.85, position.y) * mix(vec3(.86, .92, .84), vec3(1.16, 1.08, .9), fract(seed.w * 7.3 + position.x * 3.));
          vGrass = mix(vGrass, vec3(.30, .26, .12) * mix(.6, 1.2, position.y), step(.94, fract(seed.w * 13.7 + position.z * 2.)) * .7);
          vGrass *= mix(vec3(.13, .16, .17), vec3(1.), mix(1., textureLod(uLight, map, 0.).r, .5)) * (1. - uWet * .3);
          transformed = p + vec3(at.x, .165, at.y);
          vLamp = lampLight(transformed);
          vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.);
          gl_Position = projectionMatrix * mvPosition;`)
      shader.fragmentShader = 'varying vec3 vGrass, vLamp;\n' + shader.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = vGrass;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vLamp;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
    }
    material.customProgramCacheKey = () => 'ssn-grass'
    super(geometry, material)
    this.paved = paved
    this.frustumCulled = false
    this.receiveShadow = true
  }

  update(camera: Camera) { this.visible = camera.position.y < 14 }
  dispose() { this.paved.dispose(); this.geometry.dispose(); this.material.dispose() }
}
