import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Box3, Mesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import validator from 'gltf-validator'
import { root } from './sculta.mjs'

function rotate([x, z], angle) {
  return [x * Math.cos(angle) + z * Math.sin(angle), -x * Math.sin(angle) + z * Math.cos(angle)]
}

function frameFootprint(polygons, size) {
  const points = polygons.flat(2)
  let best
  for (const [ring] of polygons) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, az] = ring[i - 1]
      const [bx, bz] = ring[i]
      if (ax === bx && az === bz) continue
      const edge = Math.atan2(az - bz, bx - ax)
      for (const yaw of [edge, edge + Math.PI / 2]) {
        const projected = points.map((point) => rotate(point, -yaw))
        const x = projected.map(([value]) => value)
        const z = projected.map(([, value]) => value)
        const [minX, maxX, minZ, maxZ] = [Math.min(...x), Math.max(...x), Math.min(...z), Math.max(...z)]
        const spanX = maxX - minX
        const spanZ = maxZ - minZ
        const area = spanX * spanZ
        const fit = Math.min(spanX / size.x, spanZ / size.z)
        if (!best || area < best.area - 0.5 || (Math.abs(area - best.area) <= 0.5 && fit > best.fit)) {
          best = { yaw, area, fit, center: rotate([(minX + maxX) / 2, (minZ + maxZ) / 2], yaw) }
        }
      }
    }
  }
  return best
}

function nearestRoad(center, routes) {
  let nearest
  let distance = Infinity
  for (const { kind, lines } of routes) {
    if (kind !== 'road') continue
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1]
        const dx = line[i][0] - ax
        const dz = line[i][1] - az
        const lengthSquared = dx * dx + dz * dz
        if (!lengthSquared) continue
        const part = Math.max(0, Math.min(1, ((center[0] - ax) * dx + (center[1] - az) * dz) / lengthSquared))
        const point = [ax + part * dx, az + part * dz]
        const separation = Math.hypot(point[0] - center[0], point[1] - center[1])
        if (separation < distance) {
          distance = separation
          nearest = point
        }
      }
    }
  }
  return nearest
}

export async function buildCampusModels(buildings, routes, identities) {
  const config = JSON.parse(await readFile(join(root, 'data/campus/model-placements.json'), 'utf8'))
  const features = new Set()
  const files = []
  for (const { feature, file, label, prefix, omit, evidence, glassMaterials } of config) {
    assert.match(file, /^[a-z0-9-]+\.glb$/)
    if (evidence) assert.equal(identities.get(evidence), feature, `Geographic identity mismatch for ${label}`)
    assert.ok(!features.has(feature), `Duplicate model for ${feature}`)
    features.add(feature)
    const building = buildings.find(({ id }) => id === feature)
    assert.ok(building, `Missing mapped footprint for ${label}`)
    const bytes = await readFile(join(root, 'assets/supplied-campus', file))
    const scene = await validateCampusMesh(bytes, file)
    scene.updateMatrixWorld(true)
    const box = new Box3()
    const materialNames = new Set()
    scene.traverse((node) => {
      if (node instanceof Mesh && (!prefix || node.name.startsWith(prefix)) && !omit.includes(node.name)) {
        box.union(new Box3().setFromObject(node, true))
        for (const material of [node.material].flat()) materialNames.add(material.name)
      }
    })
    for (const name of glassMaterials ?? []) assert.ok(materialNames.has(name), `Missing glass material ${name} in ${file}`)
    const size = box.getSize(new Vector3())
    assert.ok(size.toArray().every((value) => Number.isFinite(value) && value > 0), file)
    const { center, fit, yaw: initialYaw } = frameFootprint(building.polygons, size)
    const frontage = nearestRoad(center, routes)
    const towardRoad = frontage && (frontage[0] - center[0]) * Math.sin(initialYaw)
      + (frontage[1] - center[1]) * Math.cos(initialYaw)
    const roadYaw = towardRoad < 0 ? initialYaw + Math.PI : initialYaw
    // CDC's main entrance faces the fountain courtyard, not the nearest road.
    const isCdc = feature === 'way/1435780748'
    const sideYaw = roadYaw + Math.PI / 2
    // Choose the perpendicular frontage pointing west (toward the fountain).
    const yaw = isCdc ? sideYaw + (Math.sin(sideYaw) > 0 ? Math.PI : 0) : roadYaw
    const projected = isCdc ? building.polygons.flat(2).map((point) => rotate(point, -yaw)) : []
    const span = (axis) => Math.max(...projected.map((point) => point[axis])) - Math.min(...projected.map((point) => point[axis]))
    const orientedFit = isCdc ? Math.min(span(0) / size.x, span(1) / size.z) : fit
    const horizontal = Math.min(1.28, orientedFit * 0.96)
    const vertical = building.height.confidence === 'unknown' ? Math.min(1, horizontal * 1.35)
      : Math.max(0.58, Math.min(1.32, building.height.metres / size.y))
    const pivot = box.getCenter(new Vector3())
    pivot.y = box.min.y
    const halfX = size.x * horizontal / 2
    const halfZ = size.z * horizontal / 2
    const envelope = [[-halfX, -halfZ], [halfX, -halfZ], [halfX, halfZ], [-halfX, halfZ], [-halfX, -halfZ]]
      .map((point) => rotate(point, yaw).map((value, axis) => value + center[axis]))
    const output = publishCampusMesh(bytes, file)
    building.model = { label, file: output.file, center, yaw, pivot: pivot.toArray(),
      scale: [horizontal, vertical, horizontal], envelope, prefix, omit, glassMaterials, confidence: 'provisional-fit' }
    files.push(output.artifact)
  }
  return files
}

export async function validateCampusMesh(bytes, file) {
  const validation = await validator.validateBytes(bytes)
  assert.equal(validation.issues.numErrors, 0, `Invalid model ${file}: ${JSON.stringify(validation.issues.messages.slice(0, 4))}`)
  assert.ok(!validation.info.resources?.some(({ storage }) => storage === 'external'), file)
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, '')).scene
}

export function publishCampusMesh(bytes, file) {
  const hash = createHash('sha256').update(bytes).digest('hex')
  const filename = `${file.slice(0, -4)}-${hash.slice(0, 12)}.glb`
  return { file: filename, sha256: hash, artifact: [join(root, 'apps/web/public/world/campus-models', filename), bytes] }
}
