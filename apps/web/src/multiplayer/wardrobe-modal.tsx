import { Suspense, useEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { PlayerCharacter, type PlayerPose } from '../player-character'
import {
  AVATAR_OPTIONS,
  KENNEY_SKIN_OPTIONS,
  validateDisplayName,
  type PlayerAppearance,
} from './types'

const ACCENT_COLORS = ['#42677d', '#3e6e58', '#8d5b4c', '#5b567a', '#356a75', '#7e693c']
const CAR_COLORS = ['#c93b32', '#2f6b88', '#3c7a57', '#c78a2c', '#5d4d7a', '#485966']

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
        <meshStandardMaterial color="#e8e3f4" roughness={0.95} />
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
  onSave,
  onClose,
}: {
  initial: PlayerAppearance
  onboarding: boolean
  onSave: (next: PlayerAppearance) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<PlayerAppearance>(initial)
  const [loading, setLoading] = useState(true)
  const [nameError, setNameError] = useState<string | null>(null)

  const submit = () => {
    const check = validateDisplayName(draft.name)
    if (!check.ok) {
      setNameError(check.error)
      return
    }
    setNameError(null)
    onSave({ ...draft, name: check.value })
  }

  return (
    <div className="ssn-modal-backdrop" role="dialog" aria-modal="true" aria-label={onboarding ? 'Welcome to SSN World' : 'Character wardrobe'}>
      <div className="ssn-wardrobe-card">
        <div className="ssn-wardrobe-head">
          <div>
            <span className="ssn-kicker">{onboarding ? 'WELCOME TO SSN WORLD' : 'WARDROBE & PROFILE'}</span>
            <h2>{onboarding ? 'Create your explorer' : 'Customize appearance'}</h2>
          </div>
          {!onboarding && (
            <button type="button" className="ssn-close-btn" aria-label="Close wardrobe" onClick={onClose}>
              ×
            </button>
          )}
        </div>

        <div className="ssn-wardrobe-body">
          <div className="ssn-wardrobe-preview" aria-label="3D character preview (drag to rotate)">
            <Canvas camera={{ position: [0, 1.35, 2.75], fov: 40 }} dpr={[1, 1.5]}>
              <Suspense key={`${draft.avatar}:${draft.skin}`} fallback={<PreviewLoading onLoading={setLoading} />}>
                <PreviewStage appearance={draft} />
                <PreviewReady onLoading={setLoading} />
              </Suspense>
            </Canvas>
            {loading ? (
              <div role="status" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, background: 'linear-gradient(160deg, #eee9f7, #e6f0eb)', color: '#514765', pointerEvents: 'none' }}>
                <progress aria-label="Loading character" style={{ width: 96, height: 5, accentColor: '#8c79bb' }} />
                <strong style={{ fontSize: 13 }}>Loading character…</strong>
              </div>
            ) : <span className="ssn-preview-hint">Drag to rotate</span>}
          </div>

          <div className="ssn-wardrobe-form">
            <label className="ssn-form-field">
              <span>Display name</span>
              <input
                value={draft.name}
                maxLength={20}
                placeholder="Your campus name"
                onChange={(e) => {
                  setDraft((d) => ({ ...d, name: e.target.value }))
                  setNameError(null)
                }}
              />
              {nameError && <small className="ssn-field-error" role="alert">{nameError}</small>}
            </label>

            <label className="ssn-form-field">
              <span>Bio (optional)</span>
              <input
                value={draft.bio}
                maxLength={140}
                placeholder="CSE '27 · Exploring campus"
                onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))}
              />
            </label>

            <div className="ssn-form-field">
              <span>Character model</span>
              <div className="ssn-chip-row">
                {AVATAR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="ssn-chip"
                    aria-pressed={draft.avatar === opt.id}
                    onClick={() => setDraft((d) => ({ ...d, avatar: opt.id }))}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {draft.avatar !== 'casual-hoodie' ? (
              <div className="ssn-form-field">
                <span>Outfit skin</span>
                <div className="ssn-chip-row">
                  {KENNEY_SKIN_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className="ssn-chip"
                      aria-pressed={draft.skin === opt.id}
                      onClick={() => setDraft((d) => ({ ...d, skin: opt.id }))}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="ssn-form-field">
                <span>Hoodie tint</span>
                <div className="mp-colors">
                  {ACCENT_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`Hoodie color ${color}`}
                      className="mp-swatch"
                      style={{ background: color }}
                      aria-pressed={draft.shirtColor === color}
                      onClick={() => setDraft((d) => ({ ...d, shirtColor: color }))}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="ssn-form-field">
              <span>Accent &amp; car color</span>
              <div className="mp-colors">
                {CAR_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Car color ${color}`}
                    className="mp-swatch"
                    style={{ background: color }}
                    aria-pressed={draft.carColor === color}
                    onClick={() => setDraft((d) => ({ ...d, carColor: color, shirtColor: draft.avatar !== 'casual-hoodie' ? color : d.shirtColor }))}
                  />
                ))}
              </div>
            </div>

            <p className="ssn-anon-note">
              Anonymous session: your profile persists in this browser and Supabase, and may be lost if browser storage is cleared.
            </p>

            <div className="ssn-wardrobe-actions">
              <button type="button" className="ssn-btn-secondary" onClick={onClose}>
                {onboarding ? 'Skip as guest' : 'Cancel'}
              </button>
              <button type="button" className="ssn-btn-primary" onClick={submit}>
                {onboarding ? 'Enter campus' : 'Save appearance'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
