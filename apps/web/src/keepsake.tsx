import { drawFrame } from './world/finish'
import { useEffect, useMemo, useRef, useState } from 'react'
import { addAfterEffect, useThree } from '@react-three/fiber'
import { moment } from './analytics'
import { speaker } from './campus-audio'
import { Camera, canRecord, LONGEST_S } from './clip'
import { canShareFile, home, openShareSheet } from './share'
import { fileName, saveFile, sign } from './souvenir'

export type Filmed = 'idle' | 'filming' | 'saving'
export interface Keepsake { file: File; kind: 'photo' | 'clip'; place: string }

/** Computers can film all the time and save what has just happened. Phones film when asked, to spare the battery. */
export const alwaysFilming = (tier: string) => canRecord() && tier !== 'low' && !matchMedia('(pointer: coarse)').matches

/** Sits inside the 3D canvas. Each change of `press` is one press of the button. */
export function Filming({ press, keep, place, onState, onDone, onError }: { press: number; keep: boolean; place: string; onState: (state: Filmed) => void; onDone: (keepsake: Keepsake) => void; onError: () => void }) {
  const { gl } = useThree()
  const now = useRef({ place, onState, onDone, onError })
  now.current = { place, onState, onDone, onError }
  const camera = useRef<{ film: Camera; keeps: boolean; sound: typeof speaker.current } | null>(null)
  /** Filming all the time is only for computers that have been running smoothly, and it ends if they stop. */
  const pace = useRef({ from: 0, frames: 0, smooth: false })
  const tooSlow = useRef(false), busy = useRef(false), handled = useRef(press)

  const kit = useMemo(() => {
    const open = (keeps: boolean) => {
      camera.current?.film.dispose()
      camera.current = { film: new Camera(() => now.current.place, speaker.current?.output), keeps, sound: speaker.current }
      camera.current.film.start(keeps)
    }
    const close = () => { camera.current?.film.dispose(); camera.current = null }
    const finish = async () => {
      const held = camera.current
      if (!held || busy.current) return
      busy.current = true
      now.current.onState('saving')
      const at = now.current.place
      try { const file = await held.film.finish(); now.current.onDone({ file, kind: 'clip', place: at }) } catch (error) { console.error(error); now.current.onError() }
      busy.current = false
      if (camera.current === held) close()
      now.current.onState('idle')
    }
    return { open, close, finish }
  }, [])

  useEffect(() => {
    const stop = addAfterEffect(() => {
      const held = camera.current, p = pace.current, time = performance.now()
      if (busy.current) return
      if (keep && ++p.frames === 120) {
        const each = (time - p.from) / 120
        p.smooth = each < 25
        if (each > 36 && held?.keeps) { tooSlow.current = true; kit.close() }
        p.frames = 0
      }
      if (p.frames === 0 || !p.from) p.from = time
      if (camera.current !== held) return
      if (held) {
        // Sound that was switched on or off since needs a fresh start; a clip somebody is filming carries on without it.
        if (held.keeps && held.sound !== speaker.current) { kit.close(); return }
        held.film.film(gl.domElement)
        if (held.keeps && held.film.cost > 2.5) { tooSlow.current = true; kit.close() }
        else if (!held.keeps && held.film.length >= LONGEST_S) void kit.finish()
      } else if (keep && p.smooth && !tooSlow.current && !document.hidden) try { kit.open(true) } catch { tooSlow.current = true }
    })
    const hide = () => { pace.current = { from: 0, frames: 0, smooth: false }; if (!document.hidden || !camera.current) return; if (camera.current.keeps) kit.close(); else void kit.finish() }
    document.addEventListener('visibilitychange', hide)
    return () => { stop(); document.removeEventListener('visibilitychange', hide) }
  }, [gl, keep, kit])
  useEffect(() => () => kit.close(), [kit])

  useEffect(() => {
    if (handled.current === press) return
    handled.current = press
    const held = camera.current
    if (busy.current) return
    if (held && (held.keeps ? held.film.length > 3 : held.film.length > 1)) { void kit.finish(); return }
    if (held && !held.keeps) return
    try { kit.open(false); now.current.onState('filming') } catch (error) { console.error(error); now.current.onError() }
  }, [press, kit])
  return null
}

/** Takes the picture larger than the screen shows it, so it still looks sharp when posted. */
export function PhotoCapture({ request, place, onDone, onError }: { request: number; place: string; onDone: (keepsake: Keepsake) => void; onError: (message: string) => void }) {
  const { gl, scene, camera, size } = useThree()
  const previous = useRef(request)
  useEffect(() => {
    if (previous.current === request) return
    previous.current = request
    const ratio = gl.getPixelRatio(), sharp = Math.max(ratio, Math.min(3, 2400 / Math.max(size.width, size.height)))
    try {
      if (sharp !== ratio) gl.setPixelRatio(sharp)
      drawFrame(gl, scene, camera)
      const picture = document.createElement('canvas'), { width, height } = gl.domElement
      picture.width = width; picture.height = height
      const pen = picture.getContext('2d', { alpha: false })!, unit = Math.min(width, height)
      pen.drawImage(gl.domElement, 0, 0)
      sign(pen, place, unit * 0.05, height - unit * 0.15, unit * 0.1)
      picture.toBlob((blob) => {
        if (blob) onDone({ file: new File([blob], fileName(place, 'jpg'), { type: 'image/jpeg' }), kind: 'photo', place })
        else onError('The photo could not be made.')
      }, 'image/jpeg', 0.93)
    } catch { onError('The photo could not be taken.') }
    if (sharp !== ratio) { gl.setPixelRatio(ratio); drawFrame(gl, scene, camera) }
  }, [request, gl, scene, camera, size, place, onDone, onError])
  return null
}

export function KeepsakeCard({ keepsake, onClose }: { keepsake: Keepsake; onClose: () => void }) {
  const { file, kind, place } = keepsake, clip = kind === 'clip'
  const url = useMemo(() => URL.createObjectURL(file), [file])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  const [saved, setSaved] = useState(false), shares = canShareFile(file)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const node = dialog.current; if (node && !node.open) node.showModal() }, [])
  const count = () => moment(`/share/${kind}`, '/share/[what]')
  const save = () => { saveFile(file); setSaved(true); count() }
  return (
    <dialog ref={dialog} className="keepsake" aria-label={clip ? 'Your clip' : 'Your photo'} onClose={onClose}>
      {clip ? <video src={url} autoPlay loop muted playsInline controls /> : <img src={url} alt={`Your photo at ${place}`} />}
      <div>
        {shares && <button type="button" className="ui-primary" onClick={async () => { if (await openShareSheet({ files: [file], text: `${place}, in SSN World. Walk around it yourself: ${home()}` })) count() }}>Share</button>}
        <button type="button" className={shares ? 'ui-quiet' : 'ui-primary'} onClick={save}>{saved ? 'Saved' : clip ? 'Save clip' : 'Save photo'}</button>
        <button type="button" className="ui-quiet" onClick={() => dialog.current?.close()}>Close</button>
      </div>
    </dialog>
  )
}
