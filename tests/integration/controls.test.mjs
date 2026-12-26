import assert from 'node:assert/strict'
import test from 'node:test'
import { bindable, canBind, defaultBindings, droneLimits, droneSight, launchDrone, letGo, look, modeOf, readBindings, readLook, rebind, settle, stepDrone, stepJump, stickCurve, whichAction } from '../../apps/web/src/play-model.ts'
import { cycleFootprint, vehicleFootprint } from '../../apps/web/src/rideables.ts'

const open = () => 0.2, anywhere = () => true, still = { forward: 0, lateral: 0, lift: 0, fast: false }
const fly = (d, seconds, stick, floor = open, allowed = anywhere) => { for (let t = 0; t < seconds; t += 1 / 60) stepDrone(d, 1 / 60, { ...still, ...stick }, floor, allowed); return d }

test('every action has one key of its own, and each key can be given away and taken back', () => {
  assert.equal(new Set(Object.values(defaultBindings)).size, bindable.length)
  for (const code of Object.values(defaultBindings)) assert.ok(canBind(code), code)
  const swapped = rebind(defaultBindings, 'drone', 'KeyF')
  assert.equal(swapped.drone, 'KeyF'); assert.equal(swapped.punch, 'Digit4')
  assert.equal(whichAction(swapped, 'KeyF'), 'drone')
  assert.equal(new Set(Object.values(swapped)).size, bindable.length)
})
test('keys of the menu, chat, gestures and restart can never be taken', () => {
  for (const code of ['Escape', 'Enter', 'KeyB', 'KeyR', 'Tab', 'ArrowUp', 'F5', 'ControlLeft']) assert.equal(rebind(defaultBindings, 'horn', code), defaultBindings, code)
})
test('damaged or clashing saved settings fall back instead of leaving a dead key', () => {
  for (const bad of [null, 3, 'x', [], { forward: 'KeyS' }, { forward: 'Escape' }, { forward: 9 }]) assert.deepEqual(readBindings(bad), defaultBindings)
  assert.equal(readBindings({ ...defaultBindings, forward: 'Quote' }).forward, 'Quote')
  assert.deepEqual(readLook({ sensitivity: 1e9, invert: 'yes' }), { sensitivity: 3, invert: false })
  assert.deepEqual(readLook({ sensitivity: NaN }), { sensitivity: 1, invert: false })
})
test('the mouse turns the way it moves, and the jump some browsers send on capture is ignored', () => {
  const s = { sensitivity: 1, invert: false }
  assert.ok(look(10, 0, s).orbit > 0 && look(0, 10, s).pitch > 0 && look(0, 10, { ...s, invert: true }).pitch < 0)
  assert.deepEqual(look(900, 0, s), { orbit: 0, pitch: 0 })
  assert.equal(stickCurve(0.1), 0); assert.equal(stickCurve(-1), -1); assert.ok(stickCurve(0.5) < 0.4)
})
test('a jump pressed just before landing still counts, and a short press makes a smaller hop', () => {
  const top = (hold) => { const j = { height: 0, velocity: 0, held: false }; let best = 0; for (let t = 0; t < 1.5; t += 1 / 60) { stepJump(j, 1 / 60, t < hold, true); best = Math.max(best, j.height) } return best }
  assert.ok(top(1) > 0.8 && top(0.05) < top(1) * 0.5)
  const j = { height: 0.05, velocity: -2, held: false }
  assert.notEqual(stepJump(j, 1 / 60, true, true), 'jump')
  let again = false; for (let i = 0; i < 8; i++) again ||= stepJump(j, 1 / 60, true, true) === 'jump'
  assert.ok(again)
})
test('steps are climbed smoothly, but a jump to another place is taken at once', () => {
  assert.ok(settle(0, 0.16, 1 / 60) < 0.08); assert.equal(settle(0, 9, 1 / 60), 9); assert.equal(settle(NaN, 1, 1 / 60), 1)
})
test('the drone goes where it is pointed, and hovers when the keys are let go', () => {
  const d = fly(launchDrone(0, 2, 0, 0), 3, { forward: 1 })
  assert.ok(d.z > 15 && Math.abs(d.x) < 0.01 && d.pitch > 0.05)
  const at = fly(d, 4, {}), z = at.z; fly(at, 1, {})
  assert.ok(Math.abs(at.z - z) < 0.05 && Math.abs(at.pitch) < 0.01)
  const quick = fly(launchDrone(0, 2, 0, 0), 5, { forward: 1, fast: true })
  assert.ok(Math.hypot(quick.vx, quick.vz) > droneLimits.cruise * 1.8)
})
test('the drone cannot fly through a wall, lands on roofs, and stays under its ceiling', () => {
  const block = (x, z) => z > 10 ? 12 : 0.2
  const low = fly(launchDrone(0, 3, 0, 0), 6, { forward: 1, fast: true }, block)
  assert.ok(low.z <= 10 && low.blocked)
  const high = fly(fly(launchDrone(0, 3, 0, 0), 4, { lift: 1 }, block), 3, { forward: 1 }, block)
  assert.ok(high.z > 10)
  fly(high, 8, { lift: -1 }, block); assert.ok(Math.abs(high.y - 12 - droneLimits.clearance) < 0.05)
  assert.ok(fly(launchDrone(0, 3, 0, 0), 60, { lift: 1 }).y <= droneLimits.ceiling)
  assert.ok(fly(launchDrone(0, 3, 0, 0), 9, { forward: 1 }, open, (x, z) => z < 20).z < 20)
})
test('the drone flies the same at 20 frames a second as at 120', () => {
  const run = (hz) => { const d = launchDrone(0, 3, 0, 0.4); for (let i = 0; i < hz * 3; i++) stepDrone(d, 1 / hz, { ...still, forward: 1, lateral: 0.5 }, open, anywhere); return d }
  const a = run(20), b = run(120); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1, `${Math.hypot(a.x - b.x, a.z - b.z)}`)
})
test('wherever a person can walk, a bicycle fits: gaps between bollards included', () => {
  const gap = (x) => Math.abs(x) < 0.45
  assert.ok(vehicleFootprint({ x: 0, z: 0, yaw: 0 }, cycleFootprint.width, cycleFootprint.length, (x) => gap(x)))
})
test('the quick bar knows how the player is getting about', () => {
  assert.equal(modeOf({ mode: 'walk' }), 'walk'); assert.equal(modeOf({ mode: 'walk', drone: 0 }), 'drone')
  assert.equal(modeOf({ mode: 'drive', vehicle: 'bicycle' }), 'cycle'); assert.equal(modeOf({ mode: 'drive' }), 'car'); assert.equal(modeOf({ mode: 'drive', vehicle: 'motorcycle' }), undefined)
})
test('a drone that is switched on lifts clear of the ground by itself, until the pilot takes over', () => {
  const d = fly(launchDrone(0, 1.6, 0, 0), 5, {}); assert.ok(d.y > 7.5 && d.y < 9.5 && Math.abs(d.vy) < 0.3, String(d.y))
  const held = fly(launchDrone(0, 1.6, 0, 0), 1, { lift: -1 }); assert.ok(held.y < 1.6); assert.ok(fly(held, 3, {}).y < 1.6)
})
test('space_climbs_after_the_drone_button_was_clicked: a clicked button gives the keyboard back', () => {
  let blurred = 0; const target = { closest: (s) => s === '.hud button' ? { blur: () => { blurred++ } } : null }
  assert.ok(letGo({ detail: 1, target })); assert.equal(blurred, 1)
  assert.ok(!letGo({ detail: 0, target }), 'a button pressed from the keyboard keeps its focus'); assert.equal(blurred, 1)
  assert.ok(!letGo({ detail: 1, target: null }))
})
test('the drone flies where the pilot looks: up climbs, down sinks, level stays level, and back undoes it', () => {
  const up = fly(launchDrone(0, 20, 0, 0), 4, { forward: 1, sight: 0.8 }), down = fly(launchDrone(0, 60, 0, 0), 4, { forward: 1, sight: -0.8 })
  assert.ok(up.y > 42 && up.z > 20, `${up.y} ${up.z}`); assert.ok(down.y < 38 && down.z > 20, `${down.y}`)
  assert.ok(Math.abs(Math.atan2(up.vy, up.vz) - 0.8) < 0.03, 'it does not go where the middle of the screen points')
  assert.ok(Math.abs(Math.hypot(up.vx, up.vy, up.vz) - droneLimits.cruise) < 0.5, 'a slope must not make it faster')
  const back = fly(launchDrone(0, 60, 0, 0), 3, { forward: -1, sight: 0.8 }); assert.ok(back.y < 45 && back.z < -10)
  const side = fly(fly(launchDrone(0, 20, 0, 0), 3, {}), 3, { lateral: 1, sight: 0.8 }); assert.ok(Math.abs(side.vy) < 0.1, 'sideways stays level')
  const hover = fly(up, 4, { sight: 0.8 }); assert.ok(Math.abs(hover.vy) < 0.05, 'looking alone must not move it')
  const straight = fly(launchDrone(0, 20, 0, 0), 4, { forward: 1, sight: 1.35 }); assert.ok(straight.y > 50 && straight.z < 12)
  const lands = fly(launchDrone(0, 10, 0, 0), 6, { forward: 1, sight: -1 }); assert.ok(Math.abs(lands.y - 0.2 - droneLimits.clearance) < 0.05)
})
test('an untouched camera flies level, and a real look up or down is followed exactly', () => {
  for (const rest of [0.2, 0.3, 0.06]) {
    assert.equal(droneSight(rest, rest), 0); assert.equal(droneSight(rest - 0.04, rest), 0)
    assert.ok(Math.abs(droneSight(-1.1, rest) - 1.1) < 1e-9 && Math.abs(droneSight(1.2, rest) + 1.2) < 1e-9)
    let last = Infinity; for (let p = -1.3; p < 1.5; p += 0.01) { const s = droneSight(p, rest); assert.ok(s <= last + 1e-9); last = s }
  }
})
