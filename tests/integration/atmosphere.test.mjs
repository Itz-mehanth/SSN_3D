import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { ShaderChunk } from 'three'
import { airFor, cloudGlsl, hazeGlsl, Nearest, softRadius } from '../../apps/web/src/world/atmosphere.ts'
import { blendRig, rigs, skylight } from '../../apps/web/src/world/sky.ts'

const world = (name) => readFile(new URL(`../../apps/web/src/world/${name}`, import.meta.url), 'utf8')

/** What a matt white wall looks like on screen, 0 to 1 per channel, worked out the way three.js and its ACES curve do. */
function wall(rig, facing, up = 0, white = 0.8) {
  const share = up * 0.5 + 0.5
  const seen = ['r', 'g', 'b'].map((k) => white * rig.exposure / 0.6 * (rig.sunColor[k] * rig.sunIntensity * facing / Math.PI + (rig.groundFill[k] * (1 - share) + rig.skyFill[k] * share) * rig.fill / Math.PI + (rig.fog[k] * (1 - share) + rig.horizon[k] * share) * rig.environment))
  const mul = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2])
  const a = mul([[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]], seen).map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081))
  return mul([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]], a).map((v) => Math.min(1, Math.max(0, v)) ** (1 / 2.2))
}
const light = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722

test('by day a sunlit white wall is near white and a shaded one a light blue grey, as in photographs of the campus', () => {
  const sunny = wall(rigs.day, 0.5), shaded = wall(rigs.day, 0)
  assert.ok(light(sunny) > 0.87 && light(sunny) < 0.98, `sunlit ${light(sunny).toFixed(2)}`)
  assert.ok(light(shaded) > 0.66 && light(shaded) < 0.84, `shaded ${light(shaded).toFixed(2)}`)
  assert.ok(shaded[2] >= shaded[0], 'shade leans blue')
})

test('light bounced from the ground is a pale warm grey, never olive', async () => {
  const { r, g, b } = rigs.day.groundFill
  assert.ok(r >= g && g >= b, 'warm, with no green in it'); assert.ok((r - b) / r < 0.3, 'hardly coloured')
  const bounce = (await world('sky.ts')).match(/col = mix\(uFog, vec3\(([^)]+)\)/)[1].split(',').map(Number)
  assert.ok(bounce[0] >= bounce[1] && bounce[1] >= bounce[2] && (bounce[0] - bounce[2]) / bounce[0] < 0.3, `reflections see ${bounce}`)
})

test('beams need a sun: none at night, none under rain cloud, most near sunset', () => {
  assert.equal(airFor(rigs.night).beams, 0)
  assert.equal(airFor(blendRig(rigs.day, rigs.day, 0, 1)).beams, 0)
  assert.ok(airFor(rigs.sunset).beams > airFor(rigs.day).beams * 1.5)
})

test('open air at midday stays crisp: no veil over buildings', () => {
  const { beams, open } = airFor(rigs.day)
  // 45 degrees from the sun, sixty metres of air, against a sunlit wall of about 1.
  const phase = (1 - 0.36) / (1.36 - 1.2 * Math.SQRT1_2) ** 1.5
  assert.ok(rigs.day.sunIntensity * beams * open * phase * (1 - Math.exp(-60 * 0.018)) < 0.03)
})

test('cloud shadows drift with the clouds in the sky and vanish with the sun', async () => {
  const turn = (await world('sky.ts')).match(/uTime \* (\.\d+)\)/)[1]
  assert.match(await world('atmosphere.ts'), new RegExp(`elapsed \\* 0?\\${turn}\\b`))
  assert.match(cloudGlsl, /atan\(d\.z, d\.x\) \* \.1591549/)
  assert.equal(airFor(rigs.night).cloudShade, 0)
})

test('mist round a lamp shows only while lamps are lit, and thickens in rain', () => {
  assert.equal(airFor(rigs.day).lampAir, 0); assert.equal(airFor(rigs.sunset).lampAir, 0)
  assert.ok(airFor({ ...rigs.night, storm: 1 }).lampAir > airFor(rigs.night).lampAir)
})

test('lamps glow at night and sunlit walls do not glow by day', async () => {
  const [, base, drop] = (await world('world.tsx')).match(/setGlowFloor\(this\.gl, ([\d.]+) - rig\.night \* ([\d.]+)\)/).map(Number)
  assert.ok(base - drop < 3, 'lamp heads and lit panes, at about 3, pass the night floor'); assert.ok(base > 0.8 * (rigs.day.sunIntensity + rigs.day.fill) / Math.PI + rigs.day.environment, 'a sunlit white wall stays under the day floor')
})

test('low graphics and phones never build the air, and a missing air never breaks the picture', async () => {
  const source = await world('world.tsx')
  assert.match(source, /this\.air = low \|\| compactAssets\(\) \? null : new Atmosphere/)
  assert.doesNotMatch(source, /this\.air\.(update|apply|dispose)/)
  assert.match(source, /if \(this\.air\) this\.sun\.shadow\.radius = softRadius/)
})

