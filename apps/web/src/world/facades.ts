import type { SurfId, V3 } from './mesher.ts'

/**
 * Which kind of front each block carries, and where that was seen. The kinds were studied in public photographs of the campus; no photograph, texture or tracing is stored
 * here. Only the blocks in `photographed` were recognised in a picture. Every other front is an estimate that borrows the kind used by its neighbours.
 *
 * ribbon   low two-storey blocks: wide dark windows between plain piers, open corner bays, a thin lip at the roof
 * classic  Electronics & Communication: a tall parapet over a ledge, a colonnade of paired round columns, giant columns at the ends, shutters standing open
 * block    the long engineering blocks: slits in threes under the roof, wide windows below, a dark coping
 * portal   Shiv Nadar University: pairs of blue panes with a white rail, a doorway four storeys tall round a black granite core
 */
export type Look = 'ribbon' | 'classic' | 'block' | 'portal'
const looks: Record<string, Look> = {
  'way/525641243': 'classic', 'way/765612841': 'classic', 'way/765612857': 'classic', 'way/1435780741': 'ribbon', 'way/1435780742': 'ribbon', 'way/1435780743': 'ribbon',
  'relation/19682649': 'block', 'relation/19682650': 'block', 'way/1435785701': 'block', 'way/1435782882': 'portal', 'estimate/snu-twin': 'portal',
}
/** Buildings whose own front was found in a photograph. */
export const photographed: readonly string[] = ['way/525641243', 'relation/19682650', 'way/1435782882', 'way/1435780747', 'way/1435780748', 'way/765612844', 'way/765612856']
export const lookOf = (id: string, floors: number): Look => looks[id] ?? (floors > 3 ? 'block' : 'ribbon')

/**
 * Skins the shared shader knows besides the ones in mesher.ts.
 * washed: paint below a sill or coping; its pattern height counts metres down from that ledge, so the dirt starts at a real edge.
 * panel: smooth cladding in long courses with a shadow joint, as on the auditorium.
 */
export const Skin = { washed: 12 as number as SurfId, panel: 13 as number as SurfId }

/** Emulsion fades differently on every block: chalk, cream and a cool grey white. */
export const paints: V3[] = [[0.89, 0.875, 0.83], [0.87, 0.83, 0.755], [0.83, 0.835, 0.82], [0.885, 0.855, 0.80], [0.80, 0.79, 0.76]]
