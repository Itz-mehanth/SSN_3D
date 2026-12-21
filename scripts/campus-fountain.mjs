import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { dedup, join as joinMeshes, mergeDocuments, meshopt, prune, unpartition } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import { requireSuccess, root, runCli, scultaCli } from './sculta.mjs'
import { refineClockPlanting, refineFountainPlanting } from './fountain-planting.mjs'

export async function compileScenicModel(id) {
  const clock = id === 'clock-tower'
  const source = join(root, 'assets/source/sculta/landmarks', id)
  const architecture = (await readFile(join(source, 'architecture.sculta'), 'utf8'))
    .split(/\r?\n/).filter((line) => !/^(ground|site_lawn|approach_\d+) = /.test(line) &&
      (clock || !/^(water_fall|ripple|splash)_/.test(line)))
  const originalPlanting = (await readFile(join(source, 'landscape.sculta'), 'utf8'))
    .split(/\r?\n/).filter((line) => {
      if (!line.includes(' = ')) return false
      const cluster = /^(?:bougainvillea|drape|vine)_.*_(\d+) = /.exec(line)
      return !cluster || Number(cluster[1]) % 2 === 0
    })
  const landscape = clock ? refineClockPlanting(originalPlanting) : refineFountainPlanting(originalPlanting)

  const temp = await mkdtemp(join(tmpdir(), 'ssn-fountain-'))
  await MeshoptEncoder.ready
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
  const document = new Document()
  const scene = document.createScene(id)
  try {
    // Keep each independent set of planting parts below Sculta's statement limit.
    const batches = clock ? [architecture, landscape] : [architecture, ...Array.from({length:Math.ceil(landscape.length/2000)},(_,i)=>landscape.slice(i*2000,(i+1)*2000))]
    for (const [index, lines] of batches.entries()) {
      assert.ok(lines.length > 0)
      const input = join(temp, `${index}.sculta`)
      const output = join(temp, `${index}.glb`)
      await writeFile(input, ['units("m")', ...lines.filter((line) => !line.startsWith('units('))].join('\n'))
      requireSuccess(runCli(scultaCli, ['eval', '--strict', '--scene', '--out', output, input],
        { maxBuffer: 16 * 1024 * 1024 }), `Strict Sculta export for ${id}`)
      const exported = await io.read(output)
      const compiled = mergeDocuments(document, exported).get(exported.getRoot().listScenes()[0])
      for (const node of compiled.listChildren()) scene.addChild(node)
      compiled.dispose()
    }
    await document.transform(dedup(), joinMeshes({ keepNamed: false }), prune(), unpartition(),
      meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15 }))
    return Buffer.from(await io.writeBinary(document))
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}
