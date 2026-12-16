import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const scultaCli = 'node_modules/sculta-3d/bin/sculta.mjs'
export const transformCli = 'node_modules/@gltf-transform/cli/bin/cli.js'

export function runCli(cli, args, options = {}) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30_000,
    windowsHide: true,
    ...options,
  })
}

export function requireSuccess(result, command) {
  if (result.error || result.status !== 0) {
    throw new Error(`${command} failed\n${result.error ?? ''}\n${result.stdout ?? ''}\n${result.stderr ?? ''}`)
  }
  return result.stdout.trim()
}
