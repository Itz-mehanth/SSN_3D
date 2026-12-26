import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { root } from '../../scripts/sculta.mjs'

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
