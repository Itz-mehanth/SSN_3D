import { BufferAttribute, BufferGeometry, DoubleSide, MeshBasicMaterial, Vector2, type WebGLRenderer } from 'three'
import type { P2 } from './architecture.ts'
import type { Track } from './amenities.ts'

/** A painted line on a sports ground. `gap` is how far off the nearest line like it runs, for lines that lie side by side. */
export interface GroundLine { points: P2[]; width: number; gap?: number }

/** Lines are cut into pieces this long, so that one running away from the eye widens evenly. */
const piece = 4
/** A line is never drawn thinner than this many pixels; what it loses in width it makes up for in paleness. */
export const thinnest = 1.3
const NONE = 1e4

const cut = (points: P2[]): P2[] => points.flatMap((p, i) => {
  if (!i) return [p]
  const a = points[i - 1], n = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) / piece))
  return Array.from({ length: n }, (_, k): P2 => [a[0] + (p[0] - a[0]) * (k + 1) / n, a[1] + (p[1] - a[1]) * (k + 1) / n])
})

/** Strips along the middles of the lines. How wide they are drawn is left to `groundLineMaterial`, which knows how far off the eye is. */
export function groundLines(lines: GroundLine[], y: number) {
  const position: number[] = [], across: number[] = [], paint: number[] = [], index: number[] = []
  for (const { points, width, gap = NONE } of lines) {
    const line = cut(points), last = line.length - 1, shut = Math.hypot(line[0][0] - line[last][0], line[0][1] - line[last][1]) < 1e-6
    const way = (i: number): P2 => { const a = line[i], b = line[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
    const base = position.length / 3
    line.forEach(([x, z], i) => {
      const before = i ? way(i - 1) : shut ? way(last - 1) : way(0), after = i < last ? way(i) : shut ? way(0) : way(last - 1)
      // The corner is cut along its bisector, so both sides keep their width round it.
      const m: P2 = [-(before[1] + after[1]), before[0] + after[0]], l = Math.hypot(...m) || 1, stretch = Math.min(2, 1 / Math.max(0.5, (m[0] * -after[1] + m[1] * after[0]) / l))
      for (const side of [-1, 1]) { position.push(x, y, z); across.push(m[0] / l * stretch, m[1] / l * stretch, side); paint.push(width / 2, gap) }
      if (i) { const k = base + i * 2; index.push(k - 2, k, k - 1, k - 1, k, k + 1) }
    })
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  g.setAttribute('across', new BufferAttribute(new Float32Array(across), 3))
  g.setAttribute('paint', new BufferAttribute(new Float32Array(paint), 2))
  g.setIndex(index)
  return g
}

/** The lines between the lanes of a track. From far off, where lanes are narrower than a few pixels, every other line gives way, then every other of those, down to the two edges. */
export const laneLines = ({ lanes, outer, inner }: Track, width: number): GroundLine[] => Array.from({ length: lanes + 1 }, (_, k) => {
  const ring = inner.map((p, i) => [0, 1].map((q) => p[q] + (outer[i][q] - p[q]) * k / lanes) as P2), lane = Math.hypot(outer[0][0] - inner[0][0], outer[0][1] - inner[0][1]) / lanes
  let apart = 1; while (apart < lanes && k % (apart * 2) === 0) apart *= 2
  return { points: [...ring, ring[0]], width, gap: k === 0 || k === lanes ? NONE : lane * apart }
})

/**
 * Paint that stays whole from any height. A line of a few centimetres is far thinner than a pixel from above, and smoothing
 * by samples then finds it in one pixel and misses it in the next, which leaves dots. Here a strip is widened to
 * `thinnest` pixels, softened at its edges by how much of a pixel it covers, and made paler the more it was widened.
 */
export function groundLineMaterial(color: string, opacity: number) {
  const pixels = { value: new Vector2(1, 1) }
  const material = new MeshBasicMaterial({ color, side: DoubleSide, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPixels = pixels
    shader.vertexShader = 'attribute vec3 across; attribute vec2 paint; uniform vec2 uPixels; varying float vAcross; varying vec2 vPaint;\n' + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      {
        // How many pixels one metre across the line takes up here, measured square to the line as it is seen: at a slant most of a step to the side goes along it.
        mat4 seen = projectionMatrix * modelViewMatrix; vec2 side = normalize(across.xy); vec4 at = seen * vec4(position, 1.), by = seen * vec4(side.x, 0., side.y, 0.), on = seen * vec4(side.y, 0., -side.x, 0.);
        float w = max(at.w, .05); vec2 aside = (by.xy * w - at.xy * by.w) / (w * w) * .5 * uPixels, ahead = (on.xy * w - at.xy * on.w) / (w * w) * .5 * uPixels;
        float pixel = 1. / max(abs(aside.x * ahead.y - aside.y * ahead.x) / max(length(ahead), 1e-6), 1e-4);
        // One pixel more on each side leaves room for the soft edge.
        float reach = min(max(paint.x, pixel * ${(thinnest / 2).toFixed(3)}) + pixel, paint.x + 14.);
        transformed.xz += across.xy * across.z * reach; vAcross = across.z * reach; vPaint = paint;
      }`)
    shader.fragmentShader = 'varying float vAcross; varying vec2 vPaint;\n' + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      {
        // Lines side by side give way before they run together, and all of them where the ground is seen too flat to hold one.
        float pixel = max(length(vec2(dFdx(vAcross), dFdy(vAcross))), 1e-5), half_ = vPaint.x / pixel, drawn = max(half_, ${(thinnest / 2).toFixed(3)});
        diffuseColor.a *= clamp(drawn + .5 - abs(vAcross) / pixel, 0., 1.) * pow(half_ / drawn, .7) * smoothstep(3.5, 6., vPaint.y / pixel) * (1. - smoothstep(4., 8., pixel));
      }`)
  }
  material.customProgramCacheKey = () => 'ground-line'
  /** The size of what is being drawn into: the screen, the finish, a photo or the mirror of the lake. */
  const measure = (gl: WebGLRenderer) => { const to = gl.getRenderTarget(); if (to) pixels.value.set(to.width, to.height); else gl.getDrawingBufferSize(pixels.value) }
  return { material, measure }
}
