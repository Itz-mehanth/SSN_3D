import { useEffect, useRef } from 'react'

const key = 'ssn-notice'
/** Raise this when the wording changes enough that returning visitors should read it again. */
const edition = 1
export const issuesUrl = 'https://github.com/Itz-mehanth/SSN_3D/issues/new'

export function noticeSeen() {
  try { return Number(localStorage.getItem(key)) >= edition } catch { return false }
}

/** Tells every first-time visitor, before anything else, what this model is and is not. */
export function DevelopmentNotice({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const node = dialog.current; if (node && !node.open) node.showModal() }, [])
  const close = () => {
    try { localStorage.setItem(key, String(edition)) } catch { /* Storage is optional. */ }
    onClose()
  }
  return (
    <dialog ref={dialog} className="notice-card" aria-labelledby="notice-title" onClose={close}>
      <div className="kerb" aria-hidden="true" />
      <div className="notice-body">
        <h2 id="notice-title">This campus is still being built</h2>
        <p>SSN World is a student project in active development. It is not an official SSN website, and it is not an exact or architecturally accurate copy of the college.</p>
        <dl>
          <div><dt>Taken from map data</dt><dd>Roads, the campus boundary and most building outlines.</dd></div>
          <div><dt>Estimated by us</dt><dd>Building heights, windows, colours, trees and a few whole buildings. The ground is flat and you can’t go indoors yet.</dd></div>
        </dl>
        <p>Expect missing and wrong details. Please don’t rely on it for directions, measurements or safety.</p>
        <div className="notice-actions">
          <button type="button" className="ui-primary" autoFocus onClick={() => dialog.current?.close()}>I understand, show me the campus</button>
          <a href={issuesUrl} target="_blank" rel="noopener noreferrer">Report something wrong</a>
        </div>
      </div>
    </dialog>
  )
}

/** Stays on screen in every view, and reopens the full notice. */
export function DevelopmentTag({ onOpen }: { onOpen: () => void }) {
  return <button type="button" className="notice-tag" onClick={onOpen} title="What is accurate and what is not"><i className="kerb" aria-hidden="true" />Under development</button>
}
