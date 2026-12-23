import type { CampusData } from '../campus-scene'
import { moment } from '../analytics'
import type { KenneySkinId } from '../multiplayer/types'
import type { Crowd } from './crowd-model'
import { game, rupees, showCard, type JobView } from './game'
import { live, near, type Pin } from './live'
import type { Roads } from './roads'
import { say } from './voice'

type Spot = { x: number; z: number }
export interface JobInfo { id: string; title: string; how: string; place: string; unit?: 'seconds' }
/** Shown in the menu and at each marker. Place ids are the campus dataset's own. */
export const jobList: JobInfo[] = [
  { id: 'auto', title: 'Auto driver', how: 'Pick students up and drop them where they ask. Drive smoothly for a better tip.', place: 'start' },
  { id: 'bell', title: 'Beat the bell', how: 'Get from the main gate to the CSE block before first hour. Walking is too slow.', place: 'main-entrance' },
  { id: 'coffee', title: 'Coffee for the professor', how: 'Carry a filter coffee from Metro Cafe to the Mechanical Block without spilling it.', place: 'metro-cafe' },
  { id: 'bus', title: 'Morning bus', how: 'Drive the college bus and stop for everyone who is waiting.', place: 'node/5147015167' },
  { id: 'lap', title: 'Campus lap', how: 'Drive through every checkpoint. Your best time is saved.', place: 'clock-tower', unit: 'seconds' },
  { id: 'cards', title: 'Lost ID cards', how: 'Find five ID cards dropped around the fountain. Best done on foot.', place: 'water-fountain' },
]
const givers: Record<string, { name: string; voice: string; skin: KenneySkinId; color: string }> = {
  bell: { name: 'Arjun', voice: 'arjun', skin: 'skater-masculine', color: '#2f6fb0' }, coffee: { name: 'Cafe master', voice: 'master', skin: 'adventurer', color: '#e6e2d8' },
  bus: { name: 'Professor Raghavan', voice: 'prof', skin: 'adventurer', color: '#8fb3dd' }, lap: { name: 'Karthik', voice: 'karthik', skin: 'skater-masculine', color: '#b8322a' }, cards: { name: 'Vignesh', voice: 'vignesh', skin: 'criminal-masculine', color: '#4a7fb5' },
}
const riders: { name: string; voice: string; skin: KenneySkinId; color: string }[] = [
  { name: 'Priya', voice: 'priya', skin: 'skater-feminine', color: '#6a4c93' }, { name: 'Kavya', voice: 'kavya', skin: 'cyborg-feminine', color: '#b8322a' },
  { name: 'Arjun', voice: 'arjun', skin: 'skater-masculine', color: '#1f7a5c' }, { name: 'Karthik', voice: 'karthik', skin: 'skater-masculine', color: '#d99a26' },
]
const wants: Record<string, string[]> = {
  priya: ['clock-tower', 'central-library', 'metro-cafe', 'main-entrance'], kavya: ['way/1435780741', 'way/1435780742', 'water-fountain', 'main-entrance'],
  arjun: ['metro-cafe', 'node/5147015167', 'node/5147015166', 'clock-tower'], karthik: ['node/5147015165', 'central-library', 'node/5147015167', 'water-fountain'],
}
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]

export interface Marker extends Spot { kind: 'job' | 'goal' | 'next' | 'item'; radius: number; id: string }

