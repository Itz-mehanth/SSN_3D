import type { CampusSound } from '../campus-audio'
import { live } from './live'
import { game } from './game'
import { say } from './voice'

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12)
export const stations = ['Off', 'Canteen Lo-fi', 'Kuthu Express', 'OMR Night Drive'] as const

/**
 * Car radio. Each station is a small composition scheduled a moment ahead of time from chords, a scale and
 * drum patterns, with choices drawn at random, so it never needs a download and never repeats exactly.
 */
export class Radio {
  station = 0; private out: GainNode; private bus: GainNode; private next = 0; private beat = 0; private motif: number[] = []; private talkAt = 0; private lead = 0
  constructor(private sound: CampusSound) {
    const ctx = sound.ctx
    this.out = ctx.createGain(); this.out.gain.value = 0; this.bus = ctx.createGain()
    // A car door speaker: no deep bass, gently rolled-off top.
    const low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter(); low.type = 'highpass'; low.frequency.value = 70; high.type = 'lowpass'; high.frequency.value = 6500
    this.bus.connect(low); low.connect(high); high.connect(this.out); this.out.connect(sound.ducked)
  }
  tune(station: number) {
    this.station = station; this.beat = 0; this.next = this.sound.ctx.currentTime + 0.12; this.talkAt = this.next + 14 + Math.random() * 10; this.motif = []
    this.sound.burst(2400, 0.16, 0.07, 'bandpass')
  }
  /** Called several times a second; schedules whatever falls in the next half second. */
  step(listening: boolean) {
    const t = this.sound.ctx.currentTime
    this.sound.ease(this.out.gain, listening && this.station ? 0.34 : 0, 0.15)
    if (!listening || !this.station) { this.next = 0; return }
    if (this.next < t) { this.next = t + 0.08; this.beat = Math.ceil(this.beat / 16) * 16 }
    const play = this.station === 1 ? this.lofi : this.station === 2 ? this.kuthu : this.drive
    while (this.next < t + 0.5) { this.next += play.call(this, this.next); this.beat++ }
    if (t > this.talkAt) { this.talkAt = t + 55 + Math.random() * 40; const mood = live.rain > 0.4 ? 'radio-rain' : live.night && Math.random() < 0.5 ? 'radio-night' : 'radio'; say('nila', mood, { name: 'Nila, on the radio', radio: true, priority: 0 }) }
  }
  private note(hz: number, at: number, length: number, level: number, type: OscillatorType, cut: number, { attack = 0.006, glide = 0, wobble = 0, detune = 0 } = {}) {
    const c = this.sound.ctx, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter()
    o.type = type; o.detune.value = detune; o.frequency.setValueAtTime(glide ? hz * 2 ** (glide / 12) : hz, at); if (glide) o.frequency.exponentialRampToValueAtTime(hz, at + 0.09)
    if (wobble) for (let k = 1; k < length / 0.05; k++) o.frequency.linearRampToValueAtTime(hz * (1 + Math.sin(k * 1.9) * wobble * Math.min(1, k / 5)), at + 0.09 + k * 0.05)
    f.type = 'lowpass'; f.frequency.setValueAtTime(cut, at); f.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.45), at + length)
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(level, at + attack); g.gain.exponentialRampToValueAtTime(level * 0.55, at + length * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, at + length)
    o.connect(f); f.connect(g); g.connect(this.bus); o.start(at); o.stop(at + length + 0.02)
  }
  private hit(at: number, hz: number, length: number, level: number, type: BiquadFilterType = 'highpass', q = 0.7) { const c = this.sound.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.sound.noise; f.type = type; f.frequency.value = hz; f.Q.value = q; g.gain.setValueAtTime(level, at); g.gain.exponentialRampToValueAtTime(0.0001, at + length); s.connect(f); f.connect(g); g.connect(this.bus); s.start(at, Math.random() * 3); s.stop(at + length) }
  private drum(at: number, from: number, to: number, length: number, level: number) { const c = this.sound.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + length * 0.6); g.gain.setValueAtTime(level, at); g.gain.exponentialRampToValueAtTime(0.0001, at + length); o.connect(g); g.connect(this.bus); o.start(at); o.stop(at + length) }

  /** 76 bpm: electric-piano sevenths, brushed drums and a sparse pentatonic line. */
  private lofi(t: number) {
    const s = 60 / 76 / 4, i = this.beat % 16, bar = Math.floor(this.beat / 16), swing = i % 2 ? s * 0.18 : 0, at = t + swing
    const chord = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [55, 59, 62, 65], [53, 57, 60, 64], [52, 56, 59, 62], [57, 60, 64, 67], [55, 58, 62, 65]][bar % 8]
    if (i === 0 || i === 10) chord.forEach((n, k) => { this.note(midi(n), at + k * 0.014, i ? 0.9 : 1.7, 0.1, 'sine', 2400); this.note(midi(n + 12), at + k * 0.014, 0.5, 0.025, 'triangle', 3000) })
    if (i === 0 || i === 7) this.note(midi(chord[0] - 12), at, 0.7, 0.26, 'triangle', 420)
    if (i === 0 || i === 9 || (i === 6 && bar % 2)) this.drum(at, 120, 44, 0.24, 0.62)
    if (i === 4 || i === 12) { this.hit(at, 1700, 0.15, 0.2, 'bandpass'); this.drum(at, 210, 150, 0.09, 0.16) }
    if (i % 2 === 0) this.hit(at, 7600, i % 4 ? 0.035 : 0.055, 0.055)
    if (i === 0) this.hit(t, 4000, s * 16, 0.006, 'bandpass')
    if ([3, 6, 8, 11, 14].includes(i) && Math.random() < 0.4 && bar % 4 !== 3) this.note(midi([69, 72, 74, 76, 79, 81][Math.floor(Math.random() * 6)]), at, 0.7, 0.085, 'triangle', 2100, { glide: Math.random() < 0.3 ? -1 : 0 })
    return s
  }
  /** Fast six-eight street drumming with a reed lead in the pentatonic raga Mohanam. */
  private kuthu(t: number) {
    const s = 60 / 138 / 3, i = this.beat % 12, bar = Math.floor(this.beat / 12), scale = [0, 2, 4, 7, 9]
    if ([0, 6].includes(i)) this.drum(t, 150, 58, 0.24, 0.8)
    if ([3, 5, 9, 11].includes(i)) this.drum(t, 330, 230, 0.1, 0.42)
    if ([2, 4, 8, 10].includes(i) || (bar % 4 === 3 && i > 5)) { this.hit(t, 2900, 0.045, 0.24, 'bandpass', 2); this.drum(t, 520, 420, 0.05, 0.16) }
    if (i % 3 === 0) this.hit(t, 8200, 0.05, 0.1)
    if (i === 3 || i === 9) this.hit(t, 1300, 0.09, 0.26, 'bandpass', 1.4)
    if (i % 6 === 0) this.note(midi(38 + (bar % 4 === 2 ? 5 : 0)), t, s * 5, 0.24, 'sawtooth', 380)
    if (bar % 8 === 0 && i === 0) { let at = 2 + Math.floor(Math.random() * 4); this.motif = Array.from({ length: 24 }, (_, k) => { at = Math.max(0, Math.min(9, at + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)])); return Math.random() < (k % 3 ? 0.34 : 0.86) ? at : -1 }); this.motif[23] = 0 }
    const step = this.motif[(bar % 2) * 12 + i]
    if (bar % 8 > 1 && step >= 0) { const n = 62 + scale[step % 5] + 12 * Math.floor(step / 5), long = s * (1.5 + Math.random() * 1.6); this.note(midi(n), t, long, 0.14, 'sawtooth', 2600, { attack: 0.016, glide: step < this.lead ? 1.4 : -1.4, wobble: 0.012 }); this.note(midi(n), t, long, 0.07, 'square', 1500, { attack: 0.016, detune: 9 }); this.lead = step }
    return s
  }
  /** 104 bpm synthwave: pulsing bass, wide chords and a slow arpeggio. */
  private drive(t: number) {
    const s = 60 / 104 / 4, i = this.beat % 16, bar = Math.floor(this.beat / 16), root = [45, 41, 48, 43][Math.floor(bar / 2) % 4], minor = root === 45
    const chord = [0, minor ? 3 : 4, 7, 12]
    if (i % 4 === 0) this.drum(t, 140, 42, 0.26, 0.7)
    if (i === 4 || i === 12) { this.hit(t, 1500, 0.24, 0.3, 'bandpass', 0.5); this.drum(t, 240, 170, 0.12, 0.2) }
    if (i % 2 === 0) { this.note(midi(root - 12 + (i === 14 ? 12 : 0)), t, s * 1.7, i % 4 ? 0.26 : 0.13, 'sawtooth', 620); this.hit(t, 9000, 0.03, i % 4 ? 0.09 : 0.03) }
    if (i === 0 && bar % 2 === 0) for (const k of chord) for (const d of [-9, 8]) this.note(midi(root + 12 + k), t, s * 31, 0.032, 'sawtooth', 1300, { attack: 0.5, detune: d })
    if (bar % 8 > 1) { const k = [0, 1, 2, 3, 2, 1, 2, 3][i % 8]; if (i % 2 === 0 || Math.random() < 0.3) this.note(midi(root + 24 + chord[k]), t, s * 2.4, 0.05, 'square', 2300) }
    if (bar % 8 > 4 && [0, 6, 10].includes(i)) this.note(midi(root + 24 + chord[(bar + i) % 4]), t, s * 5, 0.07, 'sawtooth', 2600, { attack: 0.03, wobble: 0.006 })
    return s
  }
}
export function announce(station: number) { game.set({ radio: station ? stations[station] : 'Radio off' }); window.setTimeout(() => { if (game.get().radio === (station ? stations[station] : 'Radio off')) game.set({ radio: null }) }, 2600) }
