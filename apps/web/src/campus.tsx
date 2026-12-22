import type { ReactNode } from "react"
import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { CampusScene, type CampusData, type MapView, type Place } from './campus-scene'
import { idleDrive, type DriveAction, type DriveControls } from './drive-scene'
import { useCampusAudio } from './campus-audio'
import { MovementStick } from './movement-stick'
import { DriveMap } from './drive-map'
import { featured, Landing, Pins } from './landing'
import { worldObstacles } from './world/world'
import { MultiplayerManager, type SocialSnapshot } from './multiplayer/network'
import { SocialHud, type SocialPanel } from './multiplayer/social-hud'
import { WardrobeModal } from './multiplayer/wardrobe-modal'
import type { MultiplayerSnapshot } from './multiplayer/types'

type GraphicsTier='low'|'balanced'|'ultra'
/** Pick a sensible first tier from the hardware instead of making strong machines earn it. */
function startingTier():GraphicsTier{
  if(typeof navigator==='undefined')return 'balanced'
  const memory=(navigator as Navigator&{deviceMemory?:number}).deviceMemory??8
  const touch=matchMedia('(pointer: coarse)').matches
  return memory<=3||(navigator.hardwareConcurrency??8)<=(touch?6:2)?'low':'balanced'
}
/** Steps down when frames stay slow. It never steps up mid-visit, which would stall the scene. */
function AutoGraphics({tier,onChange}:{tier:GraphicsTier;onChange:(tier:GraphicsTier)=>void}) {
  const sample=useRef({frames:0,seconds:0,warmup:0,slow:0})
  const setDpr=useThree(state=>state.setDpr)
  useFrame((_,dt)=>{
    const s=sample.current
    if(document.hidden||dt>1){s.frames=0;s.seconds=0;return}
    s.warmup+=dt
    if(s.warmup<4)return
    s.frames++;s.seconds+=dt
    if(s.seconds<2)return
    const fps=s.frames/s.seconds
    s.frames=0;s.seconds=0
    s.slow=fps<32?s.slow+1:0
    if(s.slow===1)setDpr(Math.max(.75,Math.min(1,window.devicePixelRatio*.7)))
    if(s.slow>=3&&tier!=='low'){s.slow=0;s.warmup=0;onChange(tier==='ultra'?'balanced':'low')}
  })
  return null
}

type RenderMetrics={fps:number|null;ms:number|null;calls:number;triangles:number;geometries:number;textures:number;dpr:number}
function PerformanceMonitor({continuous,onReport}:{continuous:boolean;onReport:(metrics:RenderMetrics)=>void}){
  const sample=useRef({frames:0,seconds:0,last:0})
  useFrame(({gl},dt)=>{
    const s=sample.current
    if(document.hidden){s.frames=0;s.seconds=0;return}
    if(dt>0&&dt<1){s.frames++;s.seconds+=dt}
    const now=performance.now()
    if(s.last&&now-s.last<750)return
    const fps=continuous&&s.seconds>=.25?Math.round(s.frames/s.seconds):null
    onReport({fps,ms:fps?Math.round(1000/fps*10)/10:null,calls:gl.info.render.calls,triangles:gl.info.render.triangles,geometries:gl.info.memory.geometries,textures:gl.info.memory.textures,dpr:gl.getPixelRatio()})
    s.last=now;s.frames=0;s.seconds=0
  })
  return null
}

function PhotoCapture({request,onError}:{request:number;onError:(message:string)=>void}){
  const {gl,scene,camera}=useThree()
  const previous=useRef(request)
  useEffect(()=>{
    if(previous.current===request)return
    previous.current=request
    try{
      gl.render(scene,camera)
      gl.domElement.toBlob(blob=>{
        if(!blob){onError('Screenshot could not be created.');return}
        const url=URL.createObjectURL(blob)
        const link=document.createElement('a');link.href=url;link.download='SSN-World-'+Date.now()+'.png';link.click()
        window.setTimeout(()=>URL.revokeObjectURL(url),10000)
      },'image/png')
    }catch{onError('Screenshot capture failed.')}
  },[request,gl,scene,camera,onError])
  return null
}

const datasetUrl = `${import.meta.env.BASE_URL}world/phase-1/campus.json`
const driveKeys: Partial<Record<string, DriveAction>> = {
  KeyW: 'forward', KeyS: 'reverse', KeyA: 'left', KeyD: 'right', Space: 'brake', KeyX: 'handbrake',
}

function CampusArt({kind='campus'}:{kind?:string}) {
 return <svg viewBox="0 0 120 100" aria-hidden="true" style={{width:'100%',height:'100%',display:'block'}}>
 <ellipse cx="60" cy="87" rx="48" ry="8" fill="#302044" opacity=".1"/>
 <path d="M8 65 60 40 112 65 60 91Z" fill="#a8dcb5"/><path d="M8 65v6l52 26v-6Z" fill="#80bd96"/><path d="m60 91 52-26v6L60 97Z" fill="#69a983"/>
 {kind==='drive'?<g><path d="m24 59 13-17 35-3 23 17 4 13-57 13-19-12Z" fill="#ff9b80"/><path d="m39 44 30-2 16 13-33 7Z" fill="#c9e8fa"/><ellipse cx="39" cy="74" rx="8" ry="10" fill="#333344"/><ellipse cx="87" cy="65" rx="7" ry="9" fill="#333344"/></g>:/fountain/i.test(kind)?<g><ellipse cx="60" cy="66" rx="35" ry="16" fill="#fff"/><ellipse cx="60" cy="65" rx="29" ry="12" fill="#83d5f5"/><path d="M60 64Q30 19 42 58M60 64Q90 19 78 58M60 64V25" fill="none" stroke="#e9fbff" strokeWidth="4"/></g>:kind==='landscape'?<g>{[28,60,89].map(x=><g key={x}><rect x={x-3} y="43" width="6" height="29" rx="3" fill="#a77b59"/><circle cx={x} cy="36" r="19" fill="#8bd2a0"/><circle cx={x-5} cy="30" r="9" fill="#b7e7ae"/></g>)}</g>:<g><path d="M25 37 65 17 96 33 56 53Z" fill="#fff7e5"/><path d="M25 37v32l31 16V53Z" fill="#e9bb8d"/><path d="M56 53 96 33v32L56 85Z" fill="#fff0ce"/><path d="m62 56 7-3v13l-7 3Zm12-6 7-3v13l-7 3Zm12-6 7-3v13l-7 3Z" fill="#91badb"/></g>}
 <rect x="15" y="47" width="5" height="22" rx="2" fill="#a77b59"/><circle cx="17" cy="40" r="14" fill="#78c59a"/><circle cx="13" cy="35" r="7" fill="#b7e7ae"/><path d="M99 13v12m-6-6h12" stroke="#fff" strokeWidth="3" strokeLinecap="round"/>
 </svg>
}
function CampusSplash({ready,error}:{ready:boolean;error:boolean}) {
  const [minimum,setMinimum]=useState(false)
  const [leaving,setLeaving]=useState(false)
  const [done,setDone]=useState(false)
  useEffect(()=>{const t=window.setTimeout(()=>setMinimum(true),2000);return()=>window.clearTimeout(t)},[])
  useEffect(()=>{if(!minimum||(!ready&&!error))return;setLeaving(true);const t=window.setTimeout(()=>setDone(true),650);return()=>window.clearTimeout(t)},[minimum,ready,error])
  if(done)return null
  return <div className={'ssn-ink-splash'+(leaving?' ssn-ink-exit':'')} role="status" aria-label="Loading SSN">
    <style>{`
      .ssn-ink-splash{position:fixed;inset:0;z-index:20000;background:#fff;display:grid;place-items:center;overflow:hidden}
      .ssn-ink-splash img{width:min(80vw,400px);height:auto;display:block}
      .ssn-ink-exit{transition:opacity .65s ease;opacity:0;pointer-events:none}
      @media(prefers-reduced-motion:reduce){.ssn-ink-exit{transition:none}}
    `}</style>
    <picture><source media="(prefers-reduced-motion: reduce)" srcSet="/brand/splash-still.webp"/><img src="/brand/splash.webp" alt="" width={400} height={200} fetchPriority="high"/></picture>
  </div>
}

