import type { CampusData, Point } from '../campus-scene'
import type { PlayerPose } from '../player-character'
import { bodyFor, type KenneySkinId } from '../multiplayer/types'
import { rides } from '../rides'
import { game } from './game'
import { live, near, type Person, type Pin } from './live'
import type { Keeper } from '../world/seating'
import type { Roads } from './roads'
import { say, speaking } from './voice'

type Mode = 'stroll' | 'gather' | 'talk' | 'dodge' | 'down' | 'pinned' | 'board'
export interface Agent extends Person {
  pose: { current: PlayerPose }
  mode: Mode; time: number; speed: number; from: number; to: number; side: number; stuck: number; home: { x: number; z: number; yaw: number } | null
  /** Works here: always at their place, and never sent off to be somebody else. */
  staff?: boolean; pin: Pin | null; vx: number; vz: number; cool: number; chat: number; heard: number; pace: number
}
import { moment } from '../analytics'
const looks: { skin: KenneySkinId; voices: string[]; colors: string[]; names: Record<string, string[]> }[] = [
  { skin: 'skater-masculine', voices: ['arjun', 'karthik'], colors: ['#2f6fb0', '#b8322a', '#2b3038', '#1f7a5c', '#d99a26'], names: { arjun: ['Arjun', 'Rahul', 'Naveen', 'Ashwin'], karthik: ['Karthik', 'Surya', 'Dinesh', 'Vijay'] } },
  { skin: 'skater-feminine', voices: ['priya'], colors: ['#1f7a5c', '#b5452f', '#6a4c93', '#d99a26', '#2f6fb0'], names: { priya: ['Priya', 'Divya', 'Meera', 'Anitha'] } },
  { skin: 'cyborg-feminine', voices: ['kavya'], colors: ['#d99a26', '#b8322a', '#e6e2d8', '#6a4c93'], names: { kavya: ['Kavya', 'Nithya', 'Sneha', 'Harini'] } },
  { skin: 'skater-masculine', voices: ['karthik', 'arjun'], colors: ['#e6e2d8', '#6a4c93', '#2f6fb0'], names: { arjun: ['Vikram', 'Gokul'], karthik: ['Prakash', 'Hari'] } },
  { skin: 'adventurer', voices: ['prof'], colors: ['#8fb3dd', '#e6e2d8', '#b9c7a4'], names: { prof: ['Professor Raghavan', 'Professor Mohan'] } },
  { skin: 'skater-feminine', voices: ['priya'], colors: ['#c2325f', '#2b3038', '#e6e2d8'], names: { priya: ['Lakshmi', 'Swathi', 'Janani'] } },
  { skin: 'criminal-masculine', voices: ['vignesh'], colors: ['#4a7fb5', '#1f7a5c'], names: { vignesh: ['Vignesh', 'Balaji'] } },
]
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]

/**
 * Students who follow the paths and kerbs near the player. The same few people are moved ahead of the
 * player as they travel, so the whole campus feels busy for the cost of one small group.
 */
