import recorded from '../voice-lines.json'
import { speaker } from '../campus-audio'
import { game } from './game'
import { live } from './live'

type Line = { id: string; who: string; mood: string; text: string; seconds: number; /** Shown as a subtitle only. */ silent?: boolean }
/** The shopkeepers at Ashwins and Rishabhs. Nobody has recorded these yet, so they are read, not heard. */
const unrecorded: Line[] = ([
  ['anna', 'Vanakkam! What do you want today?', 2.4],
  ['anna', 'Hi, hi! Come in, the shop is open.', 2.4],
  ['anna', 'Hello! Sit, sit. Take your time.', 2.4],
  ['anna', 'Hello! Tell me, what do you need?', 2.4],
  ['anna', 'Vanakkam! Class over already?', 2.4],
] as const).map(([who, text, seconds], i) => ({ id: `${who}-${i}`, who, mood: 'hello', text, seconds, silent: true }))
const shelf = new Map<string, Line[]>()
for (const line of [...recorded as Line[], ...unrecorded]) { const key = `${line.who}|${line.mood}`; shelf.set(key, [...(shelf.get(key) ?? []), line]) }
const turn = new Map<string, number>(), clips = new Map<string, Promise<AudioBuffer | null>>()
let busyUntil = 0, rankNow = 0, playing: AudioBufferSourceNode | null = null, clear = 0

function clip(id: string) {
  const ctx = speaker.current?.ctx
  if (!ctx) return Promise.resolve(null)
  let found = clips.get(id)
  if (!found) {
    found = fetch(`${import.meta.env.BASE_URL}voices/${id}.mp3`).then((r) => r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))).then((b) => ctx.decodeAudioData(b)).catch(() => { clips.delete(id); return null })
    clips.set(id, found)
  }
  return found
}
export const has = (who: string, mood: string) => shelf.has(`${who}|${mood}`)

/**
 * Speaks the next line for a mood and shows it as a subtitle. Only one person talks at a time;
 * a line with a higher priority interrupts. Returns how long it lasts, or 0 when it was not said.
 */
export function say(who: string, mood: string, options: { name?: string; at?: { x: number; z: number }; priority?: number; radio?: boolean } = {}) {
  const now = performance.now() / 1000, priority = options.priority ?? 1, options_ = shelf.get(`${who}|${mood}`)
  if (!options_ || (now < busyUntil && priority <= rankNow)) return 0
  const key = `${who}|${mood}`, index = turn.get(key) ?? Math.floor(Math.random() * options_.length), line = options_[index % options_.length]
  turn.set(key, index + 1)
  busyUntil = now + line.seconds + 0.25; rankNow = priority
  window.clearTimeout(clear)
  game.set({ subtitle: { who: options.name ?? who, text: line.text } })
  clear = window.setTimeout(() => game.set({ subtitle: null }), Math.max(1.6, line.seconds + 0.5) * 1000)
  const sound = speaker.current
  if (sound && !line.silent) void clip(line.id).then((buffer) => {
    if (!buffer || speaker.current !== sound || performance.now() / 1000 > busyUntil) return
    try { playing?.stop() } catch { /* It had already ended. */ }
    const source = sound.ctx.createBufferSource(), gain = sound.ctx.createGain(), pan = sound.ctx.createStereoPanner()
    source.buffer = buffer
    let level = 1
    if (options.at) {
      const dx = options.at.x - live.player.x, dz = options.at.z - live.player.z, d = Math.hypot(dx, dz), h = sound.previous?.heading ?? live.player.yaw
      level = 1 / (1 + (d / 13) ** 2)
      pan.pan.value = Math.max(-0.7, Math.min(0.7, -(dx * Math.cos(h) - dz * Math.sin(h)) / Math.max(5, d)))
    }
    gain.gain.value = 1.5 * level * (options.radio ? 0.8 : 1)
    source.connect(gain); gain.connect(pan)
    if (options.radio) { const small = sound.ctx.createBiquadFilter(); small.type = 'highpass'; small.frequency.value = 260; pan.connect(small); small.connect(sound.master) } else pan.connect(sound.dry)
    sound.duck(line.seconds)
    source.start(); playing = source
  })
  return line.seconds
}
export const speaking = () => performance.now() / 1000 < busyUntil
/** Keeps everyone else quiet for a while, for a voice that plays outside this queue (the tour guide). */
export function hush(seconds: number) {
  try { playing?.stop() } catch { /* It had already ended. */ }
  window.clearTimeout(clear); game.set({ subtitle: null })
  busyUntil = performance.now() / 1000 + seconds; rankNow = Infinity
}
