import { mkdir, mkdtemp, readFile, rename, rm, rmdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { validateBytes } from 'gltf-validator'
import { requireSuccess, runCli, scultaCli } from './sculta.mjs'

const models = ['campus-bicycle', 'campus-motorcycle']
const output = 'apps/web/public/world/vehicles'
const report = 'reports/asset-builds/phase-0'
await mkdir(output, { recursive: true })
await mkdir(report, { recursive: true })

const staging = await mkdtemp(`${report}/.rideables-`)
try {
  for (const model of models) {
    const source = `assets/source/sculta/props/${model}.sculta`
    const temporary = `${staging}/${model}.glb`
    const args = ['eval', '--strict', '--scene', '--out', temporary, '--render', `${staging}/${model}.png`, source]
    requireSuccess(runCli(scultaCli, args), model)
    const bytes = await readFile(temporary)
    const validation = await validateBytes(new Uint8Array(bytes))
    if (validation.issues.numErrors || validation.issues.numWarnings) {
      throw new Error(`${model} glTF validation failed: ${JSON.stringify(validation.issues)}`)
    }
    const hash = createHash('sha256').update(bytes).digest('hex')
    console.log(`${model}.glb ${bytes.length} bytes SHA-256 ${hash}`)
  }
  for (const model of models) {
    await rename(`${staging}/${model}.glb`, `${output}/${model}.glb`)
    await rename(`${staging}/${model}.png`, `${report}/${model}.png`)
  }
} finally {
  for (const model of models) {
    await rm(`${staging}/${model}.glb`, { force: true })
    await rm(`${staging}/${model}.png`, { force: true })
  }
  await rmdir(staging)
}
