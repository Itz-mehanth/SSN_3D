import { useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import type { CampusData, Place } from './campus-scene'
import { DriveMap } from './drive-map'
import type { DriveAction, DriveControls, DriveReport } from './drive-scene'
import type { InputKind } from './input'
import type { Filmed } from './keepsake'
import { MovementStick } from './movement-stick'
import { DevelopmentTag } from './notice'
import { rideName } from './rides'
import { LifeHud } from './life/hud-life'

const icons = {
  back: <path d="m14 5-7 7 7 7" />,
  sound: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.500zM15.5 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11" />,
  mute: <path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500zM16 9.500l5 5m0-5-5 5" />,
  camera: <><path d="M4 8h3l1.5-2.500h7L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.2" /></>,
  jump: <path d="M12 19V6m-6 6 6-6 6 6" />,
  run: <><circle cx="15" cy="4.8" r="1.7" /><path d="m7 9.5 4-2 3.5 2-2.5 4.5 3.5 2.5-1 4.500M12 14l-2.5 3.500H5.500M14.5 9.500l2 2.500H20" /></>,
  punch: <path d="M6 11V8.500a1.8 1.8 0 0 1 3.6 0V7.800a1.8 1.8 0 0 1 3.6 0v.7a1.8 1.8 0 0 1 3.6 0V14c0 3-2 5-5 5h-1C8 19 6 17 6 14.500zm0 1h5.5" />,
  radio: <path d="M4 9.5h16v10H4zM7 9.5 16 5M8.5 14.5a1.7 1.7 0 1 0 0 .1M14 13h3.5M14 16h3.5" />,
  horn: <path d="M4 10v4h3l8 4V6l-8 4zm14-.5v5M21 8v8" />,
  hand: <><circle cx="12" cy="12" r="6.5" /><path d="M12 8.800v4M12 15.300v.1M3.5 7a10 10 0 0 0 0 10M20.5 7a10 10 0 0 1 0 10" /></>,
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

export type HudAction = 'interact' | 'camera' | 'horn' | 'map' | 'menu' | 'sound' | 'help' | 'punch' | 'run' | 'leave' | 'ignition' | 'talk' | 'job' | 'radio' | 'clip'

export function ExploreHud({ data, drive, places, near, controls, input, sound, sprint, filmed, travelled, target, blocked, company, act, onNotice, onStopNavigation }: {
  data: CampusData; drive: DriveReport; places: Place[]; near?: { place: Place; distance: number }
  controls: RefObject<DriveControls>; input: InputKind; sound: boolean; sprint: boolean; travelled: boolean
  /** What the clip button is doing; missing where the browser can't film. */
  filmed?: Filmed
  target?: { place: Place; distance: number; angle: number; job?: boolean }; blocked: boolean
  /** Who we ride with, who we could join, and who rides with us. */
  company?: { driver?: string; lift?: { name: string; thing: string }; riders: string[] }
  act: (action: HudAction) => void; onNotice: () => void; onStopNavigation: () => void
}) {
  const walking = drive.mode === 'walk', touch = input === 'touch', pad = input === 'pad'
  const car = !walking && (!drive.vehicle || drive.vehicle === 'car')
  const thing = rideName(walking ? drive.interactionVehicle : drive.vehicle, drive.body)
  const riding = Boolean(drive.riding), lift = walking && drive.lift ? company?.lift : undefined, riders = company?.riders ?? []
  const prompt = !drive.canEnter || drive.doorMoving ? null : drive.seat ? (drive.seat === 'free' ? 'Sit down' : 'Stand up') : lift ? `Get in ${lift.name}’s ${lift.thing}` : walking && !drive.interactionVehicle ? null : walking ? (drive.interactionVehicle === 'car' ? `Get in the ${thing}` : `Ride the ${thing}`) : (car ? 'Get out' : 'Get off')
  return (
    <div className="hud" data-input={input} data-mode={walking ? 'walk' : 'drive'} inert={blocked}>
      <div className="hud-top">
        <button type="button" className="hud-square" aria-label="Back to the campus view" title="Back to the campus view" onClick={() => act('leave')}><Icon name="back" /></button>
        <div className="hud-where">
          <strong>{near ? near.place.name : 'SSN campus'}</strong>
          <DevelopmentTag onOpen={onNotice} />
        </div>
      </div>
      <button type="button" className="hud-map" aria-label="Open the campus map" onClick={() => act('map')}>
        <DriveMap {...{ data, drive, places }} target={target?.place} />
        {!touch && <span><Key>M</Key> Map</span>}
      </button>

      <LifeHud input={input} angle={target?.job ? target.angle : 0} distance={target?.job ? target.distance : null} />
      {target && !target.job && <div className="hud-guide" role="status">
        <svg viewBox="0 0 32 32" style={{ transform: `rotate(${target.angle}rad)` }} aria-hidden="true"><path d="M16 4 26 26 16 21 6 26Z" /></svg>
        <span><strong>{target.place.name}</strong>{target.distance <= 22 ? 'You have arrived' : `${Math.round(target.distance / 5) * 5} m away`}</span>
        <button type="button" aria-label="Stop guiding me" onClick={onStopNavigation}>×</button>
      </div>}

      {!walking && <div className="hud-speed">
        <strong data-testid="drive-speed">{drive.speed}</strong><span>km/h</span>
        <i style={{ transform: `scaleX(${Math.min(1, drive.speed / (drive.topSpeed ?? 45))})` }} />
        {drive.ignition === false && <em>Engine off</em>}
      </div>}
      {(riding || riders.length > 0) && <p className="hud-company" role="status">{riding ? `Riding with ${company?.driver ?? 'a friend'}` : `With you: ${riders.slice(0, 3).join(', ')}${riders.length > 3 ? ` and ${riders.length - 3} more` : ''}`}</p>}
      {(drive.energy ?? 100) < 100 && <div className="hud-energy" role="meter" aria-label="Stamina" aria-valuenow={drive.energy} aria-valuemin={0} aria-valuemax={100} data-low={drive.energy! < 35}><i style={{ transform: `scaleX(${drive.energy! / 100})` }} /></div>}
      <span className="sr-only" data-testid="drive-distance">{drive.distance.toFixed(1)} m traveled</span>

      {prompt && !touch && <button type="button" className="hud-prompt" onClick={() => act('interact')}><Key>{pad ? 'Y' : 'E'}</Key>{prompt}</button>}

      {!touch && <div className="hud-keys">
        {travelled ? <button type="button" onClick={() => act('help')}><Key>{pad ? 'Start' : 'H'}</Key> Controls</button> : pad ? <>
          {!riding && <span><Key>L</Key> {walking ? 'Move' : 'Steer'}</span>}<span><Key>R</Key> Look</span>
          {riding ? null : walking ? <span><Key>A</Key> Jump</span> : <><span><Key>RT</Key> Go</span><span><Key>LT</Key> Brake</span><span><Key>X</Key> Horn</span></>}
        </> : <>
          {!riding && <span><Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key> {walking ? 'Move' : 'Drive'}</span>}
          {riding ? null : walking ? <><span><Key>Shift</Key> Run</span><span><Key>Space</Key> Jump</span></> : <><span><Key>Space</Key> {car ? 'Handbrake' : 'Brake'}</span><span><Key>G</Key> {drive.vehicle === 'bicycle' ? 'Bell' : 'Horn'}</span>{car && <span><Key>Q</Key> Radio</span>}</>}
          <span>Drag to look</span>
          <button type="button" onClick={() => act('help')}><Key>H</Key> All controls</button>
        </>}
      </div>}

      {touch && <div className="hud-touch" aria-label="On-screen controls">
        {walking ? <MovementStick controls={controls} /> : riding ? <span /> : <SteeringPad controls={controls} />}
        <div className="hud-actions">
          {prompt && <button type="button" className="hud-enter" onClick={() => act('interact')}>{prompt}</button>}
          {walking ? <div>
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
        <button type="button" className="hud-square" aria-label={sound ? 'Mute sound' : 'Turn sound on'} title={sound ? 'Mute sound (N)' : 'Turn sound on (N)'} aria-pressed={sound} onClick={() => act('sound')}><Icon name={sound ? 'sound' : 'mute'} /></button>
        {filmed && <button type="button" className="hud-square hud-clip" data-state={filmed} disabled={filmed === 'saving'} aria-label={filmed === 'filming' ? 'Stop filming' : filmed === 'saving' ? 'Making your clip' : 'Save a clip'} title="Save a clip (V)" onClick={() => act('clip')}><i aria-hidden="true" /></button>}
        <button type="button" className="hud-square hud-camera" aria-label="Change camera" title="Change camera (C)" onClick={() => act('camera')}><Icon name="camera" /></button>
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

const sets: { title: string; rows: [string[], string][] }[] = [
  { title: 'On foot', rows: [[['W', 'A', 'S', 'D'], 'Move, or use the arrow keys'], [['Shift'], 'Run'], [['Space'], 'Jump'], [['E'], 'Sit on a chair or bench, get in or ride something nearby, or join someone who has stopped for you'], [['T'], 'Talk to someone'], [['F'], 'Punch, also other players'], [['B'], 'Wave, dance and other gestures']] },
  { title: 'Driving and riding', rows: [[['W'], 'Go'], [['S'], 'Brake, then reverse. It works on two wheels too'], [['A', 'D'], 'Steer'], [['Space'], 'Handbrake, or brake on two wheels'], [['G'], 'Horn or bell'], [['Q'], 'Next radio station'], [['I'], 'Motorcycle engine on or off'], [['E'], 'Get out, also as a passenger']] },
  { title: 'Anywhere', rows: [[['Drag'], 'Look around'], [['Scroll'], 'Move the camera closer or away'], [['C'], 'Change camera'], [['V'], 'Save a clip of what just happened'], [['J'], 'Start or stop a job'], [['M'], 'Map'], [['N'], 'Sound on or off'], [['Enter'], 'Chat with people nearby'], [['R'], 'Go back to the start'], [['H'], 'These controls'], [['Esc'], 'Close, or open the menu']] },
  { title: 'Game controller', rows: [[['Left stick'], 'Move or steer'], [['Right stick'], 'Look around'], [['RT', 'LT'], 'Go and brake'], [['A'], 'Jump, or brake'], [['B'], 'Handbrake'], [['X'], 'Horn'], [['Y'], 'Get in or out, sit or stand'], [['RB'], 'Change camera']] },
]
export function ControlsList({ touch }: { touch: boolean }) {
  return <div className="menu-controls">
    {touch && <section><h3>Touch</h3><dl>
      <div><dt>Left circle</dt><dd>Move. Push further to walk faster.</dd></div><div><dt>Left bar</dt><dd>Slide to steer while driving.</dd></div>
      <div><dt>Go and Brake</dt><dd>Hold Brake after stopping to reverse.</dd></div><div><dt>Red dot</dt><dd>Film a clip, up to 15 seconds. Tap again to stop.</dd></div><div><dt>Drag anywhere</dt><dd>Look around. Pinch to move the camera.</dd></div>
    </dl></section>}
    {sets.map((set) => <section key={set.title}><h3>{set.title}</h3><dl>{set.rows.map(([keys, what]) => <div key={what}><dt>{keys.map((k) => <Key key={k}>{k}</Key>)}</dt><dd>{what}</dd></div>)}</dl></section>)}
  </div>
}
