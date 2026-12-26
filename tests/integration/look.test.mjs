import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import test from 'node:test'
import { buildSpecies, speciesModels } from '../../apps/web/src/world/tree-models.ts'

const world = (name) => readFile(new URL(`../../apps/web/src/world/${name}`, import.meta.url), 'utf8')

test('bark is never stretched along a stem', () => {
  for (const [name, { height, crown }] of Object.entries(speciesModels)) for (const detail of [0, 1]) {
    const g = buildSpecies(name, detail), p = g.getAttribute('position'), uv = g.getAttribute('uv'), index = g.index.array
    const at = (i) => [p.getX(i) * crown, p.getY(i) * height, p.getZ(i) * crown]
    for (let i = 0; i < index.length; i += 3) for (const [a, b] of [[index[i], index[i + 1]], [index[i], index[i + 2]]]) {
      // The bottom row of the atlas, first two columns, is bark.
      if (uv.getY(a) > 0.25 || uv.getX(a) > 0.5) continue
      if (Math.abs(uv.getX(a) - uv.getX(b)) > 1e-4) continue
      const metres = Math.hypot(...at(a).map((v, k) => v - at(b)[k])), pictures = Math.abs(uv.getY(a) - uv.getY(b)) * 4
      if (metres > 0.3) assert.ok(pictures / metres > 0.28 && pictures / metres < 0.4, `${name} ${detail}: ${metres.toFixed(2)} m of stem shows ${pictures.toFixed(2)} of the bark picture`)
    }
  }
})

test('bushes stand on the ground instead of hovering', () => {
  const bushes = Object.entries(speciesModels).filter(([, { shrub, hedge }]) => shrub || hedge)
  assert.ok(bushes.length >= 5)
  for (const [name] of bushes) for (const shape of ['position', 'shapeB', 'shapeC']) {
    // The corners of a leaf card are transparent, so only the middle of each triangle counts. Bark does not.
    const g = buildSpecies(name, 0), p = g.getAttribute(shape), uv = g.getAttribute('uv'), index = g.index.array, middles = []
    for (let i = 0; i < index.length; i += 3) if (uv.getY(index[i]) > 0.25 || uv.getX(index[i]) > 0.5) middles.push((p.getY(index[i]) + p.getY(index[i + 1]) + p.getY(index[i + 2])) / 3)
    assert.ok(middles.filter((y) => y < 0.3).length / middles.length > 0.12, `${name} ${shape} has no leaves near the ground`)
  }
})

test('crown colour is read in three dimensions, so it cannot smear into streaks', async () => {
  const forest = await world('forest.ts')
  assert.match(forest, /float leafNoise\(vec3 p\)/)
  assert.doesNotMatch(forest, /leafNoise\(vec2/)
})

test('stars stay behind the clouds', async () => assert.match(await world('sky.ts'), /float st = .*cloudy/))

test('photos, clips and the opening are drawn through the same finish as the screen', async () => {
  for (const file of ['../keepsake.tsx', 'reveal.tsx']) assert.doesNotMatch(await world(file), /gl\.render\(scene, camera\)/, file)
})

test('the opening draws its blueprint from the depth the campus was really drawn with', async () => {
  // The finish draws into a picture of its own, so the depth of the target it is handed stays empty: all sky, and no lines.
  const source = await world('finish.tsx'), from = source.indexOf('export function drawFrame('), code = stripTypeScriptTypes(source.slice(from, source.indexOf('\n}', from) + 2)).replace('export ', '')
  const gl = { setRenderTarget() {}, render() {} }, target = { depthTexture: 'of the target' }
  const drawFrame = (finish) => new Function('active', `${code}; return drawFrame`)(new Map(finish ? [[gl, finish]] : []))
  assert.equal(drawFrame({ render: () => 'of the finish' })(gl, {}, {}, target), 'of the finish')
  assert.equal(drawFrame()(gl, {}, {}, target), 'of the target', 'low graphics have no finish')
  assert.match(source.slice(source.indexOf('  render(scene'), source.indexOf('  dispose()')), /return this\.target\.depthTexture/)
  assert.match(await world('reveal.tsx'), /tDepth\.value = drawFrame\(gl, scene, camera, target\)/)
})

test('world pictures stay light: phones load under 2.2 MB, everyone under 2.8 MB', async () => {
  const kilobytes = async (names) => (await Promise.all(names.map(async (n) => (await stat(new URL(`../../apps/web/public/world-art/${n}.webp`, import.meta.url))).size))).reduce((a, b) => a + b, 0) / 1024
  const shared = await kilobytes(['asphalt', 'paving', 'ground-detail', 'water-n', 'lawn', 'soil', 'litter', 'clouds', 'walls'])
  assert.ok(shared + await kilobytes(['foliage-1k']) < 2200); assert.ok(shared + await kilobytes(['foliage']) < 2800)
})
