import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { build } from 'vite'
import { makeWalkArea } from '../../apps/web/src/drive-model.ts'
import { root } from '../../scripts/sculta.mjs'

const load = async (file) => {
  const { output } = (await build({ configFile: false, logLevel: 'silent', build: { write: false, minify: false, lib: { entry: join(root, 'apps/web/src/world', file), formats: ['es'] } } }))[0]
  return import(`data:text/javascript;base64,${Buffer.from(output[0].code).toString('base64')}`)
}

test('a paved walk runs from the fountain to the road Rishabhs stands on', async () => {
  const { landscape, routes, scenicSpots, buildings } = JSON.parse(await readFile(join(root, 'apps/web/public/world/phase-1/campus.json'), 'utf8'))
  const inside = ([x, z], ring) => { let hit = false; for (let i = 1; i < ring.length; i++) { const [ax, az] = ring[i - 1], [bx, bz] = ring[i]; if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) hit = !hit } return hit }
  const on = (p, polygons) => polygons.some(([outer, ...holes]) => inside(p, outer) && !holes.some((hole) => inside(p, hole)))
  const walks = ['estimate/fountain-west-walk', 'estimate/rishabhs-walk'].map((id) => routes.find((route) => route.id === id))
  const line = walks.flatMap(({ lines }) => lines[0]), road = routes.find(({ id }) => id === 'way/765619655')
  const fountain = scenicSpots.find(({ id }) => id === 'water-fountain').position, shop = scenicSpots.find(({ id }) => id === 'rishabh-food-court').position
  assert.ok(Math.hypot(line[0][0] - fountain[0], line[0][1] - fountain[1]) < 13.6, 'the walk starts at the fountain garden')
  assert.ok(road.lines[0].some(([x, z]) => x === line.at(-1)[0] && z === line.at(-1)[1]), 'the walk and the road share a point')
  assert.ok(road.lines[0].some(([, z]) => z > shop[1]) && road.lines[0].some(([, z]) => z < shop[1]), 'the road passes the shop')
  const paving = landscape.surfaces.find(({ kind }) => kind === 'paving').polygons, plants = [...landscape.vegetation, ...landscape.campusVegetation]
  const [[ax, az], [bx, bz]] = landscape.walkMouths.at(-1), middle = [(ax + bx) / 2, (az + bz) / 2]
  assert.ok(Math.hypot(bx - ax, bz - az) > walks[1].widthM + 2 && on([middle[0] + 0.1, middle[1]], paving) && !on([middle[0] - 0.1, middle[1]], paving), 'the walk opens out and stops at the kerb')
  for (let i = 1; i < line.length; i++) for (let t = 0.02; t < 1; t += 0.02) {
    const p = [0, 1].map((k) => line[i - 1][k] + (line[i][k] - line[i - 1][k]) * t)
    if (Math.hypot(p[0] - line.at(-1)[0], p[1] - line.at(-1)[1]) < 3) continue
    assert.ok(on(p, paving), `gap in the walk at ${p}`)
    assert.ok(!buildings.some(({ polygons }) => on(p, polygons)), `the walk runs into a building at ${p}`)
    assert.ok(!plants.some(({ position }) => Math.hypot(position[0] - p[0], position[1] - p[1]) < 1.3), `something grows on the walk at ${p}`)
  }
})

test('the library, theatre and walks in the middle of campus stand clear of each other', async () => {
  const [{ landscape, buildings, scenicSpots, routes }, { theatre }] = await Promise.all(['campus', 'world'].map(async (name) => JSON.parse(await readFile(join(root, `apps/web/public/world/phase-1/${name}.json`), 'utf8'))))
  const inside = ([x, z], ring) => { let hit = false; for (let i = 1; i < ring.length; i++) { const [ax, az] = ring[i - 1], [bx, bz] = ring[i]; if ((az > z) !== (bz > z) && x < ax + (z - az) * (bx - ax) / (bz - az)) hit = !hit } return hit }
  const on = (p, polygons) => polygons.some(([outer, ...holes]) => inside(p, outer) && !holes.some((h) => inside(p, h)))
  const library = scenicSpots.find(({ id }) => id === 'central-library'), cdc = buildings.find(({ id }) => id === 'way/1435780748').polygons[0][0]
  const north = Math.min(...library.outline.flat(2).map((p) => p[1])), south = Math.max(...cdc.map((p) => p[1]))
  assert.ok(north - south > 1.5 && north - south < 4, 'the library stands right behind the CDC')
  // The CDC's south-east corner is square.
  assert.ok(inside([36.5, 67], cdc), 'the CDC lost its south-east corner')
  const { theatreFittings } = await load('landmarks.ts'), { solids, floors } = theatreFittings(theatre.center, theatre.yaw), [cx, cz] = theatre.center
  const plain = [[cx - 300, -200], [cx + 300, -200], [cx + 300, 300], [cx - 300, 300], [cx - 300, -200]]
  const fits = makeWalkArea(plain, [...solids.map((ring) => [ring]), ...library.model.collisions.map((ring) => [ring]), ...buildings.flatMap(({ polygons }) => polygons)])
  const stage = [-Math.sin(theatre.yaw), -Math.cos(theatre.yaw)], at = (r) => [cx + stage[0] * r, cz + stage[1] * r]
  assert.ok(stage[0] > 0.6 && stage[1] > 0.4, 'the stage is in the south-east')
  assert.ok(!fits(...at(8)), 'the stage does not stop anyone')
  for (let i = 0; i < floors.length; i++) {
    const p = at(-(8.4 + (i + 0.5) * 1.35))
    assert.ok(on(p, floors[i].polygons) && fits(...p), `step ${i} cannot be stood on`)
    assert.ok(floors[i].height - (floors[i - 1]?.height ?? 0.17) < 0.35, `step ${i} is too high to climb`)
  }
  assert.ok(!fits(...at(-20.55)), 'people can walk through the back of the seats')
  // Every new walk is paved from end to end with nothing standing on it.
  const paved = landscape.surfaces.filter(({ kind }) => kind !== 'lawn').flatMap(({ polygons }) => polygons), plants = [...landscape.vegetation, ...landscape.campusVegetation]
  for (const id of ['cse-gap-walk', 'theatre-walk']) {
    const [[x, z0], [, z1]] = routes.find((r) => r.id === `estimate/${id}`).lines[0]
    for (let z = z0; z < z1 + 1.5; z += 0.25) {
      assert.ok(on([x, z], paved) && fits(x, z), `${id} is broken at ${z}`)
      assert.ok(!plants.some(({ position }) => Math.hypot(position[0] - x, position[1] - z) < 1), `something grows on ${id} at ${z}`)
    }
  }
})
