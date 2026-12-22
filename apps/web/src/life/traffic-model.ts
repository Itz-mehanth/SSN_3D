import { rides, type RideId } from '../rides'
import { live, near, type TrafficCar } from './live'
import { onTrack, type Roads, type Track } from './roads'

interface Driver extends TrafficCar { track: Track | null; along: number; waited: number; patience: number; hornAt: number; cruise: number; replan: number; shift: number; aside: number; jam: number }
const paints = ['#e9ebec', '#8b939b', '#b3221d', '#1f5f9e', '#20242a', '#d8d3c4']
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

/** Autos, cars, a college bus and campus security, all driving the mapped roads on the left. */
export class Traffic {
  cars: Driver[] = []
  security: Driver
  junctions: number[]
  time = 0
  /** Seconds the player has stayed close to the security car, and seconds since it last saw them. */
  held = 0; unseen = 0; caught = false
  constructor(private roads: Roads, count: number, private horn: (car: TrafficCar) => void) {
    const kinds: RideId[] = ['auto', 'hatch', 'bus', 'auto', 'hatch', 'hatch', 'auto', 'hatch']
    this.junctions = roads.nodes.flatMap((n, i) => n.links.length >= 2 ? [i] : [])
    for (let i = 0; i < count; i++) this.cars.push(this.make(i, kinds[i % kinds.length], paints[i % paints.length]))
    this.security = this.make(99, 'hatch', '#f2f4f5'); this.security.security = true
    live.traffic = [...this.cars, this.security]
  }
  private make(id: number, ride: RideId, color: string): Driver {
    return { id, ride, color, x: 0, z: 0, yaw: 0, speed: 0, steer: 0, spin: 0, braking: false, visible: false, track: null, along: 0, waited: 0, patience: 0, hornAt: 0, cruise: ride === 'bus' ? 6.2 : 6.6 + (id * 37 % 5) * 0.45, replan: 0, shift: 0, aside: 0, jam: 0 }
  }
  private minWidth(car: Driver) { return car.ride === 'bus' ? 7 : 0 }
  /** A destination that tends to bring traffic past the player. */
  private towards() { const { x, z } = live.player; return [0, 1, 2].map(() => this.pick(this.junctions)).sort((a, b) => near(this.roads.nodes[a], x, z) - near(this.roads.nodes[b], x, z))[0] }
  private pick(list: number[]) { return list[Math.floor(Math.random() * list.length)] }

  /** Puts a car on a road the player cannot see closely, heading somewhere sensible. */
  private spawn(car: Driver, first: boolean) {
    const { x, z } = live.player, wide = this.minWidth(car)
    for (let i = 0; i < 24; i++) {
      const from = this.pick(this.junctions), n = this.roads.nodes[from], d = near(n, x, z)
      if (d < (first ? 30 : 95) || d > 240 || !n.links.some((l) => l.width >= wide)) continue
      const to = this.towards(); if (to === from) continue
      const path = this.roads.route(from, to, -1, wide), track = path && this.roads.lengthOf(path) > 60 ? this.roads.track(path) : null
      if (!track) continue
      const [px, pz] = onTrack(track, 2), [qx, qz] = onTrack(track, 5)
      if (live.traffic.some((c) => c.visible && near(c, px, pz) < 16)) continue
      Object.assign(car, { track, along: 2, x: px, z: pz, yaw: Math.atan2(qx - px, qz - pz), speed: 3, visible: true, waited: 0, patience: 0, shift: 0, aside: 0, jam: 0 })
      return
    }
  }
  private onward(car: Driver) {
    const old = car.track!, wide = this.minWidth(car)
    for (let i = 0; i < 10; i++) {
      const to = this.towards(), path = this.roads.route(old.end, to, old.before, wide)
      if (!path || path.length < 3 || this.roads.lengthOf(path) < 60) continue
      const track = this.roads.track(path, [car.x, car.z]); if (track) { car.track = track; car.along = 0; return }
    }
    if (near(car, live.player.x, live.player.z) > 70) car.visible = false
    else car.speed = 0
  }

