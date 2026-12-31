import { useEffect, useRef, useState } from 'react'
import type { TourStop } from './stops'
import './tour.css'

export interface TourState {
  /** Watched from above, or walked stop by stop. */
  mode: 'watch' | 'walk'
  at: number
  /** Watching moves on by itself unless paused. */
  playing: boolean
  /** On foot, the stop whose words have been heard, or -1 before the first is reached. */
  heard: number
}

/** The guide's voice. One player for the whole tour: phones only let a player speak that a tap has started. */
export function useGuide() {
  const player = useRef<HTMLAudioElement | null>(null)
  const guide = useRef({
    say(clip: string, volume: number) {
      const audio = player.current ??= new Audio()
      audio.src = `${import.meta.env.BASE_URL}voices/${clip}.mp3`
      audio.volume = volume
      // The words are on the card as well, so a clip that will not play is no loss.
      void audio.play().catch(() => {})
    },
    hush() { player.current?.pause() },
  })
  useEffect(() => () => guide.current.hush(), [])
  return guide.current
}

export function TourCard({ tour, stop, name, stops, onPick, onBrowse, left, sound, onSound, onBack, onNext, onPause, onWalk, onJump, onEnd }: {
  tour: TourState; stop: Pick<TourStop, 'words'>; name: string
  stops: { section: string; place: { id: string; name: string } }[]
  /** Go straight to a stop picked from the list; opening the list stops the tour moving on by itself. */
  onPick: (at: number) => void; onBrowse: () => void
  /** Metres still to walk, while on the way to a stop. */
  left?: number
  sound: boolean; onSound: () => void
  onBack: () => void; onNext: () => void; onPause: () => void; onWalk: () => void; onJump: () => void; onEnd: () => void
}) {
  const walking = tour.mode === 'walk', there = !walking || tour.heard === tour.at, total = stops.length, last = tour.at === total - 1
  const [listed, setListed] = useState(false)
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (listed) current.current?.scrollIntoView({ block: 'center' }) }, [listed])
  const sections = [...new Set(stops.map((s) => s.section))]
  return <div className="tour-card" data-mode={tour.mode} data-there={there} role="region" aria-label="Guided tour"
    onKeyDown={(e) => { if (listed && e.key === 'Escape') { e.stopPropagation(); setListed(false) } }}>
    <header>
      <small>{stops[tour.at]?.section} · {tour.at + 1} of {total}</small>
      <button type="button" className="tour-plain" aria-expanded={listed} onClick={() => { if (!listed) onBrowse(); setListed(!listed) }}>All places</button>
      <button type="button" className="tour-plain" aria-pressed={sound} onClick={onSound}>{sound ? 'Voice on' : 'Voice off'}</button>
      <button type="button" className="tour-plain" aria-label="End the tour" onClick={onEnd}>×</button>
    </header>
    {listed && <div className="tour-list">
      {sections.map((section) => <section key={section}>
        <h3>{section}</h3>
        {stops.map((s, at) => s.section === section && <button key={s.place.id} type="button" ref={at === tour.at ? current : undefined} aria-current={at === tour.at ? 'step' : undefined}
          onClick={() => { setListed(false); if (at !== tour.at) onPick(at) }}>{s.place.name}</button>)}
      </section>)}
    </div>}
    <strong>{name}</strong>
    <p role="status">{there ? stop.words : `Follow the yellow arrows${left === undefined ? '' : ` · ${Math.max(5, Math.round(left / 5) * 5)} m to go`}`}</p>
    <div className="tour-actions">
      <button type="button" disabled={tour.at === 0} onClick={onBack}>Back</button>
      {walking
        ? !there && <button type="button" onClick={onJump}>Jump there</button>
        : <><button type="button" onClick={onPause}>{tour.playing ? 'Pause' : 'Play'}</button><button type="button" onClick={onWalk}>Walk from here</button></>}
      <button type="button" className="tour-next" onClick={last ? onEnd : onNext}>{last ? 'Finish' : walking && !there ? 'Skip' : 'Next'}</button>
    </div>
  </div>
}
