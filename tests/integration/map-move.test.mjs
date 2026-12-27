import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { backOnMap, isMoveKey, leftPlace, mapEdge, nearest, push } from '../../apps/web/src/world/map-move.ts'

const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} is not ${b}`))
test('the keys slide the map every way, diagonally at the same speed, and follow the way the camera looks', () => {
  near(push(['ArrowUp'], 0), [0, -1]); near(push(['KeyD'], 0), [1, 0]); near(push(['ArrowUp'], Math.PI / 2), [1, 0]); near(push(['ArrowRight'], Math.PI / 2), [0, 1])
  const both = push(['ArrowUp', 'ArrowRight'], 0); near(both, [Math.SQRT1_2, -Math.SQRT1_2])
  near(push(['ArrowUp', 'ArrowDown'], 0.4), [0, 0]); near(push(['ArrowUp', 'KeyW'], 0), [0, -1]); near(push([], 1), [0, 0])
  assert.ok(isMoveKey('KeyA') && !isMoveKey('KeyR') && !isMoveKey('Space'))
})
test('the map cannot be lost: every listed place can be reached, and a slide beyond the land comes back', () => {
  const { places } = JSON.parse(readFileSync('apps/web/public/world/phase-1/campus.json', 'utf8'))
  for (const { name, position } of places) near(backOnMap(position), [0, 0], name)
  near(backOnMap([99999, -99999]), [mapEdge.east - 99999, mapEdge.north + 99999])
})
test('a small slide keeps the chosen place, a longer one names what is nearest', () => {
  assert.equal(leftPlace([0, 0], [20, 0], 100), false); assert.equal(leftPlace([0, 0], [60, 0], 100), true); assert.equal(leftPlace([0, 0], [60, 0], 1000), false)
  assert.equal(nearest([10, 0], [{ name: 'a', position: [0, 0] }, { name: 'b', position: [12, 0] }]).name, 'b'); assert.equal(nearest([0, 0], []), undefined)
})