export class Crowd {
  agents: Agent[]
  time = 0; horns = live.horns; greeted = 6; speakerFree = 0
  private spots: { x: number; z: number; yaw: number }[] = []
  /** Path ends close to the player, refreshed as they move. */
  private around: { list: number[]; x: number; z: number } = { list: [], x: 1e9, z: 1e9 }
  constructor(private paths: Roads, count: number, data: CampusData, private fits: (x: number, z: number) => boolean, private height: (x: number, z: number) => number, extra: { x: number; z: number }[] = [], staff: Keeper[] = []) {
    this.agents = [...Array.from({ length: count }, (_, i) => this.make(i)), ...staff.map((who, i): Agent => ({
      ...this.make(count + i), ...who, id: count + i, skin: 'adventurer', avatar: i % 2 ? 'kenney-large' : 'kenney-medium', role: 'hello', staff: true, mode: 'pinned',
      pin: { id: `staff-${i}`, skin: 'adventurer', ...who },
    }))]
    live.people = this.agents
    // Small groups that stand and talk where students really gather.
    for (const id of ['water-fountain', 'clock-tower', 'metro-cafe', 'detected/1062b44d-06cb', 'detected/9311d0e8-b5dc', 'central-library', 'way/1435780741', 'way/1435780742', 'node/5147015167', 'main-entrance', 'node/5147015165']) {
      const place = [...data.scenicSpots, ...data.landmarks, ...data.geoEvidence.referencePoints, ...(data.places ?? [])].find((p) => p.id === id); if (place) extra.push({ x: place.position[0], z: place.position[1] })
    }
    for (const { x: cx, z: cz } of extra) {
      search: for (const r of [9, 12, 16, 20, 25, 31, 38]) for (let k = 0; k < 12; k++) {
        const a = k * 2.4 + r, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r
        if (![[0, 0], [1.4, 0], [0, 1.4], [-1.4, 0], [0, -1.4]].every(([dx, dz]) => fits(x + dx, z + dz)) || paths.nearest(x, z).distance < 3.2) continue
        const n = 2 + (k % 2), turn = k
        for (let j = 0; j < n; j++) { const t = turn + j / n * Math.PI * 2; this.spots.push({ x: x + Math.sin(t) * 0.72, z: z + Math.cos(t) * 0.72, yaw: t + Math.PI }) }
        break search
      }
    }
  }
  private make(i: number): Agent {
    const look = looks[i % looks.length], voice = look.voices[Math.floor(i / looks.length) % look.voices.length]
    return {
      id: i, name: look.names[voice][Math.floor(i / looks.length) % look.names[voice].length], voice, skin: look.skin, avatar: i % 5 === 3 && bodyFor(look.skin) === 'kenney-medium' ? 'kenney-large' : bodyFor(look.skin), color: look.colors[Math.floor(i / 2) % look.colors.length],
      x: 0, z: 0, yaw: 0, visible: false, pose: { current: { x: 0, y: -100, z: 0, yaw: 0, speed: 0 } }, mode: 'stroll', time: 0, speed: 0, from: 0, to: 0, side: i % 2 ? 1 : -1, stuck: 0, home: null, pin: null, vx: 0, vz: 0, cool: 0, chat: 0, heard: 0, pace: 1.15 + (i * 13 % 7) * 0.07,
    }
  }
  private lane(from: number, to: number, side: number): Point {
    const a = this.paths.nodes[from], b = this.paths.nodes[to], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, link = a.links.find((k) => k.to === to), out = !link || link.width < 3.5 ? 0.5 : link.walk ? link.width / 2 - 0.9 : link.width / 2 + 1.5
    return [b.x + (b.z - a.z) / l * out * side, b.z - (b.x - a.x) / l * out * side]
  }
  private place(a: Agent, first: boolean, outOfView: (x: number, z: number) => boolean) {
    const p = live.player, free = this.spots.filter((s) => { const d = near(s, p.x, p.z); return d < 70 && (first || d > 32 || outOfView(s.x, s.z)) && !this.agents.some((o) => o !== a && o.visible && o.home === s) })
    if (free.length && this.agents.filter((o) => o.visible && o.mode === 'gather').length < this.agents.length * 0.45) {
      // Fill the group that already has someone in it before starting another.
      const started = free.find((s) => this.agents.some((o) => o.visible && o.home && near(o.home, s.x, s.z) < 2.2)) ?? free[0]
      Object.assign(a, { x: started.x, z: started.z, yaw: started.yaw, home: started, mode: 'gather', visible: true, speed: 0, chat: Math.random() * 6 }); return
    }
    if (near(this.around, p.x, p.z) > 15) this.around = { x: p.x, z: p.z, list: this.paths.nodes.flatMap((n, i) => n.links.some((l) => { const m = this.paths.nodes[l.to], dx = m.x - n.x, dz = m.z - n.z, t = Math.max(0, Math.min(1, ((p.x - n.x) * dx + (p.z - n.z) * dz) / (l.length ** 2))); return Math.hypot(n.x + dx * t - p.x, n.z + dz * t - p.z) < 60 }) ? [i] : []) }
    for (let i = 0; i < 40 && this.around.list.length; i++) {
      const from = pick(this.around.list), n = this.paths.nodes[from]
      const to = pick(n.links).to, side = Math.random() < 0.5 ? 1 : -1, end = this.lane(from, to, side), start = this.lane(to, from, -side), span = Math.hypot(end[0] - start[0], end[1] - start[1]) || 1
      // Aim for the stretch of path beside the player rather than anywhere along it.
      const beside = ((p.x - start[0]) * (end[0] - start[0]) + (p.z - start[1]) * (end[1] - start[1])) / span ** 2, t = Math.max(0.02, Math.min(0.98, beside + (Math.random() - 0.5) * 96 / span)), x = start[0] + (end[0] - start[0]) * t, z = start[1] + (end[1] - start[1]) * t, d = near(p, x, z)
      if (d < (first ? 7 : 24) || d > 66 || (!first && d < 45 && !outOfView(x, z)) || !this.fits(x, z) || this.agents.some((o) => o.visible && near(o, x, z) < 2)) continue
      Object.assign(a, { x, z, from, to, side, yaw: Math.atan2(end[0] - x, end[1] - z), mode: 'stroll', home: null, visible: true, stuck: 0, speed: a.pace }); return
    }
  }

