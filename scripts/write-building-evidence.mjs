// Writes docs/building-evidence.md from the building registers: which buildings are certain, which are only seen from above, and which nobody has named.
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { photographed } from '../apps/web/src/world/facades.ts'

const json = async (f) => JSON.parse(await readFile(new URL(`../${f}`, import.meta.url), 'utf8'))
export const register = async () => (await Promise.all(['north-east', 'west-centre', 'hostels'].map((n) => json(`data/campus/building-register/${n}.json`)))).flatMap((r) => r.buildings)
const fromAbove = (e) => e.evidence.some((v) => /Esri/.test(v.source)), inPhoto = (e) => photographed.includes(e.id) || e.evidence.some((v) => /photograph|project page/i.test(v.source))
const groups = [
  ['Real, named, and its look follows a photograph', 'A dated photograph of the front was found and followed. Parts a photograph does not show are still estimates.', (e) => e.name && inPhoto(e)],
  ['Real and named, but only seen from above', 'Place, outline and roof come from satellite pictures and the name from a listing, a map or a student. Windows, doors and wall colours are estimates.', (e) => e.name && fromAbove(e)],
  ['Real, but nobody has told us its name', 'The roof is plainly there in dated pictures. The front is an estimate.', (e) => !e.name],
  ['Not seen in any picture', 'Only a listing or a student places it here.', () => true],
]
export async function evidenceList() {
  const { buildings } = await json('apps/web/public/world/phase-1/world.json'), known = new Map((await register()).map((e) => [e.id, e])), left = new Set(buildings.map((b) => known.get(b.id)).filter(Boolean))
  const parts = groups.map(([title, about, test]) => { const list = [...left].filter(test); for (const e of list) left.delete(e); return { title, about, list: list.sort((a, b) => (a.name ?? a.kind).localeCompare(b.name ?? b.kind, 'en') || a.id.localeCompare(b.id, 'en')) } })
  const cell = (t) => String(t).replaceAll('|', '/')
  return `# Is every building real?\n\nWritten by \`node scripts/write-building-evidence.mjs\` from \`data/campus/building-register/\`. Do not edit by hand.\n\n${buildings.length} buildings are drawn on campus.\n\n| How well it is known | Buildings |\n|---|---|\n${parts.map((p) => `| ${p.title} | ${p.list.length} |`).join('\n')}\n${parts.map((p) => `\n## ${p.title}\n\n${p.about}\n\n| Building | Id | Evidence | Still to ask |\n|---|---|---|---|\n${p.list.map((e) => `| ${cell(e.name ?? `Unnamed: ${e.kind}`)} | \`${e.id}\` | ${e.evidence.map((v) => cell(`${v.what} (${v.source}, ${v.date})`)).join('; ')} | ${cell(e.question ?? '')} |`).join('\n')}\n`).join('')}`
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await writeFile(new URL('../docs/building-evidence.md', import.meta.url), await evidenceList())
