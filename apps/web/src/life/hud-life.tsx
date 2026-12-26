import type { InputKind } from '../input'
import { commands } from './campus-life'
import { rank, rupees, useGame } from './game'
import { clock } from './jobs'
import { keyName, type Bindings } from '../play-model'

const Key = ({ children }: { children: string }) => <kbd>{children}</kbd>

/** Money, warning stars, the current job, subtitles and the cards that open and close a job. */
export function LifeHud({ keys, input, angle, distance }: { keys: Bindings; input: InputKind; angle: number; distance: number | null }) {
  const g = useGame(), touch = input === 'touch', jobs = Object.values(g.done).reduce((a, b) => a + b, 0)
  return <>
    <div className="life-purse" title={rank(jobs)}>
      <strong>{rupees(g.money)}</strong>
      {g.stars > 0 && <span className="life-stars" role="status" aria-label={`${g.stars} of 3 security warnings`}>{[1, 2, 3].map((n) => <svg key={n} viewBox="0 0 24 24" data-on={g.stars >= n} aria-hidden="true"><path d="m12 2.6 2.9 6.1 6.6.8-4.9 4.6 1.3 6.600L12 17.400l-5.9 3.3 1.3-6.600L2.5 9.500l6.6-.8z" /></svg>)}</span>}
    </div>
    {g.job && <div className="life-job">
      {g.goal && <svg viewBox="0 0 32 32" style={{ transform: `rotate(${angle}rad)` }} aria-hidden="true"><path d="M16 4 26 26 16 21 6 26Z" /></svg>}
      <div>
        <strong role="status">{g.job.objective}</strong>
        <span>{[g.goal && distance !== null ? `${g.goal.label}, ${distance < 20 ? 'here' : `${Math.round(distance / 5) * 5} m`}` : null, g.job.note].filter(Boolean).join('. ')}</span>
        {g.job.meter && <label>{g.job.meter.label}<progress max={1} value={g.job.meter.value} data-low={g.job.meter.value < 0.4} /></label>}
      </div>
      {g.job.time !== undefined && <b data-low={g.job.time < 15}>{clock(g.job.time)}</b>}
      <button type="button" aria-label="Stop this job" title="Stop this job (J)" onClick={() => commands.current?.quit()}>×</button>
    </div>}
    {!g.job && (g.offer || g.talk) && <div className="life-offers">
      {g.offer && <button type="button" onClick={() => commands.current?.job()}>{!touch && <Key>{keyName(keys.job)}</Key>}Start {g.offer.title}</button>}
      {g.talk && <button type="button" onClick={() => commands.current?.talk()}>{!touch && <Key>{keyName(keys.talk)}</Key>}{g.talk.staff ? 'Say Hi to' : 'Talk to'} {g.talk.name}</button>}
    </div>}
    {g.job && g.talk && <div className="life-offers"><button type="button" onClick={() => commands.current?.talk()}>{!touch && <Key>{keyName(keys.talk)}</Key>}{g.talk.staff ? 'Say Hi to' : 'Talk to'} {g.talk.name}</button></div>}
    {g.radio && <p className="life-radio" role="status">{g.radio}</p>}
    {g.subtitle && <p className="life-subtitle"><strong>{g.subtitle.who}</strong> {g.subtitle.text}</p>}
    {g.card && <div className="life-card" data-kind={g.card.kind} role="status" key={g.card.title + g.card.detail}>
      <i className="kerb" aria-hidden="true" /><strong>{g.card.title}</strong><span>{g.card.detail}</span>
      {g.card.amount !== undefined && !g.card.title.startsWith('₹') && <b>{g.card.amount > 0 ? '+' : '−'}{rupees(Math.abs(g.card.amount))}</b>}
    </div>}
  </>
}