/** Browsers without WebGL 2 get an explanation instead of a blank page. */
class GraphicsBoundary extends Component<{children:ReactNode;onError:()=>void},{failed:boolean}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(){this.props.onError()}
  render(){return this.state.failed?<div className="map-message" role="alert">The campus could not start 3D graphics here. Turn on hardware acceleration in your browser settings, or open this page on another device.</div>:this.props.children}
}

export function CampusApp() {
  const [data, setData] = useState<CampusData>()
  const [error, setError] = useState(false)
  const [view, setView] = useState<MapView>(() => {
    const requested = new URLSearchParams(window.location.search).get('view')
    return requested === 'drive' || requested === 'aerial' || requested === 'plan' ? requested : 'landscape'
  })
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get('place') ?? undefined)
  const [reset, setReset] = useState(0)
  const [zoom, setZoom] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [settingsOpen,setSettingsOpen]=useState(false)
  const [photoMode,setPhotoMode]=useState(false)
  const [photoRequest,setPhotoRequest]=useState(0)
  const [photoError,setPhotoError]=useState('')
  const [settingsTab,setSettingsTab]=useState<'general'|'places'|'about'|'challenges'>('general')
  const [showMinimap,setShowMinimap]=useState(false)
  const [showPerformance,setShowPerformance]=useState(false)
  const [metrics,setMetrics]=useState<RenderMetrics|null>(null)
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
  const [quality,setQuality]=useState<GraphicsTier|'auto'>(()=>{try{const saved=localStorage.getItem('ssn-graphics');return saved==='low'||saved==='ultra'||saved==='auto'||saved==='balanced'?saved:'auto'}catch{return 'auto'}})
  const [autoTier,setAutoTier]=useState<GraphicsTier>(startingTier)
  const [renderEpoch,setRenderEpoch]=useState(0)
  const [worldReady,setWorldReady]=useState(false)
  const onWorldReady=useCallback(()=>setWorldReady(true),[])
  const [unsupported,setUnsupported]=useState(false)
  const pinHost=useRef<HTMLDivElement>(null)
  const [contextLost,setContextLost]=useState(false)
  const activeGraphicsCanvas=useRef<HTMLCanvasElement|null>(null)
  const graphicsLossTimer=useRef<ReturnType<typeof setTimeout>|null>(null)
  useEffect(()=>()=>{activeGraphicsCanvas.current=null;if(graphicsLossTimer.current!==null)clearTimeout(graphicsLossTimer.current)},[])
  const recoverGraphics=()=>{setQuality('low');setAutoTier('low');setContextLost(false);setRenderEpoch(v=>v+1)}
  const effectiveQuality=quality==='auto'?autoTier:quality
  useEffect(()=>{try{localStorage.setItem('ssn-graphics',quality)}catch{}},[quality])
  const [lighting,setLighting]=useState<'day'|'sunset'|'night'>(()=>{const t=new URLSearchParams(window.location.search).get('light');return t==='sunset'||t==='night'?t:'day'})
  const [sprintEnabled, setSprintEnabled] = useState(false)
  const sprintLock = useRef(false)
  const [destination, setDestination] = useState<Place>()
  const [navigationTarget,setNavigationTarget]=useState<Place>()
  const [inspectedBuilding,setInspectedBuilding]=useState<Place>()
  const multiplayer = useMemo(() => new MultiplayerManager(), [])
  const [mpSnapshot, setMpSnapshot] = useState<MultiplayerSnapshot>(() => multiplayer.getSnapshot())
  const [socialSnapshot, setSocialSnapshot] = useState<SocialSnapshot>(() => multiplayer.getSocialSnapshot())
  const [wardrobeOpen, setWardrobeOpen] = useState(false)
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [socialPanel, setSocialPanel] = useState<SocialPanel>(null)
  // The campus is the welcome screen; choosing an avatar waits until someone steps into it.
  const onboarding = socialSnapshot.needsOnboarding && view === 'drive'
  const socialSuspended = settingsOpen || photoMode || wardrobeOpen || onboarding
  const inputBlocked = socialSuspended || socialPanel !== null || selectedPlayerId !== null
  const selectPlayer = useCallback((id: string | null) => {
    if (id) setSocialPanel(null)
    setSelectedPlayerId(id)
  }, [])
  useEffect(() => {
    if (!socialSuspended) return
    setSocialPanel(null)
    setSelectedPlayerId(null)
  }, [socialSuspended])

  useEffect(() => {
    const unsub = multiplayer.subscribe(setMpSnapshot)
    const unsubSocial = multiplayer.subscribeSocial(setSocialSnapshot)
    void multiplayer.connect()
    return () => {
      unsub()
      unsubSocial()
      multiplayer.dispose()
    }
  }, [multiplayer])

  useEffect(() => {
    const abort = new AbortController()
    async function loadMap() {
      try {
        const response = await fetch(datasetUrl, { signal: abort.signal })
        if (!response.ok) throw new Error(`Campus snapshot HTTP ${response.status}`)
        const snapshot: CampusData = await response.json()
        Object.assign(snapshot, await worldObstacles())
        if (abort.signal.aborted) return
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
  const pins = useMemo(() => featured.flatMap(({ id, short }) => { const place = places.find((p) => p.id === id); return place ? [{ ...place, short }] : [] }), [places])
  const driving = view === 'drive'
  const nearbyBuilding=useMemo(()=>{
    if(!driving||drive.mode!=='walk'||!drive.position||!data)return undefined
    const [x,z]=drive.position
    let best:{place:Place;distance:number}|undefined
    for(const place of places){
      const building=data.buildings.find(b=>b.id===place.id)
      if(!building)continue
      const rings=building.model?[building.model.envelope]:building.polygons.map(p=>p[0])
      let distance=Infinity
      for(const ring of rings)for(let i=0;i<ring.length;i++){
        const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1]
        const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)))
        distance=Math.min(distance,Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz))
      }
      if(distance<=8&&(!best||distance<best.distance))best={place,distance}
    }
    return best
  },[driving,drive.mode,drive.position,data,places])
  useEffect(()=>{if(!driving||photoMode||settingsOpen||nearbyBuilding?.place.id!==inspectedBuilding?.id)setInspectedBuilding(undefined)},[driving,photoMode,settingsOpen,nearbyBuilding?.place.id,inspectedBuilding?.id])
  const navigationDistance=drive.position&&navigationTarget?Math.hypot(navigationTarget.position[0]-drive.position[0],navigationTarget.position[1]-drive.position[1]):null
  const navigationAngle=drive.position&&navigationTarget?Math.atan2(navigationTarget.position[0]-drive.position[0],navigationTarget.position[1]-drive.position[1])-drive.yaw:0
  const [discovered,setDiscovered]=useState<string[]>(()=>{try{const v=JSON.parse(localStorage.getItem('ssn-discovered-v1')??'[]');return Array.isArray(v)?v.filter(x=>typeof x==='string'):[]}catch{return []}})
  const [discoveryToast,setDiscoveryToast]=useState<string|null>(null)
  const discoverable=useMemo(()=>places.filter(p=>p.id!==data?.pilot.id),[places,data])
  const discoveryCount=discoverable.filter(p=>discovered.includes(p.id)).length
  const [travelStats,setTravelStats]=useState<{walk:number;drive:number}>(()=>{try{const v=JSON.parse(localStorage.getItem('ssn-travel-v1')??'{}');return {walk:Number.isFinite(v.walk)?Math.max(0,v.walk):0,drive:Number.isFinite(v.drive)?Math.max(0,v.drive):0}}catch{return {walk:0,drive:0}}})
  const previousTravel=useRef<typeof drive|null>(null)
  useEffect(()=>{
    const last=previousTravel.current
    previousTravel.current=driving?drive:null
    if(!driving||!last?.position||!drive.position||last.mode!==drive.mode)return
    const delta=drive.distance-last.distance
    const displacement=Math.hypot(drive.position[0]-last.position[0],drive.position[1]-last.position[1])
    if(delta<=0||delta>5||displacement>5)return
    const mode=drive.mode==='walk'?'walk':'drive'
    setTravelStats(old=>({...old,[mode]:old[mode]+delta}))
  },[driving,drive])
  useEffect(()=>{try{localStorage.setItem('ssn-travel-v1',JSON.stringify(travelStats))}catch{}},[travelStats])
  const challenges=[
    {id:'first',name:'First discovery',description:'Discover your first campus location',value:discoveryCount,target:1},
    {id:'explorer',name:'Campus explorer',description:'Discover five campus locations',value:discoveryCount,target:5},
    {id:'walker',name:'On foot',description:'Walk 500 metres around campus',value:travelStats.walk,target:500},
    {id:'driver',name:'Campus cruiser',description:'Drive one kilometre around campus',value:travelStats.drive,target:1000},
    {id:'fountain',name:'Fountain finder',description:'Discover the water fountain',value:discovered.includes('water-fountain')?1:0,target:1},
    {id:'tower',name:'Clock tower visitor',description:'Discover the clock tower',value:discovered.includes('clock-tower')?1:0,target:1},
  ]
  const completedChallenges=challenges.filter(c=>c.value>=c.target).length
  useEffect(()=>{try{localStorage.setItem('ssn-discovered-v1',JSON.stringify(discovered))}catch{}},[discovered])
  useEffect(()=>{
    if(!driving||!drive.position)return
    const [x,z]=drive.position
    const nearby=discoverable.filter(p=>!discovered.includes(p.id)).map(p=>({p,d:Math.hypot(p.position[0]-x,p.position[1]-z)})).filter(v=>v.d<=22).sort((a,b)=>a.d-b.d)[0]
    if(!nearby)return
    setDiscovered(old=>old.includes(nearby.p.id)?old:[...old,nearby.p.id]);setDiscoveryToast(nearby.p.name)
  },[driving,drive.position,discoverable,discovered])
  useEffect(()=>{if(!discoveryToast)return;const timer=window.setTimeout(()=>setDiscoveryToast(null),3500);return()=>window.clearTimeout(timer)},[discoveryToast])
  const audio = useCampusAudio(driving, drive, data)
  const [haptics,setHaptics]=useState(() => {
    try { return localStorage.getItem('ssn-vibration') !== 'off' } catch { return true }
  })
  useEffect(() => {
    try { localStorage.setItem('ssn-vibration', haptics ? 'on' : 'off') } catch { /* Storage is optional. */ }
  }, [haptics])
  useEffect(()=>{
    let context:AudioContext|undefined
    const feedback=(event:PointerEvent)=>{
      const target=event.target
      if(!(target instanceof Element)||event.button!==0)return
      const button=target.closest('button')
      if(!button||button.disabled||button.getAttribute('aria-disabled')==='true')return
      if(haptics&&event.pointerType==='touch'&&typeof navigator.vibrate==='function')navigator.vibrate(12)
      if(!audio.enabled||typeof AudioContext==='undefined')return
      try{
        context??=new AudioContext()
        const ctx=context
        if(ctx.state==='suspended')void ctx.resume().catch(()=>{})
        const t=ctx.currentTime,osc=ctx.createOscillator(),gain=ctx.createGain()
        osc.type='sine'
        osc.frequency.setValueAtTime(1150,t)
        osc.frequency.exponentialRampToValueAtTime(650,t+.065)
        gain.gain.setValueAtTime(.001,t)
        gain.gain.exponentialRampToValueAtTime(.055,t+.008)
        gain.gain.exponentialRampToValueAtTime(.001,t+.075)
        osc.connect(gain);gain.connect(ctx.destination)
        osc.start(t);osc.stop(t+.08)
        osc.onended=()=>{osc.disconnect();gain.disconnect()}
      }catch{/* Audio feedback is optional on unsupported devices. */}
    }
    const gameplay=(event:Event)=>{
      const kind=(event as CustomEvent<string>).detail
      const profiles:Record<string,[number,number,number,number,number]>={jump:[280,680,.12,.05,10],land:[110,45,.15,.11,25],punch:[550,150,.11,.06,12],hit:[150,48,.16,.13,35],door:[420,95,.13,.07,16],mount:[360,510,.11,.045,12],dismount:[320,180,.11,.045,14],collision:[95,32,.22,.16,55]}
      const p=profiles[kind]
      if(!p)return
      if(haptics&&typeof navigator.vibrate==='function')navigator.vibrate(p[4])
      if(!audio.enabled||!context||context.state!=='running')return
      const ctx=context,t=ctx.currentTime,osc=ctx.createOscillator(),gain=ctx.createGain()
      osc.type=kind==='hit'||kind==='collision'?'triangle':'sine'
      osc.frequency.setValueAtTime(p[0],t);osc.frequency.exponentialRampToValueAtTime(p[1],t+p[2])
      gain.gain.setValueAtTime(.001,t);gain.gain.exponentialRampToValueAtTime(p[3],t+.008);gain.gain.exponentialRampToValueAtTime(.001,t+p[2])
      osc.connect(gain);gain.connect(ctx.destination);osc.start(t);osc.stop(t+p[2]+.01)
      osc.onended=()=>{osc.disconnect();gain.disconnect()}
    }
    document.addEventListener('pointerdown',feedback,true)
    window.addEventListener('ssn-game-feedback',gameplay)
    return ()=>{document.removeEventListener('pointerdown',feedback,true);window.removeEventListener('ssn-game-feedback',gameplay);if(context)void context.close().catch(()=>{})}
  },[audio.enabled,haptics])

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
    if (driving) mapRef.current?.focus({ preventScroll: true })
  }, [driving])

  useEffect(() => {
    if (!driving) return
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
      if (inputBlocked || event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return
      if (event.code === 'KeyF' && !event.repeat) { event.preventDefault(); input.punch = (input.punch ?? 0) + 1; return }
      if (event.code === 'KeyE' && !event.repeat) { event.preventDefault(); input.interact = (input.interact ?? 0) + 1; return }
      if (event.code === 'KeyI' && !event.repeat) { event.preventDefault(); input.ignition = (input.ignition ?? 0) + 1; return }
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
      if ((inputBlocked && !photoMode) || event.ctrlKey || event.metaKey || !isDriveCanvas(event.target)) return
      event.preventDefault()
      input.zoom += Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY) * 0.0015, 0.28)
    }
    const startDrag = (event: PointerEvent) => {
      if ((inputBlocked && !photoMode) || event.button !== 0 || !isDriveCanvas(event.target)) return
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
  }, [driving, inputBlocked, photoMode])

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
    <div className="ssn-pastel-world" style={{position:'fixed',inset:0,background:'#ffffff'}}>
      <style>{`
        .ssn-pastel-world .game-pedal,.ssn-pastel-world .game-action-disc{background:rgba(255,255,255,.88);color:#35264e;border:1px solid #fff;box-shadow:0 4px 16px #30204426;backdrop-filter:blur(8px);transition:transform .15s,background .15s}
        .ssn-pastel-world .game-pedal:active{transform:scale(.91);background:#d9cdf9}
        .ssn-pastel-world .game-pedal[aria-label="Accelerate"]{background:#c8edcf}
        .ssn-pastel-world .game-pedal[aria-label="Brake"]{background:#ffd4d8}
        .ssn-pastel-world .game-pedal[aria-label="Jump"]{background:#d9cdf9}
        .ssn-pastel-world .game-vehicle-action{color:#29233a;text-shadow:none}
        .ssn-pastel-world .game-vehicle-action>span:last-child{background:#fff9;border-radius:10px;padding:3px 8px}
        .ssn-pastel-world .ssn-settings{animation:ssn-panel-in .32s cubic-bezier(.2,.8,.2,1) both}
        .ssn-pastel-world .ssn-settings button{transition:background .18s,transform .18s}
        .ssn-pastel-world .ssn-settings button:active{transform:scale(.97)}
        .ssn-pastel-world .ssn-settings .ssn-mode[aria-pressed=true]{background:#d9cdf9;border-color:#b9a5ef}
        .ssn-pastel-world .ssn-settings .ssn-mode:nth-child(2):not([aria-pressed=true]){background:#e4f3ff}
        .ssn-pastel-world .ssn-settings .ssn-mode:nth-child(3):not([aria-pressed=true]){background:#e0f3e5}
        .ssn-pastel-world .ssn-settings .ssn-mode:nth-child(4):not([aria-pressed=true]){background:#fff0ce}
        .ssn-pastel-world .ssn-settings .ssn-mode:nth-child(1):not([aria-pressed=true]){background:#f0e9ff}
        @keyframes ssn-panel-in{from{opacity:0;transform:translateX(35px) scale(.98)}to{opacity:1;transform:none}}
        @media(prefers-reduced-motion:reduce){.ssn-pastel-world .ssn-settings{animation:none}}
      `}</style>
      <CampusSplash ready={Boolean(data && worldReady && (driving ? drive.position : zoom > 0))} error={error||unsupported}/>
      <main style={{width:'100%',height:'100%'}} data-view={view}>
        <section style={{width:'100%',height:'100%',padding:0,border:0,margin:0}} className="campus-map" aria-label="Campus map" ref={mapRef} tabIndex={driving ? -1 : undefined}>
          <div ref={stageRef} className={`map-stage${driving ? " game-stage" : ""}`} style={{position:expanded?'fixed':'relative',inset:0,width:'100%',height:'100dvh',minHeight:0,maxHeight:'none',borderRadius:0,zIndex:expanded?9999:undefined}} data-ready={Boolean(data && (driving ? drive.position : zoom > 0))} data-zoom={zoom} data-mode={driving ? drive.mode : undefined} data-vehicle={driving ? drive.vehicle : undefined} data-player-position={driving ? drive.position?.join(",") : undefined} data-player-yaw={driving ? drive.yaw : undefined} data-walk-heading={driving ? drive.walkHeading : undefined} data-rideables={driving && drive.rideables ? JSON.stringify(drive.rideables) : undefined}>
            {data ? (
              <GraphicsBoundary key={'boundary-'+renderEpoch} onError={()=>setUnsupported(true)}><Canvas key={'world-'+renderEpoch} style={{position:'absolute',inset:0,width:'100%',height:'100%'}} onCreated={({gl,invalidate})=>{
                  const canvas=gl.domElement
                  activeGraphicsCanvas.current=canvas
                  if(graphicsLossTimer.current!==null)clearTimeout(graphicsLossTimer.current)
                  setContextLost(false)
                  canvas.addEventListener('webglcontextlost',event=>{
                    if(activeGraphicsCanvas.current!==canvas||!canvas.isConnected)return
                    event.preventDefault()
                    if(graphicsLossTimer.current!==null)clearTimeout(graphicsLossTimer.current)
                    graphicsLossTimer.current=setTimeout(()=>{
                      if(activeGraphicsCanvas.current===canvas&&canvas.isConnected&&gl.getContext().isContextLost())setContextLost(true)
                    },1200)
                  })
                  canvas.addEventListener('webglcontextrestored',()=>{
                    if(activeGraphicsCanvas.current!==canvas||!canvas.isConnected)return
                    if(graphicsLossTimer.current!==null)clearTimeout(graphicsLossTimer.current)
                    setContextLost(false)
                    invalidate()
                  })
                }} shadows={effectiveQuality==='low'?false:'percentage'} gl={{ antialias:true, powerPreference:'high-performance' }}
                frameloop="always" dpr={effectiveQuality==='low'?[0.7,1]:effectiveQuality==='ultra'?[1,2]:[1,1.5]}
                camera={{ near: 1, far: 7000, fov: 42, position: [760, 330, 120] }}
                fallback={<p className="map-message" role="alert">WebGL is unavailable in this browser.</p>}>
                <CampusScene {...{ data, view, focus, reset, driveControls }} lighting={lighting} quality={effectiveQuality} driveDestination={destination?.walkEntry ? undefined : destination?.position} walkEntry={destination?.walkEntry}
                  multiplayer={multiplayer} remotePlayers={mpSnapshot.players} onSelectPlayer={selectPlayer}
                  onZoom={setZoom} onDriveReport={setDrive} onReady={onWorldReady} />
                {quality==='auto' && worldReady && <AutoGraphics tier={autoTier} onChange={setAutoTier}/>}
                {!driving && worldReady && !photoMode && <Pins places={pins} host={pinHost} onSelect={(place)=>{setSelected(place.id);setView('landscape')}}/>}
                <PhotoCapture request={photoRequest} onError={setPhotoError}/>
                {showPerformance && <PerformanceMonitor continuous={driving} onReport={setMetrics}/>}
              </Canvas></GraphicsBoundary>
            ) : <div className="map-message" role={error ? 'alert' : 'status'}>
              {error ? 'The campus snapshot could not be loaded.' : 'Loading campus map…'}
            </div>}
            {contextLost && <div role="alert" style={{position:'absolute',top:'35%',left:'50%',transform:'translateX(-50%)',zIndex:80,background:'#fff',color:'#252333',padding:18,borderRadius:16,width:'min(300px,80%)',boxShadow:'0 8px 30px #0003'}}><strong>Graphics interrupted</strong><p>Restart the 3D renderer in Low graphics mode.</p><button onClick={recoverGraphics}>Restart graphics</button></div>}
            {photoMode && <div style={{position:'absolute',bottom:'max(20px, env(safe-area-inset-bottom))',left:'50%',transform:'translateX(-50%)',zIndex:60,display:'flex',gap:8,alignItems:'center',background:'#fff',borderRadius:20,padding:10,boxShadow:'0 8px 30px #30204430'}}><button onClick={()=>setPhotoMode(false)} style={{padding:10,border:0,background:'#eee9f7',borderRadius:12}}>Exit</button><button onClick={()=>{setPhotoError('');setPhotoRequest(v=>v+1)}} style={{padding:'10px 16px',border:0,background:'#7661a4',color:'#fff',borderRadius:12,whiteSpace:'nowrap'}}>Capture PNG</button>{photoError&&<span role="alert">{photoError}</span>}</div>}
            {driving && !photoMode && !settingsOpen && nearbyBuilding && <div style={{position:'absolute',left:'50%',bottom:'max(112px, calc(env(safe-area-inset-bottom) + 100px))',transform:'translateX(-50%)',zIndex:36,maxWidth:'65%',width:280,background:'#fff',color:'#252333',borderRadius:18,padding:12,boxShadow:'0 8px 30px #30204430'}}>
              {inspectedBuilding?<><div style={{display:'flex',justifyContent:'space-between',gap:8}}><strong>{inspectedBuilding.name}</strong><button aria-label="Close building information" onClick={()=>setInspectedBuilding(undefined)} style={{border:0,background:'transparent',fontSize:20}}>×</button></div><p style={{fontSize:12,color:'#726b83',margin:'8px 0'}}>Campus building · Exterior exploration</p><p style={{fontSize:12,margin:'8px 0'}}>Interior access is not available yet. Entrance locations and interiors require reference-based modelling.</p><button onClick={()=>{setNavigationTarget(inspectedBuilding);setInspectedBuilding(undefined)}} style={{border:0,borderRadius:10,padding:8,background:'#eee9f7',color:'#35264e'}}>Track location</button></>:<button onClick={()=>{const input=driveControls.current;input.keys.clear();input.touches.clear();input.stick=undefined;input.sprint=false;setInspectedBuilding(nearbyBuilding.place)}} style={{width:'100%',border:0,background:'transparent',textAlign:'left',color:'#252333'}}><span style={{display:'block',fontSize:10,color:'#7661a4',letterSpacing:1}}>NEARBY BUILDING · {Math.round(nearbyBuilding.distance)} m</span><strong>{nearbyBuilding.place.name}</strong><span style={{display:'block',fontSize:12,color:'#726b83'}}>Tap to inspect</span></button>}
            </div>}
            <div style={{display:photoMode?'none':'contents'}} className="ssn-photo-ui">
            {driving && !settingsOpen && navigationTarget && navigationDistance!==null && <div style={{position:'absolute',top:discoveryToast?156:16,left:'50%',transform:'translateX(-50%)',zIndex:32,display:'flex',alignItems:'center',gap:10,background:'#fff',color:'#252333',padding:'8px 10px',borderRadius:18,boxShadow:'0 5px 20px #30204430',maxWidth:'55%',font:'600 12px system-ui'}}><svg viewBox="0 0 32 32" width="34" height="34" style={{flexShrink:0,background:'#e4dcf8',borderRadius:12,transform:'rotate('+navigationAngle+'rad)'}}><path d="M16 5 25 25 16 20 7 25Z" fill="#7661a4"/></svg><div style={{minWidth:0}}><div style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{navigationTarget.name}</div><span style={{color:'#726b83',fontSize:11}}>{navigationDistance<=22?'Destination nearby':Math.round(navigationDistance)+' m · direct distance'}</span></div><button aria-label="Stop navigation" onClick={()=>setNavigationTarget(undefined)} style={{border:0,background:'transparent',color:'#726b83',fontSize:20,padding:4}}>×</button></div>}
            {driving && !settingsOpen && discoveryToast && <div role="status" style={{position:'absolute',top:74,left:'50%',transform:'translateX(-50%)',zIndex:35,background:'#fff',color:'#252333',borderRadius:18,padding:'12px 18px',boxShadow:'0 8px 30px #30204430',textAlign:'center',pointerEvents:'none',maxWidth:'75%',font:'600 14px system-ui'}}><span style={{display:'block',fontSize:11,color:'#7661a4',letterSpacing:1}}>LOCATION DISCOVERED</span>{discoveryToast}<span style={{display:'block',fontSize:11,color:'#726b83',marginTop:4}}>{discoveryCount} / {discoverable.length} locations</span></div>}
            {showPerformance && !settingsOpen && <aside aria-label="Rendering performance" style={{position:'absolute',top:driving?16:86,left:16,zIndex:31,pointerEvents:'none',background:'#182022e8',color:'#e6f2e9',padding:'10px 12px',borderRadius:12,font:'11px/1.55 ui-monospace,monospace',minWidth:142,boxShadow:'0 4px 18px #0002'}}><strong style={{color:'#b4edb9',fontSize:12}}>PERFORMANCE · {effectiveQuality.toUpperCase()}</strong>{metrics?<><div style={{fontSize:20,fontWeight:700,color:!driving||metrics.fps===null?'#e6f2e9':metrics.fps>=50?'#b4edb9':metrics.fps>=28?'#f6d68a':'#ffa5a5'}}>{driving?(metrics.fps===null?'—':metrics.fps+' FPS'):'On demand'}</div><div>Frame: {driving&&metrics.ms!==null?metrics.ms+' ms':'—'}</div><div>Draw calls: {metrics.calls.toLocaleString()}</div><div>Triangles: {metrics.triangles.toLocaleString()}</div><div>Geometries: {metrics.geometries.toLocaleString()}</div><div>Textures: {metrics.textures.toLocaleString()}</div><div>Pixel ratio: {metrics.dpr.toFixed(2)}×</div></>:<div>Sampling…</div>}</aside>}
            {!driving && <div ref={pinHost} className="campus-pins" hidden={settingsOpen}/>}
            {!driving && !settingsOpen && data && !unsupported && <Landing places={pins} focus={focus} lighting={lighting} onLighting={setLighting} overview={view!=='landscape'}
              onSelect={(place)=>{setSelected(place?.id);setView('landscape');setReset(v=>v+1)}}
              onOverview={()=>{setSelected(undefined);setView(view==='aerial'?'landscape':'aerial')}}
              onAbout={()=>{setSettingsTab('about');setSettingsOpen(true)}}
              onExplore={(onFoot)=>{driveControls.current.startOnFoot=onFoot;setDestination(onFoot&&focus?.walkEntry?focus:focus?.id==='main-entrance'||!focus?undefined:focus);setDrive(idleDrive);setView('drive');setSettingsOpen(false)}}/>}
              <SocialHud
                manager={multiplayer}
                mpSnapshot={mpSnapshot}
                social={socialSnapshot}
                selectedPlayerId={selectedPlayerId}
                onSelectPlayer={selectPlayer}
                onOpenWardrobe={() => setWardrobeOpen(true)}
                panel={socialPanel}
                onPanelChange={setSocialPanel}
                suspended={socialSuspended}
                driving={driving}
              />
            {(wardrobeOpen || onboarding) && (
              <WardrobeModal
                initial={multiplayer.getAppearance()}
                onboarding={onboarding && !wardrobeOpen}
                onSave={(next) => {
                  void multiplayer.updateProfile(next)
                  setWardrobeOpen(false)
                }}
                onClose={() => {
                  if (onboarding && !wardrobeOpen) multiplayer.skipOnboarding()
                  setWardrobeOpen(false)
                }}
              />
            )}
            <button type="button" aria-label="Settings" aria-expanded={settingsOpen} onClick={()=>{setSettingsOpen(v=>!v);driveControls.current.keys.clear();driveControls.current.touches.clear();driveControls.current.stick=undefined}} style={{position:'absolute',top:12,right:12,zIndex:30,width:46,height:46,borderRadius:14,background:'#ffffffed',color:'#35264e',border:'1px solid #fff',boxShadow:'0 4px 18px #30204426',fontSize:25}}><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="#d9cdf9"/><circle cx="15" cy="17" r="3" fill="#c8edcf"/></svg></button>
            {settingsOpen && <>
              <div onClick={()=>setSettingsOpen(false)} style={{position:'absolute',inset:0,background:'#0005',zIndex:31}}/>
              <aside className="ssn-settings" aria-label="Campus settings">
                <style>{`
                  .ssn-settings{position:absolute;right:12px;top:12px;bottom:12px;width:min(350px,calc(100% - 24px));z-index:32;background:rgba(255,255,255,.98);backdrop-filter:blur(18px);color:#252333;padding:20px;overflow:auto;box-sizing:border-box;border:1px solid #ffffff20;border-radius:22px;box-shadow:0 20px 70px #0006;font:500 14px/1.4 system-ui,sans-serif;overscroll-behavior:contain}
                  .ssn-settings *{box-sizing:border-box}
                  .ssn-hero{display:flex;align-items:center;background:#e1d6fa;border-radius:20px;padding:14px;margin-bottom:14px;overflow:hidden}
                  .ssn-hero strong{font-size:20px;line-height:1.12;letter-spacing:-.8px;display:block}
                  .ssn-hero small{display:block;font-size:11px;color:#645779;margin-top:8px}
                  .ssn-hero-art{width:110px;flex-shrink:0;animation:ssn-float 3s ease-in-out infinite}
                  @keyframes ssn-float{50%{transform:translateY(-5px)}}
                  .ssn-settings .ssn-mode{display:grid;justify-items:center;gap:3px;padding:8px;background:#fff;border-radius:16px}
                  .ssn-mode-art{width:76px;height:62px}
                  .ssn-place-art{width:48px;height:40px;flex-shrink:0}
                  .ssn-settings .ssn-place{gap:10px;justify-content:flex-start}
                  .ssn-settings .ssn-place span:last-child{margin-left:auto}
                  @media(prefers-reduced-motion:reduce){.ssn-hero-art{animation:none}}

                  .ssn-settings button,.ssn-settings input{font:inherit;color:#252333;border:1px solid #e7e4ef;background:#ffffff;border-radius:10px;min-height:42px;padding:10px 12px;cursor:pointer;box-shadow:none;text-align:left}
                  .ssn-settings button:hover{background:#eee9fa}
                  .ssn-settings button[aria-pressed=true]{background:#d9cdf9;color:#35264e;border-color:#d9cdf9;font-weight:700}
                  .ssn-settings button:focus-visible,.ssn-settings input:focus-visible{outline:2px solid #d9cdf9;outline-offset:2px}
                  .ssn-settings h2{font-size:23px;letter-spacing:-.8px;margin:0;color:#252333}
                  .ssn-settings .ssn-kicker{font-size:10px;letter-spacing:2px;color:#726b83;text-transform:uppercase;margin:0 0 4px}
                  .ssn-settings .ssn-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px}
                  .ssn-settings .ssn-close{width:40px;min-height:40px;padding:0;text-align:center;font-size:22px}
                  .ssn-settings .ssn-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
                  .ssn-settings .ssn-view-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
                  .ssn-settings .ssn-grid button{text-align:center}
                  .ssn-settings .ssn-section{margin-top:20px}
                  .ssn-settings .ssn-label{display:block;color:#726b83;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;margin-bottom:9px}
                  .ssn-settings .ssn-row{display:flex;justify-content:space-between;align-items:center;width:100%;margin-top:7px}
                  .ssn-settings .ssn-value{color:#b9d7bf;font-size:12px}
                  .ssn-settings .ssn-search{width:100%;cursor:text;margin:12px 0}
                  .ssn-settings .ssn-search::placeholder{color:#81798e}
                  .ssn-settings .ssn-place{display:flex;justify-content:space-between;align-items:center;width:100%;background:transparent;border:0;border-bottom:1px solid #e9e5f0;border-radius:0;padding:12px 4px}
                  .ssn-settings .ssn-place span:last-child{color:#8d78b4}
                  .ssn-contribute-link{display:flex;justify-content:space-between;gap:8px;padding:12px;margin:8px 0;border:1px solid #e7e4ef;border-radius:12px;background:#f8f7fc;color:#35264e;text-decoration:none;font-weight:650}.ssn-contribute-link:hover{background:#eee9fa}
                  .ssn-settings .ssn-credit{display:block;color:#726b83;font-size:11px;margin-top:24px}
                  @media(max-width:480px){.ssn-settings{padding:16px;top:8px;right:8px;bottom:8px;width:min(330px,calc(100% - 16px))}}
                `}</style>
                <div className="ssn-head"><div><p className="ssn-kicker">SSN World</p><h2>Settings</h2></div><button className="ssn-close" onClick={()=>setSettingsOpen(false)} aria-label="Close settings">×</button></div>
                <div className="ssn-hero"><div><strong>Your campus.<br/>Your adventure.</strong><small>Explore beyond the classroom.</small></div><div className="ssn-hero-art"><CampusArt/></div></div>
                <div className="ssn-grid"><button aria-pressed={settingsTab==='general'} onClick={()=>setSettingsTab('general')}>General</button><button aria-pressed={settingsTab==='places'} onClick={()=>setSettingsTab('places')}>Destinations</button><button aria-pressed={settingsTab==='challenges'} onClick={()=>setSettingsTab('challenges')} style={{gridColumn:'1 / -1'}}>Challenges · {completedChallenges}/{challenges.length}</button><button aria-pressed={settingsTab==='about'} onClick={()=>setSettingsTab('about')} style={{gridColumn:'1 / -1'}}>About &amp; Contribute</button></div>
                {settingsTab==='general'?<>
                  <div className="ssn-section"><span className="ssn-label">View mode</span><div className="ssn-grid ssn-view-grid">
                  {(['aerial','plan','landscape'] as const).map(mode=><button className="ssn-mode" key={mode} aria-pressed={view===mode} onClick={()=>{setView(mode);setSettingsOpen(false)}}><div className="ssn-mode-art"><CampusArt kind={mode}/></div>{mode[0].toUpperCase()+mode.slice(1)}</button>)}
                  </div></div>
                  <div className="ssn-section"><span className="ssn-label">Graphics quality</span><div className="ssn-grid" style={{gridTemplateColumns:'repeat(2,minmax(0,1fr))'}}>{(['auto','low','balanced','ultra'] as const).map(level=><button key={level} aria-pressed={quality===level} onClick={()=>{setAutoTier(startingTier());setQuality(level)}}>{level[0].toUpperCase()+level.slice(1)}</button>)}</div><p style={{fontSize:12,color:'#726b83',margin:'8px 0 0'}}>{quality==='auto'?('Automatically adjusts during Explore. Current: '+effectiveQuality):quality==='low'?'Reduced resolution and no dynamic shadows.':quality==='ultra'?'Sharper rendering and high-resolution shadows.':'Balanced resolution and shadows for everyday devices.'}</p></div>
                  <div className="ssn-section"><span className="ssn-label">Environment</span><div className="ssn-grid" style={{gridTemplateColumns:'repeat(3,minmax(0,1fr))'}}>{(['day','sunset','night'] as const).map(time=><button key={time} aria-pressed={lighting===time} onClick={()=>setLighting(time)}>{time==='day'?'Morning':time[0].toUpperCase()+time.slice(1)}</button>)}</div></div>
                  {driving && <><div className="ssn-section">
                  <button className="ssn-row" onClick={audio.toggle} aria-pressed={audio.enabled}>Sound <span>{audio.enabled?'On':'Off'}</span></button><button className="ssn-row" onClick={()=>setHaptics(v=>!v)} aria-pressed={haptics}>Vibration <span>{haptics?'On':'Off'}</span></button>
                  <button className="ssn-row" onClick={()=>setShowMinimap(v=>!v)} aria-pressed={showMinimap}>Minimap <span>{showMinimap?'On':'Off'}</span></button><button className="ssn-row" onClick={()=>{setMetrics(null);setShowPerformance(v=>!v)}} aria-pressed={showPerformance}>Performance overlay <span>{showPerformance?'On':'Off'}</span></button><button className="ssn-row" onClick={()=>{const input=driveControls.current;input.keys.clear();input.touches.clear();input.stick=undefined;input.sprint=false;setSettingsOpen(false);setPhotoMode(true)}}>Photography mode <span>↗</span></button><button className="ssn-row" onClick={()=>{recoverGraphics();setSettingsOpen(false)}}>Restart in Low mode</button></div>
                  <div className="ssn-section"><span className="ssn-label">Camera & vehicle</span><div className="ssn-grid"><button onClick={()=>{driveControls.current.zoom-=.24}}>Zoom +</button><button onClick={()=>{driveControls.current.zoom+=.24}}>Zoom −</button></div><button className="ssn-row" onClick={()=>{goTo();setSettingsOpen(false)}}>Reset vehicle <span>↻</span></button></div></>}
                  <div className="ssn-section"><span className="ssn-label">Display</span><button className="ssn-row" onClick={()=>{setView('aerial');setSelected(undefined);setReset(v=>v+1);setSettingsOpen(false)}}>Whole campus <span>↗</span></button><button className="ssn-row" onClick={()=>void toggleFullscreen()}>{expanded?'Exit fullscreen':'Fullscreen'} <span>⛶</span></button></div>
                </>:settingsTab==='challenges'?<div className="ssn-section"><span className="ssn-label">Campus challenges</span><h2>{completedChallenges} / {challenges.length} completed</h2><p>Explore at your own pace. Your progress is saved on this device.</p>{challenges.map(c=><div key={c.id} style={{border:'1px solid #e8e5ee',borderRadius:16,padding:12,marginBottom:8,background:c.value>=c.target?'#edf4e8':'#fff'}}><strong>{c.name}</strong><p style={{fontSize:12,margin:'5px 0',color:'#726b83'}}>{c.description}</p><progress aria-label={c.name} value={Math.min(c.value,c.target)} max={c.target} style={{width:'100%',accentColor:c.value>=c.target?'#64883e':'#9683d4'}}/><span style={{fontSize:12,color:'#527b35'}}>{c.value>=c.target?'Completed':Math.floor(c.value)+' / '+c.target}</span></div>)}</div>:settingsTab==='about'?<div className="ssn-section">
                  <span className="ssn-label">Open source · Work in progress</span>
                  <h2>Build SSN World with us.</h2>
                  <p>A student-led open-source project to recreate the SSN campus as an interactive 3D world. This is an independent project, not an official college service.</p>
                  <p>The campus is still under active development. Buildings, paths, vegetation and gameplay may be incomplete or inaccurate.</p>
                  <a className="ssn-contribute-link" href="https://github.com/Itz-mehanth/SSN_3D" target="_blank" rel="noopener noreferrer">View source on GitHub <span>↗</span></a>
                  <h3>How to contribute</h3>
                  <p><strong>Know the campus?</strong> Share reference photos, location corrections and missing details through GitHub Issues. Avoid uploading private or identifiable information.</p>
                  <a className="ssn-contribute-link" href="https://github.com/Itz-mehanth/SSN_3D/issues/new" target="_blank" rel="noopener noreferrer">Report an issue or suggest an idea <span>↗</span></a>
                  <p><strong>Designers &amp; 3D artists:</strong> Help create accurate, optimized building models, vegetation and campus assets. Include source and licensing information.</p>
                  <p><strong>Developers:</strong> Fork the repository, follow the README setup instructions, create a branch and submit a pull request describing your changes.</p>
                  <a className="ssn-contribute-link" href="https://github.com/Itz-mehanth/SSN_3D#readme" target="_blank" rel="noopener noreferrer">Read the project documentation <span>↗</span></a>
                  <a className="ssn-contribute-link" href="https://github.com/Itz-mehanth/SSN_3D/pulls" target="_blank" rel="noopener noreferrer">View pull requests <span>↗</span></a>
                  <p style={{color:'#726b83',fontSize:12}}>Built by students, for students. Every contribution helps make the campus more accurate and enjoyable.</p>
                </div>:<div className="ssn-section"><span className="ssn-label">Campus discovery · {discoveryCount}/{discoverable.length}</span><progress aria-label="Campus discovery progress" value={discoveryCount} max={Math.max(1,discoverable.length)} style={{width:"100%",accentColor:"#9683d4"}}/><p style={{fontSize:12,color:"#726b83"}}>Explore within 22 m of a location to discover it. Progress is saved on this device.</p><span className="ssn-label">Find a location</span>{driving&&<p style={{fontSize:12,color:"#726b83"}}>Select a destination to follow its direction, or use Fast travel to jump there.</p>}<input className="ssn-search" aria-label="Search campus destinations" placeholder="Search campus…" value={hotspotQuery} onChange={e=>setHotspotQuery(e.target.value)}/>{places.filter(p=>p.name.toLowerCase().includes(hotspotQuery.toLowerCase())).map(place=><div key={place.id} style={{display:"flex",alignItems:"center",gap:6}}><button style={{flex:1,minWidth:0}} className="ssn-place" onClick={()=>{if(driving)setNavigationTarget(place);else{setSelected(place.id);setReset(v=>v+1)}setSettingsOpen(false)}}><div className="ssn-place-art"><CampusArt kind={place.name}/></div><span>{place.name}{discovered.includes(place.id)&&<small style={{display:'block',color:'#527b35'}}>Discovered</small>}</span><span>↗</span></button>{driving&&<button type="button" aria-label={"Fast travel to "+place.name} onClick={()=>{setNavigationTarget(undefined);goTo(place);setSettingsOpen(false)}} style={{border:"1px solid #e8e5ee",background:"#fff",color:"#7661a4",borderRadius:12,padding:"8px",fontSize:11}}>Fast travel</button>}</div>)}{!places.some(p=>p.name.toLowerCase().includes(hotspotQuery.toLowerCase()))&&<p>No matching destinations.</p>}</div>}
                {data && <a className="ssn-credit" href={data.source.licenseUrl}>{data.source.attribution}</a>}
              </aside>
            </>}
            {data && driving && (
              <div className={`drive-hud${drive.rpm === undefined ? ' drive-hud-telemetry-only' : ''}`} hidden={drive.mode === "walk"} inert={inputBlocked}>
                <div className="drive-telemetry">
                  <div><strong data-testid="drive-speed">{drive.speed}</strong><span> km/h · {drive.vehicle ?? 'car'}</span></div>
                  <span data-testid="drive-distance">{drive.distance.toFixed(1)} m traveled</span>
                </div>
                {drive.rpm !== undefined && <button className="drive-ignition" type="button" aria-label="Motorcycle ignition"
                  aria-pressed={drive.ignition} onClick={() => {
                    const input = driveControls.current
                    input.ignition = (input.ignition ?? 0) + 1
                    mapRef.current?.focus({preventScroll:true})
                  }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M12 3v9M7 6a8 8 0 1 0 10 0"/>
                  </svg><span className="drive-telemetry" data-testid="motorcycle-rpm">{drive.ignition ? drive.rpm.toLocaleString()+' rpm' : 'Off'}</span></button>}
              </div>
            )}
            {data && driving && (drive.mode!=='walk'||drive.canEnter===true) && <button className="game-vehicle-action" inert={inputBlocked} style={{userSelect:"none",WebkitUserSelect:"none",touchAction:"manipulation"}} type="button" disabled={drive.doorMoving||drive.canEnter===false} aria-label={drive.mode==='walk'?(drive.interactionVehicle&&drive.interactionVehicle!=='car'?'Mount '+drive.interactionVehicle:'Enter car'):(drive.vehicle&&drive.vehicle!=='car'?'Dismount '+drive.vehicle:'Exit car')} onClick={()=>{const input=driveControls.current;input.interact=(input.interact??0)+1;mapRef.current?.focus({preventScroll:true})}}><span className="game-action-disc"><svg viewBox="0 0 32 32" aria-hidden="true">{drive.mode==='walk'?<><circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" strokeWidth="3"/><path d="M5 13h22M16 16v12M5 13l11 5 11-5" fill="none" stroke="currentColor" strokeWidth="3"/></>:<><path d="M5 4h15v24H5z" fill="none" stroke="currentColor" strokeWidth="2.5"/><path d="M14 16h15m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="3"/></>}</svg></span></button>}
            {data && driving && <div className="drive-touch-controls" inert={inputBlocked} aria-label="On-screen movement controls">
              {drive.mode==='walk'?<MovementStick controls={driveControls}/>:<><div className="game-steering">{pedal('Turn left','left',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 7 10 16l12 9M13 7 3 16l10 9"/></svg>)}{pedal('Turn right','right',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m10 7 12 9-12 9M19 7l10 9-10 9"/></svg>)}</div>
              <div className="game-pedals">{(!drive.vehicle || drive.vehicle==='car')&&pedal('Handbrake','handbrake',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><g transform="rotate(-25 17 12)"><rect x="10" y="3" width="14" height="17" rx="4"/><path d="M11 9h12M11 15h12M8 7v5m18-5v5M8 15v3m18-3v3"/></g><path d="M5 19c-4 5 7 5 3 11M15 22c-4 4 6 4 3 8"/></svg>)}{pedal('Brake','brake',<svg viewBox="0 0 32 48" aria-hidden="true"><path d="M14 2h5v13h8q3 0 3 4v24q0 3-3 3H5q-3 0-3-3V19q0-4 3-4h9z" fill="currentColor"/><path d="M9 23h14M9 29h14M9 35h14" stroke="#26352f" strokeWidth="2.5"/></svg>)}{pedal('Accelerate','forward',<svg viewBox="0 0 32 48" aria-hidden="true"><path d="M13 2h6v10h5q3 0 3 3v30H5V15q0-3 3-3h5z" fill="currentColor"/><path d="M9 23h14M9 29h14M9 35h14" stroke="#26352f" strokeWidth="2.5"/></svg>)}{(!drive.vehicle || drive.vehicle==='car')&&pedal('Reverse','reverse',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M8 12h13a7 7 0 0 1 0 14h-6M13 5l-7 7 7 7"/></svg>)}</div></>}
              {drive.mode==='walk'&&<div className="game-walk-actions"><button type="button" className="game-pedal" style={{userSelect:"none",WebkitUserSelect:"none",touchAction:"manipulation"}} aria-label="Punch" onClick={()=>{const input=driveControls.current;input.punch=(input.punch??0)+1}}><svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 15V8a3 3 0 0 1 6 0v5-7a3 3 0 0 1 6 0v7-5a3 3 0 0 1 6 0v11c0 6-4 10-10 10h-3c-4 0-6-3-8-7l-3-6a3 3 0 0 1 5-3l5 5h7"/></svg></button>{pedal('Jump','brake',<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="17" cy="5" r="3" fill="currentColor" stroke="none"/><path d="m16 10-2 10 8 3-3 6M14 20l-7 5-4-3M16 10l-7-5M16 10l8-6"/></svg>)}<button type="button" className="game-pedal" aria-label={sprintEnabled?'Disable sprint':'Enable sprint'} aria-pressed={sprintEnabled} style={sprintEnabled?{background:'#ffcb65',color:'#35264e',borderColor:'#fff0ce',boxShadow:'0 0 0 3px #ffcb6555'}:undefined} onClick={()=>{const enabled=!sprintLock.current;sprintLock.current=enabled;driveControls.current.sprint=enabled;setSprintEnabled(enabled)}}><svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="19" cy="5" r="3" fill="currentColor" stroke="none"/><path d="m17 10-6 8 8 4 3 7M11 18l-4 8H2M17 10l6 6 6-2M16 11l-7 1-4 5"/></svg></button></div>}
            </div>}
            {data && driving && showMinimap && !settingsOpen && <div className="drive-map-overlay"><DriveMap {...{ data, drive, places }} /></div>}
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
