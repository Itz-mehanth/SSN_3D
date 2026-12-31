import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import type { CampusData, Place } from './campus-scene'
import { DriveMap } from './drive-map'
import type { DriveAction, DriveControls, DriveReport } from './drive-scene'
import type { InputKind } from './input'
import type { Filmed } from './keepsake'
import { MovementStick } from './movement-stick'
import { DevelopmentTag } from './notice'
import { rideName } from './rides'
import { arrival } from './wayfinding/store'
import { bindable, canBind, defaultBindings, keyName, modeOf, modes, rebind, type Bindable, type Bindings, type LookSettings, type Mode } from './play-model'
import { LifeHud } from './life/hud-life'

const icons = {
  back: <path d="m14 5-7 7 7 7" />,
  sound: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />,
  mute: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5m0-5-5 5" />,
  camera: <><path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.2" /></>,
  walk: <><circle cx="12.5" cy="4.5" r="1.8" /><path d="m12 9-3 3v3M12 9l-.5 5.5 3 2.5.5 4M11.5 14.5 9 21M12 9l2.5 2.5H17" /></>,
  cycle: <><circle cx="6" cy="16" r="3.8" /><circle cx="18" cy="16" r="3.8" /><path d="M6 16 9.5 9H15l3 7M9.5 9l3 7H6M15 9l-2.5 7M8 7h3M14.5 6.5H17" /></>,
  car: <path d="M3.5 16.5v-4L6 7.5h12l2.5 5v4zM3.5 12.5h17M6.5 16.5v2M17.5 16.5v2M7 14.6h.1M17 14.6h.1" />,
  drone: <><path d="M9 11h6v3H9zM9 11 6 8.5M15 11l3-2.5M9 14l-2 3M15 14l2 3M2.5 7.5h7M14.5 7.5h7" /></>,
  down: <path d="M12 5v13m-6-6 6 6 6-6" />,
  jump: <path d="M12 19V6m-6 6 6-6 6 6" />,
  run: <><circle cx="15" cy="4.8" r="1.7" /><path d="m7 9.5 4-2 3.5 2-2.5 4.5 3.5 2.5-1 4.5M12 14l-2.5 3.5H5.5M14.5 9.5l2 2.5H20" /></>,
  punch: <path d="M6 11V8.5a1.8 1.8 0 0 1 3.6 0V7.8a1.8 1.8 0 0 1 3.6 0v.7a1.8 1.8 0 0 1 3.6 0V14c0 3-2 5-5 5h-1C8 19 6 17 6 14.5zm0 1h5.5" />,
  radio: <path d="M4 9.5h16v10H4zM7 9.5 16 5M8.5 14.5a1.7 1.7 0 1 0 0 .1M14 13h3.5M14 16h3.5" />,
  horn: <path d="M4 10v4h3l8 4V6l-8 4zm14-.5v5M21 8v8" />,
  hand: <><circle cx="12" cy="12" r="6.5" /><path d="M12 8.8v4M12 15.3v.1M3.5 7a10 10 0 0 0 0 10M20.5 7a10 10 0 0 1 0 10" /></>,
}
export function Icon({ name }: { name: keyof typeof icons }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>
}
const Key = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>

/** Slides sideways for proportional steering, which two arrow buttons cannot give. */
function SteeringPad({ controls }: { controls: RefObject<DriveControls> }) {
  const pointer = useRef<number | null>(null)
  const [at, setAt] = useState(0)
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const value = Math.max(-1, Math.min(1, (event.clientX - box.left - box.width / 2) / (box.width * 0.36)))
    setAt(value)
    controls.current.steer = Math.abs(value) < 0.07 ? 0 : -Math.sign(value) * Math.abs(value) ** 1.35
  }
  const release = () => { pointer.current = null; setAt(0); controls.current.steer = undefined }
  return <div className="hud-steer" role="group" aria-label="Steering, slide left or right"
    onPointerDown={(event) => { if (pointer.current !== null) return; event.preventDefault(); pointer.current = event.pointerId; event.currentTarget.setPointerCapture(event.pointerId); move(event) }}
    onPointerMove={(event) => { if (pointer.current === event.pointerId) move(event) }}
    onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg><span style={{ transform: `translateX(${at * 46}px)` }} /><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 6 6 6-6 6" /></svg>
  </div>
}

