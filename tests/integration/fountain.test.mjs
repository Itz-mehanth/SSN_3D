import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { airTime, basin, bowl, breakAge, chop, drums, GRAVITY, heightAt, landing, reachOf, rippleSpeed, skirt, spouts, SPOUTS, thinning } from '../../apps/web/src/world/fountain-flow.ts'
import { fountainStone, wetSkin } from '../../apps/web/src/world/fountain-stone.ts'
import { fountainGarden } from '../../apps/web/src/world/landmarks.ts'
import { Mesher } from '../../apps/web/src/world/mesher.ts'

const source = (name) => readFile(new URL(`../../apps/web/src/${name}`, import.meta.url), 'utf8')
const garden = () => { const sink = { solid: new Mesher(), glass: new Mesher(), signs: [], beds: [] }; fountainGarden([0, 0], sink); return sink }

test('water falls at the real rate and the jets end exactly on the pool', () => {
  assert.equal(GRAVITY, 9.81)
  for (const { from, go, time } of spouts) {
    assert.ok(Math.abs(heightAt(from[1], go[1], time) - basin.level) < 1e-9)
    // Stepping through the fall by hand must agree with the closed form the shader uses.
    let y = from[1], v = go[1]; const steps = 20000, dt = time / steps
    for (let i = 0; i < steps; i++) { y += v * dt - GRAVITY * dt * dt / 2; v -= GRAVITY * dt }
    assert.ok(Math.abs(y - basin.level) < 1e-6)
  }
  assert.ok(Math.abs(airTime(1, 0, 0) - Math.sqrt(2 / GRAVITY)) < 1e-12)
})

test('every jet leaves by the edge of the bowl, misses the stone, and lands in the basin', () => {
  assert.equal(spouts.length, SPOUTS)
  for (const jet of spouts) {
    assert.ok(reachOf(jet) > bowl.lip + 0.2 && reachOf(jet) < basin.radius - 1)
    for (let k = 1; k <= 60; k++) {
      const t = jet.time * k / 60, r = Math.hypot(jet.from[0] + jet.go[0] * t, jet.from[2] + jet.go[2] * t), y = heightAt(jet.from[1], jet.go[1], t)
      for (const [radius, foot, head] of drums) assert.ok(r > radius || y < foot || y > head, `a jet passes through stone at ${r.toFixed(2)}, ${y.toFixed(2)}`)
    }
  }
  assert.ok(landing > 1 && landing < 1.4)
})

test('falling water thins as it speeds up, and jets break before they land', () => {
  assert.ok(Math.abs(thinning(0) - 1) < 1e-9)
  assert.ok(thinning(skirt.time) < thinning(skirt.time / 2) && thinning(skirt.time) < 0.15)
  assert.ok(breakAge(0.012, 3) > 0 && breakAge(0.02, 3) > breakAge(0.012, 3), 'a thicker jet holds together longer')
})

test('ripples travel at the speed water allows and none is steep enough to break', () => {
  // Long ripples follow gravity, short ones surface tension; the slowest of all is near 1.7 cm long and moves at 23 cm/s.
  const pace = (length) => { const k = 2 * Math.PI / length; return rippleSpeed(k, 10) / k }
  assert.ok(Math.abs(pace(0.017) - 0.231) < 0.004)
  assert.ok(pace(0.005) > pace(0.017) && pace(0.3) > pace(0.017))
  const steepest = chop.reduce((sum, w) => sum + w.height * Math.hypot(w.x, w.z), 0)
  assert.ok(steepest < 0.3, `slopes add up to ${steepest}`)
})

test('the stone stays inside the wall that stops a walker, and the pool meets it', () => {
  const solid = new Mesher(); fountainStone(0, 0, solid)
  const p = solid.position; let widest = 0, bad = 0
  for (let i = 0; i < p.length; i += 3) widest = Math.max(widest, Math.hypot(p[i], p[i + 2]))
  assert.ok(widest <= basin.rim + 1e-6 && widest > basin.rim - 0.01)
  // Faces and their light agree on which way is out, so nothing is drawn inside out.
  for (let t = 0; t < solid.index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => solid.index[t + k] * 3), u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], area = Math.hypot(...n), lit = [0, 1, 2].map((k) => solid.normal[a + k] + solid.normal[b + k] + solid.normal[c + k])
    if (area > 1e-7 && (n[0] * lit[0] + n[1] * lit[1] + n[2] * lit[2]) / area < 0) bad++
  }
  assert.equal(bad, 0)
  assert.ok(solid.index.length / 3 < 14000, `${solid.index.length / 3} triangles of stone`)
  assert.ok(wetSkin.every((skin) => skin.every(([, y], i) => !i || y < skin[i - 1][1])), 'water runs downhill')
})