/** Runs one job at a time. Everything that must be remembered between frames sits in `run`. */
export class Jobs {
  offers: { info: JobInfo; at: Spot; pin?: Pin }[] = []
  markers: Marker[] = []
  run: { id: string; step: number; time: number; [key: string]: unknown } | null = null
  names = new Map<string, string>()
  private places = new Map<string, Spot>()
  private idle = 0
  constructor(data: CampusData, private roads: Roads, private crowd: Crowd, private fits: (x: number, z: number) => boolean, start: Spot & { yaw: number }) {
    for (const p of [...data.scenicSpots, ...data.landmarks, ...data.geoEvidence.referencePoints]) { this.places.set(p.id, { x: p.position[0], z: p.position[1] }); this.names.set(p.id, p.name) }
    this.places.set('start', { x: start.x + Math.sin(start.yaw) * 34, z: start.z + Math.cos(start.yaw) * 34 })
    for (const info of jobList) {
      const place = this.places.get(info.place); if (!place) continue
      const at = this.kerb(place), giver = givers[info.id]
      this.offers.push({ info, at, pin: giver && { id: `giver-${info.id}`, ...giver, ...this.beside(at) } })
    }
    this.reset()
  }
  /** Where a vehicle would stop for a place: the closest point on a road. */
  private kerb(place: Spot): Spot { const n = this.roads.nearest(place.x, place.z); return { x: n.x, z: n.z } }
  /** Somewhere to stand next to a point on the road. */
  private beside(at: Spot, reach = 4.2) {
    for (const r of [reach, reach + 1.5, reach + 3, reach + 5]) for (let i = 0; i < 16; i++) { const a = i * 2.4, x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r; if (this.fits(x, z) && this.roads.nearest(x, z).distance > 2.6) return { x, z, yaw: Math.atan2(at.x - x, at.z - z) } }
    return { ...at, yaw: 0 }
  }
  private reset() {
    this.run = null; this.markers = this.offers.map((o) => ({ ...o.at, kind: 'job' as const, radius: 3.4, id: o.info.id })); live.pins = this.offers.flatMap((o) => o.pin ? [o.pin] : [])
    game.set({ job: null, goal: null }); this.idle = 0
  }
  private view(objective: string, extra: Partial<JobView> = {}) {
    const title = jobList.find((j) => j.id === this.run!.id)!.title, old = game.get().job, next: JobView = { title, objective, ...extra }
    if (!old || old.objective !== next.objective || old.time !== next.time || old.note !== next.note || Math.abs((old.meter?.value ?? -1) - (next.meter?.value ?? -1)) > 0.004) game.set({ job: next })
  }
  private goal(at: Spot, label: string, radius = 5, kind: Marker['kind'] = 'goal') { this.markers = [{ ...at, kind, radius, id: 'goal' }]; game.set({ goal: { x: at.x, z: at.z, label } }) }
  private finish(kind: 'win' | 'lose', title: string, detail: string, amount = 0, count = true) {
    const id = this.run!.id
    if (kind === 'win') moment(`/job/${id}/done`, '/job/[job]/done')
    if (amount) game.earn(amount)
    if (kind === 'win' && count) { const done = game.get().done; game.set({ done: { ...done, [id]: (done[id] ?? 0) + 1 } }) }
    showCard({ kind, title, detail, amount: amount || undefined }); window.dispatchEvent(new CustomEvent('ssn-game-feedback', { detail: kind === 'win' ? 'win' : 'lose' }))
    this.reset(); this.idle = -3
  }
  quit() { if (!this.run) return; const earned = Number(this.run.earned ?? 0), rides_ = Number(this.run.rides ?? 0); if (rides_) this.finish('win', 'Shift over', `${rides_} ${rides_ === 1 ? 'ride' : 'rides'}, ${rupees(earned)} earned`, 0, false); else this.finish('lose', 'Job stopped', 'You can start it again whenever you like.') }

