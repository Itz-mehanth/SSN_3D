// Where walks and roads cross the open channels, so each crossing gets a cover and the rest stays open.
export const lengths = (line) => { let run = 0; return line.map((p, i) => (run += i ? Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0)) }
export function along(line, s) {
  const at = lengths(line); let i = 1
  while (i < line.length - 1 && at[i] < s) i++
  const [a, b] = [line[i - 1], line[i]], l = at[i] - at[i - 1], t = (s - at[i - 1]) / l
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l }
}
const gap = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) }
/** Lengths along the channel, from and to, that lie under a route. A route running alongside is not a crossing. */
export function crossings({ line, half }, routes) {
  const total = lengths(line).at(-1), spans = []
  for (const route of routes) for (const path of route.lines) for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (l < 0.01) continue
    let from = null
    for (let s = 0; s <= total + 0.25; s += 0.25) {
      const p = along(line, Math.min(s, total)), alongside = Math.abs((b[0] - a[0]) * p.dx + (b[1] - a[1]) * p.dz) / l > 0.9
      const under = s <= total && !alongside && [-1, -0.5, 0, 0.5, 1].some((k) => gap(p.x - p.dz * half * k, p.z + p.dx * half * k, a, b) < route.widthM / 2 + 0.6)
      if (under) from ??= s; else if (from !== null) { spans.push([from, s, route.id]); from = null }
    }
  }
  const merged = []
  for (const [a, b, id] of spans.sort((p, q) => p[0] - q[0])) { const last = merged.at(-1); if (last && a - last.to < 2) { last.to = Math.max(last.to, b); if (!last.routes.includes(id)) last.routes.push(id) } else merged.push({ from: a, to: b, routes: [id] }) }
  return merged
}
/** A drain with a lid is walked on all the way: slabs everywhere but under the roads that pass over it. */
export function lid(channel, routes) {
  const covers = []; let from = 0
  for (const cut of crossings(channel, routes.filter((r) => r.kind === 'road'))) { if (cut.from > from) covers.push({ from, to: cut.from, routes: [] }); from = cut.to }
  const total = lengths(channel.line).at(-1); if (total > from + 0.3) covers.push({ from, to: total, routes: [] })
  return covers
}
