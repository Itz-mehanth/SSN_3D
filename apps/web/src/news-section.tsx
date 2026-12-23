import { useCallback, useEffect, useState } from 'react'
import { moment } from './analytics'
import { address, copyText, home, ownPage } from './share'
import { alertState, arrivesQuietly, becomeSender, deliver, loadNews, markSeen, publish, savedWishes, senderInfo, setArrivesQuietly, turnOff, turnOn, useNews, withdraw, type AlertState, type NewsItem } from './news'

function Switch({ label, on, disabled, onChange }: { label: string; on: boolean; disabled?: boolean; onChange: () => void }) {
  return <button type="button" role="switch" aria-checked={on} disabled={disabled} className="menu-switch" onClick={onChange}>{label}<i aria-hidden="true" /></button>
}
const when = (iso: string) => {
  const then = new Date(iso), minutes = (Date.now() - then.getTime()) / 60000
  return minutes < 2 ? 'Just now' : minutes < 60 ? `${Math.round(minutes)} minutes ago` : minutes < 1440 ? `${Math.round(minutes / 60)} ${Math.round(minutes / 60) === 1 ? 'hour' : 'hours'} ago` : then.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })
}

/** Turning notifications on and off for this device. */
function Alerts({ ready }: { ready: boolean }) {
  const [state, setState] = useState<AlertState | null>(null)
  const [wishes, setWishes] = useState(savedWishes)
  const [quiet, setQuiet] = useState(arrivesQuietly)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [copied, setCopied] = useState(false)
  useEffect(() => { void alertState().then(setState) }, [])
  const on = async (next = wishes) => {
    setBusy(true); setError('')
    const answer = await turnOn(next)
    if (answer.ok) { setWishes(next); moment('/alerts/on') } else setError(answer.error!)
    setState(await alertState()); setBusy(false)
  }
  const off = async () => { setBusy(true); await turnOff(); setState(await alertState()); setBusy(false) }
  return <section className="news-alerts" data-on={state === 'on'}>
    <h3>{state === 'on' ? 'Notifications are on' : 'Get notified'}</h3>
    {state === 'on' ? <>
      <Switch label="News and events" on={wishes.news} disabled={busy} onChange={() => void on({ ...wishes, news: !wishes.news })} />
      <Switch label="When a friend comes onto the campus" on={wishes.friends} disabled={busy} onChange={() => void on({ ...wishes, friends: !wishes.friends })} />
      <button type="button" className="menu-link" disabled={busy} onClick={() => void off()}>Turn off on this device</button>
    </> : <>
      <p>{state === 'blocked' ? `Your browser is blocking notifications from this site. Press the icon beside the address, allow notifications, then reload the page.`
        : state === 'home-screen' ? 'On an iPhone or iPad, add SSN World to your home screen first: press Share, then Add to Home Screen. Open it from there and come back to this page.'
        : state === 'other-browser' ? `This app’s built-in browser can’t show notifications. Open ${address} in Chrome or Safari to turn them on.`
        : state === 'unsupported' ? 'This browser can’t show notifications. The news below is always here.'
        : !ready ? 'Notifications are being set up. Check back soon.'
        : 'Hear about events on the campus, and know when a friend comes in, even when the site is closed.'}</p>
      {state === 'other-browser' && <button type="button" className="ui-quiet" onClick={async () => setCopied(await copyText(home()))}>{copied ? 'Copied' : 'Copy the address'}</button>}
      {state === 'off' && ready && <button type="button" className="ui-primary" disabled={busy} onClick={() => void on()}>{busy ? 'One moment' : 'Turn on notifications'}</button>}
    </>}
    {error && <p className="news-error" role="alert">{error}</p>}
    <Switch label="Let my friends know when I arrive" on={!quiet} onChange={() => { setArrivesQuietly(!quiet); setQuiet(!quiet) }} />
  </section>
}

const pages: [string, string][] = [['/', 'The campus from above'], ['/?view=drive', 'Straight into walking and driving'], ['/?build', 'The campus building itself'], ['/ar/', 'The AR model']]