  step(dt: number, outOfView: (x: number, z: number) => boolean) {
    const first = this.time < 0.5, p = live.player
    this.time += dt
    this.assignPins()
    const honked = live.horns !== this.horns; this.horns = live.horns
    let closest: Agent | null = null, reach = 2.7
    for (const a of this.agents) {
      const d = near(a, p.x, p.z)
      if (a.staff) a.visible = d < 85
      if (!a.visible) { if (a.pin) continue; if (first || Math.random() < dt * 2.5) this.place(a, first, outOfView); this.write(a); continue }
      if (!a.pin && (d > 88 || (d > 70 && outOfView(a.x, a.z)))) { a.visible = false; this.write(a); continue }
      a.cool -= dt; a.time -= dt
      this.act(a, dt, d)
      if (a.visible && !a.pin && d < 60) this.react(a, d, honked)
      if (p.mode === 'walk' && a.visible && a.mode !== 'down' && a.mode !== 'dodge' && d * (a.staff ? 0.6 : 1) < reach) { reach = d * (a.staff ? 0.6 : 1); closest = a }
      this.write(a)
    }
    for (const punch of live.punches.splice(0)) {
      const hit = this.agents.find((a) => a.visible && !a.pin && a.mode !== 'down' && near(a, punch.x + Math.sin(punch.yaw) * 0.8, punch.z + Math.cos(punch.yaw) * 0.8) < 0.95)
      if (hit) { this.knock(hit, Math.sin(punch.yaw) * 2.4, Math.cos(punch.yaw) * 2.4, 1.6, 'punch'); live.heat += 1; window.dispatchEvent(new CustomEvent('ssn-game-feedback', { detail: 'hit' })) }
    }
    const talk = game.get().talk
    if (closest?.id !== talk?.id) game.set({ talk: closest ? { id: closest.id, name: closest.name, staff: closest.staff } : null })
  }

