import type { MapDrag } from './world/map-move'

/** What a drag does on the map, and a straight look down from the same spot. */
export function MapMoves({ drag, above, near, onDrag, onAbove }: { drag: MapDrag; above: boolean; near?: string; onDrag: (drag: MapDrag) => void; onAbove: (above: boolean) => void }) {
  const moves = above || drag === 'move'
  return <div className="map-moves">
    {near && <p role="status">Near {near}</p>}
    <div role="group" aria-label="Dragging the map">
      <button type="button" aria-pressed={moves} title="Drag to slide the map. Arrow keys work too" onClick={() => onDrag('move')}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5v15M2.5 10h15M7.8 4.7 10 2.5l2.2 2.2M7.8 15.3l2.2 2.2 2.2-2.2M4.7 7.8 2.5 10l2.2 2.2M15.3 7.8l2.2 2.2-2.2 2.2" /></svg>Move</button>
      <button type="button" aria-pressed={!moves} title="Drag to turn round the middle of the picture" onClick={() => { onDrag('turn'); onAbove(false) }}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16.5 10a6.5 6.5 0 1 1-2-4.7M16.8 2.8v3.4h-3.4" /></svg>Turn</button>
    </div>
    <button type="button" aria-pressed={above} title="Look straight down at this spot" onClick={() => onAbove(!above)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5v9M6.8 8.6l3.2 3.2 3.2-3.2M3 16.5h14" /></svg>From above</button>
  </div>
}
