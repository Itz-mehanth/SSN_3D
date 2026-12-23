import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MultiplayerManager, SocialSnapshot } from './network'
import { EMOTE_OPTIONS, type MultiplayerSnapshot } from './types'
import type { ReportCategory } from './social-service'
import { InvitePanel } from './invite-panel'

export type SocialPanel = 'chat' | 'nearby' | 'friends' | 'emotes' | 'invite' | null
const connectionLabels = {
  offline: 'Offline', connecting: 'Connecting', reconnecting: 'Reconnecting', fallback: 'Solo mode',
}

export function SocialHud({
  manager,
  mpSnapshot,
  social,
  selectedPlayerId,
  onSelectPlayer,
  onOpenWardrobe,
  panel,
  onPanelChange,
  suspended,
  driving,
  unread,
  askAlerts,
  onOpenNews,
  onSkipAlerts,
}: {
  manager: MultiplayerManager
  mpSnapshot: MultiplayerSnapshot
  social: SocialSnapshot
  selectedPlayerId: string | null
  onSelectPlayer: (id: string | null) => void
  onOpenWardrobe: () => void
  panel: SocialPanel
  onPanelChange: (panel: SocialPanel) => void
  suspended: boolean
  driving: boolean
  unread: boolean
  /** Time to offer notifications to someone who has been enjoying themselves for a while. */
  askAlerts: boolean
  onOpenNews: () => void
  onSkipAlerts: () => void
}) {
  const hud = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const [draft, setDraft] = useState('')
  const [chatError, setChatError] = useState<string | null>(null)
  const [reportCategory, setReportCategory] = useState<ReportCategory>('harassment')
  const [reportDetails, setReportDetails] = useState('')
  const [reportingId, setReportingId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const chatLog = useRef<HTMLDivElement>(null)
  const followLatest = useRef(true)
  const [atLatest, setAtLatest] = useState(true)
  /** Someone who has been here a while with nobody else about is told, once a visit, that they can bring people. */
  const [alone, setAlone] = useState<'no' | 'yes' | 'told'>('no')
  const byThemselves = driving && mpSnapshot.status === 'connected' && mpSnapshot.onlineCount === 1 && !social.meeting
  useEffect(() => {
    if (!byThemselves || alone !== 'no') { if (!byThemselves && alone === 'yes') setAlone('told'); return }
    const timer = window.setTimeout(() => setAlone('yes'), 50_000)
    return () => clearTimeout(timer)
  }, [byThemselves, alone])
  const [keyboardViewport, setKeyboardViewport] = useState<{ top: number; left: number; width: number; height: number } | null>(null)
  useLayoutEffect(() => {
    if (panel !== 'chat') { followLatest.current = true; setAtLatest(true); return }
    const log = chatLog.current
    if (log && followLatest.current) log.scrollTop = log.scrollHeight
  }, [panel, social.chatMessages, keyboardViewport])
  useEffect(() => {
    if (panel !== 'chat') return
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => {
      const active = document.activeElement === inputRef.current
      setKeyboardViewport(active && window.innerHeight - viewport.height > 80 ? { top: viewport.offsetTop, left: viewport.offsetLeft, width: viewport.width, height: viewport.height } : null)
    }
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    window.addEventListener('focusin', update)
    window.addEventListener('focusout', update)
    update()
    return () => { viewport.removeEventListener('resize', update); viewport.removeEventListener('scroll', update); window.removeEventListener('focusin', update); window.removeEventListener('focusout', update); setKeyboardViewport(null) }
  }, [panel])

  const pendingIncoming = useMemo(
    () => social.friendRequests.filter((r) => r.recipient_id === manager.getLocalId()),
    [social.friendRequests, manager],
  )
  const pendingOutgoing = useMemo(
    () => social.friendRequests.filter((r) => r.sender_id === manager.getLocalId()),
    [social.friendRequests, manager],
  )
  const onlineIds = useMemo(() => new Set(mpSnapshot.players.map((p) => p.id)), [mpSnapshot.players])
  const friendIds = useMemo(() => new Set(social.friends.map((f) => f.friend_id)), [social.friends])

  const nearbyPlayers = useMemo(() => {
    const loc = manager.localPosition
    return [...mpSnapshot.players]
      .map((p) => ({ ...p, distance: Math.hypot(p.x - loc.x, p.z - loc.z) }))
      .sort((a, b) => a.distance - b.distance)
  }, [mpSnapshot.players, manager])

  const selectedPlayer = useMemo(
    () => nearbyPlayers.find((p) => p.id === selectedPlayerId) ?? null,
    [nearbyPlayers, selectedPlayerId],
  )

  const names = useMemo(() => new Map(mpSnapshot.players.map((p) => [p.id, p.name])), [mpSnapshot.players])
  const doing = (p: { mode: string; riding: string | null }) => p.riding ? `Riding with ${p.riding === mpSnapshot.localId ? 'you' : names.get(p.riding) ?? 'someone'}` : p.mode === 'drive' ? 'Driving' : 'Walking'
  const lift = selectedPlayer && driving ? manager.lift(selectedPlayer.id) : null

  function setPanel(next: SocialPanel) {
    if (next && document.activeElement instanceof HTMLElement) opener.current = document.activeElement
    if (next) onSelectPlayer(null)
    onPanelChange(next)
    if (!next && panel) opener.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (suspended || (!panel && !selectedPlayerId)) return
    const closeOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || hud.current?.contains(event.target)) return
      onPanelChange(null)
      onSelectPlayer(null)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [panel, selectedPlayerId, suspended, onPanelChange, onSelectPlayer])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), Math.max(2600, toast.length * 70))
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    if (!social.notice || suspended) return
    setToast(social.notice)
    manager.clearNotice()
  }, [social.notice, suspended, manager])

  useEffect(() => {
    if (suspended) return
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable="true"]')
      const interactive = e.target instanceof HTMLElement && e.target.closest('button, a[href]')
      if (e.key === 'Enter' && !typing && !interactive && driving) {
        e.preventDefault()
        setPanel('chat')
        window.setTimeout(() => inputRef.current?.focus(), 40)
      } else if (e.key === 'Escape') {
        setPanel(null)
        onSelectPlayer(null)
        setReportingId(null)
      } else if ((e.key === 'b' || e.key === 'B') && !typing && driving && !e.repeat) {
        setPanel(panel === 'emotes' ? null : 'emotes')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [driving, onSelectPlayer, onPanelChange, panel, suspended])

  const sending = useRef(false)
  const sendChat = async () => {
    if (sending.current) return
    sending.current = true
    const res = await manager.sendChatMessage(draft)
    sending.current = false
    if (!res.ok) {
      setChatError(res.error ?? 'Could not send message.')
      return
    }
    setChatError(null)
    followLatest.current = true
    setAtLatest(true)
    if (chatLog.current) chatLog.current.scrollTop = chatLog.current.scrollHeight
    setDraft('')
  }

  return (
    <div ref={hud} hidden={suspended}>
      {toast && <div className="ssn-social-toast" role="status">{toast}</div>}

      {driving && !panel && !selectedPlayerId && (social.meeting || alone === 'yes') && <div className="ssn-meet" role="status">
        <span>{social.meeting?.state === 'here' ? `${social.meeting.name} is here now.` : social.meeting ? 'Your friend isn’t here yet. We’ll tell you when they come.' : 'Nobody else is here just now.'}</span>
        {social.meeting?.state === 'here' ? <button type="button" onClick={() => { const meeting = social.meeting; if (meeting?.state === 'here') manager.goTo(meeting.id) }}>Go to them</button>
          : <button type="button" onClick={() => { setAlone('told'); manager.dismissMeeting(); setPanel('invite') }}>Invite friends</button>}
        <button type="button" className="ssn-close-btn" aria-label="Close" onClick={() => { setAlone('told'); manager.dismissMeeting() }}>×</button>
      </div>}

      {driving && !panel && !selectedPlayerId && !social.meeting && alone !== 'yes' && askAlerts && <div className="ssn-meet" role="status">
        <span>Want to know when something happens on the campus?</span>
        <button type="button" onClick={onOpenNews}>Turn on alerts</button>
        <button type="button" className="ssn-close-btn" aria-label="Close" onClick={onSkipAlerts}>×</button>
      </div>}

      <div className="ssn-social-bar" aria-label="Social controls">
        {mpSnapshot.status !== 'offline' && <button
          type="button"
          className="mp-pill"
          style={{userSelect:"none",WebkitUserSelect:"none",touchAction:"manipulation"}}
          aria-label={mpSnapshot.status === 'connected' ? `${mpSnapshot.onlineCount} online` : connectionLabels[mpSnapshot.status]}
          data-status={mpSnapshot.status}
          aria-pressed={panel === 'nearby'}
          onClick={() => setPanel(panel === 'nearby' ? null : 'nearby')}
        >
          <span className="mp-dot" aria-hidden="true" />
          <span data-testid="mp-status-text">
            {mpSnapshot.status === 'connected'
              ? mpSnapshot.onlineCount
              : mpSnapshot.status === 'connecting' || mpSnapshot.status === 'reconnecting'
                ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M20 12a8 8 0 1 1-8-8"/><path d="M12 4h8v8"/></svg>
                : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="7" r="3"/><path d="M5 21v-3a7 7 0 0 1 14 0v3"/></svg>}
          </span>
        </button>}

        {driving && <>
        <button
          type="button"
          className="ssn-social-icon"
          aria-label="Chat with people nearby"
          title="Chat (Enter)"
          aria-pressed={panel === 'chat'}
          onClick={() => setPanel(panel === 'chat' ? null : 'chat')}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l2-4a8.5 8.5 0 1 1 15-4.5Z"/><path d="M8 11h8M8 15h5"/></svg>
        </button>

        <button
          type="button"
          className="ssn-social-icon"
          aria-label="Friends"
          title="Friends"
          aria-pressed={panel === 'friends'}
          onClick={() => {
            setPanel(panel === 'friends' ? null : 'friends')
            void manager.refreshSocialGraph()
          }}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/></svg>
          {pendingIncoming.length > 0 && <span className="ssn-badge">{pendingIncoming.length}</span>}
        </button>

        </>}
        {driving && (
          <button
            type="button"
            className="ssn-social-icon"
            aria-label="Gestures"
            title="Gestures (B)"
            aria-pressed={panel === 'emotes'}
            onClick={() => setPanel(panel === 'emotes' ? null : 'emotes')}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}><circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 0 0 8 0M9 9h.01M15 9h.01"/></svg>
          </button>
        )}

        {!driving && <button type="button" className="ssn-social-icon" aria-label={unread ? 'News, something new' : 'News and notifications'} title="News and notifications" onClick={onOpenNews}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}><path d="M6 9.5a6 6 0 0 1 12 0c0 5.5 2 7 2 7H4s2-1.5 2-7M10 20a2.2 2.2 0 0 0 4 0" /></svg>
          {unread && <span className="ssn-dot" />}
        </button>}

        <button
          type="button"
          className="ssn-social-icon"
          aria-label="Your character and ride"
          title="Your character and ride"
          onClick={onOpenWardrobe}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}><path d="m8 3-6 4 3 5 3-2v11h8V10l3 2 3-5-6-4a4 4 0 0 1-8 0Z"/></svg>
        </button>
      </div>

      {panel === 'emotes' && driving && (
        <div className="ssn-emote-wheel" role="menu" aria-label="Emote selector">
          {EMOTE_OPTIONS.map((em) => (
            <button
              key={em.id}
              type="button"
              role="menuitem"
              className="ssn-emote-btn"
              onClick={() => {
                manager.triggerEmote(em.id)
                setPanel(null)
                setToast(`${em.icon} ${em.label}`)
              }}
            >
              <span>{em.icon}</span>
              <small>{em.label}</small>
            </button>
          ))}
        </div>
      )}

      {panel === 'chat' && (
        <section className="ssn-social-panel ssn-chat-panel" style={keyboardViewport ? { position: 'fixed', top: keyboardViewport.top + 4, left: keyboardViewport.left + 4, right: 'auto', width: keyboardViewport.width - 8, maxHeight: keyboardViewport.height - 8, height: keyboardViewport.height - 8, boxSizing: 'border-box', zIndex: 100 } : undefined} role="dialog" aria-label="Proximity chat">
          <div className="ssn-panel-head">
            <strong>Chat within {social.chatRadiusM} m</strong>
            <button type="button" className="ssn-close-btn" aria-label="Close chat" onClick={() => setPanel(null)}>×</button>
          </div>
          <label className="ssn-radius-row">
            <span>How far your messages reach</span>
            <input
              type="range"
              min={10}
              max={80}
              step={5}
              value={social.chatRadiusM}
              onChange={(e) => manager.setChatRadius(Number(e.target.value))}
            />
          </label>
          <div ref={chatLog} className="ssn-chat-log" style={{ minHeight: 0, flex: '1 1 auto', overscrollBehavior: 'contain' }} aria-live="polite" onScroll={(e) => { const el = e.currentTarget; const near = el.scrollHeight - el.scrollTop - el.clientHeight < 32; followLatest.current = near; setAtLatest(near) }}>
            {social.chatMessages.length === 0 ? (
              <p className="ssn-empty">No messages yet. Say hello in English or தமிழ். Everyone nearby can read this, and messages are kept for three days so reports can be checked.</p>
            ) : (
              social.chatMessages.map((m) => (
                <div key={m.id} className="ssn-chat-msg">
                  <strong>{m.senderName}</strong>
                  <span>{m.text}</span>
                </div>
              ))
            )}
          </div>
          {!atLatest && <button type="button" className="ssn-chip" onClick={() => { followLatest.current = true; setAtLatest(true); if (chatLog.current) chatLog.current.scrollTop = chatLog.current.scrollHeight }}>↓ Latest messages</button>}
          {chatError && <small className="ssn-field-error" role="alert">{chatError}</small>}
          <div className="ssn-chat-input-row">
            <input
              ref={inputRef}
              style={{ fontSize: 16 }}
              enterKeyHint="send"
              value={draft}
              maxLength={160}
              placeholder="Message nearby players…"
              onChange={(e) => {
                setDraft(e.target.value)
                setChatError(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void sendChat()
                }
              }}
            />
            <button type="button" className="ssn-btn-primary" onClick={() => void sendChat()}>Send</button>
          </div>
        </section>
      )}

      {panel === 'invite' && <InvitePanel manager={manager} connected={mpSnapshot.status === 'connected'} onClose={() => setPanel(null)} />}

      {panel === 'nearby' && (
        <section className="ssn-social-panel" role="dialog" aria-label="Nearby players">
          <div className="ssn-panel-head">
            <strong>People here ({nearbyPlayers.length + 1})</strong>
            <button type="button" className="ssn-close-btn" aria-label="Close nearby list" onClick={() => setPanel(null)}>×</button>
          </div>
          <div className="ssn-list">
            <div className="ssn-list-item">
              <span className="mp-dot" style={{ background: manager.getAppearance().shirtColor }} />
              <div className="ssn-list-meta">
                <strong>{manager.getAppearance().name} (You)</strong>
                <small>{manager.getAppearance().bio || 'Exploring SSN'}</small>
              </div>
            </div>
            {nearbyPlayers.map((p) => (
              <button
                key={p.id}
                type="button"
                className="ssn-list-item ssn-list-btn"
                onClick={() => onSelectPlayer(p.id)}
              >
                <span className="mp-dot" style={{ background: p.shirtColor }} />
                <div className="ssn-list-meta">
                  <strong>{p.name}</strong>
                  <small>
                    {Math.round(p.distance)} m · {doing(p)}
                    {friendIds.has(p.id) ? ' · Friend' : ''}
                  </small>
                </div>
                <span aria-hidden="true">›</span>
              </button>
            ))}
          </div>
          {driving && <button type="button" className="ssn-btn-primary" onClick={() => setPanel('invite')}>Invite friends</button>}
        </section>
      )}

      {panel === 'friends' && (
        <section className="ssn-social-panel" role="dialog" aria-label="Friends">
          <div className="ssn-panel-head">
            <strong>Friends ({social.friends.length})</strong>
            <button type="button" className="ssn-close-btn" aria-label="Close friends" onClick={() => setPanel(null)}>×</button>
          </div>
          {pendingIncoming.length > 0 && (
            <div className="ssn-subsec">
              <span className="ssn-kicker">Wants to be friends</span>
              {pendingIncoming.map((r) => (
                <div key={r.id} className="ssn-list-item">
                  <div className="ssn-list-meta"><strong>{r.other_name}</strong></div>
                  <div className="ssn-inline-actions">
                    <button type="button" className="ssn-chip" onClick={() => void manager.respondToFriendRequest(r.id, 'accepted')}>Accept</button>
                    <button type="button" className="ssn-chip" onClick={() => void manager.respondToFriendRequest(r.id, 'rejected')}>Reject</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {pendingOutgoing.length > 0 && (
            <div className="ssn-subsec">
              <span className="ssn-kicker">Waiting for a reply</span>
              {pendingOutgoing.map((r) => (
                <div key={r.id} className="ssn-list-item">
                  <div className="ssn-list-meta"><strong>{r.other_name}</strong></div>
                  <button type="button" className="ssn-chip" onClick={() => void manager.respondToFriendRequest(r.id, 'cancelled')}>Cancel</button>
                </div>
              ))}
            </div>
          )}
          <div className="ssn-list">
            {social.friends.length === 0 ? (
              <p className="ssn-empty">No friends added yet. Tap a nearby player to connect.</p>
            ) : (
              social.friends.map((f) => (
                <div key={f.id} className="ssn-list-item">
                  <span className="mp-dot" style={{ background: onlineIds.has(f.friend_id) ? '#2d8a5b' : '#a6a1b5' }} />
                  <div className="ssn-list-meta">
                    <strong>{f.friend_name}</strong>
                    <small>{onlineIds.has(f.friend_id) ? 'Online' : 'Offline'}</small>
                  </div>
                  {driving && onlineIds.has(f.friend_id) && <button type="button" className="ssn-chip" onClick={() => { manager.goTo(f.friend_id); setPanel(null) }}>Go to them</button>}
                  <button type="button" className="ssn-chip" onClick={() => void manager.unfriend(f.id)}>Remove</button>
                </div>
              ))
            )}
          </div>
          <button type="button" className="ssn-btn-primary" onClick={() => setPanel('invite')}>Invite friends</button>
        </section>
      )}

      {selectedPlayer && (
        <section className="ssn-social-panel ssn-interaction-menu" role="dialog" aria-label={`Player ${selectedPlayer.name}`}>
          <div className="ssn-panel-head">
            <strong>{selectedPlayer.name}</strong>
            <button type="button" className="ssn-close-btn" aria-label="Close player menu" onClick={() => { onSelectPlayer(null); setReportingId(null) }}>×</button>
          </div>
          <p className="ssn-empty">{selectedPlayer.bio || `${doing(selectedPlayer)} · ${Math.round(selectedPlayer.distance)} m away`}</p>
          {reportingId === selectedPlayer.id ? (
            <div className="ssn-subsec">
              <select value={reportCategory} onChange={(e) => setReportCategory(e.target.value as ReportCategory)}>
                <option value="harassment">Harassment</option>
                <option value="offensive_username">Offensive username</option>
                <option value="spam">Spam</option>
                <option value="inappropriate_messages">Inappropriate messages</option>
                <option value="cheating">Cheating</option>
                <option value="other">Other</option>
              </select>
              <input
                value={reportDetails}
                maxLength={300}
                placeholder="Brief details (optional)"
                onChange={(e) => setReportDetails(e.target.value)}
              />
              <div className="ssn-inline-actions">
                <button type="button" className="ssn-btn-secondary" onClick={() => setReportingId(null)}>Cancel</button>
                <button
                  type="button"
                  className="ssn-btn-primary"
                  onClick={async () => {
                    const res = await manager.reportUser(selectedPlayer.id, reportCategory, reportDetails)
                    setReportingId(null)
                    setReportDetails('')
                    setToast(res.ok ? 'Report submitted.' : res.error ?? 'Failed to report.')
                  }}
                >
                  Submit
                </button>
              </div>
            </div>
          ) : (
            <div className="ssn-chip-row">
              {lift && manager.riding?.id !== selectedPlayer.id && (
                <button type="button" className="ssn-chip" disabled={lift.free < 1} onClick={() => { manager.wish = selectedPlayer.id; onSelectPlayer(null); setPanel(null) }}>
                  {lift.free < 1 ? `The ${lift.thing} is full` : `Get in the ${lift.thing}`}
                </button>
              )}
              {selectedPlayer.riding === mpSnapshot.localId && (
                <button type="button" className="ssn-chip" onClick={() => { manager.askToGetOut(selectedPlayer.id); setToast(`${selectedPlayer.name} has to get out`) }}>Ask to get out</button>
              )}
              {!friendIds.has(selectedPlayer.id) && (
                <button
                  type="button"
                  className="ssn-chip"
                  onClick={async () => {
                    const res = await manager.addFriend(selectedPlayer.id)
                    setToast(res.ok ? 'Friend request sent!' : res.error ?? 'Unable to send request.')
                  }}
                >
                  Add friend
                </button>
              )}
              <button
                type="button"
                className="ssn-chip"
                onClick={() => {
                  manager.triggerEmote('wave')
                  setToast(`Waved at ${selectedPlayer.name}`)
                }}
              >
                👋 Wave
              </button>
              <button
                type="button"
                className="ssn-chip"
                onClick={() => {
                  manager.toggleMute(selectedPlayer.id)
                  setToast(social.mutedIds.includes(selectedPlayer.id) ? 'Unmuted' : 'Muted')
                }}
              >
                {social.mutedIds.includes(selectedPlayer.id) ? 'Unmute' : 'Mute'}
              </button>
              <button
                type="button"
                className="ssn-chip"
                onClick={() => {
                  void manager.blockUser(selectedPlayer.id)
                  onSelectPlayer(null)
                  setToast('Player blocked.')
                }}
              >
                Block
              </button>
              <button
                type="button"
                className="ssn-chip"
                onClick={() => setReportingId(selectedPlayer.id)}
              >
                Report
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
