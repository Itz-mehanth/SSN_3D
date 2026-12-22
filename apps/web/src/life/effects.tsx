import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, LineSegments, Mesh, MeshStandardMaterial, BoxGeometry, NormalBlending,
  PlaneGeometry, Points, ShaderMaterial, Sprite, SpriteMaterial, SRGBColorSpace, Vector3,
} from 'three'
import { rides } from '../rides'
import type { Jobs, Marker } from './jobs'
import { live } from './live'

const fade = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }'

function sign(text: string) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!, font = '700 44px "Instrument Sans Variable", "Segoe UI", sans-serif'
  c.font = font; canvas.width = Math.ceil(c.measureText(text).width) + 56; canvas.height = 92
  c.font = font; c.fillStyle = '#12305c'; c.beginPath(); c.roundRect(0, 0, canvas.width, 78, 14); c.fill(); c.fillStyle = '#f2b705'; c.fillRect(0, 66, canvas.width, 12); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillText(text, canvas.width / 2, 34)
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace
  const sprite = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, fog: false })); sprite.scale.set(canvas.width / canvas.height * 0.95, 0.95, 1); sprite.position.y = 3.6
  return sprite
}

/** Ground rings and light columns at jobs, pick-up points and checkpoints. */
export function Markers({ jobs, height }: { jobs: Jobs; height: (x: number, z: number) => number }) {
  const parts = useMemo(() => {
    const root = new Group(), uniforms = { uColor: { value: new Color('#ffc21a') }, uTime: { value: 0 } }
    const column = (color: string, strength: number) => new ShaderMaterial({ uniforms: { ...uniforms, uColor: { value: new Color(color) }, uStrength: { value: strength } }, vertexShader: fade, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, fog: false, toneMapped: false,
      fragmentShader: 'varying vec2 vUv; uniform vec3 uColor; uniform float uTime, uStrength; void main() { float a = pow(1. - vUv.y, 2.2) * (.75 + .25 * sin(vUv.y * 26. - uTime * 3.)); gl_FragColor = vec4(uColor * uStrength, a); }' })
    const disc = new ShaderMaterial({ uniforms, vertexShader: fade, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -40, fog: false, toneMapped: false,
      // Kerbstone blocks in yellow and black, turning slowly.
      fragmentShader: 'varying vec2 vUv; uniform vec3 uColor; uniform float uTime; void main() { vec2 p = vUv * 2. - 1.; float r = length(p), a = atan(p.y, p.x) / 6.2832 + uTime * .02; float ring = smoothstep(.84, .86, r) * smoothstep(1., .98, r), block = step(.5, fract(a * 14.)); vec3 c = mix(vec3(.02), uColor, block); gl_FragColor = vec4(c, ring * .95 + smoothstep(.86, .2, r) * .0 + step(r, .84) * .1); }' })
    const strong = column('#ffd21f', 0.62), pale = column('#ffffff', 0.3), tube = new CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0), flat = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    const card = new BoxGeometry(0.34, 0.5, 0.02), white = new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.35 }), blue = new MeshStandardMaterial({ color: '#174a8c', emissive: '#174a8c', emissiveIntensity: 0.4 })
    const pool = Array.from({ length: 8 }, () => {
      const g = new Group(), col = new Mesh(tube, strong), ring = new Mesh(flat, disc), item = new Group(), top = new Mesh(new BoxGeometry(0.345, 0.13, 0.024), blue)
      top.position.y = 0.19; item.add(new Mesh(card, white), top); item.position.y = 1.05; col.renderOrder = 5; ring.renderOrder = 4; g.add(col, ring, item); g.visible = false; root.add(g); return { g, col, ring, item }
    })
    const signs = new Map(jobs.offers.map((o) => { const s = sign(o.info.title); s.visible = false; root.add(s); return [o.info.id, s] as const }))
    return { root, pool, signs, uniforms, strong, pale, dispose: () => { [strong, pale, disc, tube, flat, card, white, blue].forEach((x) => x.dispose()); pool.forEach((p) => p.item.children.forEach((c) => (c as Mesh).geometry.dispose())); signs.forEach((s) => { s.material.map?.dispose(); s.material.dispose() }) } }
  }, [jobs])
  useEffect(() => () => parts.dispose(), [parts])
  useFrame(({ camera }, dt) => {
    parts.uniforms.uTime.value += dt
    const t = parts.uniforms.uTime.value
    parts.pool.forEach((p, i) => {
      const m: Marker | undefined = jobs.markers[i]; p.g.visible = Boolean(m); if (!m) return
      p.g.position.set(m.x, height(m.x, m.z) + 0.03, m.z)
      const item = m.kind === 'item'; p.item.visible = item; p.item.rotation.y = t * 2; p.item.position.y = 1.05 + Math.sin(t * 2.4) * 0.1; p.ring.visible = !item && m.kind !== 'next'
      p.col.material = m.kind === 'next' ? parts.pale : parts.strong; const r = item ? 0.42 : m.radius; p.col.scale.set(r, m.kind === 'job' ? 2.1 : item ? 3.4 : 9, r); p.ring.scale.set(r, 1, r)
    })
    for (const [id, s] of parts.signs) { const m = jobs.markers.find((k) => k.kind === 'job' && k.id === id); s.visible = Boolean(m) && Math.hypot(m!.x - camera.position.x, m!.z - camera.position.z) < 75; if (m) s.position.set(m.x, height(m.x, m.z) + 3.1, m.z) }
  })
  return <primitive object={parts.root} dispose={null} />
}

