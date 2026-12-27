// The food counters: ten places, what each sells, what the game's money buys and how it is eaten.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { game } from '../../apps/web/src/life/game.ts'
import { biteSeconds, dishes, eaten, mealSeconds, shopAt, shopOf, shops } from '../../apps/web/src/food/menu.ts'
import { buildFood, modelled } from '../../apps/web/src/food/models.ts'
import { createEating, lift } from '../../apps/web/src/food/eating.ts'
import { food } from '../../apps/web/src/food/store.ts'

test('ten places sell what was asked of each, and every dish is its own', async () => {
  assert.deepEqual(shops.map((s) => s.kind), ['Fast food', 'Breakfast', 'Cafe', 'Fast food', 'Desserts', 'Snacks', 'Groceries', 'Candy', 'Beverages', 'Fast food'])
  const all = shops.flatMap((s) => s.dishes)
  assert.equal(new Set(all.map((d) => d.id)).size, all.length); assert.equal(dishes.size, all.length)
  for (const d of all) assert.ok(Number.isInteger(d.price) && d.price > 0 && ['eat', 'drink'].includes(d.serve), d.id)
  const stops = await readFile(new URL('../../apps/web/src/tour/stops.ts', import.meta.url), 'utf8')
  for (const s of shops) assert.ok(stops.includes(`'${s.place}'`), `${s.name} is not a place on the campus`)
})

test('a counter is found on walking up to it, and never two at once', () => {
  for (const s of shops) { assert.equal(shopAt(...s.at), s); assert.equal(shopOf(s.place), s) }
  assert.equal(shopAt(0, 0), undefined)
  const chai = shopOf('stall/chai-truck'), crush = shopOf('stall/fresh-crush'), between = (chai.at[1] + crush.at[1]) / 2
  assert.equal(shopAt(chai.at[0], between, chai), chai); assert.equal(shopAt(chai.at[0], between, crush), crush)
})

test('every dish has a thing to look at, which goes as it is eaten', () => {
  assert.deepEqual([...modelled].sort(), [...dishes.keys()].sort())
  for (const id of dishes.keys()) {
    const model = buildFood(id)
    for (const gone of [0, 0.5, 1]) model.left(gone)
    assert.ok(model.object.children.length > 0, id); model.colour(0.5); model.dispose()
  }
})

test('a meal is eaten in mouthfuls, from whole to finished', () => {
  for (const d of dishes.values()) {
    assert.equal(eaten(d, 0), 0); assert.equal(eaten(d, mealSeconds(d)), 1)
    let last = 0
    for (let t = 0; t <= mealSeconds(d); t += 0.2) { const gone = eaten(d, t); assert.ok(gone >= last && gone <= 1); last = gone }
  }
  assert.equal(lift(0), 0); assert.ok(lift(biteSeconds * 0.5) > 0.99); assert.ok(lift(biteSeconds * 0.999) < 0.01)
})

test('money buys food, and too little money buys nothing', () => {
  const chai = dishes.get('chai'), coffee = dishes.get('cappuccino')
  game.set({ money: chai.price + 1 })
  assert.equal(food.buy(coffee.id), false)
  assert.equal(food.get().short, coffee); assert.equal(game.get().money, chai.price + 1); assert.deepEqual(food.get().bag, [])
  food.dismiss(); assert.equal(food.get().short, null)
  assert.equal(food.buy(chai.id), true)
  assert.equal(game.get().money, 1); assert.deepEqual(food.get().bag, ['chai'])
  assert.equal(food.eat('samosa'), false, 'what was not bought cannot be eaten')
  assert.equal(food.eat('chai', 0), true); assert.deepEqual(food.get().bag, []); assert.equal(food.get().meal.id, 'chai')
  assert.equal(food.eat('chai'), false, 'one thing at a time')
  food.finish(); assert.equal(food.get().meal, null)
})

test('the menu comes up at a counter and goes on walking away', () => {
  food.near(shops[0]); assert.equal(food.get().panel, 'menu')
  food.close(); assert.equal(food.get().panel, null)
  food.near(shops[0]); assert.equal(food.get().panel, null, 'closed stays closed while still there')
  food.toggle(); assert.equal(food.get().panel, 'menu')
  food.near(undefined); assert.equal(food.get().panel, null); assert.equal(food.get().shop, null)
})

test('the hands hold the food only while there is some', () => {
  const eating = createEating()
  assert.equal(eating.step(null, 0), null); assert.equal(eating.group.visible, false)
  const hands = eating.step({ id: 'samosa', started: 0 }, 2000)
  assert.ok(hands.left && hands.right); assert.equal(eating.group.visible, true)
  assert.equal(eating.step({ id: 'chai', started: 0 }, 2000).left, undefined, 'a cup needs one hand')
  assert.equal(eating.step(null, 3000), null); assert.equal(eating.group.visible, false)
  eating.dispose()
})
