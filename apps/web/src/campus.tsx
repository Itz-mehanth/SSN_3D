import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { CampusScene, mapColors, type CampusData, type MapView, type Place } from './campus-scene'
import { idleDrive, type DriveAction, type DriveControls } from './drive-scene'
import { DriveMap } from './drive-map'

const datasetUrl = `${import.meta.env.BASE_URL}world/phase-1/campus.json`
const snapshotDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })
const driveKeys: Partial<Record<string, DriveAction>> = {
  KeyW: 'forward', KeyS: 'reverse', KeyA: 'left', KeyD: 'right', Space: 'brake',
  ArrowLeft: 'orbit-left', ArrowRight: 'orbit-right', ArrowUp: 'orbit-up', ArrowDown: 'orbit-down',
}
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
  const stageRef = useRef<HTMLDivElement>(null)
  const driveControls = useRef<DriveControls>({ keys: new Map(), touches: new Map(), orbit: 0, pitch: 0, zoom: 0 })
  const [drive, setDrive] = useState(idleDrive)
  const [destination, setDestination] = useState<Place>()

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
  function goTo(place?: Place) {
    const input = driveControls.current
    input.keys.clear()
    input.touches.clear()
    input.orbit = 0
    input.pitch = 0
    input.zoom = 0
    setDestination(place)
    setReset((value) => value + 1)
    mapRef.current?.focus({ preventScroll: true })
    if (place && window.matchMedia('(max-width: 740px)').matches) mapRef.current?.scrollIntoView({ block: 'nearest' })
  }

  useEffect(() => {
    if (!driving) return
    mapRef.current?.focus({ preventScroll: true })
    const input = driveControls.current
    const stage = stageRef.current
    const clear = () => {
      input.keys.clear()
      input.touches.clear()
      input.orbit = 0
      input.pitch = 0
      input.zoom = 0
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const action = driveKeys[event.code]
      const zoomKey = event.key === '+' || event.key === '=' ? -1 : event.key === '-' ? 1 : 0
      if (!action && !zoomKey && event.code !== 'KeyR') return
      if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return
      event.preventDefault()
      if (action) input.keys.set(event.code, action)
      if (!event.repeat) {
        if (action === 'orbit-left') input.orbit -= 0.19
        if (action === 'orbit-right') input.orbit += 0.19
        if (action === 'orbit-up') input.pitch += 0.12
        if (action === 'orbit-down') input.pitch -= 0.12
      }
      if (zoomKey) input.zoom += zoomKey * 0.18
      if (event.code === 'KeyR' && !event.repeat) {
        clear()
        setDestination(undefined)
        setReset((value) => value + 1)
      }
    }
    const keyup = (event: KeyboardEvent) => input.keys.delete(event.code)
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || !(event.target instanceof HTMLCanvasElement)) return
      event.preventDefault()
      input.zoom += Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY) * 0.0015, 0.28)
    }
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    stage?.addEventListener('wheel', wheel, { passive: false })
    return () => {
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
      stage?.removeEventListener('wheel', wheel)
      clear()
    }
  }, [driving])

  function pedal(label: string, direction: DriveAction) {
    return <button type="button" aria-label={label}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        driveControls.current.touches.set(event.pointerId, direction)
      }}
      onLostPointerCapture={(event) => driveControls.current.touches.delete(event.pointerId)}
      onPointerCancel={(event) => driveControls.current.touches.delete(event.pointerId)}
      onPointerUp={(event) => driveControls.current.touches.delete(event.pointerId)}>{label}</button>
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
          <p className="campus-summary">{driving ? 'Steer freely across campus, follow your position on the map, or jump to a landmark.' : landscape
            ? 'Pilot roads, walkways, and planting around the Career Development Centre.'
            : 'Mapped buildings, roads, and paths shown as a coarse 3D model.'}</p>
        </div>
        <section className="campus-map" aria-label="Campus map" ref={mapRef} tabIndex={driving ? -1 : undefined}>
          <div ref={stageRef} className="map-stage" data-ready={Boolean(data && (driving ? drive.position : zoom > 0))} data-zoom={zoom}>
            {data ? (
              <Canvas key={driving ? 'street' : 'map'} orthographic={!driving} shadows="percentage"
                frameloop={driving ? 'always' : 'demand'} dpr={[1, 1.5]}
                camera={{ near: driving ? 0.07 : 0.1, far: driving ? 650 : 4000 }}
                fallback={<p className="map-message" role="alert">WebGL is unavailable in this browser.</p>}>
                <CampusScene {...{ data, view, focus, reset, driveControls }} driveDestination={destination?.position}
                  onZoom={setZoom} onDriveReport={setDrive} />
              </Canvas>
            ) : <div className="map-message" role={error ? 'alert' : 'status'}>
              {error ? 'The campus snapshot could not be loaded.' : 'Loading campus map…'}
            </div>}
            <div className="map-toolbar">
              <div className="map-modes" aria-label="Map view">
                <button type="button" aria-pressed={view === 'aerial'} onClick={() => setView('aerial')}>Aerial</button>
                <button type="button" aria-pressed={view === 'plan'} onClick={() => setView('plan')}>Plan</button>
                <button type="button" aria-pressed={landscape} onClick={() => setView('landscape')}>Landscape</button>
                <button type="button" aria-pressed={driving} onClick={() => {
                  if (!driving) {
                    setDrive(idleDrive)
                    setView('drive')
                  }
                }}>Drive</button>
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
            {data && driving && <div className="drive-camera" aria-label="Camera controls"
              data-distance={drive.cameraDistance} data-orbit={drive.cameraOrbit}>
              <button type="button" aria-label="Orbit left" onClick={() => { driveControls.current.orbit -= 0.31 }}>←</button>
              <button type="button" aria-label="Raise camera" onClick={() => { driveControls.current.pitch += 0.18 }}>↑</button>
              <button type="button" aria-label="Lower camera" onClick={() => { driveControls.current.pitch -= 0.18 }}>↓</button>
              <button type="button" aria-label="Orbit right" onClick={() => { driveControls.current.orbit += 0.31 }}>→</button>
              <button type="button" aria-label="Zoom in" onClick={() => { driveControls.current.zoom -= 0.24 }}>+</button>
              <button type="button" aria-label="Zoom out" onClick={() => { driveControls.current.zoom += 0.24 }}>−</button>
            </div>}
            {data && driving && <div className="drive-map-overlay"><DriveMap {...{ data, drive, places }} /></div>}
            {data && !driving && <>
              {!landscape && <div className="map-north" aria-label="True north"><span
                style={{ transform: `rotate(${data.coordinates.trueNorthClockwiseDeg}deg)` }}>↑</span>N</div>}
              <div className="map-scale">
                {zoom > 0 && <><span>{scaleM} m</span><i style={{ width: Math.round(scaleM * zoom) }} /></>}
              </div>
            </>}
          </div>
          <footer className="map-caption">
            <span>{driving ? 'WASD to drive · Arrow keys to orbit · Scroll to zoom' : landscape ? 'Drag to orbit · Right-drag to pan · Scroll or pinch to zoom' : 'Drag to pan · Scroll or pinch to zoom'}</span>
            {data && <a href={data.source.licenseUrl}>{data.source.attribution}</a>}
          </footer>
        </section>
        <aside className="campus-details">
          {data && driving && <>
            <section className="campus-places" aria-labelledby="drive-controls">
              <h2 id="drive-controls">Driving controls</h2>
              <div className="drive-buttons">
                {pedal('Steer left', 'left')}
                {pedal('Accelerate', 'forward')}
                {pedal('Steer right', 'right')}
                {pedal('Reverse', 'reverse')}
                {pedal('Brake', 'brake')}
                <button type="button" onClick={() => goTo()}>Reset car</button>
              </div>
              <p className="drive-turn" role="status">{drive.blocked ? 'Obstacle ahead. Reverse to continue.'
                : destination ? `Last jump · ${destination.name}` : 'Space to brake · R to reset'}</p>
            </section>
            <section className="campus-places" aria-labelledby="drive-hotspots">
              <h2 id="drive-hotspots">Jump to a hotspot</h2>
              {places.map((place) => (
                <button key={place.id} type="button" className="place-button" onClick={() => goTo(place)}>
                  {place.name}<span aria-hidden="true">↗</span>
                </button>
              ))}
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
          <div>{driving ? 'Free drive · Buildings and the campus boundary block the car' : landscape
            ? `${data.landscape.routeIds.length} mapped road and path centerlines · ${data.landscape.vegetation.length} estimated plantings`
            : `${footprintCount} mapped buildings · ${data.routes.length} roads and paths · ${snapshotDate.format(new Date(data.source.capturedAt))} snapshot`}</div>
          <div><a href={data.source.boundary}>Boundary source</a><a href={datasetUrl} download>Download map data</a></div>
        </footer>}
      </main>
    </div>
  )
}
