import { useEffect, useState } from 'react'
import type { MultiplayerManager } from './network'
import { moment } from '../analytics'
import { copyText, hasShareSheet, home, openShareSheet } from '../share'

export function InvitePanel({ manager, connected, onClose }: { manager: MultiplayerManager; connected: boolean; onClose: () => void }) {
  const [link, setLink] = useState<string | null>(null)
  const [copied, setCopied] = useState<boolean | null>(null)
  useEffect(() => {
    let current = true
    void manager.inviteLink(home()).then((made) => { if (current) setLink(made) })
    return () => { current = false }
  }, [manager, connected])
  const url = link ?? home(), text = link ? 'I’m walking around SSN in 3D right now. Open this and you’ll land right next to me:' : 'Walk around SSN in 3D, right in your browser:'
  const sent = () => moment('/invite/sent')
  return (
    <section className="ssn-social-panel ssn-invite" role="dialog" aria-label="Invite friends">
      <div className="ssn-panel-head">
        <strong>Bring your friends</strong>
        <button type="button" className="ssn-close-btn" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <p>{link ? 'Whoever opens this link lands right next to you. It works today and tomorrow.' : 'You’re not connected right now, so friends can’t land next to you. You can still send them the campus.'}</p>
      <output>{url.replace(/^https?:\/\//, '')}</output>
      <div className="ssn-invite-actions">
        <a className="ssn-btn-primary" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noopener noreferrer" onClick={sent}>Send on WhatsApp</a>
        <button type="button" className="ssn-btn-secondary" onClick={async () => { const done = await copyText(url); setCopied(done); if (done) sent() }}>{copied ? 'Copied' : 'Copy link'}</button>
        {hasShareSheet() && <button type="button" className="ssn-btn-secondary" onClick={async () => { if (await openShareSheet({ title: 'SSN World', text, url })) sent() }}>More</button>}
      </div>
      {copied === false && <small className="ssn-field-error" role="alert">Your browser blocked copying. Press and hold the link above instead.</small>}
    </section>
  )
}