  private assignPins() {
    for (const a of this.agents) if (a.pin && !a.staff && !live.pins.includes(a.pin) && a.mode !== 'board') { a.pin = null; a.mode = 'stroll'; this.nearestNode(a) }
    for (const pin of live.pins) {
      if (near(pin, live.player.x, live.player.z) > 85 || this.agents.some((a) => a.pin === pin)) continue
      const spare = this.agents.find((a) => !a.pin && !a.visible && a.skin === pin.skin) ?? this.agents.filter((a) => !a.pin && a.skin === pin.skin).sort((x, y) => near(y, live.player.x, live.player.z) - near(x, live.player.x, live.player.z))[0]
      if (spare) Object.assign(spare, { pin, x: pin.x, z: pin.z, yaw: pin.yaw, mode: 'pinned', visible: true, speed: 0, home: null, chat: 1 })
    }
  }
  private nearestNode(a: Agent) { const n = this.paths.nearest(a.x, a.z); a.from = n.a; a.to = n.b }

  private act(a: Agent, dt: number, d: number) {
    const p = live.player
    a.pose.current.talking = false
    if (a.mode === 'down') {
      const x = a.x + a.vx * dt, z = a.z + a.vz * dt; if (this.fits(x, z)) { a.x = x; a.z = z }
      const drag = Math.exp(-dt * 3.4); a.vx *= drag; a.vz *= drag; a.speed = 0
      if (a.time <= 0) { a.mode = 'stroll'; a.home = null; if (!a.pin) this.nearestNode(a); else a.mode = 'pinned'; a.cool = 5 }
      return
    }
    if (a.mode === 'talk') {
      a.speed = 0; this.face(a, Math.atan2(p.x - a.x, p.z - a.z), dt, 5); a.pose.current.talking = speaking() && !(a.staff && a.time > 0 && Date.now() - (a.pose.current.emote?.startedAt ?? 0) < 1900)
      if (a.time <= 0 || d > 5) { a.mode = a.pin ? 'pinned' : a.home ? 'gather' : 'stroll' }
      return
    }
    if (a.mode === 'pinned') { a.speed = 0; const pin = a.pin!; this.face(a, d < 14 ? Math.atan2(p.x - a.x, p.z - a.z) : pin.yaw, dt, 3); if (pin.boards && d < 26) { a.chat -= dt; if (a.chat < 0) { a.chat = 5; a.pose.current.emote = { emote: 'wave', seq: 0, startedAt: Date.now(), durationMs: 2200 } } } return }
    if (a.mode === 'board') {
      const c = live.car, side = this.sideOf(a); const tx = c.x + Math.cos(c.yaw) * side, tz = c.z - Math.sin(c.yaw) * side, gap = Math.hypot(tx - a.x, tz - a.z)
      this.face(a, Math.atan2(tx - a.x, tz - a.z), dt, 8); a.speed = 2.4; const s = Math.min(gap, a.speed * dt); a.x += Math.sin(a.yaw) * s; a.z += Math.cos(a.yaw) * s
      if (gap < 0.7 || a.time <= 0) { a.visible = false; a.pin = null; a.mode = 'stroll' }
      return
    }
    if (a.mode === 'gather') {
      const home = a.home!; a.speed = 0; this.face(a, home.yaw, dt, 3)
      a.chat -= dt; if (a.chat < -3) a.chat = 3 + Math.random() * 7; a.pose.current.talking = a.chat < 0
      return
    }
    // Strolling, or stepping aside. Both walk; a dodge is just quicker and picks its own heading.
    let want: number, pace = a.pace
    if (a.mode === 'dodge') { want = Math.atan2(a.vx, a.vz); pace = 3.8; if (a.time <= 0) { a.mode = a.home ? 'gather' : 'stroll'; if (a.home) { a.home = null; a.mode = 'stroll'; this.nearestNode(a) } } }
    else {
      const [tx, tz] = this.lane(a.from, a.to, a.side), gap = Math.hypot(tx - a.x, tz - a.z)
      if (gap < 1.3) { const n = this.paths.nodes[a.to], next = n.links.filter((l) => l.to !== a.from), to = next.length ? pick(next).to : a.from; a.from = a.to; a.to = to }
      want = Math.atan2(tx - a.x, tz - a.z); if (live.rain > 0.35) pace = 2.9
    }
    const car = this.traffic(a)
    if (car && a.mode === 'stroll') { a.speed = Math.max(0, a.speed - 5 * dt); if (!a.speed) return }
    else a.speed += Math.max(-4 * dt, Math.min(4 * dt, pace - a.speed))
    for (const bend of [0, 0.6, -0.6, 1.2, -1.2, 2]) {
      const h = want + bend * a.side, x = a.x + Math.sin(h) * 0.7, z = a.z + Math.cos(h) * 0.7
      if (!this.fits(x, z) || this.agents.some((o) => o !== a && o.visible && near(o, x, z) < 0.55)) continue
      this.face(a, h, dt, a.mode === 'dodge' ? 14 : 4.5)
      const s = a.speed * dt, nx = a.x + Math.sin(a.yaw) * s, nz = a.z + Math.cos(a.yaw) * s
      if (this.fits(nx, nz)) { a.x = nx; a.z = nz; a.stuck = Math.max(0, a.stuck - dt) } else a.stuck += dt
      if (bend) a.stuck += dt * 0.35
      if (a.stuck > 2.2) this.turnBack(a)
      return
    }
    a.speed = 0; a.stuck += dt; if (a.stuck > 1.6) this.turnBack(a)
  }
  private sideOf(a: Agent) { const c = live.car; return ((a.x - c.x) * Math.cos(c.yaw) - (a.z - c.z) * Math.sin(c.yaw) >= 0 ? 1 : -1) * (rides[live.player.body].width / 2 + 0.25) }
  private turnBack(a: Agent) { [a.from, a.to] = [a.to, a.from]; a.side = -a.side; a.stuck = 0; if (Math.random() < 0.4) a.visible = a.visible && near(a, live.player.x, live.player.z) < 40 }
  private traffic(a: Agent) { const fx = a.x + Math.sin(a.yaw) * 1.5, fz = a.z + Math.cos(a.yaw) * 1.5; return live.traffic.some((c) => c.visible && c.speed > 1 && near(c, fx, fz) < rides[c.ride].length / 2 + 1.4) }
  private face(a: Agent, yaw: number, dt: number, rate: number) { const t = turnTo(a.yaw, yaw); a.yaw += Math.max(-rate * dt, Math.min(rate * dt, t)) }

