import { useEffect, useState, type RefObject } from 'react'
import type { DriveControls } from './drive-scene'
import type { HudAction } from './hud'
import { stickCurve } from './play-model'

export type InputKind = 'keys' | 'touch' | 'pad'

/** Follows whichever device was used last, so the screen only shows controls that apply. */
export function useInputKind() {
  const [kind, setKind] = useState<InputKind>(() => matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys')
  useEffect(() => {
    const pointer = (event: PointerEvent) => { if (event.pointerType === 'touch') setKind('touch'); else if (event.pointerType === 'mouse' && matchMedia('(any-pointer: fine)').matches) setKind('keys') }
    const key = () => setKind('keys')
    const pad = () => setKind('pad')
    window.addEventListener('pointerdown', pointer, true)
    window.addEventListener('keydown', key, true)
    window.addEventListener('ssn-gamepad', pad)
    return () => { window.removeEventListener('pointerdown', pointer, true); window.removeEventListener('keydown', key, true); window.removeEventListener('ssn-gamepad', pad) }
  }, [])
  return kind
}

/** Shakes the controller that is in use, where the browser can. */
export function rumble(strength: number) {
  const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')
  void pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 60 + strength * 160, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {})
}

/** Standard-layout controller: left stick moves or steers, triggers drive, right stick looks. */
export function useGamepad(active: boolean, controls: RefObject<DriveControls>, press: (action: HudAction) => void) {
  useEffect(() => {
    if (!active || !navigator.getGamepads) return
    let frame = 0, last = performance.now(), used = false
    const held = new Set<number>()
    const poll = (now: number) => {
      frame = requestAnimationFrame(poll)
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      const pad = navigator.getGamepads().find((p) => p?.connected && p.mapping === 'standard')
      const input = controls.current
      if (!pad) { input.pad = undefined; return }
      const down = (i: number) => pad.buttons[i]?.pressed ?? false, value = (i: number) => pad.buttons[i]?.value ?? 0
      const x = stickCurve(pad.axes[0] ?? 0), y = stickCurve(pad.axes[1] ?? 0), lx = stickCurve(pad.axes[2] ?? 0), ly = stickCurve(pad.axes[3] ?? 0)
      const busy = Boolean(x || y || lx || ly || pad.buttons.some((b) => b.pressed))
      if (busy && !used) window.dispatchEvent(new Event('ssn-gamepad'))
      used = busy
      input.pad = busy ? { forward: -y, lateral: -x, pedal: value(7) - value(6) } : undefined
      if (lx || ly) { input.orbit += lx * dt * 3; input.pitch += ly * dt * 1.9; input.looked = now }
      const hold = (i: number, action: 'brake') => { if (down(i)) input.touches.set(-10 - i, action); else input.touches.delete(-10 - i) }
      hold(0, 'brake')
      if (down(1)) input.touches.set(-11, 'handbrake'); else input.touches.delete(-11)
      if (down(11) || held.has(11)) input.behind = down(11)
      const flying = input.flying, walking = input.walking && !flying
      if (walking && (down(6) || held.has(6))) input.aim = down(6)
      if (walking && ((down(7) && !held.has(7)) || (down(2) && !held.has(2)))) press('punch')
      if (down(10) && !held.has(10)) input.sprint = !input.sprint
      for (const [i, action] of [[3, 'interact'], [5, 'camera'], [2, 'horn'], [8, 'map'], [9, 'menu'], [12, 'walk'], [15, 'cycle'], [13, 'car'], [14, 'drone']] as const) if (down(i) && !held.has(i) && !(i === 2 && walking)) press(action)
      held.clear()
      pad.buttons.forEach((b, i) => { if (b.pressed) held.add(i) })
    }
    frame = requestAnimationFrame(poll)
    return () => { cancelAnimationFrame(frame); controls.current.pad = undefined; for (const k of [-10, -11]) controls.current.touches.delete(k) }
  }, [active, controls, press])
}
