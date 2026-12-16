import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join, relative } from 'node:path'
import { campusCar, fixtures, inspectFixture, sha256 } from './fixture-contract.mjs'
import { requireSuccess, root, runCli, scultaCli } from './sculta.mjs'

const publicDir = join(root, 'apps/web/public/world/phase-0')
const vehiclesDir = join(root, 'apps/web/public/world/vehicles')
const reportDir = join(root, 'reports/asset-builds/phase-0')
const packageInfo = JSON.parse(await readFile(join(root, 'node_modules/sculta-3d/package.json'), 'utf8'))
const version = packageInfo.version

async function publish(path, data) {
  const temporaryPath = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(temporaryPath, data)
    await rename(temporaryPath, path)
  } finally {
    await rm(temporaryPath, { force: true })
  }
}

const args = process.argv.slice(2)
if (args.length === 1 && args[0] === '--validate') {
  const manifest = JSON.parse(await readFile(join(publicDir, 'manifest.json'), 'utf8'))
  assert.equal(manifest.isSynthetic, true)
  assert.deepEqual(manifest.fixtures.map(({ id }) => id), fixtures.map(({ id }) => id))
  for (const [index, fixture] of fixtures.entries()) {
    const entry = manifest.fixtures[index]
    assert.match(entry.model, /^[a-z]+-[a-f0-9]{64}\.glb$/)
    const bytes = await readFile(join(publicDir, entry.model))
    assert.equal(entry.model, `${fixture.id}-${sha256(bytes)}.glb`)
    assert.equal(entry.sourceHash, sha256(await readFile(join(root, `tests/fixtures/sculta/${fixture.id}.sculta`))))
    const metrics = await inspectFixture(fixture, bytes, version)
    assert.deepEqual(entry.metrics, metrics)
    console.log(`Validated ${fixture.id}: ${metrics.triangles} triangles`)
  }
  const car = await inspectFixture(campusCar, await readFile(join(vehiclesDir, 'campus-car.glb')), version)
  console.log(`Validated campus car: ${car.triangles} triangles`)
} else {
  if (args.length) throw new Error('Usage: node scripts/build-assets.mjs [--validate]')

  await mkdir(reportDir, { recursive: true })
  await mkdir(publicDir, { recursive: true })
  await mkdir(vehiclesDir, { recursive: true })
  const staging = await mkdtemp(join(reportDir, 'build-'))
  const builds = []
  try {
    for (const fixture of [...fixtures, campusCar]) {
      const source = join(root, fixture.source ?? `tests/fixtures/sculta/${fixture.id}.sculta`)
      const sourceHash = sha256(await readFile(source))
      const glb = join(staging, `${fixture.id}.glb`)
      const png = join(staging, `${fixture.id}.png`)
      const flags = [
        'eval', '--strict', '--scene', '--json', '--out', relative(root, glb),
        '--render', relative(root, png), '--size', '768', relative(root, source),
      ]
      const command = ['node', scultaCli, ...flags]
      const result = runCli(scultaCli, flags)
      const output = JSON.parse(requireSuccess(result, command.join(' ')))
      assert.equal(output.ok, true)
      assert.equal(output.boolean_approximate, false)
      assert.deepEqual(Object.keys(output.parts).sort(), fixture.parts)
      for (const [name, part] of Object.entries(output.parts)) {
        assert.ok(part.watertight && part.consistent_winding && part.non_manifold_edges === 0
          && part.non_manifold_verts === 0 && part.boundary_edges === 0
          && part.degenerate_faces === 0 && part.nan_verts === 0 && part.volume > 0, name)
      }

      const bytes = await readFile(glb)
      const preview = await readFile(png)
      assert.equal(preview.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
      const metrics = await inspectFixture(fixture, bytes, version)
      const contentHash = sha256(bytes)
      const model = fixture === campusCar ? 'campus-car.glb' : `${fixture.id}-${contentHash}.glb`
      builds.push({
        entry: { id: fixture.id, name: fixture.name, description: fixture.description, model, sourceHash, metrics },
        report: { command, scultaVersion: version, nodeVersion: process.version, sourceHash, contentHash, metrics, sculta: output },
        bytes,
        preview,
      })
      console.log(`${fixture.id}: ${metrics.meshes} meshes, ${metrics.triangles} triangles, ${metrics.bytes} bytes`)
    }

    for (const { entry, report, bytes, preview } of builds) {
      await publish(join(entry.id === campusCar.id ? vehiclesDir : publicDir, entry.model), bytes)
      await publish(join(reportDir, `${entry.id}.png`), preview)
      await publish(join(reportDir, `${entry.id}.json`), `${JSON.stringify(report, null, 2)}\n`)
    }
    await publish(join(publicDir, 'manifest.json'), `${JSON.stringify({
      schemaVersion: 1,
      isSynthetic: true,
      fixtures: builds.map(({ entry }) => entry).filter(({ id }) => id !== campusCar.id),
    }, null, 2)}\n`)
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}
