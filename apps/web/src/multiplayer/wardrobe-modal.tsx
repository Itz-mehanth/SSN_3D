import { Suspense, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { rideIds, rides, type RideId } from '../rides'
import { PlayerCharacter, type PlayerPose } from '../player-character'
import {
  AVATAR_OPTIONS,
  KENNEY_SKIN_OPTIONS,
  validateDisplayName,
  type PlayerAppearance,
  bodyFor,
  CAR_PALETTE,
  SHIRT_PALETTE,
} from './types'

function PreviewOrbit() {
  const { camera, gl } = useThree()
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement)
    controls.target.set(0, 0.9, 0)
    controls.enablePan = false
    controls.enableZoom = false
    controls.minPolarAngle = Math.PI / 3
    controls.maxPolarAngle = Math.PI / 2
    controls.update()
    return () => controls.dispose()
  }, [camera, gl])
  return null
}

function PreviewLoading({ onLoading }: { onLoading: (loading: boolean) => void }) {
  useEffect(() => { onLoading(true) }, [onLoading])
  return null
}

function PreviewReady({ onLoading }: { onLoading: (loading: boolean) => void }) {
  useEffect(() => { onLoading(false) }, [onLoading])
  return null
}

function PreviewStage({ appearance }: { appearance: PlayerAppearance }) {
  const pose = useRef<PlayerPose>({ x: 0, y: 0, z: 0, yaw: 0, speed: 0 })
  useFrame(({ clock }) => {
    pose.current = { x: 0, y: 0, z: 0, yaw: Math.sin(clock.elapsedTime * 0.4) * 0.25, speed: 0 }
  })
  return (
    <>
      <ambientLight intensity={1.1} />
      <directionalLight position={[3, 5, 4]} intensity={1.4} />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01}>
        <circleGeometry args={[1.05, 32]} />
        <meshStandardMaterial color="#b9cbe0" roughness={0.95} />
      </mesh>
      <PlayerCharacter
        preview
        pose={pose}
        avatar={appearance.avatar}
        skinId={appearance.skin}
        shirtColor={appearance.shirtColor}
      />
      <PreviewOrbit />
    </>
  )
}

export function WardrobeModal({
  initial,
  onboarding,
  ride,
  onRide,
  onSave,
  onClose,
}: {
  initial: PlayerAppearance
  onboarding: boolean
  ride: RideId
  onRide: (ride: RideId) => void
  /** Resolves to a reason when the server turns the card down. */
  onSave: (next: PlayerAppearance) => Promise<string | undefined>
  onClose: () => void
}) {
  const [draft, setDraft] = useState<PlayerAppearance>(initial)
  const [nextRide, setNextRide] = useState(ride)
  const [loading, setLoading] = useState(true)
  const [nameError, setNameError] = useState<string | null>(null)

  const submit = async () => {
    const check = validateDisplayName(draft.name)
    if (!check.ok) {
      setNameError(check.error)
      return
    }
    setNameError(null)
    onRide(nextRide)
    setNameError((await onSave({ ...draft, name: check.value })) ?? null)
  }

  const colours = (label: string, value: string, options: string[], onPick: (colour: string) => void) => <fieldset className="dress-field">
    <legend>{label}</legend>
    <div className="dress-colours">{options.map((colour) => <button key={colour} type="button" aria-label={`Colour ${colour}`} aria-pressed={value.toLowerCase() === colour} style={{ background: colour }} onClick={() => onPick(colour)} />)}</div>
  </fieldset>
  const choice = <T extends string>(label: string, value: T, options: { id: T; label: string }[], onPick: (id: T) => void) => <fieldset className="dress-field">
    <legend>{label}</legend>
    <div className="dress-choices">{options.map((o) => <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onPick(o.id)}>{o.label}</button>)}</div>
  </fieldset>
  return (
    <div className="dress-shade" role="dialog" aria-modal="true" aria-label={onboarding ? 'Choose your character' : 'Your character and ride'} onKeyDown={(event) => { if (event.key === 'Escape') onClose(); event.stopPropagation() }}>
      <form className="dress" onSubmit={(event) => { event.preventDefault(); void submit() }}>
        <div className="dress-stage" aria-label="Your character. Drag to turn.">
          <Canvas camera={{ position: [0, 1.15, 3.5], fov: 37 }} dpr={[1, 1.75]} gl={{ alpha: true }}>
            <Suspense key={`${draft.avatar}:${draft.skin}`} fallback={<PreviewLoading onLoading={setLoading} />}>
              <PreviewStage appearance={draft} />
              <PreviewReady onLoading={setLoading} />
            </Suspense>
          </Canvas>
          {loading && <span role="status">Loading character</span>}
        </div>
        <div className="dress-form">
          <h2>{onboarding ? 'Who are you today?' : 'Your character and ride'}</h2>
          <label className="dress-field"><span>Name other people see</span>
            <input value={draft.name} maxLength={20} autoComplete="nickname" aria-invalid={Boolean(nameError)} onChange={(e) => { setDraft((d) => ({ ...d, name: e.target.value })); setNameError(null) }} />
            {nameError && <small role="alert">{nameError}</small>}
          </label>
          {choice('Outfit', draft.skin, KENNEY_SKIN_OPTIONS, (skin) => setDraft((d) => ({ ...d, skin, avatar: bodyFor(skin) })))}
          {colours('Outfit colour', draft.shirtColor, SHIRT_PALETTE, (shirtColor) => setDraft((d) => ({ ...d, shirtColor })))}
          {choice('Build', draft.avatar, AVATAR_OPTIONS, (avatar) => setDraft((d) => ({ ...d, avatar })))}
          {choice('Ride', nextRide, rideIds.map((id) => ({ id, label: rides[id].label })), setNextRide)}
          {nextRide === 'hatch' && colours('Car colour', draft.carColor, CAR_PALETTE, (carColor) => setDraft((d) => ({ ...d, carColor })))}
          {!onboarding && <label className="dress-field"><span>About you, optional</span>
            <input value={draft.bio} maxLength={140} placeholder="Department and batch, for example" onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))} /></label>}
          <div className="dress-actions"><button type="submit" className="ui-primary">{onboarding ? 'Enter the campus' : 'Save'}</button><button type="button" className="ui-quiet" onClick={onClose}>{onboarding ? 'Skip' : 'Cancel'}</button></div>
        </div>
      </form>
    </div>
  )
}
