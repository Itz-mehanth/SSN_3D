import { useCallback, useEffect, useRef, useState } from 'react'
import type { CampusData } from './campus-scene'
import type { DriveReport } from './drive-scene'

export type Sound = 'tap' | 'horn' | 'jump' | 'land' | 'punch' | 'hit' | 'door' | 'mount' | 'dismount' | 'collision' | 'discover' | 'bell' | 'start' | 'win' | 'lose' | 'gate'
type Engine = 'drone' | 'hatch' | 'auto' | 'bus' | 'racer' | 'motorcycle'
const TAU = Math.PI * 2
/** Firing pulses per loop, loop pitch at idle, resonances (Hz, decay, level) and tone of each engine. */
const engines: Record<Engine, { cylinders: number; idle: number; top: number; gears: number[]; body: [number, number, number][]; rough: number; level: number; bright: number }> = {
  hatch: { cylinders: 4, idle: 13, top: 62, gears: [4, 8, 13.5], body: [[82, 26, 1], [164, 34, 0.5], [410, 70, 0.16]], rough: 0.1, level: 0.3, bright: 520 },
  auto: { cylinders: 1, idle: 22, top: 74, gears: [3.5, 7, 11], body: [[118, 46, 1], [310, 70, 0.7], [720, 120, 0.34]], rough: 0.32, level: 0.34, bright: 1300 },
  bus: { cylinders: 6, idle: 9, top: 32, gears: [3, 6, 9, 11.5], body: [[52, 18, 1.1], [104, 24, 0.7], [860, 150, 0.2]], rough: 0.24, level: 0.42, bright: 430 },
  racer: { cylinders: 6, idle: 17, top: 98, gears: [5, 10, 15, 20], body: [[96, 30, 1], [240, 44, 0.7], [620, 80, 0.32]], rough: 0.12, level: 0.34, bright: 1100 },
  drone: { cylinders: 4, idle: 46, top: 96, gears: [24], body: [[184, 60, 0.7], [368, 60, 0.8], [740, 90, 0.5]], rough: 0.06, level: 0.12, bright: 1900 },
  motorcycle: { cylinders: 1, idle: 9.5, top: 44, gears: [4, 8, 11.5, 14], body: [[62, 22, 1.2], [128, 34, 0.7], [380, 80, 0.26]], rough: 0.2, level: 0.42, bright: 620 },
}

/**
 * Every sound is synthesised in the browser, so nothing is downloaded and nothing needs a licence.
 * The class takes any audio context, which lets the checks render it offline.
 */
/** The running sound engine, for voices, radio and effects that live outside React. */
export const speaker: { current: CampusSound | null } = { current: null }

export class CampusSound {
  ctx: BaseAudioContext
  master: GainNode; dry: GainNode; echo: GainNode
  /** What the listener hears, for recording it. */
  output: AudioNode
  /** Everything that should step back while somebody speaks. */
  ducked: GainNode; rain: GainNode; roof: GainNode; siren: GainNode; sirenTone: OscillatorNode
  noise: AudioBuffer; loops = new Map<string, AudioBuffer>()
  engine?: { kind: Engine; source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode }
  wind: GainNode; leaves: GainNode; water: GainNode; tyres: GainNode; skid: GainNode; insects: GainNode; chain: GainNode
  tyreTone: BiquadFilterNode; waterPan: StereoPannerNode; chainSource: AudioBufferSourceNode
  previous?: DriveReport; stepLeft = 0; left = false; nextBird = 0; nextFar = 6
  trees: { x: number; z: number }[] = []; data?: CampusData