  start(id: string) {
    const offer = this.offers.find((o) => o.info.id === id); if (!offer || this.run) return
    const { info, at } = offer
    showCard({ kind: 'start', title: info.title, detail: info.how }, 4.5); window.dispatchEvent(new CustomEvent('ssn-game-feedback', { detail: 'start' }))
    moment(`/job/${id}/started`, '/job/[job]/started')
    this.run = { id, step: 0, time: 0 }; live.pins = offer.pin ? [offer.pin] : []
    const speak = (mood: string) => { const g = givers[id]; if (g) window.setTimeout(() => say(g.voice, mood, { name: g.name, at: offer.pin, priority: 3 }), 500) }
    const road = this.roads.nearest(at.x, at.z), a = this.roads.nodes[road.a], b = this.roads.nodes[road.b], yaw = Math.atan2(b.x - a.x, b.z - a.z)
    if (id === 'auto') { if (live.player.mode !== 'car' || live.player.body !== 'auto') live.place = { ...at, yaw, ride: 'auto', onFoot: false }; Object.assign(this.run, { earned: 0, rides: 0 }); this.nextFare() }
    if (id === 'bell') { const goal = this.kerb(this.places.get('way/1435780741')!), path = this.roads.route(road.a, this.roads.nearest(goal.x, goal.z).a); this.run.limit = Math.round((path ? this.roads.lengthOf(path) : 750) / 6.6 + 12); this.goal(goal, 'CSE block', 8); speak('job:bell') }
    if (id === 'coffee') { const goal = this.kerb(this.places.get('node/5147015166')!); Object.assign(this.run, { full: 1, heat: 1 }); this.goal(goal, 'Mechanical Block', 6); speak('coffee') }
    if (id === 'bus') { live.place = { ...at, yaw, ride: 'bus', onFoot: false }; this.run.stops = this.busStops(road.a); this.run.waiting = 0; this.busStop(); speak('job:bus') }
    if (id === 'lap') { this.run.gates = this.lapGates(); this.run.limit = 0; this.gate(); if (live.player.mode === 'walk') live.place = { ...at, yaw: this.facing(at, (this.run.gates as Spot[])[0]), onFoot: false }; speak('job:lap') }
    if (id === 'cards') { this.scatter(this.places.get('water-fountain')!); speak('job:cards') }
  }
  private facing(a: Spot, b: Spot) { return Math.atan2(b.x - a.x, b.z - a.z) }

  /* Auto driver */
  private nextFare() {
    const p = live.player, who = pick(riders.filter((r) => r.name !== this.run!.last))
    let at: Spot | null = null
    for (let i = 0; i < 60 && !at; i++) { const n = this.roads.nodes[Math.floor(Math.random() * this.roads.nodes.length)], d = near(n, p.x, p.z); if (d > 45 && d < (i < 40 ? 190 : 400)) at = { x: n.x, z: n.z } }
    at ??= this.kerb(this.places.get('clock-tower')!)
    const pin: Pin = { id: 'fare', ...who, ...this.beside(at, 3.2), boards: true }
    const here = this.kerb(at), options = wants[who.voice].filter((id) => near(this.kerb(this.places.get(id)!), here.x, here.z) > 130), to = pick(options.length ? options : wants[who.voice])
    Object.assign(this.run!, { step: 0, pin, to, last: who.name, hits: 0, rough: 0, clock: 0, hurried: false, waited: 0, who })
    live.pins = [pin]; this.goal(at, who.name, 7)
  }
  private auto(dt: number) {
    const r = this.run!, p = live.player, pin = r.pin as Pin, who = r.who as typeof riders[number], goal = this.markers[0], tally = Number(r.rides) ? `${rupees(Number(r.earned))} from ${r.rides} ${r.rides === 1 ? 'ride' : 'rides'}` : undefined
    const seated = p.mode === 'car' && p.body === 'auto', there = goal && near(goal, p.x, p.z) < goal.radius && Math.abs(p.speed) < 1
    if (!seated && r.step !== 1) { this.view('Get back in your auto', { note: tally }); return }
    if (r.step === 0) {
      this.view(there ? `Wait for ${who.name} to get in` : `Pick up ${who.name}`, { note: tally })
      if (there) { this.crowd.board(pin); say(who.voice, 'ride', { name: who.name, at: pin, priority: 3 }); r.step = 1; r.waited = 0 }
    } else if (r.step === 1) {
      r.waited = Number(r.waited) + dt; this.view(`Wait for ${who.name} to get in`, { note: tally })
      if (!this.crowd.boarding() && Number(r.waited) > 2.6) {
        const id = String(r.to), at = this.kerb(this.places.get(id)!); r.step = 2; r.clock = 0; r.distance = near(at, p.x, p.z); this.goal(at, this.names.get(id)!, 7)
        say(who.voice, `to:${id}`, { name: who.name, priority: 3 })
      }
    } else {
      r.clock = Number(r.clock) + dt; const name = this.names.get(String(r.to))!
      if (p.impact > 0) { r.hits = Number(r.hits) + 1; say(who.voice, 'hit', { name: who.name, priority: 2 }) }
      if (Math.abs(p.slip) > 0.3 && Math.abs(p.speed) > 5) r.rough = Number(r.rough) + dt
      if (!r.hurried && Number(r.clock) > Number(r.distance) / 5) { r.hurried = true; say(who.voice, 'hurry', { name: who.name }) }
      const comfort = Math.max(0, 1 - Number(r.hits) * 0.25 - Number(r.rough) * 0.12)
      this.view(there ? 'Stopping' : `Drop ${who.name} at ${name}`, { meter: { label: 'Comfort', value: comfort }, note: tally })
      if (there) {
        const fare = Math.round((25 + Number(r.distance) * 0.14) / 5) * 5, tip = Math.round(fare * 0.5 * comfort * (r.hurried ? 0.4 : 1) / 5) * 5
        say(who.voice, comfort > 0.6 ? 'thanks' : 'rough', { name: who.name, priority: 3 }); game.earn(fare + tip); r.earned = Number(r.earned) + fare + tip; r.rides = Number(r.rides) + 1
        const done = game.get().done; game.set({ done: { ...done, auto: (done.auto ?? 0) + 1 } })
        showCard({ kind: 'win', title: `${rupees(fare + tip)}`, detail: tip ? `${rupees(fare)} fare and ${rupees(tip)} tip` : 'Fare paid. No tip this time.' }, 3); window.dispatchEvent(new CustomEvent('ssn-game-feedback', { detail: 'win' }))
        this.nextFare()
      }
    }
  }

