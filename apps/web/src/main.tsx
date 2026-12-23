import { Component, Suspense, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas } from '@react-three/fiber'
import { clearFixture, FixtureScene, type MeshStats, type Preset } from './scene'
import { CampusApp } from './campus'
import { startAnalytics } from './analytics'
import './styles.css'

interface Fixture {
  id: string
  name: string
  description: string
  model: string
}

interface FixtureManifest {
  fixtures: Fixture[]
}

class ViewportBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return <div className="stage-message" role="alert">The 3D view is unavailable. Check WebGL support or reload the model.</div>
    }
    return this.props.children
  }
}

const base = `${import.meta.env.BASE_URL}world/phase-0/`
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 3 })

function App() {
  const [manifest, setManifest] = useState<FixtureManifest>()
  const [manifestError, setManifestError] = useState(false)
  const [selected, setSelected] = useState('opening')
  const [preset, setPreset] = useState<Preset>('exported')
  const [stats, setStats] = useState<MeshStats>()
  const [reset, setReset] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const fixture = manifest?.fixtures.find(({ id }) => id === selected)

  useEffect(() => {
    const request = new AbortController()
    async function load() {
      try {
        const response = await fetch(`${base}manifest.json`, { signal: request.signal, cache: 'no-cache' })
        if (!response.ok) throw new Error(`Manifest HTTP ${response.status}`)
        const data: FixtureManifest = await response.json()
        if (!request.signal.aborted) setManifest(data)
      } catch {
        if (!request.signal.aborted) setManifestError(true)
      }
    }
    void load()
    return () => request.abort()
  }, [attempt])

  function reload() {
    if (fixture) clearFixture(`${base}${fixture.model}`)
    setStats(undefined)
    setManifestError(false)
    setAttempt(attempt + 1)
  }

  return (
    <div className="shell">
      <header className="masthead">
        <div className="brand"><span className="brand-mark" aria-hidden="true">S</span> SSN World</div>
        <div className="fixture-nav">
          <span className="notice">Synthetic test world — not SSN</span>
          <a className="view-link" href={import.meta.env.BASE_URL}>Campus overview</a>
        </div>
      </header>

      <main className="workspace">
        <aside className="panel">
          <h1>Fixture <span>viewer</span></h1>
          <div className="form">
            <label htmlFor="fixture">Sculta fixture</label>
            <select id="fixture" value={fixture?.id ?? ''} disabled={!manifest} onChange={(event) => {
              setStats(undefined)
              setSelected(event.currentTarget.value)
            }}>
              {!manifest && <option value="">Awaiting fixture assets</option>}
              {manifest?.fixtures.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
            {fixture && <p className="description">{fixture.description}</p>}
          </div>

          <fieldset className="form materials">
            <legend>Material preset</legend>
            <div className="segments">
              {(['exported', 'clay'] as const).map((value) => (
                <button key={value} type="button" aria-pressed={preset === value} onClick={() => setPreset(value)}>
                  {value === 'exported' ? 'Exported' : 'Clay'}
                </button>
              ))}
            </div>
          </fieldset>

          <section className="stats" aria-labelledby="model-stats">
            <h2 id="model-stats">Loaded GLB</h2>
            <dl>
              <div><dt>Meshes</dt><dd data-testid="meshes">{stats ? number.format(stats.meshes) : '—'}</dd></div>
              <div><dt>Triangles</dt><dd data-testid="triangles">{stats ? number.format(stats.triangles) : '—'}</dd></div>
              <div><dt>Exported materials</dt><dd data-testid="materials">{stats ? number.format(stats.materials) : '—'}</dd></div>
              <div><dt>Bounds (X × Y × Z)</dt><dd data-testid="bounds">{stats ? `${stats.size.map((axis) => number.format(axis)).join(' × ')} m` : '—'}</dd></div>
            </dl>
          </section>
        </aside>

        <section className="viewport" aria-label="3D fixture viewport">
          <div className="stage" aria-busy={Boolean(fixture && !stats)} data-ready={Boolean(stats)}>
            {fixture && (
              <ViewportBoundary key={`${fixture.id}-${attempt}`}>
                <Canvas shadows="percentage" frameloop="demand" dpr={[1, 1.5]} camera={{ fov: 37, near: 0.05, far: 200 }}
                  fallback={<div className="stage-message" role="alert">WebGL is unavailable.</div>}>
                  <Suspense fallback={null}>
                    <FixtureScene
                      url={`${base}${fixture.model}`} preset={preset} reset={reset} onStats={setStats}
                    />
                  </Suspense>
                </Canvas>
              </ViewportBoundary>
            )}
            {!fixture && <div className="stage-message" role={manifestError ? 'alert' : 'status'}>
              {manifestError ? <>Fixture assets are unavailable. Run <code>npm run assets:build</code>, then reload.</> : 'Loading fixtures…'}
            </div>}
            <div className="stage-label"><span /> {fixture?.name ?? 'Fixture viewport'}</div>
            <button type="button" className="reset" onClick={() => setReset(reset + 1)} disabled={!stats}>Reset view</button>
          </div>
          <footer className="viewport-footer">
            <span>Drag to orbit · Scroll or pinch to zoom</span>
            <button type="button" onClick={reload}>Reload model</button>
            <span className="grid-note">1 m grid · Y up</span>
          </footer>
        </section>
      </main>
    </div>
  )
}

startAnalytics()
const showFixtures = new URLSearchParams(window.location.search).get('view') === 'fixtures'
createRoot(document.getElementById('root')!).render(showFixtures ? <App /> : <CampusApp />)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load',()=>{void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(error=>console.warn('PWA registration failed',error))})
}
