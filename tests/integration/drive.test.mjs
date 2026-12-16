import assert from 'node:assert/strict'
import { test } from 'node:test'
import { carPose, makeDriveSpawn, stepDrive } from '../../apps/web/src/drive-model.ts'

const roads = [
  { id: 'main', lines: [[[0, 0], [0, 5], [0, 10]]] },
  { id: 'left', lines: [[[0, 5], [-6, 5]]] },
  { id: 'right', lines: [[[0, 5], [5, 5]]] },
]

function simulate(state, steps, throttle, brake, turn) {
  for (let i = 0; i < steps; i++) {
    turn = stepDrive(state, 0.05, throttle, brake, turn)
  }
  return turn
}

test('a queued turn is consumed at a mapped junction', () => {
  const state = makeDriveSpawn(roads, [0, 1], 'main')
  assert.ok(state)
  assert.equal(simulate(state, 34, 1, false, 'left'), null)
  assert.equal(carPose(state).z, 5)
  assert.ok(carPose(state).x < 0)
})

test('the car stops at a dead end and can reverse without leaving the mapped road', () => {
  const state = makeDriveSpawn(roads, [0, 1], 'main')
  assert.ok(state)
  simulate(state, 100, 1, false, null)
  assert.equal(state.speed, 0)
  assert.equal(state.ended, true)
  assert.equal(carPose(state).z, 10)
  simulate(state, 15, -1, false, null)
  assert.ok(state.speed < 0)
  assert.ok(carPose(state).z < 10)
  simulate(state, 12, -1, true, null)
  assert.equal(state.speed, 0)
})