  /* Morning bus */
  private busStops(from: number) {
    const wide = this.roads.nodes.flatMap((n, i) => n.links.some((l) => l.width >= 7) ? [i] : [])
    const stops: number[] = []; let at = from
    for (let k = 0; k < 4; k++) { const next = wide.filter((i) => { const path = near(this.roads.nodes[i], this.roads.nodes[at].x, this.roads.nodes[at].z); return path > 90 && path < 330 && !stops.some((s) => near(this.roads.nodes[s], this.roads.nodes[i].x, this.roads.nodes[i].z) < 80) }); if (!next.length) break; at = pick(next); stops.push(at) }
    return stops.map((i) => ({ x: this.roads.nodes[i].x, z: this.roads.nodes[i].z }))
  }
  private busStop() {
    const r = this.run!, stops = r.stops as Spot[], at = stops[r.step as number]
    this.goal(at, `Stop ${Number(r.step) + 1}`, 9); r.clock = 0; r.waited = 0; r.limit = Math.max(50, near(at, live.player.x, live.player.z) / 3.4 + 28)
    live.pins = riders.slice(0, 2 + Number(r.step) % 2).map((w, i) => ({ id: `stop-${r.step}-${i}`, ...w, ...this.beside({ x: at.x + i * 0.9, z: at.z + i * 0.7 }, 4.6), boards: true }))
  }
  private bus(dt: number) {
    const r = this.run!, p = live.player, stops = r.stops as Spot[], goal = this.markers[0], there = near(goal, p.x, p.z) < goal.radius && Math.abs(p.speed) < 1
    r.clock = Number(r.clock) + dt; const left = Number(r.limit) - Number(r.clock)
    if (p.mode !== 'car' || p.body !== 'bus') { this.view('Get back in the bus', { time: left }); if (left < 0) this.finish('lose', 'Bus missed', 'The students walked.'); return }
    this.view(Number(r.waited) ? 'Hold still while they get on' : `Drive to stop ${Number(r.step) + 1} of ${stops.length}`, { time: left })
    if (left < 0) { say('prof', 'job:bus-lose', { name: 'Professor Raghavan', priority: 3 }); this.finish('lose', 'Running late', 'The students gave up waiting.'); return }
    if (there && !r.waited) { for (const pin of [...live.pins]) this.crowd.board(pin); r.waited = 0.01; say(pick(riders).voice, 'hello', { priority: 1 }) }
    if (r.waited) {
      r.waited = Number(r.waited) + dt
      if (Number(r.waited) > 3.4) { r.step = Number(r.step) + 1; if (Number(r.step) >= stops.length) { say('prof', 'job:bus-win', { name: 'Professor Raghavan', priority: 3 }); this.finish('win', 'Everyone is on board', `${stops.length} stops, right on time`, 180) } else this.busStop() }
    }
  }

