import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { Color } from 'three'
import { leafSky, rigs, skylight } from '../../apps/web/src/world/sky.ts'

const world = (name) => readFile(new URL(`../../apps/web/src/world/${name}`, import.meta.url), 'utf8')
/** What a matt surface looks like on screen, 0 to 1 per channel: sun, sky fill and the light of the sky map, through three.js's ACES curve. */
function seen(rig, albedo, facing, { up = 0, fill = rig.fill } = {}) {
  const share = up * 0.5 + 0.5
  const c = ['r', 'g', 'b'].map((k, i) => albedo[i] * rig.exposure / 0.6 * (rig.sunColor[k] * rig.sunIntensity * facing / Math.PI + (rig.groundFill[k] * (1 - share) + rig.skyFill[k] * share) * fill / Math.PI + (rig.fog[k] * (1 - share) + rig.horizon[k] * share) * rig.environment))
  const mul = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2])
  const a = mul([[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]], c).map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081))
  return mul([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]], a).map((v) => Math.min(1, Math.max(0, v)) ** (1 / 2.2))
}
const light = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
const white = [0.8, 0.8, 0.8], leaf = [0.045, 0.075, 0.025]
/** The same leaf in shade, lit through its back as well. */
const shaded = leaf.map((v) => v * leafSky)

test('leaves stay green in the last sun instead of turning brown', () => {
  const [r, g, b] = seen(rigs.sunset, leaf, 0.6)
  assert.ok(g > r * 0.98 && g > b, [r, g, b].map((v) => v.toFixed(2)).join())
})

test('the last sun is gold, not orange paint: it keeps at least half its green', () => {
  const { r, g, b } = rigs.sunset.sunColor
  assert.ok(g / r > 0.5 && g / r < 0.8, `${(g / r).toFixed(2)}`); assert.ok(b < g * 0.7)
})

test('at sunset the shaded side of a tree can be seen from the air, and stays well below a shaded wall', () => {
  const rig = rigs.sunset, fill = skylight(rig, 86), tree = light(seen(rig, shaded, 0, { up: 0.3, fill })), wall = light(seen(rig, white, 0, { fill }))
  assert.ok(tree > 0.16, `tree ${tree.toFixed(2)}`); assert.ok(wall > tree * 2, `wall ${wall.toFixed(2)}`)
})

test('at sunset a wall in the sun is gold and one in shade is cooler and clearly darker, which gives a block its volume', () => {
  const rig = rigs.sunset, fill = skylight(rig, 86), lit = seen(rig, white, 0.84, { fill }), shade = seen(rig, white, 0, { fill })
  assert.ok(light(lit) - light(shade) > 0.24, `${light(lit).toFixed(2)} against ${light(shade).toFixed(2)}`)
  assert.ok(lit[0] / lit[2] > shade[0] / shade[2] * 1.15, 'warm against cool')
})

test('no wall at night is brighter than the lamps make it: moonlight alone leaves white paint a dim grey blue', () => {
  const rig = rigs.night, lit = seen(rig, white, 0.7), shade = seen(rig, white, 0)
  assert.ok(light(lit) > 0.2 && light(lit) < 0.42, `moonlit ${light(lit).toFixed(2)}`)
  assert.ok(light(shade) > 0.1 && light(shade) < light(lit) * 0.75, `shaded ${light(shade).toFixed(2)}`)
  for (const c of [lit, shade]) assert.ok((c[2] - c[0]) / c[2] < 0.5, `too blue: ${c.map((v) => v.toFixed(2)).join()}`)
})

test('a leaf or petal under a lamp never gives back more light than white paint would', async () => {
  const code = await world('forest.ts')
  assert.ok(/totalEmissiveRadiance \+= min\(diffuseColor\.rgb, vec3\(\.\d+\)\) \* vLamp/.test(code))
  assert.ok(/min\(albedo, vec3\(\.\d+\)\) \* vLamp/.test(code))
})

test('some rooms already have their lights on at sunset, fewer than at night', async () => {
  assert.ok(/float lamp = step\(mix\(\.7\d*, \.42, smoothstep\(\.25, \.9, uRange\.y\)\)/.test(await world('materials.ts')))
  assert.ok(new Color(rigs.sunset.night, 0, 0).r > 0.1)
})

test('walls lose skylight near the ground and under trees, so a block stands on the earth instead of floating', async () => {
  assert.ok(/iblIrradiance \*= ssnOpen/.test(await world('materials.ts')))
})

test('a glazed hall is lit as one room, so its panes never turn into a patchwork', async () => {
  assert.ok(/lamp = mix\(lamp, \.\d+ \* uRange\.y, hall\)/.test(await world('materials.ts')))
})

test('without the finishing pass and its grain, the sky is dithered so a smooth night never shows steps', async () => {
  const code = await world('sky.ts'), at = code.indexOf('#include <colorspace_fragment>')
  assert.ok(at > 0 && /#ifdef TONE_MAPPING[\s\S]{0,260}\/ 255\.[\s\S]{0,40}#endif/.test(code.slice(at, at + 420)))
})

test('a_far_window_is_never_a_black_hole: it keeps the mean light of its room, and a pane reflects like two faces of real glass', async () => {
  const { readFile } = await import('node:fs/promises'), code = await readFile(new URL('../../apps/web/src/world/materials.ts', import.meta.url), 'utf8'), glass = code.slice(code.indexOf('export function glassMaterial'), code.indexOf('export function waterMaterial'))
  assert.match(glass, /ssnRoom \+= afar \* \(1\. - near\)/, 'the room goes dark when its details fade')
  const f0 = Number(glass.match(/material\.specularColor = vec3\((\.\d+)\)/)?.[1]); assert.ok(f0 >= 0.07 && f0 <= 0.1, `a pane sends back ${f0} of the light straight on`)
  assert.match(glass, /ssnSag/, 'every pane is perfectly flat')
})
