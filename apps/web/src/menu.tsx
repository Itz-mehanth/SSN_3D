import { timeNames, times, type Lighting } from './world/clock'
import { useState, type ReactNode } from 'react'
import type { CampusData, Place } from './campus-scene'
import { ControlsList } from './hud'
import type { Bindings, LookSettings } from './play-model'
import { NewsSection } from './news-section'
import { issuesUrl, repoUrl, SourceLink } from './notice'
import { rank, rupees, useGame } from './life/game'
import { clock, jobList } from './life/jobs'

export type MenuTab = 'news' | 'settings' | 'places' | 'jobs' | 'controls' | 'about'
export type Challenge = { id: string; name: string; description: string; value: number; target: number }
const tabs: [MenuTab, string][] = [['news', 'News'], ['settings', 'Settings'], ['places', 'Places'], ['jobs', 'Jobs'], ['controls', 'Controls'], ['about', 'About']]

function Choice<T extends string>({ label, value, options, onChange, note }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; note?: string }) {
  return <fieldset className="menu-choice"><legend>{label}</legend><div>{options.map(([id, name]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}</div>{note && <p>{note}</p>}</fieldset>
}
function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: () => void }) {
  return <button type="button" role="switch" aria-checked={on} className="menu-switch" onClick={onChange}>{label}<i aria-hidden="true" /></button>
}