test('people who ask for less motion get no drifting dust, leaves or insects', async () => {
  const source = await world('atmosphere.ts')
  assert.match(source, /prefers-reduced-motion: reduce/); assert.match(source, /points\.visible = [^\n]*!this\.calm/)
})

test('sun shadows widen with height and use a fixed grid, so walls show no dots', () => {
  const chunk = ShaderChunk.shadowmap_pars_fragment, ours = chunk.slice(chunk.indexOf('shadowRadius < 0.'), chunk.indexOf('} else if ( frustumTest )'))
  assert.ok(ours.length > 200, 'the layered filter is in three.js’s shadow code')
  assert.doesNotMatch(ours, /interleavedGradientNoise|vogelDiskSample/)
  assert.ok(softRadius(1, 471) < 0); assert.ok(Math.abs(softRadius(1, 471) * 470 + 3) < 1e-9)
})

test('one broken pixel cannot bloom into a white spot', async () => {
  const source = await world('finish.tsx')
  // The Windows shader compiler drops isnan(), so the bits are read instead.
  assert.match(source, /floatBitsToUint/); assert.doesNotMatch(source, /any\(isnan/)
  assert.ok(source.match(/if \(broken\(c\)\)/g)?.length >= 3, 'the glow and the picture itself are both guarded')
})

test('haze can never hide more than about half of what is behind it', () => assert.match(hazeGlsl, /min\(\.55, 1\. - exp\(-optical\)\)/))

test('a lamp or a tree keeps its slot while it stays near, and fades out before it is dropped', () => {
  const places = new Float32Array(Array.from({ length: 40 }, (_, i) => [i * 3, 0]).flat()), near = new Nearest(places, 6, 60)
  let before = near.update(0, 0).map((s) => ({ ...s }))
  for (let x = 0.1; x < 60; x += 0.1) {
    const now = near.update(x, 0).map((s) => ({ ...s }))
    now.forEach((s, i) => {
      if (s.item === before[i].item) return
      assert.ok(before[i].weight < 0.1, `dropped at ${before[i].weight}`); assert.ok(s.weight < 0.1, `appeared at ${s.weight}`)
    })
    before = now
  }
})

test('the morning sun is low and comes from the side of the opening view, so shadows are long and in sight', async () => {
  const { sun } = rigs.day, [, azimuth] = (await world('drone.tsx')).match(/home: shot\([^)]*, ([\d.]+), [\d.]+\)/).map(Number)
  const length = Math.hypot(sun.x, sun.z) / sun.y
  assert.ok(length > 1.5 && length < 2.4, `a wall throws ${length.toFixed(1)} times its height`)
  const across = Math.abs(sun.x * Math.cos(azimuth) - sun.z * Math.sin(azimuth)) / Math.hypot(sun.x, sun.z)
  assert.ok(across > 0.7, `only ${across.toFixed(2)} of each shadow runs across the picture`)
})

test('the sun is clearly stronger than the open sky, or the campus looks flat from the air', () => {
  const { sunIntensity, sun, fill, environment } = rigs.day
  assert.ok(sunIntensity * sun.y / (fill + environment * Math.PI) > 0.85)
})

test('shadows painted into the ground follow the same sun as the moving ones', async () => {
  const build = await readFile(new URL('../../scripts/build-world.mjs', import.meta.url), 'utf8')
  assert.match(build, /const sun = \[rigs\.day\.sun\.x \/ rigs\.day\.sun\.y, rigs\.day\.sun\.z \/ rigs\.day\.sun\.y\]/)
})

test('rain is mirrored once, by the puddles, and never by the finish as well', async () => {
  for (const name of ['finish.tsx', 'atmosphere.ts']) assert.doesNotMatch(await world(name), /wetGround|wetGlsl|uWet/)
})

test('cloud shadows are soft: several looks across the deck, never one hard edge', () => assert.match(cloudGlsl, /i < 6;[^\n]*cover \+=/))

test('shadows read clearly from the air while shade on the street keeps its light', () => {
  assert.equal(skylight(rigs.day, 2), rigs.day.fill); assert.equal(skylight(rigs.night, 90), rigs.night.fill)
  const air = { ...rigs.day, fill: skylight(rigs.day, 86) }, sunny = light(wall(air, air.sun.y, 1)), shaded = light(wall(air, 0, 1))
  assert.ok(sunny - shaded > 0.2, `white paving ${sunny.toFixed(2)} in sun, ${shaded.toFixed(2)} in shade`)
})

test('deep contrast is for the view from the air: under trees at noon the eye still sees into the shade', async () => {
  assert.match(await world('finish.tsx'), /mix\(\.1, \.34, smoothstep\(12\., 72\., uCamera\[3\]\.y\)\)/)
  assert.match(await world('world.tsx'), /this\.forest\.setLight\(rig\)/)
})