  constructor(ctx: BaseAudioContext, volume = 0.8) {
    this.ctx = ctx
    this.master = ctx.createGain(); this.master.gain.value = volume
    const limit = ctx.createDynamicsCompressor()
    limit.threshold.value = -14; limit.ratio.value = 6; limit.attack.value = 0.004; limit.release.value = 0.18
    this.master.connect(limit); limit.connect(ctx.destination); this.output = limit
    this.dry = ctx.createGain(); this.dry.connect(this.master)
    this.ducked = ctx.createGain(); this.ducked.connect(this.master)
    // A short, dark tail: sound coming back off buildings and trees.
    this.echo = ctx.createGain(); this.echo.gain.value = 0.22
    const room = ctx.createConvolver(), tail = ctx.createBuffer(2, ctx.sampleRate * 1.1, ctx.sampleRate)
    for (let c = 0; c < 2; c++) { const d = tail.getChannelData(c); let low = 0; for (let i = 0; i < d.length; i++) { const t = i / ctx.sampleRate; low += ((Math.random() * 2 - 1) - low) * 0.35; d[i] = low * Math.exp(-t * 5.5) * (t < 0.018 ? 0 : 1) } }
    room.buffer = tail; this.dry.connect(this.echo); this.echo.connect(room); room.connect(this.master)

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
    const n = this.noise.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1
    this.wind = this.bed('lowpass', 320, 0.4).gain
    this.leaves = this.bed('bandpass', 3400, 0.5).gain
    this.waterPan = ctx.createStereoPanner(); this.waterPan.connect(this.dry)
    this.water = this.bed('bandpass', 1500, 0.35, this.waterPan).gain
    const tyre = this.bed('lowpass', 500, 0.6); this.tyres = tyre.gain; this.tyreTone = tyre.filter
    this.skid = this.bed('bandpass', 1150, 5).gain
    this.rain = this.bed('highpass', 1500, 0.3, this.ducked).gain
    this.roof = this.bed('bandpass', 420, 0.8, this.ducked).gain
    this.siren = ctx.createGain(); this.siren.gain.value = 0; this.siren.connect(this.ducked)
    this.sirenTone = ctx.createOscillator(); this.sirenTone.type = 'square'; const reed = ctx.createBiquadFilter(); reed.type = 'bandpass'; reed.frequency.value = 1300; reed.Q.value = 0.8; this.sirenTone.connect(reed); reed.connect(this.siren); this.sirenTone.start()
    this.insects = ctx.createGain(); this.insects.gain.value = 0; this.insects.connect(this.dry)
    this.loop(this.render('insects', 3, (t) => { let v = 0; for (const [hz, rate, k] of [[4300, 17, 0.5], [3650, 13, 0.35], [5100, 23, 0.2]]) v += Math.sin(TAU * hz * t) * k * Math.max(0, Math.sin(TAU * rate * t)) ** 3 * (0.55 + 0.45 * Math.sin(TAU * t * (hz > 4000 ? 1 / 3 : 2 / 3))); return v }), this.insects)
    this.chain = ctx.createGain(); this.chain.gain.value = 0; this.chain.connect(this.dry)
    // Freewheel pawls: ten soft clicks a turn.
    this.chainSource = this.loop(this.render('chain', 1, (t) => { const u = (t * 10) % 1 / 10; return Math.exp(-u * 900) * (Math.sin(TAU * 3100 * u) + 0.6 * Math.sin(TAU * 4700 * u)) }), this.chain)
  }

  render(name: string, seconds: number, at: (t: number) => number) {
    let buffer = this.loops.get(name)
    if (!buffer) {
      buffer = this.ctx.createBuffer(1, Math.round(this.ctx.sampleRate * seconds), this.ctx.sampleRate)
      const d = buffer.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = at(i / this.ctx.sampleRate)
      this.loops.set(name, buffer)
    }
    return buffer
  }
  loop(buffer: AudioBuffer, to: AudioNode) { const s = this.ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.connect(to); s.start(); return s }
  bed(type: BiquadFilterType, hz: number, q: number, to: AudioNode = this.dry) {
    const filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain()
    filter.type = type; filter.frequency.value = hz; filter.Q.value = q; gain.gain.value = 0
    const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.connect(filter); filter.connect(gain); gain.connect(to); s.start(0, Math.random() * 3)
    return { filter, gain }
  }
  ease(param: AudioParam, value: number, seconds = 0.12) { param.setTargetAtTime(value, this.ctx.currentTime, seconds) }

