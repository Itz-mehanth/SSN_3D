import { CanvasTexture, SRGBColorSpace } from 'three'
import type { P2 } from './architecture'

/** A board on two posts. `yaw` turns its face from south; `low` is the height of its lower edge. */
export interface Board {
  id: string; at: P2; yaw: number; width: number; height: number; low: number
  /** The campus map, or a list of places each with the way to go. */
  shows: 'map' | [way: 'left' | 'ahead' | 'right', name: string][]
}
export interface BoardMap { ring: P2[]; roads: P2[][][]; paths: P2[][][]; lake: P2[]; buildings: { name?: string; polygons: P2[][][] }[]; places: { name: string; position: readonly [number, number] }[] }

const blue = '#2f7fc4', ink = '#33414d'
const title = (name: string) => name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s(])\w/g, (c) => c.toUpperCase()).replace(/ Of /g, ' of ').replace(/\bPg\b/, 'PG').replace(/\bCse\b/, 'CSE').replace(/\bSsn\b/, 'SSN') : name

function sheet(width: number, height: number, across: number) {
  const canvas = document.createElement('canvas')
  canvas.width = across
  canvas.height = Math.round(across * height / width)
  return { canvas, ctx: canvas.getContext('2d')! }
}
function drawMap(ctx: CanvasRenderingContext2D, W: number, H: number, you: P2, map: BoardMap) {
  const edge = W * 0.02, legend = H * 0.74
  ctx.fillStyle = blue; ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#fbfbf8'; ctx.fillRect(edge, edge, W - edge * 2, legend - edge)
  const xs = map.ring.map(([x]) => x), zs = map.ring.map(([, z]) => z), west = Math.min(...xs), north = Math.min(...zs), wide = Math.max(...xs) - west, deep = Math.max(...zs) - north
  const top = edge + H * 0.075, scale = Math.min((W - edge * 6) / wide, (legend - top - edge) / deep), left = (W - wide * scale) / 2
  const at = ([x, z]: readonly [number, number]): P2 => [left + (x - west) * scale, top + (z - north) * scale]
  const fill = (polygons: P2[][][], color: string) => { ctx.fillStyle = color; for (const polygon of polygons) { ctx.beginPath(); for (const ring of polygon) ring.forEach((p, i) => i ? ctx.lineTo(...at(p)) : ctx.moveTo(...at(p))); ctx.fill('evenodd') } }
  ctx.save(); ctx.beginPath(); ctx.rect(edge, edge, W - edge * 2, legend - edge); ctx.clip()
  fill([[map.lake]], '#b9d8ea'); fill([[map.ring]], '#e3ecd6'); fill(map.paths, '#e9d9b8'); fill(map.roads, '#c3c4c6'); fill(map.buildings.map(({ polygons }) => polygons).flat(), '#b98d6f')
  ctx.restore()
  ctx.fillStyle = ink; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'
  ctx.font = `700 ${H * 0.05}px system-ui, sans-serif`; ctx.fillText('CAMPUS MAP', W / 2, edge + H * 0.045)
  const middle = (ring: P2[]): P2 => [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length) as P2
  const listed = [...map.places, ...map.buildings.flatMap(({ name, polygons }) => name ? [{ name, position: middle(polygons[0][0]) }] : [])]
  const columns = 5, rows = Math.ceil(listed.length / columns), step = (H - legend - edge * 1.4) / rows, size = Math.min(step * 0.7, W * 0.0128)
  listed.forEach(({ name, position }, i) => {
    const [x, y] = at(position)
    ctx.fillStyle = blue; ctx.beginPath(); ctx.arc(x, y, W * 0.0085, 0, 7); ctx.fill()
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `700 ${W * 0.0095}px system-ui, sans-serif`; ctx.fillText(String(i + 1), x, y + 1)
    ctx.textAlign = 'left'; ctx.font = `500 ${size}px system-ui, sans-serif`
    ctx.fillText(`${i + 1}  ${title(name)}`, edge * 1.4 + Math.floor(i / rows) * (W - edge * 2) / columns, legend + edge * 0.7 + (i % rows + 0.5) * step, (W - edge * 4) / columns)
  })
  const [x, y] = at(you)
  ctx.fillStyle = '#d6322b'; ctx.beginPath(); ctx.arc(x, y - W * 0.016, W * 0.0085, 0.75 * Math.PI, 0.25 * Math.PI); ctx.lineTo(x, y); ctx.fill()
  ctx.font = `700 ${W * 0.0125}px system-ui, sans-serif`; ctx.textAlign = 'right'; ctx.strokeStyle = '#fff'; ctx.lineWidth = W * 0.004; ctx.strokeText('You are here', x - W * 0.013, y - W * 0.02); ctx.fillText('You are here', x - W * 0.013, y - W * 0.02)
}
function drawWays(ctx: CanvasRenderingContext2D, W: number, H: number, ways: Exclude<Board['shows'], 'map'>) {
  ctx.fillStyle = '#1f62c0'; ctx.fillRect(0, 0, W, H)
  const step = H / (ways.length + 0.6)
  ctx.fillStyle = ctx.strokeStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = W * 0.016
  ways.forEach(([way, name], i) => {
    const y = step * (i + 0.8), r = W * 0.04, x = way === 'right' ? W * 0.92 : W * 0.08, turn = { left: Math.PI, right: 0, ahead: -Math.PI / 2 }[way]
    ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.moveTo(r * 0.2, -r * 0.7); ctx.lineTo(r, 0); ctx.lineTo(r * 0.2, r * 0.7); ctx.stroke(); ctx.restore()
    ctx.font = `600 ${Math.min(step * 0.44, W * 0.075)}px system-ui, sans-serif`; ctx.textAlign = way === 'right' ? 'right' : 'left'
    ctx.fillText(name, way === 'right' ? W * 0.84 : W * 0.16, y, W * 0.76)
    if (i) { ctx.globalAlpha = 0.35; ctx.fillRect(W * 0.05, step * (i + 0.3), W * 0.9, 2); ctx.globalAlpha = 1 }
  })
}
/** The printed face of a board. */
export function boardFace(board: Board, map: BoardMap, across: number) {
  const { canvas, ctx } = sheet(board.width, board.height, across)
  if (board.shows === 'map') drawMap(ctx, canvas.width, canvas.height, board.at, map)
  else drawWays(ctx, canvas.width, canvas.height, board.shows)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
