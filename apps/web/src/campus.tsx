import walkFittings from '../../../data/campus/walk-fittings.json'
import fronts from '../../../data/campus/fronts.json'
import { withFronts, type Fronts } from './world/fronts'
import { firstLight, nextLight, type Lighting } from './world/clock'
import type { ReactNode } from "react"
import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { WebGLRenderer } from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { CampusScene, type CampusData, type MapView, type Place } from './campus-scene'
import { MapMoves } from './map-moves'
import { nearest, type MapDrag, type Spot } from './world/map-move'
import { idleDrive, type DriveAction, type DriveControls } from './drive-scene'
import { useCampusAudio } from './campus-audio'
import { BigMap, ExploreHud, type HudAction } from './hud'
import { rumble, useGamepad, useInputKind } from './input'
import { keyName, letGo, heldActions, isMode, look, readBindings, readLook, whichAction, type Bindings, type LookSettings } from './play-model'
import { FoodShops } from './food/shop-ui'
import { food } from './food/store'
import { Menu, type MenuTab } from './menu'
import { DevelopmentNotice, noticeSeen } from './notice'
import { commands } from './life/campus-life'
import { game, useGame } from './life/game'
import { live } from './life/live'
import { savedRide, saveRide, type RideId } from './rides'
import { splashReady, splashStep } from './splash'
import './hud.css'
import { Landing, Pins, inGroup } from './landing'
import { worldObstacles } from './world/world'
import { moment, watchPlay } from './analytics'
import { alwaysFilming, Filming, KeepsakeCard, PhotoCapture, type Filmed, type Keepsake } from './keepsake'
import { canRecord } from './clip'
import { alertState, keepFresh, loadNews, unread, useNews } from './news'
import { MultiplayerManager, type SocialSnapshot } from './multiplayer/network'
import { tourStops } from './tour/stops'
import { TourCard, useGuide, type TourState } from './tour/tour-card'
import { arrival, useGuidance } from './wayfinding/store'
import { hush } from './life/voice'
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

/** The board that opens the map, and from how near: the low wall in front of it is about 1.8 m away. */
const mapBoard = walkFittings.boards.find(({ shows }) => shows === 'map')!.at, mapBoardReach = 4
const datasetUrl = `${import.meta.env.BASE_URL}world/phase-1/campus.json`
const arrows: Partial<Record<string, DriveAction>> = { ArrowUp: 'forward', ArrowDown: 'reverse', ArrowLeft: 'left', ArrowRight: 'right' }
const saved = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null } }


/** Drives the opening screen in index.html, which is already on show by the time React starts. */
function CampusSplash({ready,error,loaded,onLeave,onDone}:{ready:boolean;error:boolean;loaded:boolean;onLeave:()=>void;onDone:()=>void}) {
  // Long enough for the lettering to finish pouring, even when everything is already cached.
  const [minimum,setMinimum]=useState(false)
  useEffect(()=>{splashStep(22);const t=window.setTimeout(()=>setMinimum(true),Math.max(0,3000-performance.now()));return()=>window.clearTimeout(t)},[])
  useEffect(()=>{if(loaded)splashStep(38)},[loaded])
  useEffect(()=>{if(minimum&&(ready||error))return splashReady(onDone,error?0:1700,error?undefined:onLeave)},[minimum,ready,error,onLeave,onDone])
  return null
}

type Trouble='no-3d'|'crashed'
/** Hands an error in the 3D scene to the page, which tries again more gently before it gives up. */
class GraphicsBoundary extends Component<{children:ReactNode;onError:(error:unknown)=>void},{failed:boolean}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(error:unknown){this.props.onError(error)}
  render(){return this.state.failed?null:this.props.children}
}
/** Phones short of memory can refuse the first request for a 3D surface and grant a plainer one. */
function createRenderer(options:object){
  try{return new WebGLRenderer({...options,antialias:true,powerPreference:'high-performance'})}
  catch{return new WebGLRenderer({...options,antialias:false,powerPreference:'default'})}
}
const canDraw=()=>{try{const gl=document.createElement('canvas').getContext('webgl2');gl?.getExtension('WEBGL_lose_context')?.loseContext();return Boolean(gl)}catch{return false}}
/** An error's own words, cut down to a few that are safe to count. */
const inShort=(error:unknown)=>String(error instanceof Error?error.message:error).toLowerCase().replace(/https?:\S+/g,'').replace(/[^a-z]+/g,'-').replace(/^-|-$/g,'').slice(0,48)||'unknown'
let leavingPage=false
if(typeof window!=='undefined'){addEventListener('pagehide',()=>{leavingPage=true});addEventListener('pageshow',()=>{leavingPage=false})}

