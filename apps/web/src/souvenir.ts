import { address } from './share'

/** The campus mark, the address and the place, for pictures and clips people take away with them. */
const mark = typeof Image === 'undefined' ? undefined : new Image()
if (mark) mark.src = `${import.meta.env.BASE_URL}brand/mark.svg`
const face = '"Instrument Sans Variable", "Segoe UI", system-ui, sans-serif'

/** Signs a picture. `at` is where the line starts, in pixels; `size` is the height of the mark. */
export function sign(c: CanvasRenderingContext2D, place: string, x: number, y: number, size: number) {
  c.save()
  c.shadowColor = '#0a1a30a6'; c.shadowBlur = size * 0.28; c.shadowOffsetY = size * 0.03
  if (mark?.complete && mark.naturalWidth) c.drawImage(mark, x, y, size, size)
  c.fillStyle = '#fff'; c.textBaseline = 'alphabetic'
  c.font = `700 ${size * 0.52}px ${face}`
  c.fillText(address, x + size * 1.22, y + size * 0.47)
  c.font = `550 ${size * 0.36}px ${face}`
  c.fillText(place, x + size * 1.22, y + size * 0.93, c.canvas.width - x * 1.5 - size * 1.22)
  c.restore()
}

/** Covers the canvas with the middle of the picture, the way a phone fills its screen. */
export function cover(c: CanvasRenderingContext2D, from: HTMLCanvasElement) {
  const { width, height } = c.canvas, scale = Math.max(width / from.width, height / from.height), w = width / scale, h = height / scale
  c.drawImage(from, (from.width - w) / 2, (from.height - h) / 2, w, h, 0, 0, width, height)
}

export const fileName = (place: string, extension: string) => `SSN World ${place.replace(/[^\p{L}\p{N} _.-]+/gu, '').trim().slice(0, 40) || 'campus'}.${extension}`

export function saveFile(file: File) {
  const url = URL.createObjectURL(file), link = document.createElement('a')
  link.href = url; link.download = file.name; link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 20_000)
}