  /* Campus lap */
  private lapGates() {
    const via = ['clock-tower', 'way/1435780741', 'node/5147015166', 'clock-tower'].map((id) => { const n = this.roads.nearest(this.places.get(id)!.x, this.places.get(id)!.z); return near(this.roads.nodes[n.a], n.x, n.z) < near(this.roads.nodes[n.b], n.x, n.z) ? n.a : n.b })
    const path: number[] = [via[0]]; for (let i = 1; i < via.length; i++) { const leg = this.roads.route(via[i - 1], via[i]); if (leg) path.push(...leg.slice(1)) }
    const gates: Spot[] = []; let since = 0
    for (let i = 1; i < path.length; i++) { const a = this.roads.nodes[path[i - 1]], b = this.roads.nodes[path[i]], l = Math.hypot(b.x - a.x, b.z - a.z); let t = 95 - since; while (t <= l) { gates.push({ x: a.x + (b.x - a.x) * t / l, z: a.z + (b.z - a.z) * t / l }); t += 95 } since = l - (t - 95) }
    gates.push({ ...this.roads.nodes[path.at(-1)!] }); return gates.map(({ x, z }) => ({ x, z }))
  }
  private gate() { const r = this.run!, gates = r.gates as Spot[], i = Number(r.step); this.goal(gates[i], i === gates.length - 1 ? 'Finish' : `Checkpoint ${i + 1}`, 6.5); if (gates[i + 1]) this.markers.push({ ...gates[i + 1], kind: 'next', radius: 6.5, id: 'next' }) }
  private lap() {
    const r = this.run!, gates = r.gates as Spot[], p = live.player, best = game.get().best.lap
    this.view(p.mode === 'walk' ? 'Get in something fast' : `Checkpoint ${Number(r.step) + 1} of ${gates.length}`, { time: r.time, note: best ? `Best ${clock(best)}` : undefined })
    if (near(gates[Number(r.step)], p.x, p.z) < 7.5) {
      r.step = Number(r.step) + 1; window.dispatchEvent(new CustomEvent('ssn-game-feedback', { detail: 'gate' }))
      if (Number(r.step) >= gates.length) { const time = Math.round(r.time * 10) / 10, record = !best || time < best; if (record) game.set({ best: { ...game.get().best, lap: time } }); say('karthik', record ? 'job:lap-win' : 'job:lap-lose', { name: 'Karthik', priority: 3 }); this.finish('win', clock(time), record ? best ? `New best, ${(best - time).toFixed(1)} seconds faster` : 'Your first time on the board' : `Best is still ${clock(best)}`, record ? 150 : 60) } else this.gate()
    } else if (r.time > 600) this.finish('lose', 'Lap abandoned', 'Ten minutes is a long lap.')
  }

