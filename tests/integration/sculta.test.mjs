import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fixtures, inspectFixture, sha256 } from '../../scripts/fixture-contract.mjs'
import { requireSuccess, root, runCli, scultaCli } from '../../scripts/sculta.mjs'

const { version } = JSON.parse(await readFile(join(root, 'node_modules/sculta-3d/package.json'), 'utf8'))

for (const fixture of fixtures) {
  test(`strict ${fixture.id} export preserves the geometry and material contract`, async () => {
    const temporary = await mkdtemp(join(tmpdir(), 'ssn-sculta-'))
    try {
      const output = join(temporary, 'fixture.glb')
      const args = ['eval', '--strict', '--scene', '--out', output, `tests/fixtures/sculta/${fixture.id}.sculta`]
      const logs = requireSuccess(runCli(scultaCli, args), args.join(' '))
      assert.equal([...logs.matchAll(/WT=ok NM=0 B=0/g)].length, fixture.parts.length)
      const bytes = await readFile(output)
      const stats = await inspectFixture(fixture, bytes, version)
      assert.equal(stats.meshes, fixture.parts.length)

      requireSuccess(runCli(scultaCli, args), args.join(' '))
      assert.equal(sha256(await readFile(output)), sha256(bytes), 'Re-exported GLB must have identical bytes')
    } finally {
      await rm(temporary, { recursive: true, force: true })
    }
  })
}

test('strict export rejects invalid geometry without emitting a GLB', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'ssn-sculta-invalid-'))
  try {
    const output = join(temporary, 'invalid.glb')
    const result = runCli(scultaCli, ['eval', '--strict', '--out', output, '-'], {
      input: 'invalid = box(4, 2, 0)\n',
    })
    assert.ifError(result.error)
    assert.notEqual(result.status, 0)
    assert.match(`${result.stderr}\n${result.stdout}`, /degenerate|non-manifold|positive|dimension|watertight/i)
    await assert.rejects(readFile(output), { code: 'ENOENT' })
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
})