/** Rubber on the road and smoke in the air, both kept in fixed-size buffers. */
export function TyreMarks({ height }: { height: (x: number, z: number) => number }) {
  const parts = useMemo(() => {
    const quads = 220, geometry = new BufferGeometry(), place = new Float32Array(quads * 12), born = new Float32Array(quads * 4).fill(-99), index = new Uint16Array(quads * 6)
    for (let i = 0; i < quads; i++) index.set([0, 1, 2, 0, 2, 3].map((k) => k + i * 4), i * 6)
    geometry.setAttribute('position', new BufferAttribute(place, 3).setUsage(DynamicDrawUsage)); geometry.setAttribute('born', new BufferAttribute(born, 1).setUsage(DynamicDrawUsage)); geometry.setIndex(new BufferAttribute(index, 1))
    const time = { value: 0 }, light = { value: 1 }
    const marks = new Mesh(geometry, new ShaderMaterial({ uniforms: { time }, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30,
      vertexShader: 'attribute float born; varying float vA; uniform float time; void main() { vA = .5 * (1. - smoothstep(6., 22., time - born)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(.012, .012, .014, vA); }' }))
    marks.frustumCulled = false; marks.renderOrder = 3
    const puffs = 56, cloud = new BufferGeometry(), at = new Float32Array(puffs * 3), info = new Float32Array(puffs * 4).fill(-99)
    cloud.setAttribute('position', new BufferAttribute(at, 3).setUsage(DynamicDrawUsage)); cloud.setAttribute('info', new BufferAttribute(info, 4).setUsage(DynamicDrawUsage))
    const smoke = new Points(cloud, new ShaderMaterial({ uniforms: { time, light }, transparent: true, depthWrite: false, blending: NormalBlending,
      vertexShader: 'attribute vec4 info; varying float vA; varying float vDust; uniform float time; void main() { float age = (time - info.x) / info.y; vA = age < 0. || age > 1. ? 0. : (1. - age) * smoothstep(0., .12, age) * info.z; vDust = info.w; vec3 p = position + vec3(0., age * 1.1, 0.); vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = vA > 0. ? (90. + age * 520.) / max(1., -v.z) * 2.2 : 0.; }',
      fragmentShader: 'varying float vA; varying float vDust; uniform float light; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(mix(vec3(.82, .83, .85), vec3(.62, .46, .3), vDust) * light, vA * smoothstep(1., .1, r)); }' }))
    smoke.frustumCulled = false; smoke.renderOrder = 6
    return { marks, smoke, time, light, state: { quad: 0, puff: 0, last: [null, null] as (null | [number, number, number, number])[], since: 0 } }
  }, [])
  useEffect(() => () => { for (const o of [parts.marks, parts.smoke]) { o.geometry.dispose(); (o.material as ShaderMaterial).dispose() } }, [parts])
  useFrame((_, dt) => {
    const { state, time } = parts, p = live.player; time.value += dt; state.since += dt; parts.light.value = live.night ? 0.16 : 1 - live.rain * 0.35
    const spec = rides[p.body], sliding = p.mode === 'car' && Math.abs(p.speed) > 2.2 && (Math.abs(p.slip) > 0.16 || p.handbrake), grass = height(p.x, p.z) <= 0.175, dusty = p.mode === 'car' && grass && Math.abs(p.speed) > 4 && live.rain < 0.3
    const puff = (x: number, z: number, strength: number, dust: number) => { const i = state.puff++ % 56, at = parts.smoke.geometry.getAttribute('position') as BufferAttribute, info = parts.smoke.geometry.getAttribute('info') as BufferAttribute; at.setXYZ(i, x + (Math.random() - 0.5) * 0.4, height(x, z) + 0.2, z + (Math.random() - 0.5) * 0.4); info.setXYZW(i, time.value, 0.8 + Math.random() * 0.7, strength, dust); at.needsUpdate = info.needsUpdate = true }
    ;[-1, 1].forEach((side, k) => {
      const back = spec.length * 0.32, half = spec.width / 2 - 0.12, x = p.x - Math.sin(p.yaw) * back + Math.cos(p.yaw) * half * side, z = p.z - Math.cos(p.yaw) * back - Math.sin(p.yaw) * half * side
      if (!sliding || grass || live.rain > 0.5) { state.last[k] = null } else {
        const now: [number, number, number, number] = [x + Math.cos(p.yaw) * 0.085, z - Math.sin(p.yaw) * 0.085, x - Math.cos(p.yaw) * 0.085, z + Math.sin(p.yaw) * 0.085], old = state.last[k]
        if (!old) state.last[k] = now
        else if (Math.hypot(now[0] - old[0], now[1] - old[1]) > 0.22) { const i = state.quad++ % 220, at = parts.marks.geometry.getAttribute('position') as BufferAttribute, born = parts.marks.geometry.getAttribute('born') as BufferAttribute, y = height(x, z) + 0.012; at.setXYZ(i * 4, old[0], y, old[1]); at.setXYZ(i * 4 + 1, old[2], y, old[3]); at.setXYZ(i * 4 + 2, now[2], y, now[3]); at.setXYZ(i * 4 + 3, now[0], y, now[1]); for (let j = 0; j < 4; j++) born.setX(i * 4 + j, time.value); at.needsUpdate = born.needsUpdate = true; state.last[k] = now }
      }
      if (state.since > 0.05 && (sliding || dusty)) puff(x, z, sliding && !grass ? 0.34 : 0.3, grass ? 1 : 0)
    })
    if (state.since > 0.05) state.since = 0
  })
  return <><primitive object={parts.marks} dispose={null} /><primitive object={parts.smoke} dispose={null} /></>
}