export function Menu({ tab, onTab, onClose, keys, onKeys, looking, onLooking, data, driving, touch, places, discovered, challenges, quality, tier, onQuality, lighting, onLighting, view, onView, sound, volume, onSound, onVolume, haptics, onHaptics, passengers, onPassengers, clashes, onClashes, performance, onPerformance, fullscreen, onFullscreen, onClip, onInvite, onTour, onBuild, onPhoto, onRestart, onReset, onPlace, onTravel, onNotice, onLeave, onJob, weather, onWeather, flowing, onFlowing }: {
  tab: MenuTab; onTab: (tab: MenuTab) => void; onClose: () => void; keys: Bindings; onKeys: (keys: Bindings) => void; looking: LookSettings; onLooking: (look: LookSettings) => void; data?: CampusData; driving: boolean; touch: boolean
  places: Place[]; discovered: string[]; challenges: Challenge[]
  quality: 'auto' | 'low' | 'balanced' | 'ultra'; tier: string; onQuality: (q: 'auto' | 'low' | 'balanced' | 'ultra') => void
  lighting: Lighting; onLighting: (l: Lighting) => void
  view: string; onView: (view: 'aerial' | 'plan' | 'landscape') => void
  sound: boolean; volume: number; onSound: () => void; onVolume: (v: number) => void; haptics: boolean; onHaptics: () => void
  passengers: boolean; onPassengers: () => void; clashes: boolean; onClashes: () => void
  performance: boolean; onPerformance: () => void; fullscreen: boolean; onFullscreen: () => void
  onTour: (mode: 'watch' | 'walk') => void
  onClip?: () => void; onInvite: () => void; onBuild: () => void; onPhoto: () => void; onRestart: () => void; onReset: () => void; onPlace: (p: Place) => void; onTravel: (p: Place) => void; onNotice: () => void; onLeave: () => void; onJob: (id: string) => void
  weather: 'changing' | 'clear' | 'rain'; onWeather: (w: 'changing' | 'clear' | 'rain') => void; flowing: boolean; onFlowing: () => void
}) {
  const [query, setQuery] = useState('')
  const g = useGame(), finished = Object.values(g.done).reduce((a, b) => a + b, 0)
  const found = places.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
  const link = (href: string, text: ReactNode) => <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>
  return <>
    <div className="menu-shade" onClick={onClose} />
    <aside className="menu" role="dialog" aria-label="Menu">
      <header><h2>{tabs.find(([id]) => id === tab)![1]}</h2><button type="button" className="ui-close" aria-label="Close menu" onClick={onClose}>×</button></header>
      <nav aria-label="Menu sections">{tabs.map(([id, name]) => <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => onTab(id)}>{name}</button>)}</nav>
      <div className="menu-body">
        {tab === 'news' && <NewsSection />}
        {tab === 'settings' && <>
          <Choice label="Time of day" value={lighting} onChange={onLighting} options={times.map((time) => [time, timeNames[time]] as const)} />
          <Choice label="Weather" value={weather} onChange={onWeather} options={[['changing', 'Changing'], ['clear', 'Clear'], ['rain', 'Rain']]} note={driving ? undefined : 'Rain falls once you are walking or driving.'} />
          <Choice label="Graphics" value={quality} onChange={onQuality} options={[['auto', 'Automatic'], ['low', 'Low'], ['balanced', 'Balanced'], ['ultra', 'High']]}
            note={quality === 'auto' ? `Lowers detail by itself if the campus runs slowly. Now: ${tier === 'ultra' ? 'high' : tier}.` : quality === 'low' ? 'Best for older phones and laptops. Shadows are off.' : quality === 'ultra' ? 'Sharpest picture. Needs a good graphics card.' : 'Works well on most laptops.'} />
          <div className="menu-group">
            <Switch label="Time passes while you explore" on={flowing} onChange={onFlowing} />
            <Switch label="Sound" on={sound} onChange={onSound} />
            <label className="menu-range">Volume<input type="range" min="0" max="1" step="0.05" value={volume} disabled={!sound} onChange={(e) => onVolume(Number(e.target.value))} /></label>
            {touch && <Switch label="Vibration" on={haptics} onChange={onHaptics} />}
            <Switch label="Fights and crashes with other players" on={clashes} onChange={onClashes} />
            <Switch label="Let other people ride with you" on={passengers} onChange={onPassengers} />
            <Switch label="Full screen" on={fullscreen} onChange={onFullscreen} />
            <Switch label="Show frame rate" on={performance} onChange={onPerformance} />
          </div>
          {driving ? <div className="menu-actions">
            <button type="button" onClick={onInvite}>Invite friends</button><button type="button" onClick={onPhoto}>Take a photo</button>{onClip && <button type="button" onClick={onClip}>Save a clip</button>}<button type="button" onClick={onReset}>Back to the start</button><button type="button" onClick={onLeave}>Leave to the campus view</button>
          </div> : <><button type="button" className="menu-link" onClick={onBuild}>Watch the campus build itself</button><Choice label="Camera" value={view as 'aerial'} onChange={onView} options={[['landscape', 'Fly around'], ['aerial', 'Whole campus'], ['plan', 'From above']]} /></>}
          <a className="menu-link" href={`${import.meta.env.BASE_URL}ar/`}>Put the campus on your table in AR</a>
          <button type="button" className="menu-link" onClick={onRestart}>Picture broken? Restart graphics on Low</button>
        </>}
        {tab === 'places' && <>
          <p>New here? Take the guided tour.</p>
          <div className="menu-actions"><button type="button" onClick={() => onTour('watch')}>Watch from above</button><button type="button" onClick={() => onTour('walk')}>Walk it</button></div>
          <input className="menu-search" type="search" aria-label="Search places" placeholder="Search places" value={query} onChange={(e) => setQuery(e.target.value)} />
          <p>{driving ? 'Pick a place to be guided there, or jump straight to it.' : 'Pick a place to fly to it.'} You have visited {places.filter((p) => discovered.includes(p.id)).length} of {places.length}.</p>
          <ul className="menu-places">{found.map((place) => <li key={place.id}>
            <button type="button" onClick={() => onPlace(place)}><i data-seen={discovered.includes(place.id)} aria-label={discovered.includes(place.id) ? 'Visited' : 'Not visited'} />{place.name}</button>
            {driving && <button type="button" className="ui-quiet" aria-label={`Jump to ${place.name}`} onClick={() => onTravel(place)}>Jump</button>}
          </li>)}</ul>
          {!found.length && <p>No place matches “{query}”. Try a department or building name.</p>}
        </>}
        {tab === 'controls' && <ControlsList touch={touch} {...{ keys, onKeys, looking, onLooking }} />}
        {tab === 'jobs' && <>
          <p>You have {rupees(g.money)} and {finished === 1 ? 'one job' : `${finished} jobs`} behind you. Rank: {rank(finished).toLowerCase()}. Look for the yellow and black rings, or go straight to one.</p>
          <ul className="menu-jobs">{jobList.map((job) => <li key={job.id}><strong>{job.title}</strong><p>{job.how}</p>
            <span>{[g.done[job.id] ? `Done ${g.done[job.id]} ${g.done[job.id] === 1 ? 'time' : 'times'}` : 'Not done yet', g.best[job.id] ? `best ${clock(g.best[job.id])}` : null].filter(Boolean).join(', ')}</span>
            <button type="button" className="ui-quiet" onClick={() => onJob(job.id)}>Go there</button></li>)}</ul>
          <h3>Challenges</h3><p>Progress is saved on this device.</p><ul className="menu-challenges">{challenges.map((c) => { const done = c.value >= c.target; return <li key={c.id} data-done={done}><strong>{c.name}</strong><span>{done ? 'Done' : `${Math.floor(c.value)} of ${c.target}`}</span><p>{c.description}</p><progress aria-label={c.name} value={Math.min(c.value, c.target)} max={c.target} /></li> })}</ul></>}
        {tab === 'about' && <div className="menu-about">
          <p>SSN World is made by students, for students. It is an independent project, not an official college service, and it is still under development.</p>
          <button type="button" className="menu-link" onClick={onNotice}>What is accurate and what is not</button>
          <h3>Help us get it right</h3>
          <p>If you know the campus, tell us what is wrong or missing. Photos of buildings help most. Please leave out anything private and any faces.</p>
          <p>{link(issuesUrl, 'Report something wrong')}</p>
          <h3>The code is open</h3>
          <p>Designers and developers are welcome. {link(`${repoUrl}#readme`, 'Read how it is built')}, use it for your own campus, or send an improvement. It is free to reuse under the {link(`${repoUrl}/blob/main/LICENSE`, 'MIT licence')}.</p>
          <SourceLink />
          <h3>What we count</h3>
          <p>We count visits and a few actions, such as places reached and jobs finished, to see what works. There are no cookies in it and nothing that says who you are.</p>
          <h3>Credits</h3>
          <p>Characters by Kenney (CC0), with outfits redrawn for this project. Voices are computer-generated with Kokoro (Apache 2.0), and the people are fictional. Music and sound effects are made in your browser as you play.</p>
          <p>The race car is {link('https://vinish.dev/free-3d-models/low-poly-cars/', 'Race Car 01 by vinish.dev')}, used under {link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')} with moving wheels added. {link(`${repoUrl}/blob/main/THIRD-PARTY.md`, 'All credits')}</p>
          <p>Some paths, outlines and roofs were traced from {link('https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9', 'Esri World Imagery')}. Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community.</p>
          {data && <p><a href={data.source.licenseUrl}>{data.source.attribution}</a></p>}
        </div>}
      </div>
    </aside>
  </>
}
