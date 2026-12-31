// Rebuilds everything in apps/web/public/ar from the campus as it is now:  npm run art:miniature
// Steps can be named to run only those, for work on the model itself:      npm run art:miniature -- build life pack stills
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { HERE, HOME, OUT, PHASE, REPO, SOURCES, WORK, hash } from './places.mjs'

fs.mkdirSync(WORK, { recursive: true })
process.env.MINI_WORK = WORK
const run = (program, args) => { const { status, error } = spawnSync(program, args, { cwd: REPO, stdio: 'inherit', env: process.env }); if (status !== 0) { console.error(error ?? `${path.basename(args.find((a) => /\.(py|mjs)$/.test(a)) ?? program)} failed; apps/web/public/ar may be half made. Run this again.`); process.exit(1) } }
const node = (file) => run(process.execPath, [path.join(HERE, file)])

// Python with exactly the packages named in requirements.txt, in a folder of its own outside the repository.
const venv = process.env.MINI_VENV ?? path.join(HOME, 'venv'), windows = process.platform === 'win32', python = path.join(venv, windows ? 'Scripts/python.exe' : 'bin/python')
function packages() {
  if (!fs.existsSync(python)) run(process.env.PYTHON ?? (windows ? 'py' : 'python3'), [...(windows && !process.env.PYTHON ? ['-3.13'] : []), '-m', 'venv', venv])
  const wanted = path.join(HERE, 'requirements.txt'), done = path.join(venv, 'installed.txt')
  if (fs.existsSync(done) && fs.readFileSync(done, 'utf8') === hash(wanted)) return
  run(python, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '--only-binary', ':all:', '--index-url', 'https://pypi.org/simple', '-r', wanted])
  fs.writeFileSync(done, hash(wanted))
}
const py = (file, ...more) => run(python, ['-W', 'ignore', path.join(HERE, file), ...more])
const steps = {
  capture: () => node('capture.mjs'),
  build: () => { packages(); py('build.py') },
  life: () => node('life.mjs'),
  pack: () => { packages(); py('pack.py'); node('shrink.mjs'); py('pack.py', 'usdz') },
  stills: () => node('stills.mjs'),
}
const asked = process.argv.slice(2), wrong = asked.filter((s) => !steps[s])
if (wrong.length) { console.error(`No step called ${wrong.join(', ')}. There are: ${Object.keys(steps).join(', ')}`); process.exit(1) }
const started = Date.now()
for (const [name, step] of Object.entries(steps)) if (!asked.length || asked.includes(name)) { console.log(`\n== ${name}`); step() }

// What the model was made from. tests/integration/miniature.test.mjs compares this with the world the site has now.
const from = Object.fromEntries(SOURCES.map((f) => [f, hash(path.join(WORK, f))]))
const files = Object.fromEntries(fs.readdirSync(OUT).filter((f) => f !== 'made-from.json').sort().map((f) => [f, hash(path.join(OUT, f))]))
fs.writeFileSync(path.join(OUT, 'made-from.json'), JSON.stringify({ from, files }))
console.log(`\nDone in ${Math.round((Date.now() - started) / 1000)} s`)
if (SOURCES.some((f) => from[f] !== hash(path.join(PHASE, f)))) console.log('The world changed while this ran, so the model is already behind it. Run it again when the world is finished.')
