import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { root } from './sculta.mjs'

const read = async (name) => JSON.parse(await readFile(join(root, 'data/campus', name), 'utf8'))
/** The hand-kept outlines, with those of one corner joined on: lists grow, and an outline drawn again there replaces the older one. */
export async function readAmenities() {
  const [whole, { note: _, ...corner }] = await Promise.all(['amenities.json', 'canteen-and-courts.json'].map(read))
  for (const [key, value] of Object.entries(corner)) whole[key] = Array.isArray(value) ? [...whole[key] ?? [], ...value] : { ...whole[key], ...value }
  return whole
}
