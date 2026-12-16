import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { CampusScene, mapColors, type CampusData, type MapView, type Place } from './campus-scene'
import { idleDrive, type DriveControls, type Pedal } from './drive-scene'
import type { Turn } from './drive-model'

const datasetUrl = `${import.meta.env.BASE_URL}world/phase-1/campus.json`
const snapshotDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })
const mapNotes = [
  { color: mapColors['estimated-from-levels'], label: 'Height estimated from floor count' },
  { color: mapColors.unknown, label: 'Height unknown · 5 m display block' },
  { color: mapColors['osm-height'], label: 'Height tagged in OpenStreetMap' },
  { color: mapColors.boundary, label: 'Candidate campus boundary', line: true },
  { color: mapColors.pilot, label: 'Candidate 100 m pilot', line: true },
]

export function CampusApp() {
  const [data, setData] = useState<CampusData>()
  const [error, setError] = useState(false)
  const [view, setView] = useState<MapView>(() => {
    const requested = new URLSearchParams(window.location.search).get('view')
    return requested === 'drive' || requested === 'landscape' ? requested : 'aerial'
  })
  const [selected, setSelected] = useState<string>()
  const [reset, setReset] = useState(0)
  const [zoom, setZoom] = useState(0)
  const mapRef = useRef<HTMLElement>(null)
  const driveControls = useRef<DriveControls>({ keys: new Set(), touches: new Map(), turn: null })
  const [drive, setDrive] = useState(idleDrive)

  useEffect(() => {
    const abort = new AbortController()
    async function loadMap() {
      try {
        const response = await fetch(datasetUrl, { signal: abort.signal })
        if (!response.ok) throw new Error(`Campus snapshot HTTP ${response.status}`)
        const snapshot: CampusData = await response.json()
        setData(snapshot)
      } catch {
        if (!abort.signal.aborted) setError(true)
      }
    }
    void loadMap()
    return () => abort.abort()
  }, [])

  const places = useMemo<Place[]>(() => data ? [
    ...data.landmarks,
    { id: data.pilot.id, name: data.pilot.name, position: data.pilot.center, reference: data.pilot.reference },
  ] : [], [data])
  const focus = places.find(({ id }) => id === selected)
  const landscape = view === 'landscape'
  const driving = view === 'drive'
  const scaleM = [200, 100, 50, 20, 10].find((metres) => metres * zoom <= 104) ?? 10
  const footprintCount = data?.buildings.length
  const resetDrive = () => {
    driveControls.current.keys.clear()
    driveControls.current.touches.clear()
    driveControls.current.turn = null
    setReset((value) => value + 1)
  }

  useEffect(() => {
    if (!driving) return
    mapRef.current?.focus({ preventScroll: true })
    const input = driveControls.current
    const pedals = new Set(['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'Space'])
    const left = ['KeyA', 'ArrowLeft']
    const right = ['KeyD', 'ArrowRight']
    const clear = () => {
      input.keys.clear()
      input.touches.clear()
      input.turn = null
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (![...left, ...right, ...pedals, 'KeyR'].includes(event.code)) return
      if (event.code === 'Space' && event.target instanceof HTMLButtonElement && !event.repeat) return
      event.preventDefault()
      if (pedals.has(event.code)) input.keys.add(event.code)
      if (event.repeat) return
      if (left.includes(event.code)) input.turn = 'left'
      if (right.includes(event.code)) input.turn = 'right'
      if (event.code === 'KeyR') {
        clear()
        setReset((value) => value + 1)
      }
    }
    const keyup = (event: KeyboardEvent) => input.keys.delete(event.code)
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    return () => {
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
      clear()
    }
  }, [driving])

  function pedal(label: string, direction: Pedal) {
    return <button type="button" aria-label={label}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        driveControls.current.touches.set(event.pointerId, direction)
      }}
      onLostPointerCapture={(event) => driveControls.current.touches.delete(event.pointerId)}
      onPointerCancel={(event) => driveControls.current.touches.delete(event.pointerId)}
      onPointerUp={(event) => driveControls.current.touches.delete(event.pointerId)}>{label}</button>
  }

  function queueTurn(turn: Turn) {
    driveControls.current.turn = driveControls.current.turn === turn ? null : turn
  }

  return (
    <div className="shell campus-shell">
      <header className="masthead">
        <a className="brand" href={import.meta.env.BASE_URL}><span className="brand-mark" aria-hidden="true">S</span> SSN World</a>
        <a className="view-link" href="?view=fixtures">Fixture viewer</a>
      </header>
      <main className="campus-layout">
        <div className="campus-intro">
          <p className="campus-location">Kalavakkam, Tamil Nadu</p>
          <h1>{driving ? 'Campus drive' : landscape ? 'CDC landscape' : 'Campus overview'}</h1>
          <p className="campus-summary">{driving ? 'Drive from the Career Development Centre and choose a turn at each junction.' : landscape
            ? 'Pilot roads, walkways, and planting around the Career Development Centre.'
            : 'Mapped buildings, roads, and paths shown as a coarse 3D model.'}</p>
        </div>
        <section className="campus-map" aria-label="Campus map" ref={mapRef} tabIndex={driving ? -1 : undefined}>
          <div className="map-stage" data-ready={Boolean(data && zoom > 0)} data-zoom={zoom}>
            {data ? (
              <Canvas key={driving ? 'street' : 'map'} orthographic={!driving} shadows="percentage"
                frameloop={driving ? 'always' : 'demand'} dpr={[1, 1.5]}
                camera={{ near: driving ? 0.07 : 0.1, far: driving ? 650 : 4000 }}
                fallback={<p className="map-message" role="alert">WebGL is unavailable in this browser.</p>}>
                <CampusScene {...{ data, view, focus, reset, driveControls }} onZoom={setZoom} onDriveReport={setDrive} />
              </Canvas>
            ) : <div className="map-message" role={error ? 'alert' : 'status'}>
              {error ? 'The campus snapshot could not be loaded.' : 'Loading campus map…'}
            </div>}
            <div className="map-toolbar">
              <div className="map-modes" aria-label="Map view">
                <button type="button" aria-pressed={view === 'aerial'} onClick={() => setView('aerial')}>Aerial</button>
                <button type="button" aria-pressed={view === 'plan'} onClick={() => setView('plan')}>Plan</button>
                <button type="button" aria-pressed={landscape} onClick={() => setView('landscape')}>Landscape</button>
                <button type="button" aria-pressed={driving} onClick={() => setView('drive')}>Drive</button>
              </div>
              <button type="button" className="map-reset" disabled={!data} onClick={() => {
                if (landscape || driving) setView('aerial')
                setSelected(undefined)
                setReset(reset + 1)
              }}>Whole campus</button>
            </div>
            {data && driving && (
              <div className="drive-hud">
                <div className="drive-speed"><strong data-testid="drive-speed">{drive.speed}</strong><span>km/h</span></div>
                <span data-testid="drive-distance">{drive.distance.toFixed(1)} m traveled</span>
              </div>
            )}
            {data && !driving && <>
              {!landscape && <div className="map-north" aria-label="True north"><span
                style={{ transform: `rotate(${data.coordinates.trueNorthClockwiseDeg}deg)` }}>↑</span>N</div>}
              <div className="map-scale">
                {zoom > 0 && <><span>{scaleM} m</span><i style={{ width: Math.round(scaleM * zoom) }} /></>}
              </div>
            </>}
          </div>
          <footer className="map-caption">
            <span>{driving ? 'Simulated drive on mapped roads' : landscape ? 'Drag to orbit · Right-drag to pan · Scroll or pinch to zoom' : 'Drag to pan · Scroll or pinch to zoom'}</span>
            {data && <a href={data.source.licenseUrl}>{data.source.attribution}</a>}
          </footer>
        </section>
        <aside className="campus-details">
          {data && driving && <>
            <section className="campus-places" aria-labelledby="drive-controls">
              <h2 id="drive-controls">Driving controls</h2>
              <div className="drive-buttons">
                <button type="button" onClick={() => queueTurn('left')} aria-pressed={drive.turn === 'left'}>Left turn</button>
                {pedal('Accelerate', 'forward')}
                <button type="button" onClick={() => queueTurn('right')} aria-pressed={drive.turn === 'right'}>Right turn</button>
                {pedal('Reverse', 'reverse')}
                {pedal('Brake', 'brake')}
                <button type="button" onClick={resetDrive}>Reset car</button>
              </div>
              <p className="drive-turn" role="status">{drive.ended ? 'Road ends here. Reverse or reset the car.'
                : drive.turn ? `Next junction: ${drive.turn}` : 'Next junction: continue ahead'}</p>
            </section>
            <section className="campus-confidence" aria-labelledby="drive-keys">
              <h2 id="drive-keys">Keyboard</h2>
              <dl className="landscape-notes">
                <div><dt>W / ↑ and S / ↓</dt><dd>Accelerate, slow down, or reverse.</dd></div>
                <div><dt>A / ← and D / →</dt><dd>Choose a turn at the next junction. The car follows bends automatically.</dd></div>
                <div><dt>Space and R</dt><dd>Brake or reset to the start.</dd></div>
              </dl>
            </section>
          </>}
          {data && landscape && <>
            <section className="campus-places" aria-labelledby="landscape-references">
              <h2 id="landscape-references">Photo references</h2>
              <ul className="landscape-references">
                {data.landscape.references.map(({ id, label, url }) => (
                  <li key={id}><a className="place-button" href={url}>{label}<span aria-hidden="true">↗</span></a></li>
                ))}
              </ul>
            </section>
            <section className="campus-confidence" aria-labelledby="landscape-confidence">
              <h2 id="landscape-confidence">Landscape confidence</h2>
              <dl className="landscape-notes">
                <div><dt>Roads and paths</dt><dd>Mapped centerlines. Widths and surface finishes are estimated.</dd></div>
                <div><dt>Planting</dt><dd>{data.landscape.vegetation.length} photo-guided placements in mapped green areas. Exact locations and species are unverified.</dd></div>
                <div><dt>Terrain</dt><dd>Flat base. The mapped approach has unverified access.</dd></div>
                <div><dt>Buildings</dt><dd>Schematic volumes from mapped footprints.</dd></div>
              </dl>
            </section>
          </>}
          {data && !landscape && !driving && <>
            <section className="campus-places" aria-labelledby="campus-places">
              <h2 id="campus-places">Landmarks</h2>
              {places.map((place) => (
                <button key={place.id} type="button" className="place-button" aria-pressed={selected === place.id}
                  onClick={() => {
                    setSelected(place.id)
                    setReset(reset + 1)
                    if (window.matchMedia('(max-width: 740px)').matches) mapRef.current?.scrollIntoView({ block: 'nearest' })
                  }}>
                  <span>
                    {place.name}
                    {place.id === data.pilot.id && <small>Candidate pilot</small>}
                  </span>
                  <span aria-hidden="true">↗</span>
                </button>
              ))}
              {focus && <a className="place-source" href={focus.reference}>Institutional reference</a>}
              {focus?.id === data.pilot.id &&
                <p className="pilot-access">{data.pilot.routes.length ? 'Mapped approach. Access unverified.' : 'Approach unmapped in this extract.'}</p>}
            </section>
            <section className="campus-confidence" aria-labelledby="campus-confidence">
              <h2 id="campus-confidence">Map confidence</h2>
              <ul>
                {mapNotes.map(({ color, label, line }) => (
                  <li key={label}><span className={line ? 'map-line' : undefined} style={{ background: color }} />{label}</li>
                ))}
              </ul>
              <p>Flat terrain. Road and path widths are approximate.</p>
            </section>
          </>}
        </aside>
        {data && <footer className="campus-data">
          <div>{driving ? `${data.driveRoads.length} mapped road ways · Campus access unverified` : landscape
            ? `${data.landscape.routeIds.length} mapped road and path centerlines · ${data.landscape.vegetation.length} estimated plantings`
            : `${footprintCount} mapped buildings · ${data.routes.length} roads and paths · ${snapshotDate.format(new Date(data.source.capturedAt))} snapshot`}</div>
          <div><a href={data.source.boundary}>Boundary source</a><a href={datasetUrl} download>Download map data</a></div>
        </footer>}
      </main>
    </div>
  )
}
