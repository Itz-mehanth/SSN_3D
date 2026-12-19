import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import validator from 'gltf-validator'
import { Box3, Mesh, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export const fixtures = [
  {
    id: 'opening', name: 'Wall opening', description: 'A Boolean-cut window in a multipart facade section.',
    units: 'm', bounds: [[-3.2, 0, -2.03], [3.2, 3.66, 1.5]],
    parts: ['coping', 'plinth', 'return_wall', 'screen_left', 'screen_middle', 'screen_right', 'sill', 'wall'],
    materials: {
      coping: [[0.16, 0.25, 0.22], 0, 0.7],
      plinth: [[0.24, 0.28, 0.25], 0, 0.9],
      sandstone: [[0.62, 0.43, 0.26], 0, 0.82],
      screen: [[0.17, 0.34, 0.31], 0.12, 0.52],
    },
    rays: [
      { part: 'wall', from: [-0.47, 1.93, 3], toward: [0, 0, -1], hit: false },
      { part: 'wall', from: [1.1, 1.93, 3], toward: [0, 0, -1], hit: true },
    ],
  },
  {
    id: 'smoke', name: 'Multipart assembly', description: 'A concrete base and a separate post with distinct finishes.',
    units: 'm', bounds: [[-2, 0, -1], [2, 2.9, 1]], parts: ['base', 'post'],
    materials: {
      concrete: [[0.76, 0.68, 0.56], 0, 0.85],
      post: [[0.13, 0.35, 0.33], 0.15, 0.55],
    },
  },
  {
    id: 'placement', name: 'Scale and placement', description: 'A millimetre-authored block scaled, rotated and translated before export.',
    units: 'mm', bounds: [[0.95, 0, -0.1], [1.45, 3, 1.5]], parts: ['block'],
    materials: { survey_marker: [[0.66, 0.33, 0.17], 0, 0.65] },
  },
  {
    id: 'footprint', name: 'Footprint extrusion', description: 'A concave footprint with an enclosed courtyard.',
    units: 'm', bounds: [[-2.5, 0, -2.5], [2.5, 1.4, 1.5]], parts: ['footprint'],
    materials: { footprint: [[0.24, 0.44, 0.40], 0, 0.8] },
    rays: [
      { part: 'footprint', from: [-1.4, 4, 0], toward: [0, -1, 0], hit: false },
      { part: 'footprint', from: [1.5, 4, -1.5], toward: [0, -1, 0], hit: false },
      { part: 'footprint', from: [1.5, 4, 0.6], toward: [0, -1, 0], hit: true },
    ],
  },
]

export const campusCar = {
  id: 'campus-car',
  source: 'assets/source/sculta/props/campus-car.sculta',
  units: 'm', bounds: [[-0.87, 0, -1.582], [0.87, 1.16, 1.5865]], boundsTolerance: 0.012,
  parts: ['back_l', 'back_r', 'console', 'dashboard', 'door_l', 'door_r', 'floor', 'front_body',
    'hub_fl', 'hub_fr', 'hub_rl', 'hub_rr', 'light_fl', 'light_fr', 'light_rl', 'light_rr',
    'mirror_l', 'mirror_r', 'pillar_fl', 'pillar_fr', 'pillar_rl', 'pillar_rr', 'rear_body', 'rear_diffuser',
    'roof', 'seat_l', 'seat_r', 'splitter', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'],
  materials: {
    alloy: [[0.62, 0.64, 0.62], 0.65, 0.43],
    leather: [[0.085, 0.09, 0.10], 0, 0.82],
    headlight: [[0.96, 0.89, 0.69], 0, 0.29],
    rubber: [[0.105, 0.108, 0.105], 0, 0.9],
    tail: [[0.61, 0.08, 0.05], 0, 0.34],
    terracotta: [[0.96, 0.66, 0.035], 0.52, 0.23],
    carbon: [[0.045, 0.045, 0.05], 0, 0.42],
  },
}

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

function approximately(actual, expected, label, tolerance = 0.00001) {
  assert.equal(actual.length, expected.length, label)
  for (const [index, target] of expected.entries()) {
    assert.ok(Math.abs(actual[index] - target) <= tolerance, `${label}: expected ${expected}, received ${actual}`)
  }
}

function toLinear(channel) {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

export async function inspectFixture(fixture, bytes, version) {
  const validation = await validator.validateBytes(bytes)
  assert.equal(validation.issues.numErrors, 0, JSON.stringify(validation.issues.messages))
  assert.equal(validation.issues.numWarnings, 0, JSON.stringify(validation.issues.messages))
  assert.ok(!validation.info.resources?.some(({ storage }) => storage === 'external'), 'GLB must be self-contained')

  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const { scene, parser } = await new GLTFLoader().parseAsync(data, '')
  const extras = parser.json.asset.extras
  assert.equal(extras.sculta_version, version)
  assert.equal(extras.sculta_unit, fixture.units)
  assert.equal(extras.sculta_yup, true)
  assert.deepEqual(parser.json.extensionsRequired ?? [], [])

  const minMax = new Box3().setFromObject(scene, true)
  const bounds = [minMax.min.toArray(), minMax.max.toArray()]
  approximately(bounds[0], fixture.bounds[0], `${fixture.id} minimum in metres`, fixture.boundsTolerance)
  approximately(bounds[1], fixture.bounds[1], `${fixture.id} maximum in metres`, fixture.boundsTolerance)

  const parts = new Map()
  const materials = new Map()
  let triangles = 0
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return
    assert.ok(!parts.has(node.name), `Duplicate mesh name ${node.name}`)
    parts.set(node.name, node)
    const { index, attributes } = node.geometry
    assert.ok(attributes.position.array.every(Number.isFinite), 'Positions must be finite')
    assert.ok(attributes.normal.array.every(Number.isFinite), 'Normals must be finite')
    triangles += (index?.count ?? attributes.position.count) / 3
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.set(material.name, material)
    }
  })
  assert.deepEqual([...parts.keys()].sort(), fixture.parts)
  assert.deepEqual([...materials.keys()].sort(), Object.keys(fixture.materials).sort())
  assert.ok(Number.isInteger(triangles) && triangles > 0)
  for (const [name, [color, metallic, roughness]] of Object.entries(fixture.materials)) {
    const material = materials.get(name)
    approximately(material.color.toArray(), color.map(toLinear), `${name} linear base color`)
    approximately([material.metalness, material.roughness], [metallic, roughness], `${name} PBR factors`)
  }

  for (const { part, from, toward, hit } of fixture.rays ?? []) {
    const ray = new Raycaster(new Vector3(...from), new Vector3(...toward))
    assert.equal(ray.intersectObject(parts.get(part), false).length > 0, hit, `${part}: ray from ${from}`)
  }

  return {
    bytes: bytes.byteLength,
    bounds,
    size: minMax.getSize(new Vector3()).toArray(),
    meshes: parts.size,
    triangles,
    materials: [...materials.keys()].sort(),
  }
}