test('open joints between stones are thin lines, not shaded bands', () => {
  const solid = new Mesher(); fountainStone(0, 0, solid)
  // Along the top of the wall slabs, dark columns must sit close together and be rare.
  const row = []
  for (let i = 0; i < solid.position.length / 3; i++) if (Math.abs(solid.position[i * 3 + 1] - 0.47) < 1e-6 && Math.hypot(solid.position[i * 3], solid.position[i * 3 + 2]) > 3.7) row.push([Math.atan2(solid.position[i * 3 + 2], solid.position[i * 3]), solid.color[i * 3]])
  row.sort((a, b) => a[0] - b[0])
  const bright = Math.max(...row.map((v) => v[1])), light = row.filter((v) => v[1] > bright * 0.6)
  let widest = 0
  for (let i = 1; i < light.length; i++) if (row.indexOf(light[i]) - row.indexOf(light[i - 1]) > 1) widest = Math.max(widest, light[i][0] - light[i - 1][0])
  assert.ok(light.length > row.length / 3 && widest > 0 && widest * 3.735 < 0.03, `a joint spreads over ${(widest * 3735).toFixed(0)} mm`)
})

test('the pergola is an open flowering ring with a lamp on every pillar and no roofs', () => {
  const { solid, beds } = garden()
  let highest = 0
  for (let i = 1; i < solid.position.length; i += 3) highest = Math.max(highest, solid.position[i])
  assert.ok(highest < 3.3, `something solid stands ${highest.toFixed(2)} m high over the ring`)
  let glowing = 0
  for (const s of solid.surf) if (s === 7) glowing++
  assert.equal(glowing / 24, 24, 'one six-sided lamp to a pillar')
  // The flowers have no gap a visitor could see through, entries included.
  const turns = beds.filter((b) => b.species === 'bougainvillea' && b.crown > 1.5).map((b) => ({ a: Math.atan2(b.z, b.x), half: b.crown / 2 / 11.5 })).sort((p, q) => p.a - q.a)
  for (let i = 1; i < turns.length; i++) assert.ok(turns[i].a - turns[i - 1].a < turns[i].half + turns[i - 1].half)
})

test('falling water is drawn as streaks fixed to the moment they left the bowl', async () => {
  const water = await source('world/fountain.tsx')
  // Patterns read the launch time, never the height, so gravity itself stretches them.
  assert.match(water, /birth = time - age/)
  assert.match(water, /strand = texture2D\(uNoise, vec2\(vWay\.x \* 6\., vWay\.z/)
  assert.match(water, /pinch = texture2D\(uNoise, vec2\(vJet\.w, vJet\.z/)
})

test('the water stays cheap: five draws, no files, and a plainer version for phones', async () => {
  const [water, scene] = await Promise.all([source('world/fountain.tsx'), source('campus-scene.tsx')])
  assert.equal(water.match(/^\s+(if \(fine\) )?add\('/gm).length, 5)
  assert.match(water, /if \(fine\) add\('mist'/)
  assert.doesNotMatch(water, /TextureLoader|fetch\(|\.webp|\.png/)
  assert.match(scene, /plain=\{quality === 'low' \|\| compactAssets\(\)\}/)
  assert.match(water, /depthWrite: !falls/)
  assert.equal(water.match(/#include <tonemapping_fragment>/g).length, water.match(/#include <colorspace_fragment>/g).length)
  assert.match(water, /animated \? clock\.elapsedTime : 0/)
})

test('the_fountain_never_flashes_from_high_up: a sample beyond the rim cannot send the sight line backwards', async () => {
  // With smoothed edges a pixel is asked about points just outside the pool. There the way to the wall came out below nothing, and light grew without end.
  const code = await source('world/fountain.tsx'), rim = Number(basin.radius)
  assert.match(code, /p \*= min\(1\., [^;]*\/ max\(length\(p\), 1e-4\)\)/, 'the point is not held inside the basin')
  const path = (r, slant) => { const x = Math.min(r, rim), a = slant * slant + 1e-6, b = x * slant; return Math.max(0, (-b + Math.sqrt(Math.max(0, b * b - a * (x * x - rim ** 2)))) / a) }
  for (const r of [0.4, 2, rim, rim + 0.5, rim + 4]) for (const slant of [1e-5, 0.01, 0.4]) assert.ok(path(r, slant) >= 0)
  assert.match(code, /path = max\(0\., min\(min\(wall, bottom\), foot\)\)/); assert.match(code, /c = clamp\(c, 0\., \d+\.\);/, 'one broken sample can still light up the picture')
  const finish = await source('world/finish.tsx'); assert.match(finish, /c = clamp\(c, vec3\(0\.\), vec3\(24\.\)\)/, 'the glow takes in light below nothing')
})
