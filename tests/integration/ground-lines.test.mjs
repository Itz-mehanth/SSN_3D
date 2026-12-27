// The painted lines of the sports grounds: whole from any height, and never wider than painted from close by.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { groundLineMaterial, groundLines, laneLines, thinnest } from '../../apps/web/src/world/ground-lines.ts'

const square = [[0, 0], [10, 0], [10, 20], [0, 20], [0, 0]]
const read = (g, name) => { const a = g.getAttribute(name); return Array.from({ length: a.count }, (_, i) => Array.from({ length: a.itemSize }, (_, k) => a.array[i * a.itemSize + k])) }

test('a line is a strip of short pieces about its middle, with whole corners', () => {
  const g = groundLines([{ points: square, width: 0.1 }], 0.2), at = read(g, 'position'), across = read(g, 'across'), paint = read(g, 'paint')
  assert.ok(paint.every(([half]) => Math.abs(half - 0.05) < 1e-6)); assert.ok(at.every((p) => Math.abs(p[1] - 0.2) < 1e-6))
  for (let i = 2; i < at.length; i += 2) assert.ok(Math.hypot(at[i][0] - at[i - 2][0], at[i][2] - at[i - 2][2]) <= 4.001)
  // At a corner both strips meet on the bisector, a line's half width off either side.
  at.forEach((p, i) => { if (p[0] === 10 && p[2] === 0) assert.deepEqual(across[i].slice(0, 2).map((v) => Math.abs(Math.round(v * 1e3) / 1e3)), [1, 1]) })
  // A closed line ends as it began, so no notch is left where it shuts.
  assert.deepEqual(across.at(-1).map((v) => v.toFixed(3)), across[1].map((v) => v.toFixed(3)))
  assert.equal(g.index.count, (at.length / 2 - 1) * 6)
})

test('from far off the lanes of the track give way evenly, and its two edges stay', async () => {
  const { track } = JSON.parse(await readFile(new URL('../../data/campus/amenities.json', import.meta.url), 'utf8')), lines = laneLines(track, 0.07)
  assert.equal(lines.length, 9); const [near, , ...rest] = lines, lane = lines[1].gap
  assert.ok(lane > 1 && lane < 1.4, `${lane}`); assert.ok(near.gap > 1000 && rest.at(-1).gap > 1000)
  assert.deepEqual(lines.slice(1, 8).map((l) => Math.round(l.gap / lane)), [1, 2, 1, 4, 1, 2, 1])
})

test('every painted line of the sports grounds is drawn this way, over a pixel wide', async () => {
  assert.ok(thinnest >= 1 && thinnest <= 2)
  const world = await readFile(new URL('../../apps/web/src/world/world.tsx', import.meta.url), 'utf8'), from = world.indexOf('private buildPitches('), part = world.slice(from, world.indexOf('\n  }\n', from))
  assert.match(part, /groundLines\(lines, 0\.222\)/); assert.match(part, /onBeforeRender = measure/); assert.doesNotMatch(part, /ribbon\(/)
  // The names three.js gives these parts of its shader: were they to change, the lines would go back to dots without a word.
  const { material } = groundLineMaterial('#fff', 1), shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' }
  material.onBeforeCompile(shader); assert.ok(shader.uniforms.uPixels); assert.match(shader.vertexShader, /reach/); assert.match(shader.fragmentShader, /drawn/)
  const { ShaderLib } = await import('three'); assert.ok(ShaderLib.basic.vertexShader.includes('#include <begin_vertex>') && ShaderLib.basic.fragmentShader.includes('#include <color_fragment>'))
})
