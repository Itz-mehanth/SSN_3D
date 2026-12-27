/**
 * The food counters and what they sell. Prices are in the game's rupees, set against what a job pays.
 * These are game menus, not the real ones of these places, and nothing here is a claim about them.
 * Plain data and sums, so that tests can read it without a browser.
 */

/** How an item leaves the hand: bitten away, or drunk down. */
export type Serve = 'eat' | 'drink'
export interface Dish { id: string; name: string; price: number; serve: Serve }
export interface Shop {
  /** The id of the place in the campus data. */
  place: string
  name: string
  kind: string
  /** Where a customer stands, in campus metres, and how near counts as being there. */
  at: [number, number]
  reach: number
  dishes: Dish[]
}

const eat = (id: string, name: string, price: number): Dish => ({ id, name, price, serve: 'eat' })
const drink = (id: string, name: string, price: number): Dish => ({ id, name, price, serve: 'drink' })

export const shops: Shop[] = [
  { place: 'stall/pr-canteen', name: 'PR Canteen', kind: 'Fast food', at: [98.5, 324.5], reach: 5.5, dishes: [
    eat('samosa', 'Samosa', 12), eat('veg-puff', 'Veg puff', 15), eat('egg-puff', 'Egg puff', 20),
    eat('bread-omelette', 'Bread omelette', 35), eat('veg-sandwich', 'Veg sandwich', 40), eat('masala-maggi', 'Masala Maggi', 45),
  ] },
  { place: 'way/765619686', name: 'Main Canteen (MC)', kind: 'Breakfast', at: [-151.5, -110], reach: 7, dishes: [
    eat('idli', 'Idli (2) with chutney', 25), eat('medu-vada', 'Medu vada (2)', 25), eat('pongal', 'Ven pongal', 35),
    eat('upma', 'Rava upma', 30), eat('poori', 'Poori masala', 40), eat('masala-dosa', 'Masala dosa', 50),
  ] },
  { place: 'metro-cafe', name: 'Metro Cafe', kind: 'Cafe', at: [-101.8, 135], reach: 5, dishes: [
    drink('espresso', 'Espresso', 40), drink('cappuccino', 'Cappuccino', 60), drink('cold-coffee', 'Cold coffee', 70),
    eat('croissant', 'Butter croissant', 55), eat('muffin', 'Chocolate muffin', 45), eat('brownie', 'Brownie', 60), eat('cheesecake', 'Cheesecake slice', 90),
  ] },
  { place: 'detected/1062b44d-06cb', name: 'Rishabh Food Court', kind: 'Fast food', at: [-102.5, 103], reach: 4.5, dishes: [
    eat('veg-burger', 'Veg burger', 60), eat('fries', 'French fries', 50), eat('pizza', 'Pizza slice', 70),
    eat('chicken-roll', 'Chicken roll', 65), eat('fried-rice', 'Veg fried rice', 80), eat('gobi', 'Gobi Manchurian', 75),
  ] },
  { place: 'orbit/snow-cube', name: 'Snow Cube', kind: 'Desserts', at: [-103, 90.5], reach: 4, dishes: [
    eat('vanilla-cone', 'Vanilla cone', 30), eat('choco-bar', 'Choco bar', 25), eat('kulfi', 'Malai kulfi', 35),
    eat('sundae', 'Chocolate sundae', 80), eat('ice-gola', 'Ice gola', 30), eat('waffle', 'Waffle with syrup', 90), drink('falooda', 'Falooda', 85),
  ] },
  { place: 'central-perk', name: 'Central Perk', kind: 'Snacks', at: [-416.5, -48], reach: 6, dishes: [
    eat('popcorn', 'Popcorn', 40), eat('nachos', 'Nachos with salsa', 70), eat('donut', 'Glazed donut', 50),
    eat('cookies', 'Choco-chip cookies', 35), eat('garlic-bread', 'Garlic bread', 65), eat('spring-rolls', 'Spring rolls', 60),
  ] },
  { place: 'detected/9311d0e8-b5dc', name: "Ashwin's", kind: 'Groceries', at: [63.6, -133.6], reach: 6, dishes: [
    eat('banana', 'Banana', 8), eat('apple', 'Apple', 25), eat('orange', 'Orange', 20), eat('bread-loaf', 'Bread loaf', 40),
    eat('biscuits', 'Biscuit packet', 20), eat('chips', 'Potato chips', 20), eat('choco', 'Chocolate bar', 40), eat('peanuts', 'Peanut packet', 15),
    eat('cup-noodles', 'Cup noodles', 45), eat('curd', 'Curd cup', 18), drink('milk', 'Milk carton', 30), drink('water', 'Water bottle', 20),
  ] },
  { place: 'stall/fresh-crush', name: 'Fresh Crush', kind: 'Candy', at: [24.3, 23.8], reach: 3.5, dishes: [
    eat('lollipop', 'Lollipop', 10), eat('toffees', 'Toffees', 10), eat('candy-cane', 'Candy cane', 20),
    eat('gummies', 'Gummy bears', 35), eat('cotton-candy', 'Cotton candy', 30), eat('jelly-beans', 'Jelly beans', 40), eat('marshmallows', 'Marshmallow stick', 30),
  ] },
  { place: 'stall/chai-truck', name: 'Chai Truck', kind: 'Beverages', at: [24.3, 18.6], reach: 3.5, dishes: [
    drink('chai', 'Masala chai', 12), drink('ginger-tea', 'Ginger tea', 15), drink('lemon-tea', 'Lemon tea', 15), drink('filter-coffee', 'Filter coffee', 20),
    drink('hot-chocolate', 'Hot chocolate', 45), drink('buttermilk', 'Buttermilk', 15), drink('lime-soda', 'Fresh lime soda', 30),
    drink('rose-milk', 'Rose milk', 30), drink('mango-juice', 'Mango juice', 40), drink('cola', 'Cola', 25),
  ] },
  { place: 'stall/nilavan', name: "Nilavan's", kind: 'Fast food', at: [404.3, 140.8], reach: 4.5, dishes: [
    eat('hot-dog', 'Hot dog', 55), eat('cheese-toast', 'Cheese toast', 45), eat('momos', 'Veg momos', 60),
    eat('paneer-roll', 'Paneer roll', 70), eat('noodles', 'Veg noodles', 70), eat('chicken-burger', 'Chicken burger', 85), eat('fried-chicken', 'Fried chicken', 110),
  ] },
]

