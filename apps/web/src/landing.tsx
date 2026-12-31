import { timeNames, times, type Lighting } from './world/clock'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import type { Place } from './campus-scene'
import { behindWalls, othersThan, type Wall } from './sight'
import { DevelopmentTag, SourceLink } from './notice'
import { moment } from './analytics'
import { copyText, hasShareSheet, home, openShareSheet } from './share'

export type Pin = Place & { short: string; group: string; /** Other groups that list this place too. */ also?: string[] }
export const inGroup = (place: Pin, group: string) => place.group === group || Boolean(place.also?.includes(group))
const heights: Record<string, number> = { 'clock-tower': 27, 'main-entrance': 15, 'vinayakar-temple': 7.8, 'water-fountain': 7, 'metro-cafe': 6, 'orbit/snow-cube': 5, 'detected/1062b44d-06cb': 7, 'stall/fresh-crush': 6, 'stall/chai-truck': 6, 'cse-parking': 4, 'shed/gate-long-shed': 5, 'stall/pr-canteen': 6, 'rakki-cinemas': 19, wonderla: 82 }

/** Projects place names into DOM labels; the elements are written directly, never through React state. */
export function Pins({ places, walls, host, onSelect }: { places: Pin[]; walls?: Wall[]; host: RefObject<HTMLDivElement | null>; onSelect: (place: Pin) => void }) {
  const { camera, size } = useThree()
  const nodes = useRef<HTMLButtonElement[]>([])
  const sizes = useRef<[number, number][]>([])
  const others = useMemo(() => places.map(({ position }) => othersThan(position, walls ?? [])), [places, walls])
  const select = useRef(onSelect)
  select.current = onSelect
  useEffect(() => {
    const root = host.current
    if (!root) return
    nodes.current = places.map((place) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'campus-pin'
      button.textContent = place.short
      button.addEventListener('click', () => select.current(place))
      root.append(button)
      return button
    })
    // Measured once: names differ in width.
    sizes.current = nodes.current.map((n) => [n.offsetWidth, n.offsetHeight])
    return () => { nodes.current.forEach((n) => n.remove()); nodes.current = [] }
  }, [places, host])
  useFrame(() => {
    const kept: [number, number, number, number][] = []
    places.map((place, i) => ({ place, node: nodes.current[i], box: sizes.current[i], others: others[i], distance: Math.hypot(place.position[0] - camera.position.x, place.position[1] - camera.position.z) }))
      .sort((a, b) => a.distance - b.distance)
      .forEach(({ place, node, box, others, distance }) => {
        if (!node) return
        const tip: [number, number, number] = [place.position[0], heights[place.id] ?? 16, place.position[1]]
        point.set(...tip).project(camera)
        const x = (point.x + 1) / 2 * size.width, y = (1 - point.y) / 2 * size.height
        const [wide, high] = box, clash = kept.some(([kx, ky, kw, kh]) => Math.abs(kx - x) < (kw + wide) / 2 + 6 && y - high < ky + 6 && ky - kh < y + 6)
        const visible = point.z < 1 && x > wide / 2 && x < size.width - wide / 2 && y > 70 && y < size.height - 150 && distance < (place.group === 'near' ? 3600 : 1300) && !clash && !behindWalls(camera.position.toArray(), tip, others)
        node.style.opacity = visible ? '1' : '0'
        node.style.pointerEvents = visible ? 'auto' : 'none'
        node.tabIndex = visible ? 0 : -1
        if (visible) { kept.push([x, y, wide, high]); node.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)` }
      })
  })
  return null
}
const point = new Vector3()

function ShareCampus() {
  const [copied, setCopied] = useState(false)
  useEffect(() => { if (!copied) return; const timer = window.setTimeout(() => setCopied(false), 2600); return () => clearTimeout(timer) }, [copied])
  const share = async () => {
    const done = hasShareSheet() ? await openShareSheet({ title: 'SSN World', text: 'Walk around SSN in 3D, right in your browser:', url: home() }) : await copyText(home())
    if (!done) return
    moment('/share/campus', '/share/[what]')
    if (!hasShareSheet()) setCopied(true)
  }
  return <button type="button" className="source-link share-link" onClick={() => void share()}>
    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 12.5V3m0 0L6.4 6.6M10 3l3.6 3.6M4 10.5V16h12v-5.5" /></svg><span role="status">{copied ? 'Link copied' : 'Share'}</span>
  </button>
}

export function Landing({ places, groups, group, onGroup, focus, lighting, overview, onLighting, onSelect, onOverview, onAbout, onNotice, onExplore, onTour }: {
  places: Pin[]; groups: { id: string; name: string }[]; group: string; onGroup: (group: string) => void; focus?: Place; lighting: Lighting; overview: boolean
  onLighting: (lighting: Lighting) => void
  onSelect: (place?: Pin) => void
  onOverview: () => void
  onAbout: () => void
  onNotice: () => void
  onExplore: (onFoot: boolean) => void
  onTour: () => void
}) {
  const at = places.findIndex((p) => p.id === focus?.id)
  const strip = useRef<HTMLDivElement>(null)
  // Keep the chosen place in sight: the longer groups run past the edge.
  useEffect(() => { const box = strip.current, on = box?.querySelector<HTMLElement>('[aria-pressed="true"]'); if (box) box.scrollTo({ left: on ? on.offsetLeft - box.offsetLeft - box.clientWidth / 2 + on.offsetWidth / 2 : 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [group, focus?.id])
  const step = (by: number) => onSelect(places[(at + by + places.length) % places.length])
  return (
    <div className="campus-landing">
      <header>
        <button type="button" className="landing-brand" onClick={onAbout}>
          <img src={`${import.meta.env.BASE_URL}brand/mark.svg`} width="42" height="42" alt="" /><strong>SSN World</strong><span>Kalavakkam, Chennai</span>
        </button>
        <div className="landing-tags"><ShareCampus /><SourceLink /><DevelopmentTag onOpen={onNotice} /></div>
      </header>
      <section aria-label="Explore the campus">
        <div className="landing-title">
          <h1>{focus ? focus.name : overview ? 'The whole campus' : 'Walk through SSN'}</h1>
          <p>{focus ? 'Drag to look around, or step in at ground level.' : 'A student-made 3D campus. Drag to look around, or step inside and explore.'}</p>
          <div className="landing-actions">
            <button type="button" className="landing-primary" aria-label="Explore campus on foot" onClick={() => onExplore(true)}>Walk here</button>
            <button type="button" className="landing-secondary" onClick={() => onExplore(false)}>Drive</button>
            <button type="button" className="landing-secondary" aria-label="Take the guided tour" onClick={onTour}>Tour</button>
            <a className="landing-secondary" href={`${import.meta.env.BASE_URL}ar/`} aria-label="See a model of the campus on your table in AR"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 19.5 8v8L12 20.5 4.5 16V8zM4.8 8.2 12 12.4l7.2-4.2M12 12.4v8" /></svg>AR</a>
          </div>
        </div>
        <div className="landing-groups" role="group" aria-label="Kinds of place">
          {groups.map(({ id, name }) => <button key={id} type="button" aria-pressed={id === group} onClick={() => onGroup(id)}>{name}</button>)}
        </div>
        <nav aria-label="Places">
          <button type="button" className="landing-step" aria-label="Previous place" onClick={() => step(at < 0 ? 0 : -1)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12 4-6 6 6 6" /></svg></button>
          <div className="landing-places" ref={strip}>
            {places.filter((p) => inGroup(p, group)).map((place) => <button key={place.id} type="button" aria-pressed={place.id === focus?.id} onClick={() => onSelect(place)}>{place.short}</button>)}
          </div>
          <button type="button" className="landing-step" aria-label="Next place" onClick={() => step(1)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 4 6 6-6 6" /></svg></button>
          <button type="button" className="landing-overview" aria-pressed={overview} onClick={onOverview}>{overview ? 'Back to centre' : 'Whole campus'}</button>
          <div className="landing-light" role="group" aria-label="Time of day">
            {times.map((time) => <button key={time} type="button" aria-pressed={lighting === time} onClick={() => onLighting(time)}>{timeNames[time]}</button>)}
          </div>
        </nav>
      </section>
    </div>
  )
}
