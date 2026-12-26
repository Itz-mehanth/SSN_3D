export type Lighting = 'dawn' | 'day' | 'sunset' | 'night'
/** In the order they follow each other. */
export const times = ['dawn', 'day', 'sunset', 'night'] as const satisfies readonly Lighting[]
export const timeNames: Record<Lighting, string> = { dawn: 'Dawn', day: 'Morning', sunset: 'Dusk', night: 'Night' }
export const nextLight = (light: Lighting): Lighting => times[(times.indexOf(light) + 1) % times.length]
/** What the site opens in: a time named in the address, or else the visitor's own clock. The hours are those of Chennai, where the sun rises between 5:40 and 6:35 and sets between 17:40 and 18:40 all year. */
export function firstLight(now: Date, address: string): Lighting {
  const asked = times.find((t) => t === new URLSearchParams(address).get('light')), hour = now.getHours()
  return asked ?? (hour < 5 || hour >= 19 ? 'night' : hour < 7 ? 'dawn' : hour < 17 ? 'day' : 'sunset')
}