export const dishes: ReadonlyMap<string, Dish> = new Map(shops.flatMap((shop) => shop.dishes.map((dish) => [dish.id, dish])))
export const shopOf = (place: string) => shops.find((shop) => shop.place === place)

/** The counter the player is standing at. Where two are in reach, as the Chai Truck and Fresh Crush are, the nearer one. */
export function shopAt(x: number, z: number, current?: Shop): Shop | undefined {
  let best: Shop | undefined, least = Infinity
  for (const shop of shops) {
    const d = Math.hypot(shop.at[0] - x, shop.at[1] - z)
    // The one already open holds on a little longer, so that standing on a line does not make it flicker.
    const hold = shop === current ? 0.6 : 0
    if (d <= shop.reach + hold && d - hold < least) { best = shop; least = d - hold }
  }
  return best
}

/** Seconds it takes to get through one. */
export const mealSeconds = (dish: Dish) => dish.serve === 'drink' ? 7 : 8
/** One mouthful or sip every this many seconds. */
export const biteSeconds = 1.6
/** How much of a dish is gone, from 0 to 1, after so many seconds: a step at each mouthful. */
export function eaten(dish: Dish, seconds: number) {
  const bites = Math.max(1, Math.floor(mealSeconds(dish) / biteSeconds))
  return Math.min(1, Math.max(0, Math.floor((seconds + biteSeconds * 0.45) / biteSeconds) / bites))
}
