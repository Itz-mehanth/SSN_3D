/**
 * The clock tower at night: four floodlights throw their light up the shaft. The light is worked out once for each face and laid over it,
 * so nothing else on the campus pays for it and the pool below stays dark. Step lamps are single points of warm light. Strips of blue light stand in the four corner slots.
 */
import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, Points, PointsMaterial, ShaderMaterial, BoxGeometry, MeshBasicMaterial, type Texture } from 'three'
import type { P2 } from './architecture.ts'
import { floods, plazaTop, slabProfile, slabs, slotLights, stepLamps } from './clock-tower.ts'
import type { V3 } from './mesher.ts'

/** Light from the four floods at a point `[x, y, z]` from the tower's middle, on a face looking along `n`. About 1 at the brightest. */
export function floodlight([x, y, z]: V3, n: V3) {
  let sum = 0
  for (const f of floods) {
    const dx = f.x - x, dy = f.y - y, dz = f.z - z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2), facing = (n[0] * dx + n[1] * dy + n[2] * dz) / d
    if (facing <= 0) continue
    // Each lamp is aimed two fifths of the way up; its beam is about 50 degrees across.
    const ax = -f.x, ay = 8.4, az = -f.z, al = Math.hypot(ax, ay, az), along = -(dx * ax + dy * ay + dz * az) / d / al
    sum += facing * Math.max(0, Math.min(1, (along - 0.72) / 0.24)) ** 1.5 * 60 / d2
  }
  return sum
}

export function towerLight(at: P2, halo: Texture) {
  const position: number[] = [], strength: number[] = [], normal: number[] = [], index: number[] = [], rows = slabProfile(34)
  const put = (p: V3, n: V3, s: number) => { position.push(...p); normal.push(...n); strength.push(s); return position.length / 3 - 1 }
  for (const { p, n } of slabs(at)) {
    const strip = (points: [V3, V3, V3][]) => points.forEach(([a, b, q], i) => { const s = (v: V3) => floodlight([v[0] - at[0], v[1], v[2] - at[1]], q); put(a, q, s(a)); const k = put(b, q, s(b)); if (i) index.push(k - 3, k - 2, k, k - 3, k, k - 1) })
    const face = (r: typeof rows[number]) => n(r.n[0], r.n[1], 0)
    for (const [from, to] of [[-1, 0], [0, 1]]) strip(rows.map((r) => [p(r.out + 0.03, r.y, r.half * from), p(r.out + 0.03, r.y, r.half * to), face(r)]))
    for (const s of [-1, 1]) strip(rows.map((r) => [p(r.out, r.y, s * (r.half + 0.015)), p(Math.max(1.04, r.out - r.n[0] * 0.46), r.y - r.n[1] * 0.46, s * (r.half + 0.015)), n(0, 0, s)]))
  }
  // A faint shaft of lit air stands in front of each lamp.
  for (const f of floods) {
    const from: V3 = [at[0] + f.x, f.y, at[1] + f.z], to: V3 = [-f.x * 0.92, 11.5, -f.z * 0.92], sides = 14, side: V3 = [Math.sin(f.a), 0, -Math.cos(f.a)], up: V3 = [Math.cos(f.a) * 0.83, 0.55, Math.sin(f.a) * 0.83]
    for (let i = 0; i <= sides; i++) {
      const a = i / sides * Math.PI * 2, o = [0, 1, 2].map((k) => side[k] * Math.cos(a) + up[k] * Math.sin(a)) as V3
      const point = (t: number, r: number): V3 => [from[0] + to[0] * t + o[0] * r, from[1] + to[1] * t + o[1] * r, from[2] + to[2] * t + o[2] * r]
      put(point(0, 0.2), o, -0.06); const k = put(point(1, 2.1), o, -0.0001); if (i) index.push(k - 3, k - 2, k, k - 3, k, k - 1)
    }
  }
  const geometry = new BufferGeometry(); geometry.setIndex(index)
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3)); geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3)); geometry.setAttribute('strength', new Float32BufferAttribute(strength, 1))
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    uniforms: { uOn: { value: 0 }, uTint: { value: new Color('#f4f3ea') } },
    vertexShader: 'attribute float strength; varying float vS; varying vec3 vN, vV, vP; void main() { vec4 v = modelViewMatrix * vec4(position, 1.); vS = strength; vP = position; vN = normalMatrix * normal; vV = -v.xyz; gl_Position = projectionMatrix * v; }',
    fragmentShader: /* glsl */ `uniform float uOn; uniform vec3 uTint; varying float vS; varying vec3 vN, vV, vP;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float noise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main() {
        float lit = vS < 0. ? -vS * pow(abs(dot(normalize(vN), normalize(vV))), 2.) : vS * (.62 + .26 * noise(vP * vec3(1.3, .5, 1.3)) + .18 * noise(vP * 7.));
        gl_FragColor = vec4(uTint * lit * uOn, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const wash = new Mesh(geometry, material); wash.renderOrder = 2; wash.frustumCulled = true
  const points = new BufferGeometry(); points.setAttribute('position', new Float32BufferAttribute(stepLamps().flatMap(([r, y, a]) => [at[0] + Math.cos(a) * (r + 0.06), y, at[1] + Math.sin(a) * (r + 0.06)]), 3))
  const dots = new Points(points, new PointsMaterial({ map: halo, color: '#ffd078', size: 0.62, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false })); dots.renderOrder = 3
  const strips = slabs(at).flatMap(({ p, yaw }) => slotLights.map(({ from, to }) => {
    const strip = new Mesh(new BoxGeometry(0.2, to - from, 0.2).rotateY(yaw), new MeshBasicMaterial({ toneMapped: false }))
    strip.position.set(...p(1.17, (from + to) / 2, 1.17)); return strip
  }))
  const group = new Group(); group.add(wash, dots, ...strips); group.visible = false; group.name = 'tower-light'
  return { group, set: (on: number) => { material.uniforms.uOn.value = on; dots.material.opacity = on; strips.forEach((s, i) => s.material.color.set(slotLights[i % slotLights.length].bright ? '#5f9bff' : '#2f68e6').multiplyScalar(on)); group.visible = on > 0.01 }, dispose: () => { geometry.dispose(); material.dispose(); points.dispose(); dots.material.dispose(); strips.forEach((s) => { s.geometry.dispose(); s.material.dispose() }) }, brightest: Math.max(...strength), top: plazaTop }
}
