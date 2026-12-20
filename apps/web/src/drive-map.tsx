import { useEffect, useRef, useState } from 'react'
import type { CampusData, Place, Point } from './campus-scene'
import type { DriveReport } from './drive-scene'

const width = 320
const height = 185

export function DriveMap({ data, drive, places }: { data: CampusData; drive: DriveReport; places: Place[] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [follow, setFollow] = useState(true)
  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    const [[west, east], [north, south]] = data.boundary.bounds
    const overview = !follow || !drive.position
    const center = overview ? [(west + east) / 2, (north + south) / 2] : drive.position!
    const scale = overview ? Math.min((width - 28) / (east - west), (height - 28) / (south - north)) : 1.18
    const screen = ([x, z]: Point): Point => [width / 2 + (x - center[0]) * scale, height / 2 + (z - center[1]) * scale]
    const trace = (line: Point[], close = false) => {
      if (line.length === 0) return
      context.moveTo(...screen(line[0]))
      for (const point of line.slice(1)) context.lineTo(...screen(point))
      if (close) context.closePath()
    }

    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.beginPath()
    trace(data.boundary.ring, true)
    context.fillStyle = '#e4f1e6'
    context.fill()
    context.strokeStyle = '#c8d7cc'
    context.lineWidth = 1.2
    context.stroke()

    context.lineJoin = 'round'
    context.lineCap = 'round'
    for (const route of data.routes) {
      context.beginPath()
      for (const line of route.lines) trace(line)
      context.strokeStyle = route.kind === 'road' ? '#fffdf4' : '#a49476'
      context.lineWidth = route.kind === 'road' ? Math.max(1.2, route.widthM * scale) : 0.8
      context.stroke()
    }
    for (const building of data.buildings) {
      context.beginPath()
      for (const polygon of building.polygons) for (const ring of polygon) trace(ring, true)
      context.fillStyle = '#c7b9e7'
      context.fill('evenodd')
    }
    for (const place of places) {
      const [x, y] = screen(place.position)
      context.beginPath()
      context.arc(x, y, overview ? 3 : 4.5, 0, Math.PI * 2)
      context.fillStyle = '#8b70c4'
      context.fill()
      context.strokeStyle = '#f7faf4'
      context.lineWidth = 1.2
      context.stroke()
    }
    for (const vehicle of drive.rideables ?? []) {
      if (drive.vehicle === vehicle.id) continue
      const [x,y] = screen(vehicle.position)
      if (overview) continue
      context.fillStyle = vehicle.id === 'bicycle' ? '#167c85' : '#a73d56'
      context.strokeStyle = '#fffdf7'
      context.lineWidth = 1.5
      context.beginPath()
      context.roundRect(x-4,y-4,8,8,2)
      context.fill()
      context.stroke()
    }
    if (drive.position) {
      const [x, y] = screen(drive.position)
      context.save()
      context.translate(x, y)
      context.rotate(Math.PI - drive.yaw)
      context.beginPath()
      context.moveTo(0, -10)
      context.lineTo(6, 6)
      context.lineTo(0, 3)
      context.lineTo(-6, 6)
      context.closePath()
      context.fillStyle = '#ed9a65'
      context.fill()
      context.strokeStyle = '#fffdf7'
      context.lineWidth = 1.8
      context.stroke()
      context.restore()
    }
    context.fillStyle = '#35264e'
    context.font = 'bold 11px system-ui'
    context.textAlign = 'center'
    context.fillText('N', width - 16, 16)
    context.fillText('↑', width - 16, 29)
    const metres = overview ? 250 : 25
    context.fillRect(11, height - 12, metres * scale, 2)
    context.textAlign = 'left'
    context.fillText(`${metres} m`, 11, height - 17)
  }, [data, drive.position, drive.rideables, drive.vehicle, drive.yaw, follow, places])

  return <section className="drive-map" aria-labelledby="drive-map-title">
    <header>
      <h2 id="drive-map-title">Live map</h2>
      <button type="button" aria-label={follow ? 'Show full campus on minimap' : 'Follow player on minimap'}
        onClick={() => setFollow(!follow)}>{follow ? 'Full campus' : 'Follow player'}</button>
    </header>
    <canvas ref={canvas} width={width} height={height} role="img"
      aria-label="North-up minimap showing your location and heading"
      data-position={drive.position?.join(',')} />
  </section>
}