  /** One engine cycle repeated eight times with small differences, so the loop never sounds like a tone. */
  engineLoop(kind: Engine) {
    const e = engines[kind], cycles = 8, seconds = cycles / e.idle
    return this.render(kind, seconds, () => 0) && (() => {
      const buffer = this.loops.get(kind)!, d = buffer.getChannelData(0), rate = this.ctx.sampleRate
      if (d[200] || d[2000]) return buffer
      let seed = 7
      const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5 }
      const pulses = cycles * e.cylinders
      for (let p = 0; p < pulses; p++) {
        const start = Math.round((p / pulses + random() * e.rough * 0.12 / pulses) * d.length), power = 1 + random() * e.rough * 2
        const length = Math.min(d.length, Math.round(rate * 0.22))
        for (let i = 0; i < length; i++) {
          const t = i / rate; let v = 0
          for (const [hz, decay, level] of e.body) v += Math.sin(TAU * hz * t) * Math.exp(-t * decay) * level
          v += random() * Math.exp(-t * 190) * (0.35 + e.rough)
          d[(start + i + d.length) % d.length] += v * power
        }
      }
      let peak = 0; for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]))
      for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] / peak * 1.6) * 0.8
      return buffer
    })()
  }
  setEngine(kind?: Engine) {
    if (this.engine?.kind === kind) return
    if (this.engine) { const old = this.engine; this.ease(old.gain.gain, 0, 0.09); old.source.stop(this.ctx.currentTime + 0.6); this.engine = undefined }
    if (!kind) return
    const filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain()
    filter.type = 'lowpass'; filter.Q.value = 0.8; gain.gain.value = 0
    const source = this.loop(this.engineLoop(kind), filter); filter.connect(gain); gain.connect(this.dry)
    this.engine = { kind, source, filter, gain }
    if (this.previous && kind !== 'drone') this.burst(160, 0.45, 0.22) // starter
  }

  duck(seconds: number) { const g = this.ducked.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0.38, t, 0.08); g.setTargetAtTime(1, t + seconds, 0.35) }
  /** The nearest other vehicle going past: engine rumble and tyres that rise and fall with distance. */
  others?: { ride: string; source: AudioBufferSourceNode; gain: GainNode }
  passing(car?: { ride: string; d: number; speed: number }) {
    const kind = car && car.d < 55 ? (car.ride as Engine) : undefined
    if (this.others && this.others.ride !== kind) { const old = this.others; this.ease(old.gain.gain, 0, 0.12); old.source.stop(this.ctx.currentTime + 0.7); this.others = undefined }
    if (!kind || !car) return
    if (!this.others) { const gain = this.ctx.createGain(), soft = this.ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = engines[kind].bright * 1.4; gain.gain.value = 0; soft.connect(gain); gain.connect(this.ducked); this.others = { ride: kind, source: this.loop(this.engineLoop(kind), soft), gain } }
    this.ease(this.others.gain.gain, engines[kind].level * 0.7 / (1 + (car.d / 9) ** 2), 0.18); this.ease(this.others.source.playbackRate, 1 + Math.min(1, car.speed / 9) * 0.9, 0.2)
  }
  passingHorn(ride: string, level: number) { this.hornNotes(ride, level * 0.9) }
  hornNotes(kind: string, level = 1) {
    const [notes, seconds, type]: [number[], number, OscillatorType] = kind === 'motorcycle' ? [[430, 436], 0.32, 'square'] : kind === 'auto' ? [[345, 517], 0.26, 'square'] : kind === 'bus' ? [[233, 294, 349], 0.75, 'sawtooth'] : [[408, 509], 0.42, 'sawtooth']
    const soft = this.ctx.createBiquadFilter(), gain = this.ctx.createGain(); soft.type = 'lowpass'; soft.frequency.value = 2300; gain.gain.value = level; soft.connect(gain); gain.connect(this.dry)
    for (const delay of kind === 'auto' ? [0, 0.34] : [0]) for (const hz of notes) this.tone([[0, hz * 0.97], [0.03, hz], [seconds, hz]], 0.15, { type, to: soft, delay, release: 0.05 })
  }
  thunder() { const wait = 0.4 + Math.random() * 1.8; this.burst(95, 3.6, 0.7, 'lowpass', this.ducked, wait); this.burst(320, 1.1, 0.3, 'lowpass', this.ducked, wait); this.burst(70, 2.8, 0.6, 'lowpass', this.ducked, wait + 0.9) }
  /** Rain level 0 to 1, and how close the security car is. */
  weather(rain: number, sheltered: boolean, siren: number) {
    this.ease(this.rain.gain, rain * (sheltered ? 0.05 : 0.13), 0.4); this.ease(this.roof.gain, sheltered ? rain * 0.3 : 0, 0.3)
    this.ease(this.siren.gain, siren * 0.16, 0.2); if (siren) this.sirenTone.frequency.setTargetAtTime(this.ctx.currentTime % 0.9 < 0.45 ? 720 : 960, this.ctx.currentTime, 0.03)
  }

  burst(hz: number, seconds: number, volume: number, type: BiquadFilterType = 'lowpass', to: AudioNode = this.dry, delay = 0) {
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(), t = this.ctx.currentTime + delay
    s.buffer = this.noise; f.type = type; f.frequency.value = hz; f.Q.value = type === 'bandpass' ? 1.2 : 0.5
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(volume, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
    s.connect(f); f.connect(g); g.connect(to); s.start(t, Math.random() * 3); s.stop(t + seconds + 0.02)
  }
  tone(points: [number, number][], volume: number, { type = 'sine' as OscillatorType, to = this.dry as AudioNode, delay = 0, attack = 0.01, release = 0.08 } = {}) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime + delay, end = points.at(-1)![0]
    o.type = type; o.frequency.setValueAtTime(points[0][1], t)
    for (const [at, hz] of points.slice(1)) o.frequency.exponentialRampToValueAtTime(hz, t + at)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(volume, t + attack); g.gain.setValueAtTime(volume, Math.max(t + attack, t + end - release)); g.gain.exponentialRampToValueAtTime(0.0001, t + end)
    o.connect(g); g.connect(to); o.start(t); o.stop(t + end + 0.02)
  }
  ring(hz: number, seconds: number, volume: number, partials: [number, number, number][], delay = 0) {
    for (const [ratio, level, life] of partials) this.tone([[0, hz * ratio], [seconds * life, hz * ratio]], volume * level, { delay, attack: 0.003, release: seconds * life - 0.004 })
  }
  bird(volume: number, night: boolean) {
    const pan = this.ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(this.dry)
    const pick = Math.random(), up = 0.94 + Math.random() * 0.12
    if (night) { for (let i = 0; i < 2; i++) this.tone([[0, 640 * up], [0.12, 700 * up], [0.34, 560 * up]], volume * 0.5, { to: pan, delay: i * 0.6, attack: 0.05, release: 0.15 }); return }
    if (pick < 0.3) { // Koel: a rising two-note whistle, repeated a little higher each time.
      for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) { const k = up * (1 + i * 0.045); this.tone([[0, 820 * k], [0.13, 900 * k], [0.2, 1180 * k], [0.52, 1390 * k]], volume, { to: pan, delay: i * 0.95, attack: 0.05, release: 0.12 }) }
    } else if (pick < 0.7) { // Sparrows and sunbirds
      for (let i = 0; i < 4 + Math.floor(Math.random() * 5); i++) this.tone([[0, 3300 * up], [0.03, 4500 * up], [0.085, 2900 * up]], volume * 0.55, { to: pan, delay: i * (0.12 + Math.random() * 0.05), release: 0.04 })
    } else if (pick < 0.86) { // Barbet: a steady knocking note
      for (let i = 0; i < 7; i++) this.tone([[0, 930 * up], [0.09, 880 * up]], volume * 0.7, { to: pan, delay: i * 0.31, release: 0.05 })
    } else { // House crow
      for (let i = 0; i < 2; i++) { this.tone([[0, 520 * up], [0.08, 610 * up], [0.3, 470 * up]], volume * 0.32, { type: 'sawtooth', to: pan, delay: i * 0.5, attack: 0.02 }); this.burst(1500, 0.28, volume * 0.5, 'bandpass', pan, i * 0.5) }
    }
  }
  step(surface: string | undefined, running: boolean) {
    this.left = !this.left
    const pan = this.ctx.createStereoPanner(); pan.pan.value = this.left ? -0.14 : 0.14; pan.connect(this.dry)
    const v = (running ? 0.4 : 0.26) * (0.85 + Math.random() * 0.3)
    if (surface === 'grass') { this.burst(1900 + Math.random() * 700, 0.13, v * 0.8, 'bandpass', pan); this.burst(240, 0.07, v * 0.7, 'lowpass', pan) }
    else { this.burst(170, 0.07, v * 1.5, 'lowpass', pan); this.burst(surface === 'paving' ? 2600 : 1700, 0.045, v * 0.55, 'bandpass', pan, 0.004); this.burst(950, 0.06, v * 0.4, 'bandpass', pan, running ? 0.05 : 0.09) }
  }

  play(kind: Sound) {
    const r = this.previous
    switch (kind) {
      case 'tap': this.tone([[0, 1500], [0.03, 900]], 0.06, { attack: 0.002, release: 0.02 }); break
      case 'jump': this.burst(700, 0.1, 0.12, 'bandpass'); break
      case 'land': this.burst(190, 0.13, 0.42); this.burst(1500, 0.07, 0.1, 'bandpass'); break
      case 'punch': this.burst(1100, 0.12, 0.2, 'bandpass'); break
      case 'hit': this.burst(260, 0.12, 0.5); this.tone([[0, 170], [0.1, 60]], 0.35, { attack: 0.002 }); break
      case 'door': this.burst(2300, 0.04, 0.13, 'bandpass'); this.burst(210, 0.16, 0.6, 'lowpass', this.dry, 1.18); this.burst(1300, 0.05, 0.2, 'bandpass', this.dry, 1.18); break
      case 'mount': case 'dismount': this.burst(2900, 0.035, 0.14, 'bandpass'); this.burst(320, 0.09, 0.22, 'lowpass', this.dry, 0.05); break
      case 'collision': this.burst(150, 0.32, 0.75); this.burst(2100, 0.2, 0.26, 'bandpass'); this.tone([[0, 120], [0.22, 42]], 0.4, { attack: 0.002 }); break
      case 'discover': [659.25, 880, 1108.73].forEach((hz, i) => this.ring(hz, 1.1, 0.075, [[1, 1, 1], [2, 0.3, 0.6], [3.01, 0.12, 0.35]], i * 0.11)); break
      case 'bell': for (let i = 0; i < 3; i++) this.ring(196, 4.2, 0.16, [[0.5, 0.5, 1], [1, 1, 0.9], [1.19, 0.6, 0.7], [1.5, 0.35, 0.55], [2, 0.6, 0.45], [2.74, 0.25, 0.25], [3.76, 0.12, 0.15]], i * 1.7); break
      case 'start': [392, 523.25, 659.25].forEach((hz, i) => this.ring(hz, 0.7, 0.09, [[1, 1, 1], [2, 0.35, 0.6]], i * 0.09)); break
      case 'gate': this.ring(987.77, 0.5, 0.09, [[1, 1, 1], [2, 0.4, 0.6]]); this.ring(1318.5, 0.7, 0.08, [[1, 1, 1], [2, 0.3, 0.6]], 0.07); break
      case 'win': [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => this.ring(hz, i === 3 ? 1.5 : 0.6, 0.09, [[1, 1, 1], [2, 0.4, 0.7], [3, 0.15, 0.4]], i * 0.1)); break
      case 'lose': [392, 349.23, 293.66].forEach((hz, i) => this.ring(hz, i === 2 ? 1.2 : 0.5, 0.1, [[1, 1, 1], [2, 0.25, 0.6]], i * 0.17)); break
      case 'horn': {
        if (!r || r.mode === 'walk') break
        if (r.vehicle === 'bicycle') { for (let i = 0; i < 7; i++) this.ring(2350, 0.5, 0.06, [[1, 1, 1], [1.51, 0.5, 0.6], [2.62, 0.3, 0.4]], i * 0.055); break }
        this.hornNotes(r.vehicle === 'motorcycle' ? 'motorcycle' : r.body ?? 'hatch')
      }
    }
  }

  update(r: DriveReport, data?: CampusData, night = false) {
    const last = this.previous, t = this.ctx.currentTime, walking = r.mode === 'walk', speed = r.speed / 3.6
    if (data && data !== this.data) { this.data = data; this.trees = (data.trunks ?? []).map(([x, z]) => ({ x, z })) }
    const load = Math.max(0, Math.min(1, r.throttle ?? 0)), bicycle = r.vehicle === 'bicycle'
    const kind: Engine | undefined = r.drone !== undefined ? 'drone' : walking || !r.position || bicycle || r.ignition === false || r.doorMoving ? undefined : r.vehicle === 'motorcycle' ? 'motorcycle' : r.body ?? 'hatch'
    this.setEngine(kind)
    this.previous = r
    if (this.engine) {
      const e = engines[this.engine.kind]
      // Revs climb within a gear and drop at each change, so speed is audible.
      const gear = Math.max(0, e.gears.findIndex((top) => speed < top)), low = gear ? e.gears[gear - 1] * 0.55 : 0, high = e.gears[gear]
      const revs = Math.min(1, Math.max(0, (speed - low) / (high - low)) * 0.85 + load * (speed < 1 ? 0.3 : 0.12))
      const pitch = 1 + revs * (e.top / e.idle - 1) * 0.62
      this.ease(this.engine.source.playbackRate, pitch, last && speed > last.speed / 3.6 ? 0.16 : 0.1)
      this.ease(this.engine.filter.frequency, e.bright * (0.8 + revs * 1.5 + load * 1.2), 0.1)
      this.ease(this.engine.gain.gain, e.level * (0.42 + revs * 0.3 + load * 0.34), 0.1)
    }
    const rolling = !walking && r.position ? speed : 0
    this.ease(this.tyres.gain, Math.min(0.3, rolling * (bicycle ? 0.012 : 0.019)))
    this.ease(this.tyreTone.frequency, r.surface === 'grass' ? 260 : 380 + rolling * 55)
    this.ease(this.chain.gain, bicycle && !walking && speed > 0.4 && !load ? 0.055 : 0, 0.05)
    this.ease(this.chainSource.playbackRate, Math.max(0.3, speed * 0.55))
    const slip = Math.max(0, (r.slipAngle ?? 0) - 0.12)
    this.ease(this.skid.gain, rolling > 2 ? Math.min(0.4, slip * rolling * 0.12 + (r.braking && rolling > 6 ? 0.12 : 0)) : 0, 0.06)
    const gust = 0.7 + 0.2 * Math.sin(t * 0.55) + 0.12 * Math.sin(t * 1.31 + 1)
    this.ease(this.wind.gain, (0.23 + Math.min(0.3, speed * 0.018)) * gust, 0.4)

    let canopy = 0
    if (r.position) for (const tree of this.trees) { const d = Math.hypot(tree.x - r.position[0], tree.z - r.position[1]); if (d < 24) canopy += 1 - d / 24 }
    canopy = Math.min(1, canopy / 7)
    this.ease(this.leaves.gain, (0.014 + canopy * 0.085) * gust, 0.5)
    this.ease(this.insects.gain, night ? 0.03 + canopy * 0.04 : canopy * 0.004, 0.8)
    const fountain = data?.scenicSpots.find((s) => s.id === 'water-fountain')
    if (fountain && r.position) {
      const dx = fountain.position[0] - r.position[0], dz = fountain.position[1] - r.position[1], d = Math.hypot(dx, dz)
      this.ease(this.water.gain, d > 90 ? 0 : 0.5 / (1 + (d / 11) ** 2), 0.2)
      const h = r.heading ?? r.yaw
      this.ease(this.waterPan.pan, Math.max(-0.9, Math.min(0.9, -(dx * Math.cos(h) - dz * Math.sin(h)) / Math.max(8, d))))
    }
    if (t > this.nextBird) { if (this.nextBird) this.bird((0.018 + canopy * 0.045) * (speed > 6 ? 0.6 : 1), night); this.nextBird = t + (night ? 9 : 3.5) + Math.random() * (night ? 14 : 7) }

    if (walking && r.drone === undefined && !r.airborne && !r.doorMoving && last?.position && r.position && speed > 0.3) {
      this.stepLeft -= Math.min(2, Math.hypot(r.position[0] - last.position[0], r.position[1] - last.position[1]))
      if (this.stepLeft <= 0) { this.step(r.surface, speed > 2.8); this.stepLeft = speed > 2.8 ? 1.25 : 0.72 }
    } else this.stepLeft = 0.2
  }
}

