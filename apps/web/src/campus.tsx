import type { ReactNode } from "react"
import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { CampusScene, mapColors, type CampusData, type MapView, type Place } from './campus-scene'
import { idleDrive, type DriveAction, type DriveControls } from './drive-scene'
import { useCampusAudio } from './campus-audio'
import { MovementStick } from './movement-stick'
import { DriveMap } from './drive-map'

const datasetUrl = `${import.meta.env.BASE_URL}world/phase-1/campus.json`
const snapshotDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })
const driveKeys: Partial<Record<string, DriveAction>> = {
  KeyW: 'forward', KeyS: 'reverse', KeyA: 'left', KeyD: 'right', Space: 'brake',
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
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get('place') ?? undefined)
  const [reset, setReset] = useState(0)
  const [zoom, setZoom] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [hotspotsOpen, setHotspotsOpen] = useState(false)
  const [hotspotQuery, setHotspotQuery] = useState('')
  const hotspotRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!hotspotRef.current?.contains(event.target as Node)) setHotspotsOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setHotspotsOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [])
  useEffect(() => {
    const sync = () => setExpanded(document.fullscreenElement === stageRef.current)
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setExpanded(false) }
    document.addEventListener('fullscreenchange', sync)
    window.addEventListener('keydown', escape)
    return () => { document.removeEventListener('fullscreenchange', sync); window.removeEventListener('keydown', escape) }
  }, [])
  async function toggleFullscreen() {
    if (expanded) {
      if (document.fullscreenElement === stageRef.current) await document.exitFullscreen()
      setExpanded(false)
    } else {
      try { if (!stageRef.current?.requestFullscreen) throw new Error('Fullscreen unavailable'); await stageRef.current.requestFullscreen(); setExpanded(true) }
      catch { setExpanded(true) }
    }
  }
  const mapRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const driveControls = useRef<DriveControls>({ keys: new Map(), touches: new Map(), orbit: 0, pitch: 0, zoom: 0 })
  const [drive, setDrive] = useState(idleDrive)
  const [lighting,setLighting]=useState<'day'|'sunset'|'night'>('day')
  const [sprintEnabled, setSprintEnabled] = useState(false)
  const sprintLock = useRef(false)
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

  const places = useMemo<Place[]>(() => data ? Array.from(new Map<string, Place>([
    ...data.landmarks,
    { id: data.pilot.id, name: data.pilot.name, position: data.pilot.center, reference: data.pilot.reference },
    ...data.scenicSpots,
    data.landscape.park,
    ...data.geoEvidence.referencePoints.filter(({ id }) => id !== 'way/128920944'),
  ].map((place): [string, Place] => [place.id, place])).values()).sort((a,b) => a.name.localeCompare(b.name)) : [], [data])
  const focus = places.find(({ id }) => id === selected)
  const landscape = view === 'landscape'
  const driving = view === 'drive'
  const audio = useCampusAudio(driving, drive, data)
  const exteriorCount = data?.buildings.filter(({ model }) => model).length ?? 0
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
    const pointers = new Map<number, [number, number]>()
    const clear = () => {
      input.keys.clear()
      input.touches.clear()
      input.orbit = 0
      input.pitch = 0
      input.zoom = 0
      input.sprint = sprintLock.current
      input.stick = undefined
      pointers.clear()
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLInputElement) return
      if (event.code === 'KeyE' && !event.repeat) { event.preventDefault(); input.interact = (input.interact ?? 0) + 1; return }
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') { input.sprint = true; return }
      const action = driveKeys[event.code]
      const zoomKey = event.key === '+' || event.key === '=' ? -1 : event.key === '-' ? 1 : 0
      if (!action && !zoomKey && event.code !== 'KeyR') return
      if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return
      event.preventDefault()
      if (action) input.keys.set(event.code, action)
      if (zoomKey) input.zoom += zoomKey * 0.18
      if (event.code === 'KeyR' && !event.repeat) {
        clear()
        setDestination(undefined)
        setReset((value) => value + 1)
      }
    }
    const keyup = (event: KeyboardEvent) => { input.keys.delete(event.code); if (event.code.startsWith('Shift')) input.sprint = sprintLock.current }
    const isDriveCanvas = (target: EventTarget | null): target is HTMLCanvasElement =>
      target instanceof HTMLCanvasElement && !target.closest('.drive-map-overlay')
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || !isDriveCanvas(event.target)) return
      event.preventDefault()
      input.zoom += Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY) * 0.0015, 0.28)
    }
    const startDrag = (event: PointerEvent) => {
      if (event.button !== 0 || !isDriveCanvas(event.target)) return
      event.target.setPointerCapture(event.pointerId)
      pointers.set(event.pointerId, [event.clientX, event.clientY])
    }
    const drag = (event: PointerEvent) => {
      const old = pointers.get(event.pointerId)
      if (!old) return
      const position: [number, number] = [event.clientX, event.clientY]
      const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1]
      if (other) {
        const before = Math.hypot(old[0] - other[0], old[1] - other[1])
        const after = Math.hypot(position[0] - other[0], position[1] - other[1])
        if (before > 4 && after > 4) input.zoom += Math.log(before / after)
      } else {
        input.orbit += (position[0] - old[0]) * 0.008
        input.pitch += (position[1] - old[1]) * 0.006
      }
      pointers.set(event.pointerId, position)
    }
    const endDrag = (event: PointerEvent) => pointers.delete(event.pointerId)
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    stage?.addEventListener('wheel', wheel, { passive: false })
    stage?.addEventListener('pointerdown', startDrag)
    stage?.addEventListener('pointermove', drag)
    stage?.addEventListener('pointerup', endDrag)
    stage?.addEventListener('pointercancel', endDrag)
    stage?.addEventListener('lostpointercapture', endDrag)
    return () => {
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
      stage?.removeEventListener('wheel', wheel)
      stage?.removeEventListener('pointerdown', startDrag)
      stage?.removeEventListener('pointermove', drag)
      stage?.removeEventListener('pointerup', endDrag)
      stage?.removeEventListener('pointercancel', endDrag)
      stage?.removeEventListener('lostpointercapture', endDrag)
      clear()
    }
  }, [driving])

  function pedal(label: string, direction: DriveAction, symbol?: ReactNode) {
    return <button type="button" aria-label={label} className={symbol ? "game-pedal" : undefined}
      onPointerDown={(event) => {
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        driveControls.current.touches.set(event.pointerId, direction)
      }}
      onLostPointerCapture={(event) => driveControls.current.touches.delete(event.pointerId)}
      onPointerCancel={(event) => driveControls.current.touches.delete(event.pointerId)}
      onPointerUp={(event) => driveControls.current.touches.delete(event.pointerId)}>{symbol ?? label}</button>
  }

  return (
    <div className="shell campus-shell">
      <header className="masthead">
        <a className="brand" href={import.meta.env.BASE_URL}><span className="brand-mark" aria-hidden="true">S</span> SSN World</a>
        <a className="view-link" href="?view=fixtures">Fixture viewer</a>
      </header>
      <main className="campus-layout" data-view={view}>
        <div className="campus-intro">
          <p className="campus-location">Kalavakkam, Tamil Nadu</p>
          <h1>{driving ? 'Campus free roam' : landscape ? 'CDC landscape' : 'Campus overview'}</h1>
        </div>
        <section className="campus-map" aria-label="Campus map" ref={mapRef} tabIndex={driving ? -1 : undefined}>
          <div ref={stageRef} className={`map-stage${driving ? " game-stage" : ""}`} style={expanded ? { position: 'fixed', inset: 0, width: '100%', height: '100dvh', maxHeight: 'none', zIndex: 9999, borderRadius: 0 } : undefined} data-ready={Boolean(data && (driving ? drive.position : zoom > 0))} data-zoom={zoom}>
            {data ? (
              <Canvas key={driving ? 'street' : 'map'} orthographic={!driving} shadows="percentage"
                frameloop={driving ? 'always' : 'demand'} dpr={[1, 1.5]}
                camera={{ near: driving ? 0.07 : 0.1, far: driving ? 650 : 4000 }}
                fallback={<p className="map-message" role="alert">WebGL is unavailable in this browser.</p>}>
                <CampusScene {...{ data, view, focus, reset, driveControls }} lighting={lighting} driveDestination={destination?.position}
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
                }}>Explore</button>
              </div>
              <button type="button" className="map-reset" disabled={!data} onClick={() => {
                if (landscape || driving) setView('aerial')
                setSelected(undefined)
                setReset(reset + 1)
              }}>Whole campus</button>
              <button type="button" className="map-reset" aria-label={expanded ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={() => void toggleFullscreen()}>{expanded ? 'Exit full screen' : 'Full screen'}</button>
            </div>
            {data && <div className="map-spot-controls hotspot-picker" ref={hotspotRef}>
              <button type="button" className="hotspot-trigger" aria-expanded={hotspotsOpen} aria-controls="hotspot-panel" onClick={() => { setHotspotsOpen(v=>!v); setHotspotQuery('') }}>
                <span className="hotspot-pin" aria-hidden="true">⌖</span><span><small>EXPLORE CAMPUS</small><strong>{(driving ? destination : focus)?.name ?? 'Choose a destination'}</strong></span><span aria-hidden="true">{hotspotsOpen?'⌃':'⌄'}</span>
              </button>
              {hotspotsOpen && <div id="hotspot-panel" className="hotspot-panel">
                <input autoFocus aria-label="Search campus destinations" placeholder="Search buildings, landmarks…" value={hotspotQuery} onChange={e=>setHotspotQuery(e.target.value)} />
                <div className="hotspot-results">
                  {places.filter(p=>p.name.toLowerCase().includes(hotspotQuery.toLowerCase())).map(place=><button type="button" key={place.id} aria-pressed={(driving?destination?.id:selected)===place.id} onClick={()=>{
                    if(driving) goTo(place); else {setSelected(place.id);setReset(v=>v+1)}
                    setHotspotsOpen(false)
                  }}><span>{place.name}</span><span aria-hidden="true">↗</span></button>)}
                  {!places.some(p=>p.name.toLowerCase().includes(hotspotQuery.toLowerCase())) && <p>No matching destinations.</p>}
                </div>
                <button type="button" className="hotspot-clear" onClick={()=>{if(driving)goTo();else{setSelected(undefined);setReset(v=>v+1)}setHotspotsOpen(false)}}>Reset destination</button>
              </div>}
            </div>}
            {data && driving && (
              <div className="drive-hud" hidden style={{display:"none"}}>
                <div className="drive-speed"><strong data-testid="drive-speed">{drive.speed}</strong><span>km/h · {drive.mode === 'walk' ? 'On foot' : 'Driving'}</span></div>
                
                <span data-testid="drive-distance">{drive.distance.toFixed(1)} m traveled</span>
              </div>
            )}
            {data && driving && (drive.mode!=='walk'||drive.canEnter===true) && <button className="game-vehicle-action" type="button" disabled={drive.doorMoving||drive.canEnter===false} aria-label={drive.mode==='walk'?'Enter car':'Exit car'} onClick={()=>{const input=driveControls.current;input.interact=(input.interact??0)+1}}><span className="game-action-disc"><svg viewBox="0 0 32 32" aria-hidden="true">{drive.mode==='walk'?<><circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" strokeWidth="3"/><path d="M5 13h22M16 16v12M5 13l11 5 11-5" fill="none" stroke="currentColor" strokeWidth="3"/></>:<><path d="M5 4h15v24H5z" fill="none" stroke="currentColor" strokeWidth="2.5"/><path d="M14 16h15m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3"/></>}</svg></span><span>{drive.mode==='walk'?'DRIVE':'GET OFF'}</span></button>}
            {data && driving && <div className="drive-camera" aria-label="Camera zoom"
              data-distance={drive.cameraDistance} data-orbit={drive.cameraOrbit}>
              <button type="button" aria-label="Zoom in" onClick={() => { driveControls.current.zoom -= 0.24 }}>+</button>
              <button type="button" aria-label="Zoom out" onClick={() => { driveControls.current.zoom += 0.24 }}>−</button>
            </div>}
            {data && driving && <div className="drive-touch-controls" aria-label="On-screen movement controls">
              {drive.mode==='walk'?<MovementStick controls={driveControls}/>:<><div className="game-steering">{pedal('Turn left','left',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 7 10 16l12 9M13 7 3 16l10 9"/></svg>)}{pedal('Turn right','right',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m10 7 12 9-12 9M19 7l10 9-10 9"/></svg>)}</div>
              <div className="game-pedals">{pedal('Brake','brake',<svg viewBox="0 0 32 48" aria-hidden="true"><path d="M14 2h5v13h8q3 0 3 4v24q0 3-3 3H5q-3 0-3-3V19q0-4 3-4h9z" fill="currentColor"/><path d="M9 23h14M9 29h14M9 35h14" stroke="#26352f" strokeWidth="2.5"/></svg>)}{pedal('Accelerate','forward',<svg viewBox="0 0 32 48" aria-hidden="true"><path d="M13 2h6v10h5q3 0 3 3v30H5V15q0-3 3-3h5z" fill="currentColor"/><path d="M9 23h14M9 29h14M9 35h14" stroke="#26352f" strokeWidth="2.5"/></svg>)}{pedal('Reverse','reverse',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M8 12h13a7 7 0 0 1 0 14h-6M13 5l-7 7 7 7"/></svg>)}</div></>}
              {drive.mode==='walk'&&<div className="game-walk-actions">{pedal('Jump','brake',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="17" cy="5" r="3" fill="currentColor" stroke="none"/><path d="m16 10-2 10 8 3-3 6M14 20l-7 5-4-3M16 10l-7-5M16 10l8-6"/></svg>)}<button type="button" className="game-pedal" aria-label={sprintEnabled?'Disable sprint':'Enable sprint'} aria-pressed={sprintEnabled} style={sprintEnabled?{background:'#e7b947',color:'#17231d',borderColor:'#ffe6a0',boxShadow:'0 0 0 3px #e7b94755'}:undefined} onClick={()=>{const enabled=!sprintLock.current;sprintLock.current=enabled;driveControls.current.sprint=enabled;setSprintEnabled(enabled)}}><svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="19" cy="5" r="3" fill="currentColor" stroke="none"/><path d="m17 10-6 8 8 4 3 7M11 18l-4 8H2M17 10l6 6 6-2M16 11l-7 1-4 5"/></svg></button></div>}
            </div>}
            {data && driving && <button type="button" className="game-lighting" aria-label="Change time of day" onClick={()=>setLighting(v=>v==='day'?'sunset':v==='sunset'?'night':'day')}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">{lighting==='night'?<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>:<><circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/></>}</svg>{lighting==='day'?'Day':lighting==='sunset'?'Sunset':'Night'}</button>}
            {data && driving && <button className="game-audio" type="button" aria-label={audio.enabled ? "Mute sound" : "Enable sound"} aria-pressed={audio.enabled} onClick={audio.toggle}>{audio.enabled ? "Sound on" : "Sound off"}</button>}
            {data && driving && <button className="game-reset" type="button" aria-label="Reset vehicle" onClick={()=>goTo()}>↻</button>}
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
            <span>{driving ? 'WASD to move · E to enter/exit · Shift to sprint · Drag to orbit' : landscape ? 'Drag to orbit · Right-drag to pan · Scroll or pinch to zoom' : 'Drag to pan · Scroll or pinch to zoom'}</span>
            {data && <a href={data.source.licenseUrl}>{data.source.attribution}</a>}
          </footer>
        </section>
        {data && <details className="campus-details" key={view}>
          <summary>{driving ? 'Drive controls & hotspots' : landscape ? 'Landscape details' : 'Landmarks & map details'}</summary>
          <div className="campus-detail-content">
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
                : destination ? `Last jump · ${destination.name}` : 'E to enter/exit · Shift to sprint · Space to brake · R to reset'}</p>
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
                <div><dt>Planting</dt><dd>{data.landscape.vegetation.length} photo-guided placements and {data.landscape.campusVegetation.length} estimated roadside trees. Tree selection uses the main-road and CSE/IT species counts from the <a href={data.geoEvidence.vegetation.reference}>2023 campus inventory</a>. Individual locations are unverified.</dd></div>
                <div><dt>Vama Sundari Park</dt><dd>{data.landscape.park.vegetation.length} estimated plants, two planted medians on the east walk, and reference-guided west paths.</dd></div>
                <div><dt>Landmarks</dt><dd>Sculta models of the Water Fountain near the CDC and the Clock Tower on the circular plaza. Placement is approximate.</dd></div>
                <div><dt>Terrain</dt><dd>Flat base. The mapped approach has unverified access.</dd></div>
                <div><dt>Buildings</dt><dd>{exteriorCount} supplied exteriors with provisional placement. Other footprints use schematic volumes.</dd></div>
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
              {focus && <a className="place-source" href={focus.reference}>{data.geoEvidence.referencePoints.includes(focus) ? 'Map reference' : 'Institutional reference'}</a>}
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
          </div>
        </details>}
        {data && <footer className="campus-data">
          <div>{driving ? 'Free drive · Buildings and the campus boundary block the car' : landscape
            ? `${data.landscape.routeIds.length} pilot road and path centerlines · ${data.landscape.vegetation.length + data.landscape.campusVegetation.length + data.landscape.park.vegetation.length} estimated plantings`
            : `${footprintCount} mapped buildings · ${exteriorCount} supplied exteriors · ${snapshotDate.format(new Date(data.source.capturedAt))} snapshot`}</div>
          <div><a href={data.source.boundary}>Boundary source</a><a href={datasetUrl} download>Download map data</a></div>
        </footer>}
      </main>
    </div>
  )
}
