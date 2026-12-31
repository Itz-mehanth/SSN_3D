import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { rupees, useGame } from '../life/game'
import { dishes, eaten, shopAt, type Dish } from './menu'
import { foodPicture } from './pictures'
import { food, useFood } from './store'
import './food.css'

/** A button clicked with a pointer gives the keyboard straight back to the game, or Space would buy the same thing again. */
const release = (event: MouseEvent) => { if (event.detail > 0) (event.target as HTMLElement).closest('button')?.blur() }

/**
 * The food counters on screen: the menu that comes up at a counter, what is in hand, the meal under way and the
 * warning when there is not enough money. `at` is where the player stands, when on foot.
 */
export function FoodShops({ at, hidden, hotkey, onOpen, onJobs }: {
  at?: [number, number]; /** A menu or a dialog of the game's own is up. */ hidden: boolean; /** The key that opens the menu, where there is a keyboard. */ hotkey?: string
  /** The panel has come up, so the mouse is wanted back. */ onOpen: () => void; onJobs: () => void
}) {
  const view = useFood(), { money } = useGame(), { shop, panel, meal, bag, short, bought } = view
  const x = at?.[0], z = at?.[1]
  useEffect(() => { food.near(x === undefined || z === undefined ? undefined : shopAt(x, z, food.get().shop ?? undefined)) }, [x, z])
  const asked = useRef(onOpen); asked.current = onOpen
  const up = !hidden && Boolean(panel || short)
  useEffect(() => { if (up) asked.current() }, [up])
  if (hidden) return null

  const onFoot = at !== undefined
  // The same thing bought twice shows once, with how many.
  const held = [...new Set(bag)].map((id) => ({ dish: dishes.get(id)!, count: bag.filter((other) => other === id).length }))
  const row = (dish: Dish, detail: string, action: string, act: () => void, disabled = false, dear = false) => <li key={dish.id} className="food-item">
    <img src={foodPicture(dish.id)} alt="" width="56" height="56" />
    <span><strong>{dish.name}</strong><em data-dear={dear || undefined}>{detail}</em></span>
    <button type="button" aria-label={`${action} ${dish.name}`} disabled={disabled} onClick={act}>{action}</button>
  </li>

  return <div className="food-layer" onClick={release}>
    {!panel && !meal && (shop || bag.length > 0) && <button type="button" className="food-chip" onClick={() => food.show(shop ? 'menu' : 'bag')}>
      {hotkey && <kbd>{hotkey}</kbd>}{shop ? `${shop.name} menu` : `Your food (${bag.length})`}
    </button>}

    {panel && <section className="food-panel" aria-label={panel === 'menu' && shop ? `${shop.name} menu` : 'Your food'}>
      <header>
        <div><small>{panel === 'menu' && shop ? `${shop.kind} menu` : 'Bought and not yet eaten'}</small><strong>{panel === 'menu' && shop ? shop.name : 'Your food'}</strong></div>
        <span className="food-money" aria-label={`You have ${rupees(money)}`}>{rupees(money)}</span>
        <button type="button" className="food-close" aria-label="Close" onClick={() => food.close()}>×</button>
      </header>
      {bought && <div className="food-bought" role="status"><span>You bought: <strong>{bought.name}</strong></span><button type="button" disabled={!onFoot} onClick={() => food.eat(bought.id)}>{bought.serve === 'drink' ? 'Drink now' : 'Eat now'}</button></div>}
      <div className="food-scroll">
        {held.length > 0 && <>
          <h3>Your food</h3>
          <ul>{held.map(({ dish, count }) => row(dish, count > 1 ? `You have ${count}` : 'Ready', dish.serve === 'drink' ? 'Drink' : 'Eat', () => food.eat(dish.id), !onFoot))}</ul>
          {!onFoot && <p>Get out and stand to eat.</p>}
        </>}
        {panel === 'menu' && shop && <>
          <h3>On the menu</h3>
          <ul>{shop.dishes.map((dish) => row(dish, rupees(dish.price), 'Buy', () => food.buy(dish.id), false, dish.price > money))}</ul>
          <p>Menus and prices are made up for the game.</p>
        </>}
        {panel === 'bag' && held.length === 0 && <p>Nothing yet. Walk up to a food counter, marked by an orange ring, to order.</p>}
      </div>
    </section>}

    {meal && <Eating id={meal.id} started={meal.started} />}

    {short && <div className="food-alert-back">
      <div className="food-alert" role="alertdialog" aria-modal="true" aria-labelledby="food-alert-title" aria-describedby="food-alert-text">
        <i className="kerb" aria-hidden="true" />
        <strong id="food-alert-title">Not enough money</strong>
        <p id="food-alert-text">{short.name} costs {rupees(short.price)}. You have {rupees(money)}, which is {rupees(short.price - money)} short. Do a job to earn more.</p>
        <div><button type="button" className="ui-quiet" onClick={() => { food.dismiss(); onJobs() }}>See jobs</button><button type="button" className="ui-primary" autoFocus onClick={() => food.dismiss()}>OK</button></div>
      </div>
    </div>}
  </div>
}

/** What is being eaten, close up, going as it is eaten. */
function Eating({ id, started }: { id: string; started: number }) {
  const dish = dishes.get(id)!
  const [gone, setGone] = useState(0)
  useEffect(() => {
    const tick = () => setGone(eaten(dish, (performance.now() - started) / 1000))
    tick()
    const timer = window.setInterval(tick, 150)
    return () => window.clearInterval(timer)
  }, [dish, started])
  return <div className="food-eating" role="status">
    <img src={foodPicture(id, gone)} alt="" width="96" height="96" />
    <div>
      <strong>{dish.serve === 'drink' ? 'Drinking' : 'Eating'} {dish.name}</strong>
      <progress max={1} value={gone} aria-label="How much is gone" />
    </div>
    <button type="button" aria-label="Finish now" onClick={() => food.finish()}>Done</button>
  </div>
}
