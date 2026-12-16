import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { requireSuccess, root, runCli, scultaCli, transformCli } from './sculta.mjs'

const [major, minor] = process.versions.node.split('.').map(Number)
assert.ok(major === 22 && minor >= 12, 'Use Node.js 22.12 or later in the Node 22 series.')
console.log(`Node ${process.version} · ${process.platform} ${process.arch}`)
console.log(process.env.npm_config_user_agent ?? 'Invoke through npm run doctor to show the npm version.')

const { devDependencies } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
for (const [cli, expected] of [[scultaCli, devDependencies['sculta-3d']], [transformCli, devDependencies['@gltf-transform/cli']]]) {
  const version = requireSuccess(runCli(cli, ['--version']), `node ${cli} --version`)
  assert.equal(version.split(/\s+/).at(-1), expected)
  console.log(`${cli}: ${version}`)
}

const spec = requireSuccess(runCli(scultaCli, ['spec']), `node ${scultaCli} spec`)
assert.match(spec, /Sculta-Pipe \(Z-up/)
console.log('Sculta language specification is available. Run npm run test:e2e for the browser WebGL check.')