/** Rain that stays put in the world while the camera moves through it, in one draw call. */
export function Rain({ count }: { count: number }) {
  const parts = useMemo(() => {
    const seed = new Float32Array(count * 6), end = new Float32Array(count * 2), uniforms = { time: { value: 0 }, eye: { value: new Vector3() }, amount: { value: 0 }, tone: { value: 1 } }
    for (let i = 0; i < count; i++) { const r = [Math.random(), Math.random(), Math.random()]; seed.set([...r, ...r], i * 6); end[i * 2 + 1] = 1 }
    const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(seed, 3)); geometry.setAttribute('end', new BufferAttribute(end, 1))
    const streaks = new LineSegments(geometry, new ShaderMaterial({ uniforms, transparent: true, depthWrite: false,
      vertexShader: `attribute float end; varying float vA; uniform float time, amount; uniform vec3 eye;
        void main() { vec3 box = vec3(30., 15., 30.), fall = vec3(1.6, -17., .7) * (.85 + position.x * .3);
          vec3 p = (fract(position + fall * time / box - eye / box) - .5) * box + eye - fall * end * .028;
          vA = step(position.y * .999, amount) * (1. - end * .8); vec4 v = viewMatrix * vec4(p, 1.); vA *= smoothstep(.4, 2.2, -v.z) * smoothstep(16., 7., -v.z); if (p.y < .2) vA = 0.; gl_Position = projectionMatrix * v; }`,
      fragmentShader: 'varying float vA; uniform float tone; void main() { gl_FragColor = vec4(vec3(.8, .87, .94) * tone, vA * .42); }' }))
    const drops = Math.round(count / 3), rings = new BufferGeometry(), at = new Float32Array(drops * 3); for (let i = 0; i < at.length; i++) at[i] = Math.random(); rings.setAttribute('position', new BufferAttribute(at, 3))
    const splashes = new Points(rings, new ShaderMaterial({ uniforms, transparent: true, depthWrite: false,
      vertexShader: `varying float vAge; varying float vA; uniform float time, amount; uniform vec3 eye; void main() { float life = time * 2.6 + position.y * 7.; vAge = fract(life); vec2 cell = fract(position.xz + floor(life) * vec2(.37, .71));
          vec2 g = (fract(cell - eye.xz / 22.) - .5) * 22. + eye.xz; vec4 v = viewMatrix * vec4(g.x, .235, g.y, 1.); vA = step(position.y, amount) * smoothstep(14., 5., -v.z); gl_Position = projectionMatrix * v; gl_PointSize = (18. + vAge * 60.) / max(1., -v.z); }`,
      fragmentShader: 'varying float vAge; varying float vA; uniform float tone; void main() { vec2 p = (gl_PointCoord - .5) * vec2(2., 4.6); float r = length(p); float ring = smoothstep(.2, .0, abs(r - .75)); gl_FragColor = vec4(vec3(.85, .9, .95) * tone, ring * (1. - vAge) * vA * .4); }' }))
    streaks.frustumCulled = splashes.frustumCulled = false; streaks.renderOrder = 8; splashes.renderOrder = 7
    return { streaks, splashes, uniforms }
  }, [count])
  useEffect(() => () => { for (const o of [parts.streaks, parts.splashes]) { o.geometry.dispose(); (o.material as ShaderMaterial).dispose() } }, [parts])
  useFrame(({ camera }, dt) => { const { uniforms } = parts; uniforms.time.value += dt; uniforms.eye.value.copy(camera.position); uniforms.amount.value = live.rain; uniforms.tone.value = live.night ? 0.32 : 0.95; parts.streaks.visible = parts.splashes.visible = live.rain > 0.02 })
  return <><primitive object={parts.streaks} dispose={null} /><primitive object={parts.splashes} dispose={null} /></>
}