const noPlaces: CampusData['places'] = []
export function CampusApp() {
  const [data, setData] = useState<CampusData>()
  const [error, setError] = useState(false)
  const [view, setView] = useState<MapView>(() => {
    const requested = new URLSearchParams(window.location.search).get('view')
    // An invite goes straight to the friend who sent it.
    if (new URLSearchParams(window.location.search).has('meet')) return 'drive'
    return requested === 'drive' || requested === 'aerial' || requested === 'plan' ? requested : 'landscape'
  })
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get('place') ?? undefined)
  const [reset, setReset] = useState(0)
  const [mapDrag, setMapDrag] = useState<MapDrag>('turn')
  const [above, setAbove] = useState(false)
  /** The middle of the picture, once the map was slid away from the chosen place. */
  const [spot, setSpot] = useState<Spot>()
  const [zoom, setZoom] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [settingsOpen,setSettingsOpen]=useState(false)
  const [photoMode,setPhotoMode]=useState(false)
  const [photoRequest,setPhotoRequest]=useState(0)
  const [photoError,setPhotoError]=useState('')
  /** Clips: presses of the button, what the camera is doing, and the picture or clip that is ready. */
  const [clipPress,setClipPress]=useState(0)
  const [filmed,setFilmed]=useState<Filmed>('idle')
  const news=useNews(), newsDot=unread(news)
  const [askAlerts,setAskAlerts]=useState(false)
  useEffect(()=>{
    const idle=window.setTimeout(()=>{void loadNews();void keepFresh()},4000)
    // Tapping a notification while the campus is already open brings up the news here instead of loading it all again.
    const told=(event:MessageEvent)=>{if((event.data as {ssnNews?:boolean})?.ssnNews){void loadNews();openMenuRef.current('news')}}
    navigator.serviceWorker?.addEventListener('message',told)
    return ()=>{clearTimeout(idle);navigator.serviceWorker?.removeEventListener('message',told)}
  },[])
  const [keepsake,setKeepsake]=useState<Keepsake|null>(null)
  const onClipError=useCallback(()=>setPhotoError('That clip could not be made. Try once more.'),[])
  useEffect(()=>{if(!photoError)return;const timer=window.setTimeout(()=>setPhotoError(''),5000);return ()=>clearTimeout(timer)},[photoError])
  const [settingsTab,setSettingsTab]=useState<MenuTab>('settings')
  const [mapOpen,setMapOpen]=useState(false)
  const [keys,setKeys]=useState<Bindings>(()=>readBindings(saved('ssn-keys')))
  const [looking,setLooking]=useState<LookSettings>(()=>readLook(saved('ssn-look')))
  useEffect(()=>{try{localStorage.setItem('ssn-keys',JSON.stringify(keys));localStorage.setItem('ssn-look',JSON.stringify(looking))}catch{/* Storage is optional. */}},[keys,looking])
  /** The mouse belongs to the game: it turns the view, and its buttons punch and aim. */
  const [captured,setCaptured]=useState(false)
  const [splashDone,setSplashDone]=useState(false)
  const onSplashDone=useCallback(()=>setSplashDone(true),[])
  /** The campus building itself: on arrival, and again from the menu. */
  const [building,setBuilding]=useState<{rate:number;delay:number;skip:boolean}|null>(null)
  const onBuilt=useCallback(()=>setBuilding(null),[])
  const buildTitle=useRef<HTMLButtonElement>(null)
  const onBuildTick=useCallback((t:number)=>{if(buildTitle.current)buildTitle.current.style.opacity=String(Math.max(0,Math.min(1,(t-.35)/.5,(5.2-t)/.6)))},[])
  const onSplashLeave=useCallback(()=>{
    const q=new URLSearchParams(window.location.search),wanted=q.has('build')
    if(!wanted&&(q.has('debug')||q.has('cam')||q.has('place')||q.has('meet')||(q.get('view')??'landscape')!=='landscape'||matchMedia('(prefers-reduced-motion: reduce)').matches))return
    let seen=false
    try{seen=localStorage.getItem('ssn-built')==='1';localStorage.setItem('ssn-built','1')}catch{/* Then it plays in full. */}
    setBuilding({rate:seen&&!wanted?1.6:1,delay:.75,skip:false})
  },[])
  const [noticeOpen,setNoticeOpen]=useState(()=>!noticeSeen())
  const [travelled,setTravelled]=useState(false)
  const [ride,setRide]=useState<RideId>(savedRide)
  const inputKind=useInputKind()
  const play=useGame()
  const [weather,setWeather]=useState<'changing'|'clear'|'rain'>(()=>{const w=new URLSearchParams(window.location.search).get('weather');if(w==='rain'||w==='clear')return w;try{const s=localStorage.getItem('ssn-weather');return s==='clear'||s==='rain'?s:'changing'}catch{return 'changing'}})
  const [flowing,setFlowing]=useState(()=>{if(new URLSearchParams(window.location.search).has('light'))return false;try{return localStorage.getItem('ssn-time')!=='still'}catch{return true}})
  const [showPerformance,setShowPerformance]=useState(false)
  const [metrics,setMetrics]=useState<RenderMetrics|null>(null)
  useEffect(()=>{
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setSettingsOpen(false);setMapOpen(false);setPhotoMode(false);setTour(old=>old?.mode==='watch'?null:old)}}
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
  const openMenuRef = useRef<(tab: MenuTab) => void>(() => {})
  const mapRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const driveControls = useRef<DriveControls>({ keys: new Map(), touches: new Map(), orbit: 0, pitch: 0, zoom: 0, startOnFoot: new URLSearchParams(window.location.search).has('meet') })
  const [enterOnFoot, setEnterOnFoot] = useState(() => new URLSearchParams(window.location.search).has('meet'))
  const [drive, setDrive] = useState(idleDrive)
  const [quality,setQuality]=useState<GraphicsTier|'auto'>(()=>{try{const saved=localStorage.getItem('ssn-graphics');return saved==='low'||saved==='ultra'||saved==='auto'||saved==='balanced'?saved:'auto'}catch{return 'auto'}})
  const [autoTier,setAutoTier]=useState<GraphicsTier>(startingTier)
  const [renderEpoch,setRenderEpoch]=useState(0)
  const [worldReady,setWorldReady]=useState(false)
  const onWorldReady=useCallback(()=>setWorldReady(true),[])
  const [trouble,setTrouble]=useState<Trouble>()
  const unsupported=Boolean(trouble)
  const failures=useRef(0)
  const pinHost=useRef<HTMLDivElement>(null)
  const [contextLost,setContextLost]=useState(false)
  const activeGraphicsCanvas=useRef<HTMLCanvasElement|null>(null)
  const graphicsLossTimer=useRef<ReturnType<typeof setTimeout>|null>(null)
  useEffect(()=>()=>{activeGraphicsCanvas.current=null;if(graphicsLossTimer.current!==null)clearTimeout(graphicsLossTimer.current)},[])
  const recoverGraphics=()=>{setQuality('low');setAutoTier('low');setContextLost(false);setRenderEpoch(v=>v+1)}
  const effectiveQuality=quality==='auto'?autoTier:quality
  const onGraphicsError=(error:unknown)=>{
    // Leaving the page cuts off whatever was still loading, and that is not a fault.
    if(leavingPage)return
    console.error(error)
    if(++failures.current<=2){setAutoTier('low');if(quality!=='auto')setQuality('low');window.setTimeout(()=>setRenderEpoch(v=>v+1),failures.current*700);return}
    const kind=canDraw()?'crashed':'no-3d'
    moment(`/problem/${kind}${kind==='crashed'?`/${inShort(error)}`:''}`,'/problem/[kind]')
    setTrouble(kind)
  }
  useEffect(()=>{if(worldReady&&failures.current)moment('/problem/started-on-second-try','/problem/[kind]')},[worldReady])
  useEffect(()=>{try{localStorage.setItem('ssn-graphics',quality)}catch{}},[quality])
  const [lighting,setLighting]=useState<Lighting>(()=>firstLight(new Date(),window.location.search))
  const [sprintEnabled, setSprintEnabled] = useState(false)
  const sprintLock = useRef(false)
  const [destination, setDestination] = useState<Place>()
  const [navigationTarget,setNavigationTarget]=useState<Place>()
  const multiplayer = useMemo(() => new MultiplayerManager(), [])
  const [mpSnapshot, setMpSnapshot] = useState<MultiplayerSnapshot>(() => multiplayer.getSnapshot())
  const [socialSnapshot, setSocialSnapshot] = useState<SocialSnapshot>(() => multiplayer.getSocialSnapshot())
  const [wardrobeOpen, setWardrobeOpen] = useState(false)
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [socialPanel, setSocialPanel] = useState<SocialPanel>(null)
  // The campus is the welcome screen; choosing an avatar waits until someone steps into it.
  // It has a 3D view of its own, so it waits until the campus has loaded and the notice has been read.
  const onboarding = socialSnapshot.needsOnboarding && view === 'drive' && splashDone && !noticeOpen
  const socialSuspended = settingsOpen || mapOpen || noticeOpen || photoMode || wardrobeOpen || onboarding || Boolean(keepsake)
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
        Object.assign(snapshot, withFronts(await worldObstacles(snapshot), fronts as unknown as Fronts))
        if (abort.signal.aborted) return
        setData(snapshot)
      } catch {
        if (!abort.signal.aborted && !leavingPage) setError(true)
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
    ...data.places,
  ].map((place): [string, Place] => [place.id, place])).values()).sort((a,b) => a.name.localeCompare(b.name)) : [], [data])
  const focus = places.find(({ id }) => id === selected)
  const pins = data?.places ?? noPlaces
  const [group, setGroup] = useState<string>()
  const shownGroup = group ?? pins.find((p) => p.id === selected)?.group ?? 'main'
  const shownPins = useMemo(() => view === 'landscape' ? pins.filter((p) => inGroup(p, shownGroup) || p.id === selected) : pins, [pins, view, shownGroup, selected])
  const driving = view === 'drive'
  const nearbyBuilding=useMemo(()=>{
    if(!driving||!drive.position||!data)return undefined
    const [x,z]=drive.position
    let best:{place:Place;distance:number}|undefined
    for(const place of places){
      if(place.id===data.pilot.id)continue
      const building=data.buildings.find(b=>b.id===place.id)
      if(!building){const distance=Math.hypot(place.position[0]-x,place.position[1]-z)-14;if(distance<=26&&(!best||distance<best.distance))best={place,distance};continue}
      const rings=building.model?[building.model.envelope]:building.polygons.map(p=>p[0])
      let distance=Infinity
      for(const ring of rings)for(let i=0;i<ring.length;i++){
        const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1]
        const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)))
        distance=Math.min(distance,Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz))
      }
      if(distance<=26&&(!best||distance<best.distance))best={place,distance}
    }
    return best
  },[driving,drive.position,data,places])
  const jobGoal=useMemo<Place|undefined>(()=>play.goal?{id:'job-goal',name:play.goal.label,position:[play.goal.x,play.goal.z],reference:''}:undefined,[play.goal])
  const guide=jobGoal??navigationTarget
  const guideDistance=drive.position&&guide?Math.hypot(guide.position[0]-drive.position[0],guide.position[1]-drive.position[1]):null
  // A job's goal keeps its straight-line arrow; a place the visitor chose gets directions over the ground.
  const routeGoal=jobGoal?undefined:navigationTarget
  const guidance=useGuidance()
  const way=guidance&&guidance.to===guide?.id&&!jobGoal&&drive.drone===undefined?guidance:null
  const aim=way?way.next:guide?.position
  // Headings grow anticlockwise, screen rotation clockwise.
  const guideAngle=drive.position&&aim?(drive.heading??drive.yaw)-Math.atan2(aim[0]-drive.position[0],aim[1]-drive.position[1]):0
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
    moment(`/place/${nearby.p.id.replace(/\W+/g,'-')}`,'/place/[place]');setDiscovered(old=>old.includes(nearby.p.id)?old:[...old,nearby.p.id]);setDiscoveryToast(nearby.p.name)
  },[driving,drive.position,discoverable,discovered])
  // Walking up to the map board beside the fountain garden opens the map, once for each visit.
  const readMapBoard=useRef(false)
  useEffect(()=>{
    if(!driving||!drive.position)return
    const away=Math.hypot(mapBoard[0]-drive.position[0],mapBoard[1]-drive.position[1])
    if(away>mapBoardReach+1.5)readMapBoard.current=false
    else if(away<mapBoardReach&&drive.mode==='walk'&&!readMapBoard.current){readMapBoard.current=true;if(!settingsOpen&&!photoMode){calm();setMapOpen(true)}}
  },[driving,drive.position,drive.mode,settingsOpen,photoMode])
  useEffect(()=>{if(!discoveryToast)return;const timer=window.setTimeout(()=>setDiscoveryToast(null),3500);return()=>window.clearTimeout(timer)},[discoveryToast])
  // Time and weather move only while someone is exploring. Showers build and clear over about half a minute.
  const remember=(key:string,value:string)=>{try{localStorage.setItem(key,value)}catch{/* Storage is optional. */}}
  const daylight=useRef(0),shower=useRef({next:240,left:0})
  useEffect(()=>{daylight.current=0},[lighting])
  useEffect(()=>{
    if(!driving)return
    if(weather==='rain')live.rain=Math.max(live.rain,.5)
    const timer=window.setInterval(()=>{
      if(document.hidden)return
      const s=shower.current
      if(weather==='changing'){if(s.left>0)s.left-=.25;else if((s.next-=.25)<=0){s.left=110+Math.random()*80;s.next=260+Math.random()*260}}else s.left=0
      const wanted=weather==='rain'||s.left>0?1:0
      live.rain=Math.max(0,Math.min(1,live.rain+Math.sign(wanted-live.rain)*Math.min(.0095,Math.abs(wanted-live.rain))))
      if(flowing&&!noticeOpen&&(daylight.current+=.25)>{dawn:160,day:420,sunset:200,night:260}[lighting])setLighting(nextLight(lighting))
    },250)
    return()=>window.clearInterval(timer)
  },[driving,weather,flowing,lighting,noticeOpen])
  const audio = useCampusAudio(driving, drive, data, lighting)
  const [haptics,setHaptics]=useState(() => {
    try { return localStorage.getItem('ssn-vibration') !== 'off' } catch { return true }
  })
  useEffect(() => {
    try { localStorage.setItem('ssn-vibration', haptics ? 'on' : 'off') } catch { /* Storage is optional. */ }
  }, [haptics])
  const playSound=audio.play
  const [tour,setTour]=useState<TourState|null>(null)
  const guideVoice=useGuide()
  // Each stop knows its section, as the Places list names it. The park has no group of its own, so it is a landmark.
  const stops=useMemo(()=>tourStops.flatMap(stop=>{
    const place=places.find(p=>p.id===stop.place)
    if(!place)return []
    const group=data?.places.find(p=>p.id===place.id)?.group??'main'
    return [{...stop,place,section:data?.placeGroups.find(g=>g.id===group)?.name??''}]
  }),[places,data])
  const tourStop=tour?stops[tour.at]:undefined
  // The tour waits while the notice or the choice of avatar is on screen.
  const covered=noticeOpen||onboarding||wardrobeOpen
  // Arrived once at the yellow mark where the route ends, or right at the place. Before there is a route, close by is enough.
  function arrivedAt(place:Place){
    if(!driving||drive.drone!==undefined||!drive.position)return false
    const [x,z]=drive.position,away=(spot:[number,number])=>Math.hypot(spot[0]-x,spot[1]-z)
    const finish=guidance?.to===place.id?guidance.rest.at(-1):undefined
    return finish?away(finish)<=arrival||away(place.position)<=arrival:away(place.position)<=22
  }
  // Once there, the arrows and the mark go: the place is no longer being looked for.
  const [arrived,setArrived]=useState('')
  useEffect(()=>{
    if(jobGoal||covered||mapOpen||settingsOpen)return
    if(tour){
      if(tour.mode!=='walk'||!tourStop||tour.heard===tour.at||!arrivedAt(tourStop.place))return
      setTour({...tour,heard:tour.at});setNavigationTarget(undefined)
    }else if(navigationTarget&&arrivedAt(navigationTarget)){
      const short=guidance?.to===navigationTarget.id&&!guidance.reached
      setArrived(short?`This is as near as you can get to ${navigationTarget.name}`:`You have arrived at ${navigationTarget.name}`)
      setNavigationTarget(undefined)
    }
  },[tour,tourStop,navigationTarget,guidance,drive,jobGoal,covered,mapOpen,settingsOpen])
  useEffect(()=>{
    if(!arrived)return
    const timer=window.setTimeout(()=>setArrived(''),4000)
    return()=>window.clearTimeout(timer)
  },[arrived])
  // The guide speaks on each new stop: at once when watching, on arrival when walking.
  const speaking=tour&&!covered&&(tour.mode==='watch'||tour.heard===tour.at)?tourStop:undefined
  useEffect(()=>{
    if(!speaking||!audio.enabled){guideVoice.hush();return}
    hush(speaking.seconds+1)
    guideVoice.say(speaking.clip,audio.volume)
    return()=>guideVoice.hush()
  },[speaking?.clip,audio.enabled,audio.volume,guideVoice])
  const paused=settingsOpen||covered
  useEffect(()=>{
    if(!tour||tour.mode!=='watch'||!tour.playing||!tourStop||paused||tour.at>=stops.length-1)return
    // Long enough to fly there, hear the words and look.
    const timer=window.setTimeout(()=>showStop(tour.at+1),Math.max(7,tourStop.seconds+4)*1000)
    return()=>window.clearTimeout(timer)
  },[tour,tourStop,paused,stops.length])
  function showStop(at:number){
    const stop=stops[at]
    if(!stop)return
    setTour(old=>old&&{...old,at,heard:-1})
    if(tour?.mode==='walk')setNavigationTarget(stop.place)
    else{setSelected(stop.place.id);setView('landscape');setReset(v=>v+1)}
  }
  function startTour(mode:TourState['mode'],at=0){
    const stop=stops[at]
    if(!stop)return
    if(game.get().job)commands.current?.quit()
    setSettingsOpen(false);setMapOpen(false);setBuilding(null)
    setTour({mode,at,playing:true,heard:-1})
    moment(`/tour/${mode}`,'/tour/[mode]')
    if(mode==='watch'){
      if(driving){calm();setView('landscape')}
      setNavigationTarget(undefined);setSelected(stop.place.id);setReset(v=>v+1)
    }else{
      if(!driving)explore(true,stop.place)
      setNavigationTarget(stop.place)
    }
  }
  function endTour(){guideVoice.hush();if(tour?.mode==='walk')setNavigationTarget(undefined);setTour(null)}
  // Stepping down from a watched tour, or leaving the ground on a walked one, ends it.
  const wasDriving=useRef(driving)
  useEffect(()=>{
    if(wasDriving.current!==driving&&tour&&(tour.mode==='walk')!==driving)setTour(null)
    wasDriving.current=driving
  },[driving,tour])
  useEffect(()=>{
    const tap=(event:PointerEvent)=>{
      const button=event.button===0&&event.target instanceof Element?event.target.closest<HTMLButtonElement>('button'):null
      if(!button||button.disabled)return
      if(haptics&&event.pointerType==='touch')navigator.vibrate?.(12)
      if(!button.closest('.hud-touch'))playSound('tap')
    }
    const strength:Record<string,number>={jump:10,land:25,punch:12,hit:35,door:16,mount:12,dismount:14,collision:55}
    const gameplay=(event:Event)=>{
      const kind=(event as CustomEvent<string>).detail
      if(haptics&&strength[kind])navigator.vibrate?.(strength[kind])
      if(haptics&&strength[kind])rumble(Math.min(1,Number([strength[kind]].flat()[0])/60))
      playSound(kind as Parameters<typeof playSound>[0])
    }
    document.addEventListener('pointerdown',tap,true)
    window.addEventListener('ssn-game-feedback',gameplay)
    return ()=>{document.removeEventListener('pointerdown',tap,true);window.removeEventListener('ssn-game-feedback',gameplay)}
  },[playSound,haptics])

  function goTo(place?: Place) {
    const input = driveControls.current
    input.keys.clear()
    input.touches.clear()
    input.orbit = 0
    input.pitch = 0
    input.zoom = 0
    const nextOnFoot = driving ? drive.mode === 'walk' : Boolean(input.startOnFoot)
    input.startOnFoot = nextOnFoot
    setEnterOnFoot(nextOnFoot)
    setDestination(place)
    setReset((value) => value + 1)
    mapRef.current?.focus({ preventScroll: true })
    if (place && window.matchMedia('(max-width: 740px)').matches) mapRef.current?.scrollIntoView({ block: 'nearest' })
  }

  useEffect(() => {
    if (driving && !socialSuspended) mapRef.current?.focus({ preventScroll: true })
  }, [driving, socialSuspended])
  useEffect(() => { driveControls.current.ride = ride; saveRide(ride) }, [ride])
  useEffect(() => driving ? watchPlay() : undefined, [driving])
  // Offered once, after five minutes on the ground, and only where it can work.
  useEffect(() => {
    if (!driving) return
    const timer = window.setTimeout(() => {
      try { if (localStorage.getItem('ssn-asked-alerts')) return } catch { return }
      void alertState().then((state) => setAskAlerts(state === 'off'))
    }, 300_000)
    return () => clearTimeout(timer)
  }, [driving])
  const askedAlerts = () => { setAskAlerts(false); remember('ssn-asked-alerts', '1') }
  useEffect(() => { if (error) moment('/problem/did-not-load', '/problem/[kind]') }, [error])
  // People only join the live campus once they step into it, which keeps accounts and connections to those who play.
  const [peace, setPeaceShown] = useState(() => multiplayer.getPeace())
  const [takesPassengers, setTakesPassengers] = useState(() => multiplayer.getTakesPassengers())
  const company = useMemo(() => {
    const name = (id?: string) => mpSnapshot.players.find((p) => p.id === id)?.name
    return { driver: name(drive.riding), lift: drive.lift ? multiplayer.lift(drive.lift) ?? undefined : undefined, riders: multiplayer.ridersOf(mpSnapshot.localId).map(name).filter((n): n is string => Boolean(n)) }
  }, [mpSnapshot, drive.riding, drive.lift, multiplayer])
  const localPlay = new URLSearchParams(window.location.search).get('multiplayer') === 'local'
  useEffect(() => { if (driving || localPlay) void multiplayer.connect() }, [driving, localPlay, multiplayer])
  useEffect(() => { if (driving && mpSnapshot.players.length) moment('/met-someone') }, [driving, mpSnapshot.players.length])
  useEffect(() => { if (photoMode) moment('/photo') }, [photoMode])
  useEffect(() => { if (new URLSearchParams(window.location.search).has('meet')) moment('/invite/arrived') }, [])
  useEffect(() => { if (!driving) setTravelled(false); else if (drive.distance > 45) setTravelled(true) }, [driving, drive.distance])
  useEffect(() => { if (discoveryToast) playSound(discovered.at(-1) === 'clock-tower' ? 'bell' : 'discover') }, [discoveryToast, playSound])

  function calm() {
    const input = driveControls.current
    input.keys.clear(); input.touches.clear(); input.behind = false; input.aim = false; input.stick = undefined; input.steer = undefined; input.sprint = sprintLock.current
  }
  function openMenu(tab: MenuTab) { calm(); setSettingsTab(tab); setSettingsOpen(true) }
  openMenuRef.current = openMenu
  function explore(onFoot: boolean, place?: Place) {
    audio.start()
    driveControls.current.startOnFoot = onFoot
    setEnterOnFoot(onFoot)
    setDestination(place)
    setDrive(idleDrive)
    setView('drive')
    setSettingsOpen(false)
  }
  /** Gives the mouse back without pausing the game, for a panel that is clicked. */
  const freeMouse = useRef(() => {})
  const act = (action: HudAction) => {
    const input = driveControls.current
    if (action === 'food') food.toggle()
    else if (isMode(action)) input.want = { how: action, until: performance.now() + 6000 }
    else if (action === 'photo') { calm(); setPhotoMode(true) }
    else if (action === 'interact') input.interact = (input.interact ?? 0) + 1
    else if (action === 'camera') input.camera = (input.camera ?? 0) + 1
    else if (action === 'punch') input.punch = (input.punch ?? 0) + 1
    else if (action === 'ignition') input.ignition = (input.ignition ?? 0) + 1
    else if (action === 'horn') { if (!drive.riding) { playSound('horn'); if (drive.mode !== 'walk') live.horns++ } }
    else if (action === 'talk') commands.current?.talk()
    else if (action === 'job') { if (game.get().job) commands.current?.quit(); else commands.current?.job() }
    else if (action === 'radio') commands.current?.radio()
    else if (action === 'clip') { if (canRecord()) { setPhotoError(''); setClipPress((n) => n + 1); moment('/clip') } }
    else if (action === 'map') { calm(); setMapOpen((open) => !open) }
    else if (action === 'menu') openMenu('settings')
    else if (action === 'help') openMenu('controls')
    else if (action === 'sound') audio.toggle()
    else if (action === 'run') { sprintLock.current = !sprintLock.current; input.sprint = sprintLock.current; setSprintEnabled(sprintLock.current) }
    else if (action === 'leave') { calm(); setNavigationTarget(undefined); setView('landscape'); setSelected(nearbyBuilding && pins.some((p) => p.id === nearbyBuilding.place.id) ? nearbyBuilding.place.id : undefined); setReset((v) => v + 1) }
    if (!['map', 'menu', 'help', 'photo'].includes(action)) mapRef.current?.focus({ preventScroll: true })
  }
  const pendingJob = useRef<string | null>(null)
  useEffect(() => { if (driving && drive.position && pendingJob.current && commands.current) { commands.current.start(pendingJob.current); pendingJob.current = null } }, [driving, drive.position])
  const actRef = useRef(act)
  actRef.current = act
  const press = useCallback((action: HudAction) => actRef.current(action), [])
  useGamepad(driving && !inputBlocked, driveControls, press)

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
      input.steer = undefined
      input.behind = false
      input.aim = false
      pointers.clear()
    }
    const keydown = (event: KeyboardEvent) => {
      if (event.code === keys.map && mapOpen && !event.repeat) { setMapOpen(false); return }
      if (inputBlocked || event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return
      if (event.code === 'Escape') { if (!event.repeat) { const open = food.get(); if (open.short || open.panel) food.close(); else actRef.current('menu') } return }
      const bound = whichAction(keys, event.code)
      if (bound === 'sprint' || event.code === 'ShiftRight') { input.sprint = true; return }
      if (bound === 'behind') { event.preventDefault(); input.behind = true; return }
      const action = arrows[event.code] ?? heldActions.find((id) => id === bound)
      if (bound && !action) { if (!event.repeat) { event.preventDefault(); actRef.current(bound as HudAction) } return }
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
    const keyup = (event: KeyboardEvent) => { input.keys.delete(event.code); if (event.code === keys.sprint || event.code === 'ShiftRight') input.sprint = sprintLock.current; if (event.code === keys.behind) input.behind = false }
    const isDriveCanvas = (target: EventTarget | null): target is HTMLCanvasElement =>
      target instanceof HTMLCanvasElement && !target.closest('.drive-map-overlay')
    const wheel = (event: WheelEvent) => {
      if ((inputBlocked && !photoMode) || event.ctrlKey || event.metaKey || !isDriveCanvas(event.target)) return
      event.preventDefault()
      input.zoom += Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY) * 0.0015, 0.28)
    }
    // A click hands the mouse to the game, as in any game on a computer. Dragging keeps working for those who prefer it.
    let pressed: [number, number, number] | null = null, released = false
    const capture = () => { try { const asked = (activeGraphicsCanvas.current as { requestPointerLock?: () => Promise<void> | void } | null)?.requestPointerLock?.(); if (asked) asked.catch(() => {}) } catch { /* Dragging still works. */ } }
    const free = () => { released = true; if (document.pointerLockElement) document.exitPointerLock() }
    freeMouse.current = free
    const lockChange = () => {
      const on = document.pointerLockElement !== null && document.pointerLockElement === activeGraphicsCanvas.current
      if (on && inputBlocked) { free(); return }
      const was = Boolean(input.locked)
      input.locked = on; setCaptured(on)
      if (on) { released = false; pointers.clear() }
      else { input.aim = false; if (was && !released && document.hasFocus()) actRef.current('menu') } // Escape gives the mouse back and pauses, in one press.
    }
    const turn = (event: MouseEvent) => {
      if (!input.locked) return
      const by = look(event.movementX, event.movementY, looking), slow = input.aim ? 0.5 : 1
      input.orbit += by.orbit * slow; input.pitch += by.pitch * slow
      if (by.orbit || by.pitch) input.looked = performance.now()
    }
    /** While captured, clicks belong to the game and not to whatever lies under the hidden cursor. */
    const button = (event: PointerEvent) => {
      if (!input.locked || event.pointerType !== 'mouse') return
      event.stopPropagation()
      if (event.button === 2) input.aim = event.type === 'pointerdown'
      else if (event.button === 0 && event.type === 'pointerdown' && !inputBlocked) actRef.current('punch')
    }
    const swallow = (event: Event) => { if (input.locked) event.stopPropagation() }
    const noMenu = (event: Event) => { if (isDriveCanvas(event.target)) event.preventDefault() }
    const down = (event: PointerEvent) => { pressed = event.pointerType === 'mouse' && event.button === 0 && !inputBlocked && isDriveCanvas(event.target) ? [event.clientX, event.clientY, performance.now()] : null }
    const up = (event: PointerEvent) => { if (pressed && Math.hypot(event.clientX - pressed[0], event.clientY - pressed[1]) < 5 && performance.now() - pressed[2] < 400) capture(); pressed = null }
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
        input.looked = performance.now()
        input.orbit += (position[0] - old[0]) * 0.008
        input.pitch += (position[1] - old[1]) * 0.006
      }
      pointers.set(event.pointerId, position)
    }
    const endDrag = (event: PointerEvent) => pointers.delete(event.pointerId)
    document.addEventListener('click', letGo)
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    if (inputBlocked) free()
    document.addEventListener('pointerlockchange', lockChange)
    document.addEventListener('mousemove', turn)
    stage?.addEventListener('pointerdown', button, true)
    stage?.addEventListener('pointerup', button, true)
    stage?.addEventListener('click', swallow, true)
    stage?.addEventListener('contextmenu', noMenu)
    stage?.addEventListener('pointerdown', down)
    stage?.addEventListener('pointerup', up)
    stage?.addEventListener('wheel', wheel, { passive: false })
    stage?.addEventListener('pointerdown', startDrag)
    stage?.addEventListener('pointermove', drag)
    stage?.addEventListener('pointerup', endDrag)
    stage?.addEventListener('pointercancel', endDrag)
    stage?.addEventListener('lostpointercapture', endDrag)
    return () => {
      document.removeEventListener('click', letGo)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
      document.removeEventListener('pointerlockchange', lockChange)
      document.removeEventListener('mousemove', turn)
      stage?.removeEventListener('pointerdown', button, true)
      stage?.removeEventListener('pointerup', button, true)
      stage?.removeEventListener('click', swallow, true)
      stage?.removeEventListener('contextmenu', noMenu)
      stage?.removeEventListener('pointerdown', down)
      stage?.removeEventListener('pointerup', up)
      stage?.removeEventListener('wheel', wheel)
      stage?.removeEventListener('pointerdown', startDrag)
      stage?.removeEventListener('pointermove', drag)
      stage?.removeEventListener('pointerup', endDrag)
      stage?.removeEventListener('pointercancel', endDrag)
      stage?.removeEventListener('lostpointercapture', endDrag)
      clear()
    }
  }, [driving, inputBlocked, photoMode, mapOpen, keys, looking])
  // Leaving the campus floor always gives the mouse back.
  useEffect(() => { if (driving) return () => { driveControls.current.locked = false; driveControls.current.want = undefined; setCaptured(false); if (document.pointerLockElement) document.exitPointerLock() } }, [driving])

  return (
    <div className="ssn-pastel-world" style={{position:'fixed',inset:0,background:'#ffffff'}}>
      <CampusSplash ready={Boolean(data && worldReady && (driving ? drive.position : zoom > 0))} error={error||unsupported} loaded={Boolean(data)} onLeave={onSplashLeave} onDone={onSplashDone}/>
      {noticeOpen && splashDone && !building && <DevelopmentNotice onClose={()=>setNoticeOpen(false)}/>}
      <main style={{width:'100%',height:'100%'}} data-view={view}>
        <section style={{width:'100%',height:'100%',padding:0,border:0,margin:0}} className="campus-map" aria-label="Campus map" ref={mapRef} tabIndex={driving ? -1 : undefined}>
          <div ref={stageRef} className={`map-stage${driving ? " game-stage" : ""}`} style={{position:expanded?'fixed':'relative',inset:0,width:'100%',height:'100dvh',minHeight:0,maxHeight:'none',borderRadius:0,zIndex:expanded?9999:undefined}} data-ready={Boolean(data && (driving ? drive.position : zoom > 0))} data-zoom={zoom} data-mode={driving ? drive.mode : undefined} data-vehicle={driving ? drive.vehicle : undefined} data-player-position={driving ? drive.position?.join(",") : undefined} data-player-yaw={driving ? drive.yaw : undefined} data-walk-heading={driving ? drive.walkHeading : undefined} data-rideables={driving && drive.rideables ? JSON.stringify(drive.rideables) : undefined}>
            {data ? (
              <GraphicsBoundary key={'boundary-'+renderEpoch} onError={onGraphicsError}><Canvas key={'world-'+renderEpoch} style={{position:'absolute',inset:0,width:'100%',height:'100%'}} onCreated={({gl,invalidate})=>{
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
                }} shadows={effectiveQuality==='low'?false:'percentage'} gl={createRenderer}
                frameloop="always" dpr={effectiveQuality==='low'?[0.7,1]:effectiveQuality==='ultra'?[1,2]:[1,1.5]}
                camera={{ near: 1, far: 7000, fov: 42, position: [760, 330, 120] }}
                fallback={<p className="map-message" role="alert">WebGL is unavailable in this browser.</p>}>
                <CampusScene {...{ mapDrag, above, data, view, focus, reset, driveControls }} lighting={lighting} quality={effectiveQuality} driveDestination={destination?.driveEntry ?? destination?.position} facing={destination?.position} walkEntry={enterOnFoot ? destination?.walkEntry : undefined}
                  multiplayer={multiplayer} remotePlayers={mpSnapshot.players} onSelectPlayer={selectPlayer}
                  goal={routeGoal} onRide={setRide} onZoom={setZoom} onSpot={setSpot} onDriveReport={setDrive} onReady={onWorldReady} building={building} onBuildTick={onBuildTick} onBuilt={onBuilt} />
                {quality==='auto' && worldReady && !building && <AutoGraphics tier={autoTier} onChange={setAutoTier}/>}
                {!driving && worldReady && !photoMode && !building && !tour && <Pins places={shownPins} walls={data?.walls} host={pinHost} onSelect={(place)=>{setSelected(place.id);setGroup(inGroup(place,shownGroup)?shownGroup:place.group);setView('landscape')}}/>}
                <PhotoCapture request={photoRequest} place={nearbyBuilding?.place.name??'SSN campus'} onDone={setKeepsake} onError={setPhotoError}/>
                {driving && canRecord() && <Filming press={clipPress} keep={alwaysFilming(effectiveQuality)} place={nearbyBuilding?.place.name??'SSN campus'} onState={setFilmed} onDone={setKeepsake} onError={onClipError}/>}
                {showPerformance && <PerformanceMonitor continuous onReport={setMetrics}/>}
              </Canvas></GraphicsBoundary>
            ) : <div className="map-message" role={error ? 'alert' : 'status'}>
              {error ? <><p>The campus did not finish loading. Check your connection.</p><button className="ui-primary" onClick={()=>location.reload()}>Try again</button></> : 'Loading campus map…'}
            </div>}
            {trouble && <div className="map-message" role="alert">
              <p>{trouble==='no-3d'?'This browser would not start 3D graphics. On an iPhone, Lockdown Mode turns them off. On a computer, look for hardware acceleration in the browser settings.':'The campus stopped while it was starting. Closing other tabs usually frees enough memory.'}</p>
              <button className="ui-primary" onClick={()=>{failures.current=0;setTrouble(undefined);setRenderEpoch(v=>v+1)}}>Try again</button>
            </div>}
            {contextLost && <div role="alert" style={{position:'absolute',top:'35%',left:'50%',transform:'translateX(-50%)',zIndex:80,background:'#fff',color:'#16243a',padding:18,borderRadius:16,width:'min(300px,80%)',boxShadow:'0 8px 30px #0003'}}><strong>Graphics interrupted</strong><p>Restart the 3D renderer in Low graphics mode.</p><button onClick={recoverGraphics}>Restart graphics</button></div>}
            {photoMode && <div className="photo-bar"><button className="ui-quiet" onClick={()=>setPhotoMode(false)}>Done</button><button className="ui-primary" onClick={()=>{setPhotoError('');setPhotoRequest(v=>v+1)}}>Take photo</button>{photoError&&<span role="alert">{photoError}</span>}</div>}
            {keepsake && <KeepsakeCard keepsake={keepsake} onClose={()=>setKeepsake(null)}/>}
            {!photoMode && photoError && <div className="ssn-social-toast" role="alert">{photoError}</div>}
            {!photoMode && !photoError && arrived && driving && <div className="ssn-social-toast" role="status">{arrived}</div>}
            <div style={{display:photoMode?'none':'contents'}} className="ssn-photo-ui">
            {driving && !socialSuspended && discoveryToast && !play.card && !play.job && <div className="hud-moment" role="status"><strong>{discoveryToast}</strong><span>New place found, {discoveryCount} of {discoverable.length}</span></div>}
            {showPerformance && !settingsOpen && <aside aria-label="Rendering performance" style={{position:'absolute',top:driving?230:96,left:16,zIndex:31,pointerEvents:'none',background:'#182022e8',color:'#e6f2e9',padding:'10px 12px',borderRadius:12,font:'11px/1.55 ui-monospace,monospace',minWidth:142,boxShadow:'0 4px 18px #0002'}}><strong style={{color:'#b4edb9',fontSize:12}}>{effectiveQuality==='ultra'?'High':effectiveQuality[0].toUpperCase()+effectiveQuality.slice(1)} graphics</strong>{metrics?<><div style={{fontSize:20,fontWeight:700,color:metrics.fps===null?'#e6f2e9':metrics.fps>=50?'#b4edb9':metrics.fps>=28?'#f6d68a':'#ffa5a5'}}>{metrics.fps===null?'Measuring':metrics.fps+' FPS'}</div><div>Frame: {metrics.ms!==null?metrics.ms+' ms':'—'}</div><div>Draw calls: {metrics.calls.toLocaleString()}</div><div>Triangles: {metrics.triangles.toLocaleString()}</div><div>Geometries: {metrics.geometries.toLocaleString()}</div><div>Textures: {metrics.textures.toLocaleString()}</div><div>Pixel ratio: {metrics.dpr.toFixed(2)}×</div></>:<div>Sampling…</div>}</aside>}
            {!driving && <div ref={pinHost} className="campus-pins" hidden={settingsOpen}/>}
            {building && !driving && <button type="button" className="build-title" ref={buildTitle} style={{opacity:0}} aria-label="Skip the opening" onClick={()=>setBuilding(b=>b&&{...b,skip:true})}><strong>SSN, built in 3D by its students</strong><span>campus.ssncc.in</span></button>}
            {!driving && !settingsOpen && !building && !tour && data && !unsupported && <Landing places={pins} groups={data.placeGroups} group={shownGroup} onGroup={setGroup} focus={spot?undefined:focus} lighting={lighting} onLighting={setLighting} overview={view!=='landscape'}
              onSelect={(place)=>{setSelected(place?.id);setGroup(place?.group);setView('landscape');setReset(v=>v+1)}}
              onOverview={()=>{setSelected(undefined);setView(view==='aerial'?'landscape':'aerial')}}
              onAbout={()=>openMenu('about')} onNotice={()=>setNoticeOpen(true)} onTour={()=>startTour('watch')}
              onExplore={(onFoot)=>explore(onFoot,spot?{id:'spot',name:'The spot you chose',position:spot,reference:''}:focus)}/>}
            {!driving && !settingsOpen && !building && !tour && data && !unsupported && <MapMoves drag={mapDrag} above={above||view==='plan'} near={spot&&nearest(spot,pins)?.name} onDrag={setMapDrag} onAbove={(on)=>{setAbove(on);if(!on&&view==='plan')setView('landscape')}}/>}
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
                unread={newsDot}
                askAlerts={askAlerts&&news.ready}
                onOpenNews={() => { askedAlerts(); openMenu('news') }}
                onSkipAlerts={askedAlerts}
              />
            {(wardrobeOpen || onboarding) && (
              <WardrobeModal
                initial={multiplayer.getAppearance()}
                onboarding={onboarding && !wardrobeOpen}
                ride={ride}
                onRide={setRide}
                onSave={async (next) => {
                  const res = await multiplayer.updateProfile(next)
                  if (res.ok) setWardrobeOpen(false)
                  return res.error
                }}
                onClose={() => {
                  if (onboarding && !wardrobeOpen) multiplayer.skipOnboarding()
                  setWardrobeOpen(false)
                }}
              />
            )}
            <button type="button" className="menu-open" aria-label="Open the menu" title="Menu" aria-expanded={settingsOpen} onClick={()=>openMenu('settings')}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>{driving&&newsDot&&<span className="ssn-dot"/>}</button>
            {data && driving && !settingsOpen && !mapOpen && !onboarding && !wardrobeOpen && <ExploreHud {...{ data, drive, places, act }} near={nearbyBuilding} controls={driveControls} input={inputKind} keys={keys} captured={captured} company={company} sound={audio.enabled} sprint={sprintEnabled} filmed={canRecord()?filmed:undefined} travelled={travelled}
              target={guide && guideDistance !== null && !(tour?.mode === 'walk' && !jobGoal) ? { place: guide, distance: way?.left ?? guideDistance, angle: guideAngle, job: guide === jobGoal, by: way?.by, short: way ? !way.reached : false } : undefined} blocked={inputBlocked}
              onNotice={()=>{calm();setNoticeOpen(true)}} onStopNavigation={()=>setNavigationTarget(undefined)}/>}
            {data && driving && <FoodShops at={drive.mode==='walk'&&drive.drone===undefined?drive.position??undefined:undefined} hidden={settingsOpen||mapOpen||noticeOpen||onboarding||wardrobeOpen} hotkey={inputKind==='keys'?keyName(keys.food):undefined}
              onOpen={()=>freeMouse.current()} onJobs={()=>openMenu('jobs')}/>}
            {tour && tourStop && !settingsOpen && !mapOpen && !noticeOpen && !onboarding && !wardrobeOpen && !jobGoal && <TourCard tour={tour} stop={tourStop} name={tourStop.place.name} stops={stops} onPick={showStop} onBrowse={()=>setTour(old=>old&&{...old,playing:false})}
              left={guidance?.to===tourStop.place.id?guidance.left:undefined} sound={audio.enabled} onSound={audio.toggle} onBack={()=>showStop(tour.at-1)} onNext={()=>showStop(tour.at+1)} onPause={()=>setTour({...tour,playing:!tour.playing})}
              onWalk={()=>startTour('walk',tour.at)} onJump={()=>{setTour({...tour,heard:tour.at});setNavigationTarget(undefined);goTo(tourStop.place)}} onEnd={endTour}/>}
            {data && driving && mapOpen && <BigMap {...{ data, drive, places }} target={navigationTarget ?? jobGoal} onPick={(place)=>{setTour(null);setNavigationTarget(place)}} onTravel={(place)=>{setTour(null);setMapOpen(false);setNavigationTarget(undefined);goTo(place)}} onClose={()=>setMapOpen(false)}/>}
            {settingsOpen && <Menu tab={settingsTab} onTab={setSettingsTab} onClose={()=>setSettingsOpen(false)} keys={keys} onKeys={setKeys} looking={looking} onLooking={setLooking} data={data} driving={driving} touch={inputKind==='touch'} places={discoverable} discovered={discovered} challenges={challenges}
              quality={quality} tier={effectiveQuality} onQuality={(level)=>{setAutoTier(startingTier());setQuality(level)}} lighting={lighting} onLighting={setLighting} view={view} onView={(mode)=>{setView(mode);setSettingsOpen(false)}}
              sound={audio.enabled} volume={audio.volume} onSound={audio.toggle} onVolume={audio.setVolume} haptics={haptics} onHaptics={()=>setHaptics(v=>!v)}
              clashes={!peace} onClashes={()=>{multiplayer.setPeace(!peace);setPeaceShown(!peace)}}
              passengers={takesPassengers} onPassengers={()=>{multiplayer.setTakesPassengers(!takesPassengers);setTakesPassengers(!takesPassengers)}}
              performance={showPerformance} onPerformance={()=>{setMetrics(null);setShowPerformance(v=>!v)}} fullscreen={expanded} onFullscreen={()=>void toggleFullscreen()}
              onClip={canRecord()?()=>{setSettingsOpen(false);act('clip')}:undefined} onInvite={()=>{setSettingsOpen(false);setSocialPanel('invite')}} onBuild={()=>{setSettingsOpen(false);setSelected(undefined);setView('landscape');setBuilding({rate:1,delay:.3,skip:false})}}
              onPhoto={()=>{calm();setSettingsOpen(false);setPhotoMode(true)}} onRestart={()=>{recoverGraphics();setSettingsOpen(false)}} onReset={()=>{goTo();setSettingsOpen(false)}}
              weather={weather} onWeather={(next)=>{setWeather(next);remember('ssn-weather',next)}} flowing={flowing} onFlowing={()=>{remember('ssn-time',flowing?'still':'moving');setFlowing(!flowing)}}
              onJob={(id)=>{setTour(null);setSettingsOpen(false);if(driving)commands.current?.start(id);else{pendingJob.current=id;explore(true)}}}
              onTour={startTour}
              onPlace={(place)=>{setTour(null);if(driving)setNavigationTarget(place);else{setSelected(place.id);setView('landscape');setReset(v=>v+1)}setSettingsOpen(false)}}
              onTravel={(place)=>{setTour(null);setNavigationTarget(undefined);goTo(place);setSettingsOpen(false)}} onNotice={()=>{setSettingsOpen(false);setNoticeOpen(true)}} onLeave={()=>{setSettingsOpen(false);act('leave')}}/>}
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