function Hold({ label, action, controls, className = '', children }: { label: string; action: DriveAction; controls: RefObject<DriveControls>; className?: string; children: ReactNode }) {
  const end = (event: PointerEvent) => { controls.current.touches.delete(event.pointerId) }
  return <button type="button" aria-label={label} className={`hud-round ${className}`}
    onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); controls.current.touches.set(event.pointerId, action) }}
    onLostPointerCapture={end} onPointerCancel={end} onPointerUp={end}>{children}</button>
}

export type HudAction = 'food' | 'interact' | 'camera' | 'horn' | 'map' | 'menu' | 'sound' | 'help' | 'punch' | 'run' | 'leave' | 'ignition' | 'talk' | 'job' | 'radio' | 'clip' | 'photo' | Mode

const modeNames: Record<Mode, string> = { walk: 'Walk', cycle: 'Cycle', car: 'Drive', drone: 'Drone' }
/** One slot for each way of getting about, like the quick bar of a game. */
function ModeBar({ now, keys, act }: { now?: Mode; keys?: Bindings; act: (action: HudAction) => void }) {
  return <div className="hud-modes" role="group" aria-label="How to get about">
    {modes.map((mode) => <button key={mode} type="button" aria-pressed={now === mode} onClick={() => act(mode)}>{keys && <Key>{keyName(keys[mode])}</Key>}<Icon name={mode} /><span>{modeNames[mode]}</span></button>)}
  </div>
}

