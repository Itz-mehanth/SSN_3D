import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { root } from './sculta.mjs'

const directory = join(root, 'data/campus')
const sources = JSON.parse(await readFile(join(directory, 'sources.json'), 'utf8'))
const args = process.argv.slice(2)
const importing = args[0] === '--import' && args.length === 3
if (args.length && !importing) {
  throw new Error('Usage: npm run data:fetch [-- --import <map.json> <capture timestamp>] ')
}

async function download() {
  const response = await fetch(sources.osm.endpoint, {
    signal: AbortSignal.timeout(45_000),
    headers: { 'User-Agent': 'SSN-World campus preview (single bounded offline extract)' },
  })
  if (!response.ok) throw new Error(`OpenStreetMap request failed with HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

const bytes = importing ? await readFile(args[1]) : await download()
const capturedAt = importing ? new Date(args[2]).toISOString() : new Date().toISOString()
const map = JSON.parse(bytes.toString('utf8'))
const byId = new Map(map.elements.map((element) => [`${element.type}/${element.id}`, element]))
const boundary = byId.get('way/128920944')
if (boundary?.tags?.wikidata !== 'Q7586280') throw new Error('SSN boundary is missing from the source extract')
const keep = new Set()
function include(key) {
  if (keep.has(key)) return
  const element = byId.get(key)
  if (!element) throw new Error(`OpenStreetMap response omitted ${key}`)
  keep.add(key)
  for (const id of element.nodes ?? []) include(`node/${id}`)
  for (const { type, ref } of element.members ?? []) include(`${type}/${ref}`)
}

include('way/128920944')
for (const anchor of sources.anchors) include(anchor.id)
for (const element of map.elements) {
  const tags = element.tags ?? {}
  if (element.type === 'node') continue
  if (element.type === 'relation' && tags.type !== 'multipolygon') continue
  if (tags.building || tags.highway || tags.leisure === 'pitch'
    || ['water', 'wood'].includes(tags.natural) || tags.landuse === 'grass') {
    include(`${element.type}/${element.id}`)
  }
}

const elements = map.elements.filter(({ type, id }) => keep.has(`${type}/${id}`)).map(({
  type, id, lat, lon, nodes, members, tags, timestamp, version,
}) => ({ type, id, lat, lon, nodes, members, tags, timestamp, version }))
const snapshot = {
  source: sources.osm.endpoint,
  capturedAt,
  license: sources.osm.license,
  attribution: sources.osm.attribution,
  responseSha256: createHash('sha256').update(bytes).digest('hex'),
  elements,
}
const rawDirectory = join(root, 'data/raw')
if (!importing) {
  await mkdir(rawDirectory, { recursive: true })
  await writeFile(join(rawDirectory, `ssn-osm-${snapshot.responseSha256}.json`), bytes)
}
const temporary = join(directory, `osm-${randomUUID()}.tmp`)
try {
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`)
  await rename(temporary, join(directory, 'osm-snapshot.json'))
} finally {
  await rm(temporary, { force: true })
}
console.log(`Stored ${elements.length} map elements from ${capturedAt}.`)