/** Writing to everyone. The database checks who is asking, whatever this page shows. */
function Composer({ devices, onSent }: { devices: number; onSent: () => void }) {
  const [title, setTitle] = useState(''), [body, setBody] = useState(''), [link, setLink] = useState('/')
  const [step, setStep] = useState<'write' | 'sure' | 'sending' | 'stopped' | 'done'>('write')
  const [error, setError] = useState(''), [count, setCount] = useState({ sent: 0, left: devices }), [id, setId] = useState<number | null>(null)
  const ready = title.trim().length >= 3 && body.trim().length >= 3
  const go = async (item: number) => {
    setStep('sending')
    const base = count.sent, answer = await deliver(item, (sent, left) => setCount({ sent: base + sent, left }))
    setStep(answer.done ? 'done' : 'stopped')
    onSent()
  }
  const send = async () => {
    setError(''); setStep('sending'); setCount({ sent: 0, left: devices })
    const made = await publish(title, body, link)
    if (!made.ok || !made.id) { setError(made.error ?? 'Nothing was sent.'); setStep('write'); return }
    setId(made.id)
    await go(made.id)
  }
  return <section className="news-composer">
    <h3>Send to everyone</h3>
    {step === 'write' && <>
      <label>Title<input value={title} maxLength={60} placeholder="Midnight countdown" onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Message<textarea value={body} maxLength={180} rows={3} placeholder="Meet at the clock tower at 11:45 tonight." onChange={(e) => setBody(e.target.value)} /></label>
      <label>When they tap it, open<select value={link} onChange={(e) => setLink(e.target.value)}>{pages.map(([to, name]) => <option key={to} value={to}>{name}</option>)}</select></label>
      <button type="button" className="ui-primary" disabled={!ready} onClick={() => setStep('sure')}>Look it over</button>
    </>}
    {step === 'sure' && <>
      <div className="news-preview"><img src={`${import.meta.env.BASE_URL}brand/icon-192.png`} alt="" width="38" height="38" /><div><strong>{title.trim()}</strong><span>{body.trim()}</span></div></div>
      <p>This goes to {devices === 1 ? 'one device' : `${devices} devices`} and onto the news list. A notification can’t be taken back once it is sent.</p>
      <div className="news-row"><button type="button" className="ui-primary" onClick={() => void send()}>Send now</button><button type="button" className="ui-quiet" onClick={() => setStep('write')}>Change it</button></div>
    </>}
    {step === 'sending' && <p role="status">Sending. {count.sent} sent, {count.left} to go. Keep this page open.</p>}
    {step === 'stopped' && <><p role="alert">It is on the news list and went to {count.sent}, then the connection stopped.</p><button type="button" className="ui-primary" onClick={() => id && void go(id)}>Send the rest</button></>}
    {step === 'done' && <><p role="status">Sent to {count.sent === 1 ? 'one device' : `${count.sent} devices`}.</p><button type="button" className="ui-quiet" onClick={() => { setTitle(''); setBody(''); setStep('write') }}>Write another</button></>}
    {error && <p className="news-error" role="alert">{error}</p>}
  </section>
}

function TeamDoor({ onIn }: { onIn: () => void }) {
  const [open, setOpen] = useState(false), [code, setCode] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  if (!open) return <button type="button" className="menu-link news-door" onClick={() => setOpen(true)}>I run this site</button>
  return <form className="news-composer" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const answer = await becomeSender(code); setBusy(false); if (answer.ok) onIn(); else setError(answer.error ?? 'Try again.') }}>
    <label>Sender code<input value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={30} placeholder="XXXX-XXXX-XXXX-XXXX" onChange={(e) => setCode(e.target.value)} /></label>
    <button type="submit" className="ui-quiet" disabled={busy || code.trim().length < 16}>Use this code</button>
    {error && <p className="news-error" role="alert">{error}</p>}
  </form>
}

export function NewsSection() {
  const { items, ready, seen } = useNews()
  const [fresh] = useState(seen)
  const [info, setInfo] = useState({ sender: false, devices: 0 })
  const look = useCallback(() => { void senderInfo().then(setInfo).catch(() => {}) }, [])
  useEffect(() => { void loadNews(); look() }, [look])
  useEffect(() => { if (items.length) markSeen() }, [items])
  const remove = async (item: NewsItem) => { if (await withdraw(item.id)) void loadNews() }
  return <>
    {info.sender && <Composer devices={info.devices} onSent={() => { void loadNews(); look() }} />}
    <Alerts ready={ready} />
    <h3>What’s new</h3>
    {items.length ? <ul className="news-list">{items.map((item) => <li key={item.id} data-new={item.id > fresh}>
      <strong>{item.title}</strong><time dateTime={item.created_at}>{when(item.created_at)}</time><p>{item.body}</p>
      {(item.link !== '/' || info.sender) && <div className="news-row">{item.link !== '/' && <a href={ownPage(item.link)}>Open</a>}{info.sender && <button type="button" className="menu-link" onClick={() => void remove(item)}>Remove from the list</button>}</div>}
    </li>)}</ul> : <p>{ready ? 'Nothing yet. Events and updates will show up here.' : 'No news to show right now.'}</p>}
    {!info.sender && <TeamDoor onIn={look} />}
  </>
}