export function ExploreHud({ data, drive, places, near, controls, input, keys, captured, sound, sprint, filmed, travelled, target, blocked, company, act, onNotice, onStopNavigation }: {
  data: CampusData; drive: DriveReport; places: Place[]; near?: { place: Place; distance: number }
  controls: RefObject<DriveControls>; input: InputKind; keys: Bindings; captured: boolean; sound: boolean; sprint: boolean; travelled: boolean
  /** What the clip button is doing; missing where the browser can't film. */
  filmed?: Filmed
  target?: { place: Place; distance: number; angle: number; job?: boolean; /** Set when the distance is along a route. */ by?: 'path' | 'road'; short?: boolean }; blocked: boolean
  /** Who we ride with, who we could join, and who rides with us. */
  company?: { driver?: string; lift?: { name: string; thing: string }; riders: string[] }
  act: (action: HudAction) => void; onNotice: () => void; onStopNavigation: () => void
}) {
  const [modesOpen, setModesOpen] = useState(false)
  const k = (id: Bindable) => keyName(keys[id]), flying = drive.drone !== undefined, mode = modeOf(drive)
  const walking = drive.mode === 'walk', touch = input === 'touch', pad = input === 'pad'
  const car = !walking && (!drive.vehicle || drive.vehicle === 'car')
  const thing = rideName(walking ? drive.interactionVehicle : drive.vehicle, drive.body)
  const riding = Boolean(drive.riding), lift = walking && drive.lift ? company?.lift : undefined, riders = company?.riders ?? []
  const prompt = flying || !drive.canEnter || drive.doorMoving ? null : drive.seat ? (drive.seat === 'free' ? 'Sit down' : 'Stand up') : lift ? `Get in ${lift.name}’s ${lift.thing}` : walking && !drive.interactionVehicle ? null : walking ? (drive.interactionVehicle === 'car' ? `Get in the ${thing}` : `Ride the ${thing}`) : (car ? 'Get out' : 'Get off')
  return (
    <div className="hud" data-input={input} data-mode={flying ? 'drone' : walking ? 'walk' : 'drive'} inert={blocked}>
      <div className="hud-top">
        <button type="button" className="hud-square" aria-label="Back to the campus view" title="Back to the campus view" onClick={() => act('leave')}><Icon name="back" /></button>
        <div className="hud-where">
          <strong>{near ? near.place.name : 'SSN campus'}</strong>
          <DevelopmentTag onOpen={onNotice} />
        </div>
      </div>
      <button type="button" className="hud-map" aria-label="Open the campus map" onClick={() => act('map')}>
        <DriveMap {...{ data, drive, places }} target={target?.place} />
        {!touch && <span><Key>{k('map')}</Key> Map</span>}
      </button>

      {captured && (walking || flying) && <i className="hud-dot" aria-hidden="true" />}
      <LifeHud keys={keys} input={input} angle={target?.job ? target.angle : 0} distance={target?.job ? target.distance : null} />
      {target && !target.job && <div className="hud-guide" role="status">
        <svg viewBox="0 0 32 32" style={{ transform: `rotate(${target.angle}rad)` }} aria-hidden="true"><path d="M16 4 26 26 16 21 6 26Z" /></svg>
        <span><strong>{target.place.name}</strong>{target.distance <= (target.by ? arrival : 22) ? (target.short ? 'As near as the ground allows' : 'You have arrived') : `${Math.round(target.distance / 5) * 5} m ${target.by ? `by ${target.by}` : 'away'}`}</span>
        <button type="button" aria-label="Stop guiding me" onClick={onStopNavigation}>×</button>
      </div>}

      {flying && <div className="hud-speed hud-height"><strong data-testid="drone-height">{drive.drone}</strong><span>m up</span><em>{drive.speed} km/h</em></div>}
      {!walking && <div className="hud-speed">
        <strong data-testid="drive-speed">{drive.speed}</strong><span>km/h</span>
        <i style={{ transform: `scaleX(${Math.min(1, drive.speed / (drive.topSpeed ?? 45))})` }} />
        {drive.vehicle !== 'bicycle' && drive.ignition === false && <em>Engine off</em>}
      </div>}
      {(riding || riders.length > 0) && <p className="hud-company" role="status">{riding ? `Riding with ${company?.driver ?? 'a friend'}` : `With you: ${riders.slice(0, 3).join(', ')}${riders.length > 3 ? ` and ${riders.length - 3} more` : ''}`}</p>}
      {(drive.energy ?? 100) < 100 && <div className="hud-energy" role="meter" aria-label="Stamina" aria-valuenow={drive.energy} aria-valuemin={0} aria-valuemax={100} data-low={drive.energy! < 35}><i style={{ transform: `scaleX(${drive.energy! / 100})` }} /></div>}
      <span className="sr-only" data-testid="drive-distance">{drive.distance.toFixed(1)} m traveled</span>

      {prompt && !touch && <button type="button" className="hud-prompt" onClick={() => act('interact')}><Key>{pad ? 'Y' : k('interact')}</Key>{prompt}</button>}

      {flying && !touch && (drive.drone ?? 0) < 12 && <p className="hud-prompt" role="status"><Key>{pad ? 'A' : k('brake')}</Key>Hold to go higher, or look up and fly</p>}
      {!touch && <div className="hud-keys">
        {travelled ? <button type="button" onClick={() => act('help')}><Key>{pad ? 'Start' : k('help')}</Key> Controls</button> : pad ? <>
          {!riding && <span><Key>L</Key> {walking ? 'Move' : 'Steer'}</span>}<span><Key>R</Key> Look</span>
          {riding ? null : flying ? <><span><Key>A</Key> Up</span><span><Key>B</Key> Down</span></> : walking ? <span><Key>A</Key> Jump</span> : <><span><Key>RT</Key> Go</span><span><Key>LT</Key> Brake</span><span><Key>X</Key> Horn</span></>}
        </> : <>
          {!riding && <span><Key>{k('forward')}</Key><Key>{k('left')}</Key><Key>{k('reverse')}</Key><Key>{k('right')}</Key> {flying ? 'Fly where you look' : walking ? 'Move' : car ? 'Drive' : 'Ride'}</span>}
          {riding ? null : flying ? <><span><Key>{k('brake')}</Key> Up</span><span><Key>{k('handbrake')}</Key> Down</span><span><Key>{k('sprint')}</Key> Fast</span><span><Key>{k('camera')}</Key> Drone’s eye</span></> : walking ? <><span><Key>{k('sprint')}</Key> Run</span><span><Key>{k('brake')}</Key> Jump</span></> : <><span><Key>{k('brake')}</Key> {car ? 'Handbrake' : 'Brake'}</span><span><Key>{k('horn')}</Key> {drive.vehicle === 'bicycle' ? 'Bell' : 'Horn'}</span>{car && <span><Key>{k('radio')}</Key> Radio</span>}</>}
          <span>{captured ? <><Key>Esc</Key> Free the mouse</> : 'Click to look with the mouse'}</span>
          <button type="button" onClick={() => act('help')}><Key>{k('help')}</Key> All controls</button>
        </>}
      </div>}

      {!riding && !touch && <ModeBar now={mode} keys={pad ? undefined : keys} act={act} />}
      {!riding && touch && modesOpen && <ModeBar now={mode} act={(m) => { setModesOpen(false); act(m) }} />}

      {touch && <div className="hud-touch" aria-label="On-screen controls">
        {walking ? <MovementStick controls={controls} /> : riding ? <span /> : <SteeringPad controls={controls} />}
        <div className="hud-actions">
          {prompt && <button type="button" className="hud-enter" onClick={() => act('interact')}>{prompt}</button>}
          {flying ? <div>
            <button type="button" className="hud-round small" aria-label={sprint ? 'Fly slower' : 'Fly fast'} aria-pressed={sprint} onClick={() => act('run')}><Icon name="run" /></button>
            <Hold label="Fly down" action="handbrake" controls={controls}><Icon name="down" /></Hold>
            <Hold label="Fly up" action="brake" controls={controls} className="big"><Icon name="jump" /></Hold>
          </div> : walking ? <div>
            <button type="button" className="hud-round small" aria-label="Punch" onClick={() => act('punch')}><Icon name="punch" /></button>
            <button type="button" className="hud-round" aria-label={sprint ? 'Stop running' : 'Run'} aria-pressed={sprint} onClick={() => act('run')}><Icon name="run" /></button>
            <Hold label="Jump" action="brake" controls={controls} className="big"><Icon name="jump" /></Hold>
          </div> : riding ? null : <div>
            <button type="button" className="hud-round small" aria-label={drive.vehicle === 'bicycle' ? 'Bell' : 'Horn'} onPointerDown={() => act('horn')}><Icon name="horn" /></button>
            {car && <button type="button" className="hud-round small" aria-label="Next radio station" onClick={() => act('radio')}><Icon name="radio" /></button>}
            {car && <Hold label="Handbrake" action="handbrake" controls={controls} className="small"><Icon name="hand" /></Hold>}
            <Hold label="Brake and reverse" action="reverse" controls={controls} className="brake">Brake</Hold>
            <Hold label="Accelerate" action="forward" controls={controls} className="go">Go</Hold>
          </div>}
        </div>
      </div>}

      <div className="hud-side">
        <button type="button" className="hud-square" aria-label={sound ? 'Mute sound' : 'Turn sound on'} title={`${sound ? 'Mute sound' : 'Turn sound on'} (${k('sound')})`} aria-pressed={sound} onClick={() => act('sound')}><Icon name={sound ? 'sound' : 'mute'} /></button>
        {filmed && <button type="button" className="hud-square hud-clip" data-state={filmed} disabled={filmed === 'saving'} aria-label={filmed === 'filming' ? 'Stop filming' : filmed === 'saving' ? 'Making your clip' : 'Save a clip'} title={`Save a clip (${k('clip')})`} onClick={() => act('clip')}><i aria-hidden="true" /></button>}
        <button type="button" className="hud-square hud-camera" aria-label="Change camera" title={`Change camera (${k('camera')})`} onClick={() => act('camera')}><Icon name="camera" /></button>
        {touch && !riding && <button type="button" className="hud-square" aria-label="Walk, cycle, drive or fly" aria-expanded={modesOpen} onClick={() => setModesOpen(!modesOpen)}><Icon name={mode ?? 'walk'} /></button>}
      </div>
    </div>
  )
}

