import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { dedup, join as joinMeshes, mergeDocuments, meshopt, prune, unpartition } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import { requireSuccess, root, runCli, scultaCli } from './sculta.mjs'

export async function compileScenicModel(id) {
  const clock = id === 'clock-tower'
  const source = join(root, 'assets/source/sculta/landmarks', id)
  const architecture = (await readFile(join(source, 'architecture.sculta'), 'utf8'))
    .split(/\r?\n/).filter((line) => !/^(ground|site_lawn|approach_\d+) = /.test(line))
  const landscape = (await readFile(join(source, 'landscape.sculta'), 'utf8'))
    .split(/\r?\n/).filter((line) => {
      if (!line.includes(' = ')) return false
      const cluster = /^(?:bougainvillea|drape|vine)_.*_(\d+) = /.exec(line)
      return !cluster || Number(cluster[1]) % 2 === 0 || (!clock && /^(bougainvillea|drape)_/.test(line) && Number(cluster[1]) % 4 === 1)
    })

  // Reference: thick, uneven bougainvillea masses over the circular pergola.
  if (!clock) {
    for (let i=0;i<landscape.length;i++) {
      const line=landscape[i]
      if (!/^(bougainvillea|drape|vine_leaf)_/.test(line)) continue
      const match=/move\(([-\d.]+),([-\d.]+),([-\d.]+)\)/.exec(line)
      if(!match)continue
      const [x,y,z]=match.slice(1).map(Number),radius=Math.hypot(x,y)
      if(radius<9||radius>14||z<2.5)continue
      const angle=Math.atan2(y,x)
      const swell=.35*Math.sin(angle*9)+.22*Math.cos(angle*17)
      const newRadius=11.55+(radius-11.55)*1.27+swell
      const newZ=z+.14*Math.sin(angle*13)-Math.max(0,newRadius-12.3)*.3
      landscape[i]=line.replace(match[0],`move(${(Math.cos(angle)*newRadius).toFixed(5)},${(Math.sin(angle)*newRadius).toFixed(5)},${newZ.toFixed(5)})`)
        .replace(/scale\(([-\d.]+),([-\d.]+),([-\d.]+)\)/,(_,a,b,c)=>`scale(${(+a*1.3).toFixed(5)},${(+b*1.3).toFixed(5)},${(+c*1.2).toFixed(5)})`)
    }
  }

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
