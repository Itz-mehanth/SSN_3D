import { useEffect, useRef, useState } from 'react'
import type { CampusData, Place, Point } from './campus-scene'
import type { DriveReport } from './drive-scene'
import { world } from './life/campus-life'
import { live } from './life/live'
import { useGuidance } from './wayfinding/store'

/** Small map that follows the player, or the whole campus with places to pick when `full` is set. */
export function DriveMap({ data, drive, places, target, full = false, onPick }: {
  data: CampusData; drive: DriveReport; places: Place[]; target?: Place; full?: boolean; onPick?: (place?: Place) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const project = useRef<(point: Point) => Point>((p) => p)
  const [size, setSize] = useState<[number, number]>([200, 124])
  const guidance = useGuidance()
  useEffect(() => {
    const node = canvas.current
    if (!node) return
    const observer = new ResizeObserver(([entry]) => { const { width, height } = entry.contentRect; if (width > 1) setSize([Math.round(width), Math.round(height)]) })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const node = canvas.current, context = node?.getContext('2d')
    if (!node || !context) return
    const [width, height] = size, ratio = Math.min(2, window.devicePixelRatio || 1)
    node.width = width * ratio; node.height = height * ratio
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    const [[west, east], [north, south]] = data.boundary.bounds
    const overview = full || !drive.position
    const center = overview ? [(west + east) / 2, (north + south) / 2] : drive.position!
    const pad = full ? Math.min(60, width * 0.06) : 10
    const scale = overview ? Math.min((width - pad * 2) / (east - west), (height - pad) / (south - north)) : 0.92
    const screen = ([x, z]: Point): Point => [width / 2 + (x - center[0]) * scale, height / 2 + (z - center[1]) * scale]
    project.current = screen
    const trace = (line: Point[], close = false) => {
      if (!line.length) return
      context.moveTo(...screen(line[0]))
      for (const point of line.slice(1)) context.lineTo(...screen(point))
      if (close) context.closePath()
    }
    context.fillStyle = '#e4ebe1'; context.fillRect(0, 0, width, height)
    context.beginPath(); trace(data.boundary.ring, true)
    context.fillStyle = '#cfe2c6'; context.fill()
    context.strokeStyle = '#8fae86'; context.lineWidth = 1.2; context.stroke()
    for (const area of data.areas) if (area.category === 'water') {
      context.beginPath(); for (const polygon of area.polygons) for (const ring of polygon) trace(ring, true)
      context.fillStyle = '#9cc7e6'; context.fill('evenodd')
    }
    context.lineJoin = 'round'; context.lineCap = 'round'
    for (const route of data.routes) {
      context.beginPath(); for (const line of route.lines) trace(line)
      const road = route.kind === 'road'
      context.strokeStyle = road ? '#ffffff' : '#f3ecd9'
      context.lineWidth = road ? Math.max(1.6, route.widthM * scale) : Math.max(0.8, 1.6 * scale)
      context.stroke()
    }
    for (const building of data.buildings) {
      context.beginPath(); for (const polygon of building.polygons) for (const ring of polygon) trace(ring, true)
      context.fillStyle = building.id === target?.id ? '#f2b705' : '#7f93ad'
      context.fill('evenodd')
    }
    if (guidance && guidance.to === target?.id && guidance.rest.length > 1) {
      // The way there: a dark edge under yellow, so it shows on white roads and green ground alike.
      for (const [colour, weight] of [['#12305c', full ? 6 : 5], ['#ffc400', full ? 3.5 : 3]] as const) {
        context.beginPath(); trace(guidance.rest); context.strokeStyle = colour; context.lineWidth = weight; context.stroke()
      }
    }
    type Box = [number, number, number, number]
    const labels: Box[] = [], crowded: [string, number, number, number][] = []
    const dots = places.map((place): Box => { const [x, y] = screen(place.position); return [x - 5, y - 5, x + 5, y + 5] })
    const label = (name: string, half: number, tx: number, ty: number) => {
      const box: Box = [tx - half, ty - 8, tx + half, ty + 8]
      if ([...labels, ...dots].some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return false
      labels.push(box)
      context.strokeStyle = '#ffffffe6'; context.lineWidth = 3.5; context.strokeText(name, tx, ty)
      context.fillStyle = '#12305c'; context.fillText(name, tx, ty)
      return true
    }
    context.font = `600 ${full ? 12 : 10}px "Instrument Sans Variable", "Segoe UI", sans-serif`
    context.textAlign = 'center'; context.textBaseline = 'middle'
    const ordered = target ? [target, ...places.filter((p) => p.id !== target.id)] : places
    for (const place of ordered) {
      const [x, y] = screen(place.position), chosen = place.id === target?.id
      if (x < -20 || y < -20 || x > width + 20 || y > height + 20) continue
      context.beginPath(); context.arc(x, y, chosen ? 6 : full ? 4 : 3, 0, Math.PI * 2)
      context.fillStyle = chosen ? '#f2b705' : '#12305c'; context.fill()
      context.strokeStyle = '#fff'; context.lineWidth = 1.5; context.stroke()
      if (!full) continue
      const half = context.measureText(place.name).width / 2 + 3
      if (!label(place.name, half, Math.max(half, Math.min(width - half, x)), y - 13)) crowded.push([place.name, half, x, y])
    }
    // Names with no room above their dot go beside or below it, so no name covers another name or dot.
    for (const [name, half, x, y] of crowded) [[x - half - 7, y], [x + half + 7, y], [x, y + 14]].some(([tx, ty]) => label(name, half, tx, ty))
    // Jobs are kerbstone squares; the security car only shows during a chase.
    for (const offer of world.offers) {
      const [x, y] = screen([offer.x, offer.z]); if (x < 0 || y < 0 || x > width || y > height) continue
      const r = full ? 7 : 5; context.fillStyle = '#1b1b1a'; context.fillRect(x - r - 1.5, y - r - 1.5, r * 2 + 3, r * 2 + 3); context.fillStyle = '#f2b705'; context.fillRect(x - r, y - r, r * 2, r * 2)
      if (full) { context.fillStyle = '#1b1b1a'; context.font = '700 12px "Instrument Sans Variable", sans-serif'; context.fillText('₹', x, y + 0.5) }
    }
    const guard = live.traffic.find((car) => car.security && car.visible)
    if (guard && live.heat >= 2) { const [x, y] = screen([guard.x, guard.z]); context.beginPath(); context.arc(x, y, 6, 0, Math.PI * 2); context.fillStyle = Date.now() % 600 < 300 ? '#d3222a' : '#1f5aa6'; context.fill(); context.strokeStyle = '#fff'; context.lineWidth = 2; context.stroke() }
    for (const vehicle of drive.rideables ?? []) {
      if (drive.vehicle === vehicle.id) continue
      const [x, y] = screen(vehicle.position)
      context.beginPath(); context.roundRect(x - 3.5, y - 3.5, 7, 7, 2)
      context.fillStyle = '#c93a64'; context.fill(); context.strokeStyle = '#fff'; context.lineWidth = 1.2; context.stroke()
    }
    if (drive.position) {
      const [x, y] = screen(drive.position)
      context.save(); context.translate(x, y); context.rotate(Math.PI - drive.yaw)
      context.beginPath(); context.moveTo(0, -10); context.lineTo(7, 7); context.lineTo(0, 3.5); context.lineTo(-7, 7); context.closePath()
      context.fillStyle = '#1f5aa6'; context.fill(); context.strokeStyle = '#fff'; context.lineWidth = 2; context.stroke()
      context.restore()
    }
  }, [data, drive.position, drive.rideables, drive.vehicle, drive.yaw, full, places, target, size, guidance])

  return <canvas ref={canvas} className={full ? 'map-full' : 'map-small'} role="img"
    aria-label={full ? 'Map of the whole campus, north at the top' : 'Map around you, north at the top'} data-position={drive.position?.join(',')}
    onClick={onPick && ((event) => {
      const box = event.currentTarget.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top
      const hit = places.map((place) => { const [px, py] = project.current(place.position); return { place, d: Math.min(Math.hypot(px - x, py - y), Math.hypot((px - x) / 3, py - 13 - y)) } }).sort((a, b) => a.d - b.d)[0]
      onPick(hit && hit.d < 26 ? hit.place : undefined)
    })} />
}
