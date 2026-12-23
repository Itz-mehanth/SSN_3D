/** The site answers at several addresses; the one people should see and pass on is this one. */
const known = ['campus.ssncc.in', 'ssn.mehanth.com', 'ssn-3d.vercel.app']
export const address = 'campus.ssncc.in'
export const home = () => known.includes(location.hostname) ? `https://${address}/` : `${location.origin}/`

/** Phones have a share sheet with WhatsApp and Instagram in it. Computers mostly don't, or have a poor one. */
export const hasShareSheet = () => typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches
export const canShareFile = (file: File) => hasShareSheet() && Boolean(navigator.canShare?.({ files: [file] }))

/** True when it went somewhere; closing the share sheet is not a fault. */
export async function openShareSheet(data: ShareData): Promise<boolean> {
  try { await navigator.share(data); return true } catch { return false }
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { /* Older browsers, and pages without permission. */ }
  const box = document.createElement('textarea')
  box.value = text
  box.style.cssText = 'position:fixed;top:0;opacity:0'
  document.body.append(box)
  box.select()
  const done = document.execCommand('copy')
  box.remove()
  return done
}

/** Links come from our own database, which allows only pages of this site; this checks it once more. */
export const ownPage = (link: string) => { try { const url = new URL(link, location.origin); return url.origin === location.origin && link.startsWith('/') ? url.pathname + url.search : '/' } catch { return '/' } }