  step(dt: number, outOfView: (x: number, z: number) => boolean) {
    this.time += dt
    for (const car of this.cars) {
      const d = near(car, live.player.x, live.player.z)
      if (!car.visible) { this.spawn(car, this.time < 1); continue }
      car.jam = car.speed < 0.5 ? car.jam + dt : Math.max(0, car.jam - dt * 0.6)
      if (d > 270 || (car.jam > 9 && (d > 45 || outOfView(car.x, car.z))) || (car.waited > 14 && d > 40 && outOfView(car.x, car.z))) { car.visible = false; continue }
      this.drive(car, dt, car.cruise * (live.rain > 0.4 ? 0.8 : 1))
      if (car.track && car.along >= car.track.length - 1) this.onward(car)
    }
    this.patrol(dt, outOfView)
  }

  private drive(car: Driver, dt: number, wish: number, skill = 1) {
    const track = car.track; if (!track) return
    const spec = rides[car.ride], i = Math.min(track.limit.length - 1, Math.floor(car.along / 1.5))
    let target = Math.min(wish, track.limit[i] * skill), blockedByPlayer = false, stop = Infinity
    if (car.patience <= 0) {
      const seen = this.scan(car, car.aside, 5 + car.speed * 1.5)
      if (seen) { stop = seen.gap; blockedByPlayer = seen.hit === 'player' }
      // Somebody parked in the lane: pull out around them once the other side is clear, then tuck back in.
      if (seen && seen.still && car.waited > 1.4 && !this.oncoming(car)) { const way = [2.7, 3.6, -1.7].find((o) => !this.scan(car, o, 15)); if (way !== undefined) { car.aside = way; car.waited = 0 } }
      else if (car.aside && !this.scan(car, 0, 11)) car.aside = 0
      if (car.aside) target = Math.min(target, 3.6)
    }
    car.shift += Math.max(-1.6 * dt, Math.min(1.6 * dt, car.aside - car.shift)) * Math.min(1, car.speed)
    if (stop < Infinity) target = Math.min(target, Math.sqrt(Math.max(0, 2 * 4.2 * (stop - 1.6))))
    const slow = target < car.speed
    car.braking = target < car.speed - 0.4 || car.speed < 0.2
    car.speed = Math.max(0, car.speed + Math.max(-9 * dt, Math.min((slow ? 0 : 2.6 * skill * skill) * dt, target - car.speed)))
    car.patience -= dt
    if (car.speed < 0.3) {
      car.waited += dt
      if (blockedByPlayer && car.waited > 2.2 && this.time > car.hornAt) { car.hornAt = this.time + 3.5 + Math.random() * 3; this.horn(car) }
      // Two cars waiting for each other at a junction: one of them goes.
      if (!blockedByPlayer && car.waited > 4 + car.id % 3) { car.patience = 2.4; car.waited = 0 }
    } else car.waited = Math.max(0, car.waited - dt * 2)
    const step = car.speed * dt; car.along += step; car.spin += step
    const [x, z] = this.beside(track, car.along, car.shift), [ax, az] = this.beside(track, car.along + Math.max(2, spec.length * 0.42), car.shift + (car.aside - car.shift) * 0.45), [bx, bz] = this.beside(track, car.along - spec.length * 0.36, car.shift)
    const heading = Math.atan2(ax - bx, az - bz), diff = turnTo(car.yaw, heading)
    car.x += (x - car.x) * Math.min(1, dt * 9); car.z += (z - car.z) * Math.min(1, dt * 9)
    if (car.speed > 0.05) car.yaw += diff * Math.min(1, dt * 7)
    car.steer += (Math.max(-0.5, Math.min(0.5, diff * 2.2)) - car.steer) * Math.min(1, dt * 8)
  }

