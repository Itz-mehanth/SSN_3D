import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8')
const headers = Object.fromEntries(JSON.parse(await read('vercel.json')).headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key, h.value]))
const policy = Object.fromEntries(headers['Content-Security-Policy'].split('; ').map((rule) => [rule.split(' ')[0], rule.split(' ').slice(1)]))

test('the page policy allows exactly the inline script that index.html holds', async () => {
  for (const page of ['apps/web/index.html', 'apps/web/ar/index.html', 'apps/web/public/capture/index.html']) {
    const inline = [...(await read(page)).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`)
    // If this fails after editing the opening script, copy the new value into script-src in vercel.json.
    for (const hash of inline) assert.ok(policy['script-src'].includes(hash), `${page} needs ${hash}`)
  }
  for (const loose of ["'unsafe-inline'", "'unsafe-eval'", '*', 'https:']) assert.ok(!policy['script-src'].includes(loose))
  assert.deepEqual(policy['object-src'], ["'none'"])
  assert.deepEqual(policy['base-uri'], ["'none'"])
})

test('the page policy lets the site reach its own multiplayer server', async () => {
  const [, host] = (await read('apps/web/src/multiplayer/supabase-client.ts')).match(/https:\/\/([\w.]+supabase\.co)/)
  assert.ok(policy['connect-src'].includes(`https://${host}`))
  assert.ok(policy['connect-src'].includes(`wss://${host}`))
})

test('no server key is anywhere in the site code or its settings files', async () => {
  const { execFileSync } = await import('node:child_process')
  const files = execFileSync('git', ['ls-files', 'apps', 'scripts', 'supabase', 'docs', '*.json', '*.md'], { cwd: new URL('../../', import.meta.url), encoding: 'utf8' }).split('\n')
  for (const file of files) {
    if (!/\.(ts|tsx|js|mjs|json|html|sql|md|example)$/.test(file) || file === 'package-lock.json') continue
    assert.doesNotMatch(await read(file).catch(() => ''), /sb_secret_\w{8}|"role":\s*"service_role"|postgres(ql)?:\/\/\w+:[^@\s]+@|-----BEGIN [A-Z ]*PRIVATE KEY/, file)
  }
})

test('fakes cannot use up a real player\'s share of messages', async () => {
  const source = await readFile(new URL('../../apps/web/src/multiplayer/network.ts', import.meta.url), 'utf8')
  const receive = source.slice(source.indexOf('private async receive('), source.indexOf('private refreshCard('))
  assert.ok(receive.indexOf('this.allow(sealed.i') > receive.indexOf('await genuine('), 'a sender is counted only after the signature is checked')
})
