import type { ReactNode } from "react"
import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { CampusScene, type CampusData, type MapView, type Place } from './campus-scene'
import { idleDrive, type DriveAction, type DriveControls } from './drive-scene'
import { useCampusAudio } from './campus-audio'
import { MovementStick } from './movement-stick'
import { DriveMap } from './drive-map'

const datasetUrl = `${import.meta.env.BASE_URL}world/phase-1/campus.json`
const driveKeys: Partial<Record<string, DriveAction>> = {
  KeyW: 'forward', KeyS: 'reverse', KeyA: 'left', KeyD: 'right', Space: 'brake',
}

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
  const [settingsOpen,setSettingsOpen]=useState(false)
  const [showMinimap,setShowMinimap]=useState(false)
  const [hotspotQuery,setHotspotQuery]=useState('')
  useEffect(()=>{
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setSettingsOpen(false)}
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[])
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
  const driving = view === 'drive'
  const audio = useCampusAudio(driving, drive, data)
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
      if (settingsOpen || event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLInputElement) return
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
  }, [driving, settingsOpen])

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
    <div style={{position:'fixed',inset:0,background:'#17231d'}}>
      <main style={{width:'100%',height:'100%'}} data-view={view}>
        <section style={{width:'100%',height:'100%',padding:0,border:0,margin:0}} className="campus-map" aria-label="Campus map" ref={mapRef} tabIndex={driving ? -1 : undefined}>
          <div ref={stageRef} className={`map-stage${driving ? " game-stage" : ""}`} style={{position:expanded?'fixed':'relative',inset:0,width:'100%',height:'100dvh',minHeight:0,maxHeight:'none',borderRadius:0,zIndex:expanded?9999:undefined}} data-ready={Boolean(data && (driving ? drive.position : zoom > 0))} data-zoom={zoom}>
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
            <button type="button" aria-label="Settings" aria-expanded={settingsOpen} onClick={()=>{setSettingsOpen(v=>!v);driveControls.current.keys.clear();driveControls.current.touches.clear();driveControls.current.stick=undefined}} style={{position:'absolute',top:12,right:12,zIndex:30,width:46,height:46,borderRadius:14,background:'#17231de8',color:'#fff',border:'1px solid #ffffff40',fontSize:25}}>⚙</button>
            {settingsOpen && <>
              <div onClick={()=>setSettingsOpen(false)} style={{position:'absolute',inset:0,background:'#0005',zIndex:31}}/>
              <aside aria-label="Campus settings" style={{position:'absolute',right:0,top:0,bottom:0,width:'min(340px, 90vw)',zIndex:32,background:'#17231df5',color:'#fff',padding:20,overflowY:'auto',boxSizing:'border-box',display:'flex',flexDirection:'column',gap:14}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><h2 style={{margin:0}}>Settings</h2><button onClick={()=>setSettingsOpen(false)} aria-label="Close settings">✕</button></div>
                <label>View mode</label>
                <div className="map-modes" style={{display:'flex',flexWrap:'wrap',gap:6}}>
                  {(['aerial','plan','landscape','drive'] as const).map(mode=><button key={mode} aria-pressed={view===mode} onClick={()=>{if(mode==='drive'&&!driving)setDrive(idleDrive);setView(mode);setSettingsOpen(false)}}>{mode==='drive'?'Explore':mode[0].toUpperCase()+mode.slice(1)}</button>)}
                </div>
                {driving && <><label>Time of day</label><div className="map-modes">{(['day','sunset','night'] as const).map(time=><button key={time} aria-pressed={lighting===time} onClick={()=>setLighting(time)}>{time}</button>)}</div>
                <button onClick={audio.toggle}>{audio.enabled?'Sound on':'Sound off'}</button>
                <label><input type="checkbox" checked={showMinimap} onChange={e=>setShowMinimap(e.target.checked)}/> Show minimap</label>
                <div style={{display:'flex',gap:8}}><button onClick={()=>{driveControls.current.zoom-=.24}}>Zoom in</button><button onClick={()=>{driveControls.current.zoom+=.24}}>Zoom out</button></div>
                <button onClick={()=>{goTo();setSettingsOpen(false)}}>Reset vehicle</button></>}
                <button onClick={()=>{setView('aerial');setSelected(undefined);setReset(v=>v+1);setSettingsOpen(false)}}>Whole campus</button>
                <button onClick={()=>void toggleFullscreen()}>{expanded?'Exit fullscreen':'Fullscreen'}</button>
                <label htmlFor="campus-destination">Go to destination</label>
                <input id="campus-destination" placeholder="Search campus…" value={hotspotQuery} onChange={e=>setHotspotQuery(e.target.value)}/>
                <div style={{display:'grid',gap:5}}>{places.filter(p=>p.name.toLowerCase().includes(hotspotQuery.toLowerCase())).map(place=><button key={place.id} className="place-button" onClick={()=>{if(driving)goTo(place);else{setSelected(place.id);setReset(v=>v+1)}setSettingsOpen(false)}}>{place.name}</button>)}</div>
                {data && <a style={{color:'#b9d4c1',fontSize:12}} href={data.source.licenseUrl}>{data.source.attribution}</a>}
              </aside>
            </>}
            {data && driving && (
              <div className="drive-hud" hidden style={{display:"none"}}>
                <div className="drive-speed"><strong data-testid="drive-speed">{drive.speed}</strong><span>km/h · {drive.mode === 'walk' ? 'On foot' : 'Driving'}</span></div>
                
                <span data-testid="drive-distance">{drive.distance.toFixed(1)} m traveled</span>
              </div>
            )}
            {data && driving && (drive.mode!=='walk'||drive.canEnter===true) && <button className="game-vehicle-action" type="button" disabled={drive.doorMoving||drive.canEnter===false} aria-label={drive.mode==='walk'?'Enter car':'Exit car'} onClick={()=>{const input=driveControls.current;input.interact=(input.interact??0)+1}}><span className="game-action-disc"><svg viewBox="0 0 32 32" aria-hidden="true">{drive.mode==='walk'?<><circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" strokeWidth="3"/><path d="M5 13h22M16 16v12M5 13l11 5 11-5" fill="none" stroke="currentColor" strokeWidth="3"/></>:<><path d="M5 4h15v24H5z" fill="none" stroke="currentColor" strokeWidth="2.5"/><path d="M14 16h15m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3"/></>}</svg></span><span>{drive.mode==='walk'?'DRIVE':'GET OFF'}</span></button>}
            {data && driving && <div className="drive-touch-controls" aria-label="On-screen movement controls">
              {drive.mode==='walk'?<MovementStick controls={driveControls}/>:<><div className="game-steering">{pedal('Turn left','left',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 7 10 16l12 9M13 7 3 16l10 9"/></svg>)}{pedal('Turn right','right',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m10 7 12 9-12 9M19 7l10 9-10 9"/></svg>)}</div>
              <div className="game-pedals">{pedal('Brake','brake',<svg viewBox="0 0 32 48" aria-hidden="true"><path d="M14 2h5v13h8q3 0 3 4v24q0 3-3 3H5q-3 0-3-3V19q0-4 3-4h9z" fill="currentColor"/><path d="M9 23h14M9 29h14M9 35h14" stroke="#26352f" strokeWidth="2.5"/></svg>)}{pedal('Accelerate','forward',<svg viewBox="0 0 32 48" aria-hidden="true"><path d="M13 2h6v10h5q3 0 3 3v30H5V15q0-3 3-3h5z" fill="currentColor"/><path d="M9 23h14M9 29h14M9 35h14" stroke="#26352f" strokeWidth="2.5"/></svg>)}{pedal('Reverse','reverse',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M8 12h13a7 7 0 0 1 0 14h-6M13 5l-7 7 7 7"/></svg>)}</div></>}
              {drive.mode==='walk'&&<div className="game-walk-actions">{pedal('Jump','brake',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="17" cy="5" r="3" fill="currentColor" stroke="none"/><path d="m16 10-2 10 8 3-3 6M14 20l-7 5-4-3M16 10l-7-5M16 10l8-6"/></svg>)}<button type="button" className="game-pedal" aria-label={sprintEnabled?'Disable sprint':'Enable sprint'} aria-pressed={sprintEnabled} style={sprintEnabled?{background:'#e7b947',color:'#17231d',borderColor:'#ffe6a0',boxShadow:'0 0 0 3px #e7b94755'}:undefined} onClick={()=>{const enabled=!sprintLock.current;sprintLock.current=enabled;driveControls.current.sprint=enabled;setSprintEnabled(enabled)}}><svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="19" cy="5" r="3" fill="currentColor" stroke="none"/><path d="m17 10-6 8 8 4 3 7M11 18l-4 8H2M17 10l6 6 6-2M16 11l-7 1-4 5"/></svg></button></div>}
            </div>}
            {data && driving && showMinimap && !settingsOpen && <div className="drive-map-overlay"><DriveMap {...{ data, drive, places }} /></div>}
          </div>
        </section>
      </main>
    </div>
  )
}