  /** A point on the lane, moved `right` metres towards the middle of the road. */
  private beside(track: Track, at: number, right: number): [number, number] {
    const [x, z] = onTrack(track, at); if (!right) return [x, z]
    const [ax, az] = onTrack(track, at + 1), [bx, bz] = onTrack(track, at - 1), l = Math.hypot(ax - bx, az - bz) || 1
    return [x - (az - bz) / l * right, z + (ax - bx) / l * right]
  }
  /** Looks along the lane for the first thing in the way. */
  private scan(car: Driver, right: number, reach: number) {
    const spec = rides[car.ride], track = car.track!
    for (let s = spec.length / 2; s < reach + spec.length / 2; s += 1.3) {
      if (car.along + s > track.length) return null
      const ease = right === car.aside ? Math.min(1, s / 6) : 1, [px, pz] = this.beside(track, car.along + s, car.shift + (right - car.shift) * ease), hit = this.occupied(px, pz, car, spec.width / 2 + 0.3)
      if (hit) return { gap: s - spec.length / 2, hit, still: hit === 'player' ? Math.abs(live.player.speed) < 0.5 : hit === 'parked' }
    }
    return null
  }

  /** Nobody pulls out while something is coming the other way. */
  private oncoming(car: Driver) {
    return live.traffic.some((o) => { if (o === car || !o.visible || Math.cos(o.yaw - car.yaw) > -0.3) return false; const dx = o.x - car.x, dz = o.z - car.z, along = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw); return along > -2 && along < 34 && Math.abs(dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw)) < 9 })
  }

  private occupied(x: number, z: number, self: Driver, reach: number): false | 'player' | 'parked' | 'other' {
    const p = live.player
    if (p.mode !== 'car' && near(p, x, z) < reach + 0.55) return 'player'
    if (this.touches(live.car, rides[p.body].length, x, z, reach + rides[p.body].width / 2 - 0.1)) return p.mode === 'car' ? 'player' : 'parked'
    for (const other of live.traffic) {
      if (other === self || !other.visible) continue
      const facing = Math.cos(other.yaw - self.yaw)
      if (this.touches(other, rides[other.ride].length, x, z, facing < -0.4 ? 0.7 : reach + rides[other.ride].width / 2 - 0.25)) return 'other'
    }
    for (const person of live.people) if (person.visible && near(person, x, z) < reach + 0.3) return 'other'
    return false
  }
  private touches(c: { x: number; z: number; yaw: number }, length: number, x: number, z: number, reach: number) {
    const dx = x - c.x, dz = z - c.z, half = Math.max(0, length / 2 - 0.8), along = Math.max(-half, Math.min(half, dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)))
    return Math.hypot(dx - Math.sin(c.yaw) * along, dz - Math.cos(c.yaw) * along) < reach
  }

  /** Security idles out of sight until there are two stars, then follows the roads to the player. */
  private patrol(dt: number, outOfView: (x: number, z: number) => boolean) {
    const car = this.security, p = live.player, d = near(car, p.x, p.z), chasing = live.heat >= 2
    if (!chasing) {
      this.held = 0; this.unseen = 0
      if (!car.visible) return
      if (d > 60 && outOfView(car.x, car.z)) { car.visible = false; return }
      if (car.track && car.along < car.track.length - 2) this.drive(car, dt, 7); else { car.speed = Math.max(0, car.speed - 5 * dt); if (d > 25) this.onwardIf(car) }
      return
    }
    // A second car would have been closer: if this one is lost or wedged, it comes in again nearby.
    car.jam = car.visible && car.speed < 0.8 && d > 9 ? car.jam + dt : 0
    if (!car.visible || ((d > 135 || car.jam > 3) && outOfView(car.x, car.z))) {
      const spots = this.junctions.filter((i) => { const n = this.roads.nodes[i], s = near(n, p.x, p.z); return s > 50 && s < 120 && (s > 85 || outOfView(n.x, n.z)) })
      const from = this.pick(spots.length ? spots : this.junctions), n = this.roads.nodes[from], a = this.roads.nearest(p.x, p.z), path = this.roads.route(from, a.a), next = this.roads.nodes[path?.[1] ?? n.links[0].to]
      Object.assign(car, { x: n.x, z: n.z, yaw: Math.atan2(next.x - n.x, next.z - n.z), visible: true, speed: 9, along: 0, track: null, replan: 0, shift: 0, aside: 0, jam: 0 })
    }
    car.replan -= dt
    if (car.replan <= 0 || !car.track || car.along > car.track.length - 3) {
      car.replan = 1.6
      const here = this.roads.nearest(car.x, car.z), there = this.roads.nearest(p.x, p.z), ahead = (i: number) => { const n = this.roads.nodes[i]; return (n.x - car.x) * Math.sin(car.yaw) + (n.z - car.z) * Math.cos(car.yaw) }
      const home = near(this.roads.nodes[there.a], p.x, p.z) < near(this.roads.nodes[there.b], p.x, p.z) ? there.a : there.b, cost = (i: number) => this.roads.lengthOf(this.roads.route(i, home) ?? []) + near(this.roads.nodes[i], car.x, car.z) + (ahead(i) < 0 ? 25 : 0)
      const start = cost(here.a) < cost(here.b) ? here.a : here.b, goal = home
      const path = start === goal ? [start] : this.roads.route(start, goal)
      const track = path && this.roads.track([start === here.a ? here.b : here.a, ...path], [car.x, car.z])
      if (track) { car.track = track; car.along = 0 }
    }
    // Leave the road only when there is a clear run at the player.
    const direct = d < 26 && [0.25, 0.5, 0.75].every((k) => this.clear(car.x + (p.x - car.x) * k, car.z + (p.z - car.z) * k, Math.atan2(p.x - car.x, p.z - car.z)))
    if (!direct && (!car.track || car.along > car.track.length - 1.5)) {
      // As close as the road goes. Wait here, lights on, and look for another way in.
      car.speed = Math.max(0, car.speed - 9 * dt); car.braking = true; car.replan = Math.min(car.replan, 0.8)
    } else if (direct) {
      // Close enough to see the player: steer straight at them, stopping just short.
      const want = Math.atan2(p.x - car.x, p.z - car.z), diff = turnTo(car.yaw, want), target = d < 5.5 ? 0 : Math.min(6 + live.heat * 2, d * 0.9) * Math.max(0.25, Math.cos(diff))
      car.speed += Math.max(-10 * dt, Math.min(5 * dt, target - car.speed)); car.steer = Math.max(-0.5, Math.min(0.5, diff))
      const yaw = car.yaw + Math.max(-1.5 * dt, Math.min(1.5 * dt, diff)) * Math.min(1, car.speed / 2.5), nx = car.x + Math.sin(yaw) * car.speed * dt, nz = car.z + Math.cos(yaw) * car.speed * dt
      if (this.clear(nx, nz, yaw)) { car.x = nx; car.z = nz; car.yaw = yaw } else car.speed *= 0.3
      car.spin += car.speed * dt; car.braking = target < car.speed - 0.5; car.replan = Math.min(car.replan, 0.4)
    } else this.drive(car, dt, 13 + live.heat * 1.5, 1.6)
    const seen = d < 24 || (d < 75 && car.speed > 2)
    this.unseen = seen ? 0 : this.unseen + dt
    if (d < 7.5 && Math.abs(p.speed) < 2.2) this.held += dt; else this.held = Math.max(0, this.held - dt * 0.7)
    if (this.held > 2) { this.held = 0; this.caught = true }
  }
  clear: (x: number, z: number, yaw: number) => boolean = () => true
  private onwardIf(car: Driver) { if (car.track) this.onward(car) }
  standDown() { const p = live.player; this.security.visible = near(this.security, p.x, p.z) < 60; live.heat = 0; this.held = 0 }
}
