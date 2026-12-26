import { Suspense, useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import type { CampusData } from '../campus-scene'
import { CampusSound, speaker } from '../campus-audio'
import { PlayerCharacter } from '../player-character'
import { Crowd } from './crowd-model'
import { Markers, Rain, TyreMarks } from './effects'
import { TouchShades } from './touch-view'
import { game, rupees, showCard } from './game'
import { Jobs, jobList } from './jobs'
import { inCar, live, near } from './live'
import { announce, Radio, stations } from './radio'
import { footData } from '../world/gate-works'
import { Roads } from './roads'
import { Traffic } from './traffic-model'
import { TrafficView } from './traffic-view'
import { say, speaking } from './voice'
import type { Keeper } from '../world/seating'

/** What the interface can ask of the living campus. */
export const commands: { current: null | { talk: () => void; job: () => void; quit: () => void; radio: () => void; start: (id: string) => void } } = { current: null }
export const world: { offers: { id: string; title: string; x: number; z: number }[]; jobs: MutableRefObject<Jobs | null> } = { offers: [], jobs: { current: null } }

type Props = {
  data: CampusData; spawn: { x: number; z: number; yaw: number }; night: boolean; quality: 'low' | 'balanced' | 'ultra'
  walkFits: (x: number, z: number) => boolean; carFits: (x: number, z: number, yaw: number) => boolean
  walkHeight: (x: number, z: number) => number; rideHeight: (x: number, z: number) => number; staff: Keeper[]
}

export function CampusLife({ data, spawn, night, quality, walkFits, carFits, walkHeight, rideHeight, staff }: Props) {
  const camera = useThree((s) => s.camera)
  const compact = quality === 'low'
  const life = useMemo(() => {
    live.heat = 0; live.pins = []; live.punches = []; live.place = null; live.horns = 0; live.player.ready = false
    const roads = new Roads(data), paths = new Roads(footData(data), ['road', 'path'])
    const crowd = new Crowd(paths, compact ? 9 : quality === 'ultra' ? 18 : 14, data, walkFits, walkHeight, [spawn, { x: spawn.x + 26, z: spawn.z + 14 }, { x: data.pilot.center[0], z: data.pilot.center[1] }], staff)
    const traffic = new Traffic(roads, compact ? 4 : quality === 'ultra' ? 8 : 7, (car) => { const s = speaker.current, d = near(car, live.player.x, live.player.z); if (s && d < 60) s.passingHorn(car.ride, 1 / (1 + (d / 14) ** 2)) })
    traffic.clear = (x, z, yaw) => carFits(x, z, yaw)
    const jobs = new Jobs(data, roads, crowd, walkFits, spawn)
    const built = { roads, crowd, traffic, jobs }
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { ssnLife: { ...built, live, game, CampusSound, Radio } })
    return built
  // The simulation is rebuilt only when the campus itself or the size of the crowd changes.
  }, [data, compact, quality]) // eslint-disable-line react-hooks/exhaustive-deps
  const radio = useRef<{ radio: Radio; sound: typeof speaker.current } | null>(null), station = useRef(0)
  const timers = useRef({ slow: 0, warn: 0, stars: 0, thunder: 20, welcome: 2.2 })
  live.night = night

  useEffect(() => {
    world.jobs.current = life.jobs
    world.offers = life.jobs.offers.map((o) => ({ id: o.info.id, title: o.info.title, ...o.at }))
    commands.current = {
      talk: () => { life.crowd.talk() },
      job: () => { const offer = game.get().offer; if (offer) life.jobs.start(offer.id) },
      quit: () => life.jobs.quit(),
      radio: () => { if (live.player.mode !== 'car') return; station.current = (station.current + 1) % stations.length; radio.current?.radio.tune(station.current); announce(station.current) },
      start: (id) => {
        const offer = life.jobs.offers.find((o) => o.info.id === id); if (!offer) return
        if (life.jobs.run) life.jobs.quit()
        const n = life.roads.nearest(offer.at.x, offer.at.z), a = life.roads.nodes[n.a], b = life.roads.nodes[n.b]
        live.place = { ...offer.at, yaw: Math.atan2(b.x - a.x, b.z - a.z), onFoot: live.player.mode !== 'car' }
      },
    }
    return () => { commands.current = null; world.jobs.current = null; game.set({ job: null, goal: null, offer: null, talk: null, subtitle: null, card: null, stars: 0, radio: null }); live.people = []; live.traffic = []; live.pins = []; live.rain = 0 }
  }, [life])

  const ahead = useMemo(() => new Vector3(), [])
  useFrame((_, delta) => {
    if (!live.player.ready) return
    const dt = Math.min(0.06, delta), p = live.player, t = timers.current, { crowd, traffic, jobs } = life
    camera.getWorldDirection(ahead)
    const outOfView = (x: number, z: number) => { const dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz); return (dx * ahead.x + dz * ahead.z) / (d || 1) < 0.35 }
    traffic.step(dt, outOfView); crowd.step(dt, outOfView); jobs.step(dt)

    // Campus security: speeding and knocking people over add up; staying out of sight wears it off.
    if (inCar() && Math.abs(p.speed) > 12.2) live.heat += dt * (live.people.some((a) => a.visible && near(a, p.x, p.z) < 16) ? 0.12 : 0.045)
    live.heat = Math.min(3.99, live.heat); const stars = Math.floor(live.heat)
    if (stars > t.stars) {
      t.warn = 7
      if (stars === 1) say('guard', 'warn', { name: 'Campus security', priority: 3 }); else say('guard', 'chase', { name: 'Campus security', priority: 3 })
    }
    if (stars < 2 && t.stars >= 2 && !traffic.caught) say('guard', 'lost', { name: 'Campus security', priority: 2 })
    t.stars = stars; t.warn -= dt
    if (stars >= 2) { if (t.warn < 0 && near(traffic.security, p.x, p.z) < 45) { t.warn = 9 + Math.random() * 5; say('guard', 'chase', { name: 'Campus security', at: traffic.security, priority: 2 }) } if (traffic.unseen > 5) live.heat -= dt * 0.13 } else live.heat = Math.max(0, live.heat - dt * 0.045)
    if (traffic.caught) {
      traffic.caught = false
      const fine = Math.min(game.get().money, 100 * stars); say('guard', 'caught', { name: 'Campus security', at: traffic.security, priority: 4 })
      if (jobs.run) jobs.quit()
      game.earn(-fine); showCard({ kind: 'fine', title: 'Stopped by security', detail: `Fined ${rupees(fine)} and walked back to the main gate`, amount: -fine }, 5)
      const gate = jobs.offers.find((o) => o.info.id === 'bell')?.at; traffic.standDown(); t.stars = 0
      if (gate) window.setTimeout(() => { live.place = { ...gate, yaw: -Math.PI / 2, onFoot: true } }, 1600)
    }
    if (stars !== game.get().stars) game.set({ stars })

    t.slow -= dt
    if (t.slow <= 0) {
      t.slow = 0.12
      const s = speaker.current
      if (s && radio.current?.sound !== s) { radio.current = { radio: new Radio(s), sound: s }; if (station.current) radio.current.radio.tune(station.current) }
      if (s) { radio.current!.radio.step(p.mode === 'car'); const g = traffic.security; s.weather(live.rain, p.mode === 'car', stars >= 2 && g.visible ? 1 / (1 + (near(g, p.x, p.z) / 26) ** 2) : 0); s.passing(traffic.cars.filter((c) => c.visible).map((c) => ({ ride: c.ride, d: near(c, p.x, p.z), speed: c.speed })).sort((a, b) => a.d - b.d)[0]) }
      if (live.rain > 0.7 && (t.thunder -= 0.12) < 0) { t.thunder = 16 + Math.random() * 26; s?.thunder() }
    }
    if (t.welcome > 0 && speaker.current && (t.welcome -= dt) <= 0 && !speaking()) { let heard = false; try { heard = localStorage.getItem('ssn-welcomed') === '1'; localStorage.setItem('ssn-welcomed', '1') } catch { /* Storage is optional. */ } if (!heard) say('nila', 'welcome', { name: 'Nila', priority: 2 }) }
  })

  return <>
    <Suspense fallback={null}><TrafficView height={rideHeight} night={night} shadows={!compact} /></Suspense>
    {life.crowd.agents.map((a) => <PlayerCharacter key={a.id} pose={a.pose} avatar={a.avatar} skinId={a.skin} shirtColor={a.color} />)}
    <Markers jobs={life.jobs} height={rideHeight} />
    <TyreMarks height={rideHeight} />
    <TouchShades walk={walkHeight} ride={rideHeight} />
    <Rain count={compact ? 500 : 1300} />
  </>
}
export { jobList }
