import proj4 from 'proj4'
import polygonClipping from 'polygon-clipping'

export const metricCrs = 'EPSG:32644'
export const originWgs84 = [80.1961, 12.7522]
proj4.defs(metricCrs, '+proj=utm +zone=44 +datum=WGS84 +units=m +no_defs')
const projection = proj4('EPSG:4326', metricCrs)
export const originEN = projection.forward(originWgs84)

export function toLocal(point) {
  const [easting, northing] = projection.forward(point)
  return [easting - originEN[0], originEN[1] - northing]
}

export function toWgs84([x, z]) {
  return projection.inverse([originEN[0] + x, originEN[1] - z])
}

export const rounded = (point) => point.map((value) => Number(value.toFixed(3)))
export const equal = (a, b) => a[0] === b[0] && a[1] === b[1]

export function signedArea(ring) {
  return ring.slice(1).reduce((area, point, index) => {
    const previous = ring[index]
    return area + previous[0] * point[1] - point[0] * previous[1]
  }, 0) / 2
}

export function pointInRing([x, z], ring) {
  let inside = false
  for (let index = 1; index < ring.length; index++) {
    const [ax, az] = ring[index - 1]
    const [bx, bz] = ring[index]
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside
  }
  return inside
}

function pointInPolygon(point, [outer, ...holes]) {
  return pointInRing(point, outer) && !holes.some((hole) => pointInRing(point, hole))
}

function segmentParameter([ax, az], [bx, bz], [cx, cz], [dx, dz]) {
  const rx = bx - ax
  const rz = bz - az
  const sx = dx - cx
  const sz = dz - cz
  const determinant = rx * sz - rz * sx
  if (Math.abs(determinant) < 1e-9) return undefined
  const t = ((cx - ax) * sz - (cz - az) * sx) / determinant
  const u = ((cx - ax) * rz - (cz - az) * rx) / determinant
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return t
}

export function assertSimpleRing(ring) {
  if (ring.length < 4 || !equal(ring[0], ring.at(-1)) || Math.abs(signedArea(ring)) < 1) {
    throw new Error('Invalid campus boundary ring')
  }
  for (let i = 1; i < ring.length; i++) {
    for (let j = i + 2; j < ring.length; j++) {
      if (i === 1 && j === ring.length - 1) continue
      if (segmentParameter(ring[i - 1], ring[i], ring[j - 1], ring[j]) !== undefined) {
        throw new Error(`Campus boundary crosses itself at edges ${i} and ${j}`)
      }
    }
  }
}

export function clipLine(line, polygon) {
  const result = []
  let current
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    const parameters = [0, 1]
    for (const ring of polygon) {
      for (let j = 1; j < ring.length; j++) {
        const t = segmentParameter(a, b, ring[j - 1], ring[j])
        if (t !== undefined) parameters.push(t)
      }
    }
    parameters.sort((a, b) => a - b)
    const interpolate = (t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
    for (let j = 1; j < parameters.length; j++) {
      const start = parameters[j - 1]
      const end = parameters[j]
      if (end - start < 1e-9) continue
      if (!pointInPolygon(interpolate((start + end) / 2), polygon)) {
        current = undefined
        continue
      }
      const first = rounded(interpolate(start))
      const last = rounded(interpolate(end))
      if (equal(first, last)) continue
      if (!current || !equal(current.at(-1), first)) {
        current = [first]
        result.push(current)
      }
      current.push(last)
    }
  }
  return result
}

export function clipPolygons(polygons, boundary) {
  return polygonClipping.intersection(polygons, boundary).map((polygon) =>
    polygon.map((ring) => ring.map(rounded)))
}

export function assembleRings(parts) {
  const pending = parts.map((part) => part.slice())
  const rings = []
  while (pending.length) {
    const ring = pending.pop()
    while (!equal(ring[0], ring.at(-1))) {
      const end = ring.at(-1)
      const nextIndex = pending.findIndex((part) => equal(part[0], end) || equal(part.at(-1), end))
      if (nextIndex === -1) throw new Error('Unclosed multipolygon member chain')
      const [next] = pending.splice(nextIndex, 1)
      if (!equal(next[0], end)) next.reverse()
      ring.push(...next.slice(1))
    }
    if (ring.length < 4) throw new Error('Multipolygon ring has fewer than three vertices')
    rings.push(ring)
  }
  return rings
}

export function relationPolygons(members, geometry) {
  const outer = []
  const inner = []
  for (const member of members) {
    if (member.type !== 'way' || !['', 'outer', 'inner'].includes(member.role)) continue
    const part = geometry(member)
    if (part.length < 2) throw new Error(`Missing geometry for way/${member.ref}`)
    if (member.role === 'inner') inner.push(part)
    else outer.push(part)
  }
  const polygons = assembleRings(outer).map((ring) => [ring])
  for (const hole of assembleRings(inner)) {
    const containers = polygons.filter(([ring]) => pointInRing(hole[0], ring))
    if (!containers.length) throw new Error('Multipolygon hole has no outer ring')
    containers.sort((a, b) => Math.abs(signedArea(a[0])) - Math.abs(signedArea(b[0])))
    containers[0].push(hole)
  }
  if (!polygons.length) throw new Error('Multipolygon has no outer ring')
  return polygons
}

/** Half the width a road is drawn with. Lanes mapped at 4 m or less get shoulders. */
export const roadHalf = (route, slabRoads) => slabRoads?.ids.includes(route.id) ? slabRoads.widthM / 2 : route.widthM / 2 + (route.widthM <= 4 ? 0.75 : 0)

/** The lines of a road as they are drawn. A wide road ending on a narrower one would bulge out on its far side with its round end, so that end is drawn back. */
export function drawnLines(route, roads, half) {
  const near = ([x, z], [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0; return Math.hypot(x - ax - dx * t, z - az - dz * t) }
  const back = (line) => {
    const [end, next] = line, over = roads.filter((r) => r !== route && r.lines.some((l) => l.slice(1).some((b, i) => near(end, l[i], b) < 0.3)))
    const need = over.length ? half(route) - Math.max(...over.map(half)) : 0, along = Math.hypot(next[0] - end[0], next[1] - end[1])
    return need > 0.05 && along > need + 0.5 ? [[end[0] + (next[0] - end[0]) * need / along, end[1] + (next[1] - end[1]) * need / along], ...line.slice(1)] : line
  }
  return route.lines.map((line) => line.length < 2 ? line : back(back(line).toReversed()).toReversed())
}