export function BigMap({ data, drive, places, target, onPick, onTravel, onClose }: {
  data: CampusData; drive: DriveReport; places: Place[]; target?: Place
  onPick: (place?: Place) => void; onTravel: (place: Place) => void; onClose: () => void
}) {
  return <div className="hud-bigmap" role="dialog" aria-label="Campus map">
    <header><h2>Campus map</h2><p>{target ? target.name : 'Choose a place to be guided there.'}</p>
      {target && <><button type="button" className="ui-primary" onClick={onClose}>Guide me</button><button type="button" className="ui-quiet" onClick={() => onTravel(target)}>Jump there</button></>}
      <button type="button" className="ui-close" aria-label="Close map" onClick={onClose}>×</button></header>
    <DriveMap {...{ data, drive, places, target, onPick }} full />
  </div>
}

const groups: [string, Bindable[]][] = [
  ['Move', ['forward', 'reverse', 'left', 'right', 'sprint', 'brake', 'handbrake', 'interact', 'punch']],
  ['Get about', ['walk', 'cycle', 'car', 'drone']],
  ['Look', ['camera', 'behind', 'photo', 'clip']],
  ['On the way', ['horn', 'radio', 'ignition', 'talk', 'job', 'map', 'sound', 'help']],
]
const fixedKeys: { title: string; rows: [string[], string][] }[] = [
  { title: 'Mouse', rows: [[['Click'], 'Look around by moving the mouse. After that, click to punch'], [['Right button'], 'Hold to look closer'], [['Scroll'], 'Move the camera closer or away'], [['Drag'], 'Look around without handing over the mouse']] },
  { title: 'Always the same', rows: [[['Arrows'], 'Move, the same as the letters'], [['Enter'], 'Chat with people nearby'], [['B'], 'Wave, dance and other gestures'], [['R'], 'Go back to the start'], [['Esc'], 'Free the mouse and open the menu']] },
  { title: 'Game controller', rows: [[['Left stick'], 'Move, steer or fly. Press it to run'], [['Right stick'], 'Look around. Press it to look behind'], [['RT', 'LT'], 'Go and brake. In the air, up and down. On foot, punch and look closer'], [['A'], 'Jump, brake or fly up'], [['B'], 'Handbrake, or fly down'], [['X'], 'Horn, or punch on foot'], [['Y'], 'Get in or out'], [['RB'], 'Change camera'], [['↑', '→', '↓', '←'], 'Walk, cycle, drive, drone']] },
]
export function ControlsList({ touch, keys, onKeys, looking, onLooking }: { touch: boolean; keys: Bindings; onKeys: (keys: Bindings) => void; looking: LookSettings; onLooking: (look: LookSettings) => void }) {
  const [asking, setAsking] = useState<Bindable>()
  const [refused, setRefused] = useState(false)
  useEffect(() => {
    if (!asking) return
    // Heard before anything else, so choosing Escape or M does not also close the menu or open the map.
    const hear = (event: KeyboardEvent) => {
      event.preventDefault(); event.stopImmediatePropagation()
      if (event.code === 'Escape') { setAsking(undefined); return }
      if (!canBind(event.code)) { setRefused(true); return }
      onKeys(rebind(keys, asking, event.code)); setAsking(undefined)
    }
    window.addEventListener('keydown', hear, true)
    return () => window.removeEventListener('keydown', hear, true)
  }, [asking, keys, onKeys])
  const label = (id: Bindable) => bindable.find(([b]) => b === id)![1]
  return <div className="menu-controls">
    {touch && <section><h3>Touch</h3><dl>
      <div><dt>Left circle</dt><dd>Move, or fly. Push further to go faster.</dd></div><div><dt>Left bar</dt><dd>Slide to steer while driving.</dd></div>
      <div><dt>Go and Brake</dt><dd>Hold Brake after stopping to reverse.</dd></div><div><dt>Person or car</dt><dd>Choose to walk, cycle, drive or fly the drone.</dd></div><div><dt>Red dot</dt><dd>Film a clip, up to 15 seconds. Tap again to stop.</dd></div><div><dt>Drag anywhere</dt><dd>Look around. Pinch to move the camera.</dd></div>
    </dl></section>}
    <section><h3>Mouse and sticks</h3>
      <label className="menu-range">Mouse speed<input type="range" min="0.2" max="3" step="0.1" value={looking.sensitivity} onChange={(e) => onLooking({ ...looking, sensitivity: Number(e.target.value) })} /></label>
      <button type="button" role="switch" aria-checked={looking.invert} className="menu-switch" onClick={() => onLooking({ ...looking, invert: !looking.invert })}>Turn up and down around<i aria-hidden="true" /></button>
    </section>
    <p>Choose a key to change it.</p>
    {groups.map(([title, ids]) => <section key={title}><h3>{title}</h3><dl>{ids.map((id) => <div key={id}><dt><button type="button" className="menu-key" aria-label={`${label(id)}: ${keyName(keys[id])}. Change key`} data-asking={asking === id} onClick={() => { setRefused(false); setAsking(asking === id ? undefined : id) }}>{asking === id ? 'Press a key' : keyName(keys[id])}</button></dt><dd>{label(id)}{asking === id && refused && <em role="alert"> That key is taken by the menu, chat or browser.</em>}</dd></div>)}</dl></section>)}
    <button type="button" className="menu-link" onClick={() => { setAsking(undefined); onKeys(defaultBindings) }}>Put all keys back as they were</button>
    {fixedKeys.map((set) => <section key={set.title}><h3>{set.title}</h3><dl>{set.rows.map(([names, what]) => <div key={what}><dt>{names.map((name) => <Key key={name}>{name}</Key>)}</dt><dd>{what}</dd></div>)}</dl></section>)}
  </div>
}
