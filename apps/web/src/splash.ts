/** Finishes the opening screen that index.html paints before this code arrives. */
type Splash = { step: (percent: number) => void }
const splash = () => (window as unknown as { ssnSplash?: Splash }).ssnSplash
export const splashStep = (percent: number) => splash()?.step(Math.round(percent))

let leaving = false
/** Turns the loading button into a play button, then dives in on a tap or by itself a moment later. */
export function splashReady(onDone: () => void, wait = 1700, onLeave?: () => void) {
  const screen = document.getElementById('splash')
  if (!screen || leaving) { onDone(); return () => {} }
  splashStep(100)
  const button = screen.querySelector<HTMLButtonElement>('.sp-go')!, status = screen.querySelector('.sp-status')!
  const leave = () => {
    if (leaving) return
    leaving = true; window.clearTimeout(timer); onLeave?.(); screen.dataset.leaving = ''
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(onDone, calm ? 300 : 900)
    window.setTimeout(() => screen.remove(), calm ? 1300 : 1450)
  }
  screen.dataset.ready = ''; button.disabled = false; button.setAttribute('aria-label', 'Enter the campus'); status.textContent = 'Dive in'
  button.addEventListener('click', leave)
  const timer = window.setTimeout(leave, wait)
  return () => window.clearTimeout(timer)
}
