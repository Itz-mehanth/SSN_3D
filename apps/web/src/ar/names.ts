/** A place on screen: where the top of the building is, in pixels with y upwards, and how wide its name is. */
export interface Mark { x: number; y: number; wide: number }

export const plateHigh = 28, stem = 18
const rungs = 3, sides = [0.5, 0.14, 0.86]
/** What a spot number means: how long the stem is, and how far along the name it stands. */
export const spot = (n: number) => ({ high: stem + Math.floor(n / 3) * (plateHigh + 6), side: sides[n % 3] })
/** The box a name takes up in one of its spots. */
export const plateBox = (m: Mark, n: number) => { const { high, side } = spot(n); return [m.x - m.wide * side, m.y + high, m.x + m.wide * (1 - side), m.y + high + plateHigh] as const }

/**
 * Finds room for the names, the most useful first. A name never covers another name or the top of another named building:
 * it moves to one side or stands on a longer stem instead, and stays away when there is no room at all.
 * `before` is the last answer, kept while it still works so names don't jump about. Returns a spot for each name, or -1 for a name left out.
 */
export function placeNames(marks: readonly Mark[], before: readonly number[] = []): number[] {
  const kept: { box: readonly number[]; m: Mark }[] = []
  return marks.map((m, i) => {
    const last = before[i] ?? 0, order = [...new Set([Math.max(0, last), ...Array.from({ length: rungs * 3 }, (_, k) => k)])], gap = last < 0 ? 12 : 4
    const found = order.find((n) => {
      const b = plateBox(m, n), hides = (box: readonly number[], x: number, y: number) => x > box[0] - 5 && x < box[2] + 5 && y > box[1] - 5 && y < box[3] + 5
      // A stem may not run through a name, whichever of the two came first.
      const crosses = (box: readonly number[], of: Mark, foot: number) => of.x > box[0] - 2 && of.x < box[2] + 2 && of.y < box[3] && foot > box[1]
      return kept.every(({ box, m: o }) => (b[0] - gap > box[2] || b[2] + gap < box[0] || b[1] - gap > box[3] || b[3] + gap < box[1])
        && !hides(b, o.x, o.y) && !hides(box, m.x, m.y) && !crosses(box, m, b[1]) && !crosses(b, o, box[1]))
    }) ?? -1
    if (found >= 0) kept.push({ box: plateBox(m, found), m })
    return found
  })
}