  /* Beat the bell, coffee run, lost cards */
  private bell() {
    const r = this.run!, left = Number(r.limit) - r.time, goal = this.markers[0]
    this.view(live.player.mode === 'walk' && left > 20 ? 'Find a ride and get to the CSE block' : 'Get to the CSE block', { time: left })
    if (near(goal, live.player.x, live.player.z) < goal.radius) { say('arjun', 'job:bell-win', { name: 'Arjun', priority: 3 }); this.finish('win', 'You made it', `${Math.max(1, Math.round(left))} seconds to spare`, 80 + Math.round(left) * 2) }
    else if (left <= 0) { say('arjun', 'job:bell-lose', { name: 'Arjun', priority: 3 }); this.finish('lose', 'Marked absent', 'The door is closed. Try a faster ride.') }
  }
  private coffee(dt: number) {
    const r = this.run!, p = live.player, wild = (p.impact > 0 ? 0.28 : 0) + (p.mode !== 'walk' && Math.abs(p.speed) > 9 ? dt * 0.05 : 0) + Math.abs(p.slip) * dt * 0.7 + (p.airborne ? dt * 0.5 : 0)
    r.full = Math.max(0, Number(r.full) - wild); r.heat = Math.max(0, Number(r.heat) - dt / 100)
    const goal = this.markers[0], left = Number(r.heat) * 100
    this.view('Take the coffee to the Mechanical Block', { time: left, meter: { label: 'Coffee left', value: Number(r.full) } })
    if (Number(r.full) < 0.2) { say('prof', 'job:coffee-lose', { name: 'Professor Raghavan', priority: 3 }); this.finish('lose', 'All over the road', 'Take the corners gently and avoid bumps.') }
    else if (left <= 0) { this.finish('lose', 'Stone cold', 'Nobody drinks cold filter coffee.') }
    else if (near(goal, p.x, p.z) < goal.radius && Math.abs(p.speed) < 2) { say('prof', 'job:coffee-win', { name: 'Professor Raghavan', priority: 3 }); this.finish('win', 'Still hot', `${Math.round(Number(r.full) * 100)}% of the coffee arrived`, Math.round(60 + Number(r.full) * 90)) }
  }
  private scatter(centre: Spot) {
    const items: Marker[] = []
    for (let i = 0; i < 400 && items.length < 5; i++) { const a = Math.random() * 7, r = 12 + Math.random() * 62, x = centre.x + Math.sin(a) * r, z = centre.z + Math.cos(a) * r; if (this.fits(x, z) && !items.some((m) => near(m, x, z) < 22)) items.push({ x, z, kind: 'item', radius: 1.6, id: `card-${items.length}` }) }
    this.markers = items; this.run!.total = items.length
  }
  private cards() {
    const r = this.run!, p = live.player, found = this.markers.find((m) => near(m, p.x, p.z) < m.radius && p.mode === 'walk'), total = Number(r.total)
    if (found) { this.markers = this.markers.filter((m) => m !== found); window.dispatchEvent(new CustomEvent('ssn-game-feedback', { detail: 'gate' })) }
    if (!this.markers.length) { say('vignesh', 'job:cards-win', { name: 'Vignesh', priority: 3 }); this.finish('win', 'All five found', 'Vignesh can enter the lab again', 120); return }
    const next = [...this.markers].sort((a, b) => near(a, p.x, p.z) - near(b, p.x, p.z))[0]
    game.set({ goal: { x: next.x, z: next.z, label: 'Nearest card' } })
    this.view(p.mode === 'walk' ? `Find the ID cards, ${total - this.markers.length} of ${total}` : 'Get out and look around on foot', { time: 300 - r.time })
    if (r.time > 300) this.finish('lose', 'Out of time', 'Someone else will find them.')
  }

  step(dt: number) {
    const p = live.player
    if (this.run) {
      this.run.time += dt
      const step = { auto: () => this.auto(dt), bus: () => this.bus(dt), lap: () => this.lap(), bell: () => this.bell(), coffee: () => this.coffee(dt), cards: () => this.cards() }[this.run.id]
      if (!live.place) step?.()
      return
    }
    this.idle += dt
    const on = this.idle > 0 && !live.place ? this.offers.find((o) => near(o.at, p.x, p.z) < 4.6 && Math.abs(p.speed) < 3) : undefined, offer = game.get().offer
    if (on?.info.id !== offer?.id) game.set({ offer: on ? { id: on.info.id, title: on.info.title } : null })
  }
}
export const clock = (seconds: number) => { const s = Math.max(0, seconds), m = Math.floor(s / 60); return `${m}:${(s - m * 60 < 10 ? '0' : '') + (s - m * 60).toFixed(seconds % 1 ? 1 : 0)}` }
