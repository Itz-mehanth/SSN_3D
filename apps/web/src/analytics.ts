import { inject, pageview } from '@vercel/analytics'
import { live } from './life/live'

/**
 * What visitors get up to, counted by Vercel Web Analytics without cookies or names.
 * The free plan records page views only, so each moment worth knowing is sent as one: /walk, /place/library, /job/bus/done.
 * A moment counts once per visit, and a visit can add at most `most`, to stay inside the plan's 50,000 a month.
 */
const most = 14
const query = new URLSearchParams(location.search), here = /^(localhost|127\.|\[::1\]|.*\.local$)/.test(location.hostname)
const counting = import.meta.env.PROD && !here && !query.has('debug')
const sent = new Set<string>()

export function startAnalytics() {
  if (query.has('debug')) Object.assign(window, { ssnMoments: sent })
  if (!counting) return
  inject({
    mode: 'production',
    basePath: import.meta.env.VITE_VERCEL_OBSERVABILITY_BASEPATH,
    // Keep only what says where a visitor came from: links can carry invite codes and camera positions.
    beforeSend: (event) => {
      const url = new URL(event.url)
      for (const key of [...url.searchParams.keys()]) if (key !== 'ref' && !key.startsWith('utm_')) url.searchParams.delete(key)
      url.hash = ''
      return { ...event, url: url.href }
    },
  }, import.meta.env.VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG) // Vercel fills these two in when it builds
  // A link shared as ?ref=whatsapp shows up as /from/whatsapp; campaign tags are not in the free plan.
  const from = (query.get('ref') ?? query.get('utm_source') ?? '').toLowerCase()
  if (/^[a-z0-9-]{2,24}$/.test(from)) moment(`/from/${from}`, '/from/[link]')
  let seconds = 0
  const step = 15, timer = window.setInterval(() => {
    if (document.hidden) return
    seconds += step
    for (const minutes of [1, 5, 15]) if (seconds === minutes * 60) moment(`/stayed/${minutes}-min`, '/stayed/[time]')
    if (seconds >= 900) clearInterval(timer)
  }, step * 1000)
}

export function moment(path: string, route = path) {
  if (sent.has(path) || sent.size >= most) return
  sent.add(path)
  if (counting) pageview({ route, path })
}

/** While someone is on the ground: how they get about, and whether their device keeps up. Returns a stop function. */
export function watchPlay() {
  let frames = 0, from = 0, handle = 0, measured = false
  const frame = (now: number) => {
    handle = requestAnimationFrame(frame)
    if (document.hidden) { from = 0; return }
    if (!from) { from = now; frames = 0; return }
    frames++
    if (now - from < 12000) return
    cancelAnimationFrame(handle)
    measured = true
    const fps = frames / (now - from) * 1000
    moment(`/speed/${fps >= 50 ? 'smooth' : fps >= 28 ? 'okay' : 'slow'}`, '/speed/[result]')
  }
  // The first seconds are always rough while shaders compile.
  const wait = window.setTimeout(() => { handle = requestAnimationFrame(frame) }, 10000)
  const ride = window.setInterval(() => {
    const p = live.player
    if (!p.ready || document.hidden) return
    if (p.mode === 'walk') moment('/walk')
    else if (Math.abs(p.speed) > 2) moment(p.mode === 'bike' ? '/drive/two-wheeler' : `/drive/${p.body}`, '/drive/[vehicle]')
  }, 3000)
  return () => { clearTimeout(wait); clearInterval(ride); if (!measured) cancelAnimationFrame(handle) }
}