const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* Storage is optional. */ } }

export function useCampusAudio(active: boolean, report: DriveReport, data?: CampusData, lighting = 'day') {
  const sound = useRef<CampusSound | null>(null)
  const [wanted, setWanted] = useState(() => read('ssn-sound') !== 'off')
  const [volume, setLevel] = useState(() => { const v = Number(read('ssn-volume') ?? 0.8); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.8 })
  const state = useRef({ wanted, volume, active }); state.current = { wanted, volume, active }
  /** Browsers only allow audio after a tap or key press, so this is called from one. */
  const start = useCallback((force = false) => {
    if (!state.current.wanted && !force) return
    try {
      const existing = sound.current?.ctx as AudioContext | undefined
      if (existing) { if (existing.state === 'suspended' && !document.hidden) void existing.resume() } else speaker.current = sound.current = new CampusSound(new AudioContext(), state.current.volume)
    } catch { /* The campus works without sound. */ }
  }, [])
  const stop = useCallback(() => { const old = sound.current; sound.current = null; speaker.current = null; if (old) void (old.ctx as AudioContext).close().catch(() => {}) }, [])
  const toggle = useCallback(() => { const next = !state.current.wanted; setWanted(next); write('ssn-sound', next ? 'on' : 'off'); if (!next) stop(); else if (state.current.active) start(true) }, [start, stop])
  const setVolume = useCallback((next: number) => { setLevel(next); write('ssn-volume', String(next)); const s = sound.current; if (s) s.ease(s.master.gain, next, 0.03) }, [])
  const play = useCallback((kind: Sound) => { if ((sound.current?.ctx as AudioContext | undefined)?.state === 'running') sound.current!.play(kind) }, [])
  useEffect(() => { if (!active) stop() }, [active, stop])
  useEffect(() => {
    if (!active) return
    const wake = () => start()
    window.addEventListener('pointerdown', wake); window.addEventListener('keydown', wake)
    const visibility = () => { const ctx = sound.current?.ctx as AudioContext | undefined; if (ctx) void (document.hidden ? ctx.suspend() : ctx.resume()) }
    document.addEventListener('visibilitychange', visibility)
    return () => { window.removeEventListener('pointerdown', wake); window.removeEventListener('keydown', wake); document.removeEventListener('visibilitychange', visibility) }
  }, [active, start])
  const latest = useRef({ report, data, lighting }); latest.current = { report, data, lighting }
  useEffect(() => { if (active) sound.current?.update(report, data, lighting === 'night') }, [active, report, data, lighting])
  // Standing still sends no reports, but the wind and the birds carry on.
  useEffect(() => { const timer = window.setInterval(() => { const l = latest.current; if (state.current.active) sound.current?.update(l.report, l.data, l.lighting === 'night') }, 700); return () => window.clearInterval(timer) }, [])
  useEffect(() => stop, [stop])
  return { enabled: wanted, volume, setVolume, toggle, start, play }
}
