import { cover, fileName, sign } from './souvenir'

/** Upright, because that is how people watch and post them. */
const WIDTH = 720, HEIGHT = 1280, FPS = 30
export const LONGEST_S = 15
/** While something is always being recorded, a fresh tape starts this often and the oldest one covers one to two of these. */
const OVERLAP_S = 8
const kinds = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']

interface Tape { recorder: MediaRecorder; parts: Blob[]; from: number }

export function canRecord() {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function' && kinds.some((kind) => MediaRecorder.isTypeSupported(kind))
}

/**
 * Films the campus as it is drawn, without the buttons around it.
 * `keep` records all the time and can hand over what has just happened; otherwise it films from `start` to `finish`.
 */
export class Camera {
  private readonly canvas = document.createElement('canvas')
  private readonly pen: CanvasRenderingContext2D
  private readonly stream: MediaStream
  private readonly kind = kinds.find((kind) => MediaRecorder.isTypeSupported(kind))!
  private tapes: Tape[] = []
  private last = 0
  private spent = 0
  private frames = 0
  private rolling = false
  private sound?: { node: AudioNode; to: MediaStreamAudioDestinationNode }

  constructor(private readonly place: () => string, output?: AudioNode) {
    this.canvas.width = WIDTH; this.canvas.height = HEIGHT
    this.pen = this.canvas.getContext('2d', { alpha: false })!
    this.stream = this.canvas.captureStream(FPS)
    if (output) {
      const to = (output.context as AudioContext).createMediaStreamDestination()
      output.connect(to)
      this.sound = { node: output, to }
      for (const track of to.stream.getAudioTracks()) this.stream.addTrack(track)
    }
  }

  /** Seconds that could be saved now. */
  get length() { return this.tapes[0] ? (performance.now() - this.tapes[0].from) / 1000 : 0 }
  /** Milliseconds each filmed frame costs the page, once there are enough to tell. The first are always slow. */
  get cost() { return this.frames > 90 ? this.spent / (this.frames - 30) : 0 }

  start(keep = false) { this.rolling = keep; if (!this.tapes.length) this.load() }

  private load() {
    const recorder = new MediaRecorder(this.stream, { mimeType: this.kind, videoBitsPerSecond: 7_000_000, audioBitsPerSecond: 128_000 }), tape: Tape = { recorder, parts: [], from: performance.now() }
    recorder.ondataavailable = (event) => { if (event.data.size) tape.parts.push(event.data) }
    recorder.start()
    this.tapes.push(tape)
  }

  /** Call right after the campus has been drawn. */
  film(from: HTMLCanvasElement) {
    if (!this.tapes.length) return
    const now = performance.now()
    if (now - this.last < 1000 / FPS - 4) return
    this.last = now
    cover(this.pen, from)
    // Low enough to clear the names and buttons that Instagram and WhatsApp put over a video.
    sign(this.pen, this.place(), 46, 150, 76)
    if (++this.frames > 30) this.spent += performance.now() - now
    if (this.rolling && now - this.tapes.at(-1)!.from > OVERLAP_S * 1000) {
      if (this.tapes.length > 1) this.discard(this.tapes.shift()!)
      this.load()
    }
  }

  private discard(tape: Tape) { tape.recorder.ondataavailable = null; if (tape.recorder.state !== 'inactive') tape.recorder.stop(); tape.parts = [] }

  /** The longest tape, as a file that phones and WhatsApp accept. */
  async finish(): Promise<File> {
    const tape = this.tapes.shift()
    if (!tape) throw new Error('nothing filmed')
    if (!this.rolling) for (const other of this.tapes.splice(0)) this.discard(other)
    await new Promise<void>((resolve, reject) => {
      tape.recorder.onstop = () => resolve()
      tape.recorder.onerror = () => reject(new Error('recorder stopped'))
      tape.recorder.stop()
    })
    const raw = new Blob(tape.parts, { type: this.kind.split(';')[0] })
    if (!raw.size) throw new Error('empty clip')
    const place = this.place()
    try { return new File([await toMp4(raw)], fileName(place, 'mp4'), { type: 'video/mp4' }) }
    catch { return new File([raw], fileName(place, raw.type.includes('mp4') ? 'mp4' : 'webm'), { type: raw.type }) }
  }

  dispose() {
    for (const tape of this.tapes.splice(0)) this.discard(tape)
    if (this.sound) try { this.sound.node.disconnect(this.sound.to) } catch { /* Already gone. */ }
    for (const track of this.stream.getTracks()) track.stop()
  }
}

/** Browsers record in pieces meant for streaming, or in WebM. Most apps want one plain MP4, and this makes one without filming again. */
async function toMp4(raw: Blob): Promise<ArrayBuffer> {
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } = await import('mediabunny')
  const target = new BufferTarget(), output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const conversion = await Conversion.init({ input: new Input({ source: new BlobSource(raw), formats: ALL_FORMATS }), output, video: { codec: 'avc' }, audio: { codec: 'aac' } })
  if (!conversion.isValid || !conversion.utilizedTracks.some((track) => track.isVideoTrack())) throw new Error('cannot convert')
  await conversion.execute()
  if (!target.buffer) throw new Error('nothing written')
  return target.buffer
}