  private react(a: Agent, d: number, honked: boolean) {
    const p = live.player, wheels = p.mode !== 'walk', fast = Math.abs(p.speed), spec = p.mode === 'bike' ? { length: 2, width: 0.8 } : rides[p.body]
    const dx = a.x - p.x, dz = a.z - p.z, along = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw), across = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)
    if (a.mode === 'down') return
    if (wheels) {
      const inside = Math.abs(along) < spec.length / 2 + 0.35 && Math.abs(across) < spec.width / 2 + 0.3
      if (inside && fast > 2.2) {
        const push = Math.min(9, fast * 0.8) * Math.sign(p.speed); this.knock(a, Math.sin(p.yaw) * push + Math.cos(p.yaw) * Math.sign(across || 1) * 1.6, Math.cos(p.yaw) * push - Math.sin(p.yaw) * Math.sign(across || 1) * 1.6, 2.4, 'miss')
        live.heat += 1; window.dispatchEvent(new CustomEvent('ssn-game-feedback', { detail: 'hit' })); return
      }
      if (inside) { const s = Math.sign(across || 1) * 0.08; const x = a.x + Math.cos(p.yaw) * s, z = a.z - Math.sin(p.yaw) * s; if (this.fits(x, z)) { a.x = x; a.z = z } }
      const ahead = along * Math.sign(p.speed || 1)
      const coming = fast > 3 && ahead > -1 && ahead < 3 + fast * 1.05 && Math.abs(across) < spec.width / 2 + 0.9
      if ((coming || (honked && ahead > 0 && ahead < 15 && Math.abs(across) < 2.6)) && a.mode !== 'dodge') {
        const s = Math.sign(across || (a.id % 2 ? 1 : -1)); Object.assign(a, { mode: 'dodge', time: 0.75, vx: Math.cos(p.yaw) * s, vz: -Math.sin(p.yaw) * s })
        if (coming && ahead < 6 && fast > 5 && a.cool < 0) { a.cool = 9; live.heat += 0.25; say(a.voice, 'miss', { name: a.name, at: a, priority: 2 }) }
      }
      if (honked && d < 16 && a.cool < 0 && Math.random() < 0.7) { a.cool = 8; say(a.voice, 'horn', { name: a.name, at: a, priority: 2 }) }
    } else if (d < 0.62 && a.mode !== 'dodge') {
      const l = d || 1, x = a.x + dx / l * 0.05, z = a.z + dz / l * 0.05; if (this.fits(x, z)) { a.x = x; a.z = z }
      if (fast > 1 && a.cool < 0) { a.cool = 7; say(a.voice, 'bump', { name: a.name, at: a }) }
    } else if (d < 4.2 && this.time > this.greeted && a.cool < 0 && a.mode !== 'talk') {
      this.greeted = this.time + 16 + Math.random() * 14; a.cool = 12
      const mood = live.rain > 0.4 ? 'rain' : live.night && Math.random() < 0.5 ? 'night' : 'hello'
      if (say(a.voice, mood, { name: a.name, at: a })) { a.pose.current.emote = { emote: 'wave', seq: 0, startedAt: Date.now(), durationMs: 1900 }; if (a.mode === 'stroll') Object.assign(a, { mode: 'talk', time: 2.2 }) }
    }
  }
  private knock(a: Agent, vx: number, vz: number, seconds: number, mood: string) {
    Object.assign(a, { mode: 'down', time: seconds, vx, vz, home: null, cool: 6 })
    a.heard = seconds
    window.setTimeout(() => say(a.voice, mood, { name: a.name, at: a, priority: 3 }), 350)
  }

  /** The player pressed Talk: the nearest person turns, and says the next thing on their mind. */
  talk() {
    const target = this.agents.find((a) => a.id === game.get().talk?.id); if (!target) return
    const first = target.chat !== -99 && target.mode !== 'talk'
    const mood = first && target.cool < 8 ? 'hello' : Math.random() < 0.3 && live.rain > 0.4 ? 'rain' : Math.random() < 0.3 && live.night ? 'night' : 'chat'
    const seconds = say(target.voice, target.role ?? mood, { name: target.name, at: target, priority: 2 }) || say(target.voice, 'hello', { name: target.name, at: target, priority: 2 })
    if (seconds) moment('/talked')
    if (seconds) { target.mode = 'talk'; target.time = seconds + 3; target.cool = 14 }
    if (seconds && target.staff) target.pose.current.emote = { emote: 'wave', seq: 0, startedAt: Date.now(), durationMs: 1900 }
    return target
  }
  /** A waiting passenger walks to the vehicle and gets in. */
  board(pin: Pin) { const a = this.agents.find((o) => o.pin === pin); live.pins = live.pins.filter((o) => o !== pin); if (a) Object.assign(a, { mode: 'board', time: 4 }) }
  boarding() { return this.agents.some((a) => a.mode === 'board') }

  private write(a: Agent) {
    const pose = a.pose.current
    pose.x = a.x; pose.z = a.z; pose.yaw = a.yaw; pose.speed = a.speed
    if (!a.visible) { pose.y = -100; return }
    const ground = this.height(a.x, a.z)
    if (a.mode === 'down') { const t = a.heard - a.time, fall = Math.min(1, t / 0.32, Math.max(0, a.time / 0.6)); pose.reactionTilt = -Math.PI / 2 * fall * fall * (3 - 2 * fall); pose.y = ground + 0.16 * fall + (t < 0.35 ? Math.sin(t / 0.35 * Math.PI) * 0.35 : 0) }
    else { pose.reactionTilt = 0; pose.y = ground }
  }
}
