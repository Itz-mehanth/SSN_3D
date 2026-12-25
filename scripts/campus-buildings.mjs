import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { dedup, join as joinMeshes, meshopt, prune, unpartition } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import { Box3 } from 'three'
import { pointInRing, signedArea } from './campus-geometry.mjs'
import { publishCampusMesh, validateCampusMesh } from './campus-models.mjs'
import { requireSuccess, root, runCli, scultaCli } from './sculta.mjs'

function solarArrayLines(prefix, x0, x1, y0, y1, zBase, rows, cols, tiltDeg = 12) {
  const lines = []
  const pw = (x1 - x0) / cols - 0.12
  const pd = (y1 - y0) / rows - 0.25
  for (let r = 0; r < rows; r++) {
    const cy = y0 + (r + 0.5) * ((y1 - y0) / rows)
    for (let c = 0; c < cols; c++) {
      const cx = x0 + (c + 0.5) * ((x1 - x0) / cols)
      lines.push(
        `${prefix}_f_${r}_${c} = box(${pw.toFixed(3)},${pd.toFixed(3)},0.04) | rot(${tiltDeg},0,0) | move(${cx.toFixed(3)},${cy.toFixed(3)},${(zBase + 0.18).toFixed(3)}) | mat("solar_frame",color=(0.74,0.77,0.8),metallic=0.75,roughness=0.35)`,
        `${prefix}_p_${r}_${c} = box(${(pw - 0.08).toFixed(3)},${(pd - 0.08).toFixed(3)},0.045) | rot(${tiltDeg},0,0) | move(${cx.toFixed(3)},${cy.toFixed(3)},${(zBase + 0.195).toFixed(3)}) | mat("solar_cell",color=(0.07,0.12,0.22),metallic=0.35,roughness=0.28)`,
      )
    }
  }
  return lines
}

/**
 * The library from above, in metres from its centre (+x east, +z south): a two-storey block of solar roofs with a low
 * red-roofed hall in its south-east corner. Estimated from an aerial view. The site draws, walls and clears trees from this list.
 */
export const libraryParts = {
  main: [[-25, -23.75], [18.2, -23.75], [18.2, -3.25], [-4.6, -3.25], [-4.6, 19.35], [-25, 19.35]],
  hall: [[-4.6, -3.25], [25, -3.25], [25, 23.75], [-4.6, 23.75]],
  // Two white roof lights along the hall, with glass between them: x0, x1, z0, z1.
  roofLights: [[0.9, 6.5, 2.25, 19.35], [11.9, 17.8, 2.25, 19.35]],
  entry: { x: -10.7, width: 12, north: 19.35, south: 23.35 },
  posts: [-16.2, -12.9, -8.5, -5.2].map((x) => [x, 22.9]),
}
// Coordinates relative to the provisional library placement, in metres.
export const libraryLanding = { ...libraryParts.entry, top: 0.22, approachWidth: 3.4 }

export function generateCentralLibrarySculta() {
  // Local Sculta coords: X east, Y north (-Z in Three.js), Z up (+Y in Three.js). The front faces south.
  const { hall, roofLights, entry, posts } = libraryParts
  const box = (name, x0, x1, z0, z1, height, base, material) =>
    `${name} = box(${(x1 - x0).toFixed(2)},${(z1 - z0).toFixed(2)},${height},z0=${base}) | move(${((x0 + x1) / 2).toFixed(2)},${(-(z0 + z1) / 2).toFixed(2)},0) | mat(${material})`
  const plaster = '"plaster",color=(0.95,0.94,0.91),roughness=0.86', roof = '"concrete_roof",color=(0.74,0.73,0.7),roughness=0.92'
  const [[x0, z0], , [x1, z1]] = hall
  const lines = [
    '# SSN Central Library. Estimated from May 2018 entrance photo and an aerial view.',
    'units("m")',
    // The solar-roofed block, in two rectangles round the hall.
    box('lib_north', -25, 18.2, -23.75, z0, 7.8, 0, plaster), box('lib_north_roof', -24.6, 17.8, -23.35, z0 - 0.4, 0.2, 7.8, roof),
    box('lib_west', -25, x0, z0, entry.north, 7.8, 0, plaster), box('lib_west_roof', -24.6, x0 - 0.4, z0, entry.north - 0.4, 0.2, 7.8, roof),
    // The low hall, its red roof and the roof lights.
    box('lib_hall', x0, x1, z0, z1, 4.2, 0, plaster),
    box('lib_red_roof', x0 + 0.4, x1 - 0.4, z0 + 0.4, z1 - 0.4, 0.3, 4.2, '"terracotta_roof",color=(0.64,0.3,0.23),roughness=0.85'),
    ...roofLights.map(([a, b, c, d], i) => box(`lib_light_${i}`, a, b, c, d, 1.1, 4.5, plaster)),
    box('lib_light_glass', roofLights[0][1], roofLights[1][0], roofLights[0][2], roofLights[0][3], 0.7, 4.5, '"glazing",color=(0.09,0.14,0.18),metallic=0.55,roughness=0.16'),
    // The covered entry at the end of the walk.
    box('lib_plinth', entry.x - entry.width / 2, entry.x + entry.width / 2, entry.north, entry.south, libraryLanding.top, 0, '"stone_paving",color=(0.78,0.76,0.71),roughness=0.9'),
    box('lib_canopy', entry.x - entry.width / 2, entry.x + entry.width / 2, entry.north, entry.south, 0.5, 3.4, plaster),
    box('lib_entry_glass', entry.x - 3.4, entry.x + 3.4, entry.north - 0.1, entry.north + 0.08, 2.9, 0.22, '"glazing",color=(0.09,0.14,0.18),metallic=0.55,roughness=0.16'),
    ...posts.map(([x, z], i) => `lib_col_${i} = cyl(0.16,3.2,segs=16,z0=0.22) | move(${x},${-z},0) | mat(${plaster})`),
    ...solarArrayLines('lib_pv_n', -14, 17, 5, 22, 8.05, 5, 8, 12),
    ...solarArrayLines('lib_pv_w', -23, -6, -18, 1, 8.05, 6, 5, 12),
  ]
  return lines.join('\n') + '\n'
}

export function generateMetroCafeSculta() {
  const lines = [
    '# SSN Metro Cafe / Brew Lounge. Estimated from ground-level photo and satellite pin.',
    'units("m")',
    // Raised brown tiled platform and two front steps
    'cafe_deck = box(10.8,6.4,0.36,z0=0) | move(0,0,0) | mat("tile_brown",color=(0.48,0.31,0.22),roughness=0.78)',
    'cafe_step_1 = box(10.8,0.45,0.24,z0=0) | move(0,-3.42,0) | mat("step_riser",color=(0.35,0.25,0.2),roughness=0.85)',
    'cafe_step_2 = box(10.8,0.45,0.12,z0=0) | move(0,-3.87,0) | mat("step_riser",color=(0.35,0.25,0.2),roughness=0.85)',
    // Cream back wall & dark upper menu fascia
    'cafe_back_wall = box(10.6,0.28,3.25,z0=0.36) | move(0,3.06,0) | mat("cream_tile",color=(0.88,0.85,0.78),roughness=0.72)',
    'cafe_menu_fascia = box(10.6,0.32,1.25,z0=2.36) | move(0,3.04,0) | mat("dark_steel",color=(0.14,0.15,0.17),metallic=0.6,roughness=0.42)',
    // Four tan menu boards + central B logo + clock
    ...[-3.6, -1.35, 1.35, 3.6].map((x, i) =>
      `cafe_menu_${i} = box(1.75,0.06,0.82,z0=2.55) | move(${x},2.86,0) | mat("menu_board",color=(0.78,0.66,0.48),roughness=0.68)`),
    'cafe_back_logo = cyl(0.32,0.06,segs=20,axis=y) | move(0,2.86,2.95) | mat("cream_sign",color=(0.94,0.92,0.88),roughness=0.5)',
    'cafe_clock = cyl(0.18,0.05,segs=16,axis=y) | move(0,2.86,2.15) | mat("cream_sign",color=(0.94,0.92,0.88),roughness=0.5)',
    // Glass food display counter & counter base
    'cafe_counter_base = box(5.4,0.85,0.52,z0=0.36) | move(0,2.2,0) | mat("dark_wood",color=(0.24,0.18,0.15),roughness=0.75)',
    'cafe_display_glass = box(5.2,0.75,0.68,z0=0.88) | move(0,2.2,0) | mat("glass",color=(0.72,0.84,0.9),alpha=0.35,roughness=0.12)',
    // Black steel flat canopy roof & fascia
    'cafe_roof_panel = box(11.4,7.2,0.14,z0=3.62) | move(0,-0.2,0) | mat("grey_roof",color=(0.45,0.47,0.5),metallic=0.4,roughness=0.55)',
    'cafe_front_beam = box(11.4,0.22,0.34,z0=3.45) | move(0,-3.7,0) | mat("dark_steel",color=(0.13,0.14,0.16),metallic=0.7,roughness=0.38)',
    'cafe_sign_logo = cyl(0.42,0.06,segs=24,axis=y) | move(-2.4,-3.83,3.62) | mat("cream_sign",color=(0.95,0.94,0.91),roughness=0.45)',
    'cafe_sign_text = text3d("METRO CAFE",height=0.36,depth=0.05) | rot(90,0,0) | move(-1.5,-3.85,3.46) | mat("white_text",color=(0.96,0.96,0.95),roughness=0.4)',
    // Steel posts
    ...[-5.4, 5.4].flatMap((x, i) => [-3.6, 3.0].map((y, j) =>
      `cafe_post_${i}_${j} = box(0.14,0.14,3.45,z0=0) | move(${x},${y},0) | mat("dark_steel",color=(0.13,0.14,0.16),metallic=0.7,roughness=0.38)`)),
    // Black railings framing left & right bays (central opening kept clear)
    'cafe_rail_l_top = box(3.6,0.06,0.06,z0=1.24) | move(-3.5,-3.12,0) | mat("dark_steel",color=(0.13,0.14,0.16),metallic=0.7,roughness=0.38)',
    'cafe_rail_r_top = box(3.6,0.06,0.06,z0=1.24) | move(3.5,-3.12,0) | mat("dark_steel",color=(0.13,0.14,0.16),metallic=0.7,roughness=0.38)',
    'cafe_rail_l_mid = box(3.6,0.05,0.05,z0=0.82) | move(-3.5,-3.12,0) | mat("dark_steel",color=(0.13,0.14,0.16),metallic=0.7,roughness=0.38)',
    'cafe_rail_r_mid = box(3.6,0.05,0.05,z0=0.82) | move(3.5,-3.12,0) | mat("dark_steel",color=(0.13,0.14,0.16),metallic=0.7,roughness=0.38)',
  ]

  // Vine-covered side columns
  for (const [sideIdx, x] of [-5.35, 5.35].entries()) {
    for (let k = 0; k < 7; k++) {
      lines.push(
        `cafe_vine_${sideIdx}_${k} = icosphere(0.38,subdiv=1) | move(${x},${-1.5 + k * 0.65},${0.9 + (k % 3) * 0.85}) | mat("vine_green",color=(0.19,0.36,0.16),roughness=0.92)`,
      )
    }
  }

  // Rectangular tables & red/yellow/olive chairs
  const chairColors = [
    ['chair_red', '(0.76,0.18,0.16)'],
    ['chair_yellow', '(0.86,0.68,0.14)'],
    ['chair_olive', '(0.36,0.44,0.22)'],
  ]
  const tables = [
    [-3.4, -1.6, 0.36], [3.4, -1.6, 0.36], [-3.4, 0.4, 0.36], [3.4, 0.4, 0.36],
    [3.8, -4.8, 0.0],
  ]
  tables.forEach(([tx, ty, tz], ti) => {
    lines.push(
      `cafe_tbl_top_${ti} = box(1.2,0.75,0.05,z0=${(tz + 0.72).toFixed(2)}) | move(${tx},${ty},0) | mat("table_top",color=(0.88,0.86,0.81),roughness=0.6)`,
      `cafe_tbl_leg_${ti} = cyl(0.05,0.72,segs=8,z0=${tz.toFixed(2)}) | move(${tx},${ty},0) | mat("dark_steel",color=(0.13,0.14,0.16),metallic=0.7,roughness=0.38)`,
    )
    ;[[-0.75, 0], [0.75, 0]].forEach(([dx, dy], ci) => {
      const [mName, mCol] = chairColors[(ti + ci) % chairColors.length]
      lines.push(
        `cafe_ch_${ti}_${ci} = box(0.42,0.42,0.46,z0=${tz.toFixed(2)}) | move(${(tx + dx).toFixed(2)},${(ty + dy).toFixed(2)},0) | mat("${mName}",color=${mCol},roughness=0.65)`,
      )
    })
  })

  return lines.join('\n') + '\n'
}

export function generateRishabhFoodCourtSculta() {
  const blue = 'mat("blue_steel",color=(0.12,0.36,0.66),metallic=0.4,roughness=0.5)', sheet = 'mat("cream_sheet",color=(0.80,0.78,0.72),metallic=0.3,roughness=0.6)'
  return [
    '# SSN Rishabh Food Court. Estimated from a public map pin, the roof seen from above and visitor photos.',
    'units("m")',
    `rfc_back = box(13.2,0.12,2.9,z0=0) | move(0,4.44,0) | ${blue}`,
    ...[-6.54, 6.54].map((x, i) => `rfc_side_${i} = box(0.12,4.2,2.9,z0=0) | move(${x},2.4,0) | ${blue}`),
    'rfc_counter = box(12.6,0.6,1.0,z0=0) | move(0,-0.1,0) | mat("cream_tile",color=(0.85,0.80,0.70),roughness=0.7)',
    'rfc_counter_top = box(12.8,0.8,0.06,z0=1.0) | move(0,-0.1,0) | mat("granite",color=(0.10,0.10,0.11),roughness=0.3)',
    'rfc_menu = box(12.6,0.1,0.95,z0=2.0) | move(0,0.2,0) | mat("menu_blue",color=(0.10,0.13,0.38),roughness=0.6)',
    `rfc_roof = box(13.8,9.4,0.1,z0=3.05) | ${sheet}`,
    ...[-6.6, -2.2, 2.2, 6.6].map((x, i) => `rfc_post_${i} = box(0.12,0.12,3.05,z0=0) | move(${x},-4.4,0) | ${blue}`),
    'rfc_sign = box(5.2,0.1,1.7,z0=3.2) | move(0,-4.5,0) | mat("menu_blue",color=(0.10,0.13,0.38),roughness=0.6)',
  ].join('\n') + '\n'
}

export function generateAshwinsStoreSculta() {
  const blue = 'mat("blue_steel",color=(0.12,0.36,0.66),metallic=0.4,roughness=0.5)'
  return [
    '# SSN Ashwins Store. Estimated from a public map pin, the roof seen from above and 2017 visitor photos.',
    'units("m")',
    'ash_block = box(7.9,6.0,3.7,z0=0) | move(2.05,0,0) | mat("white_plaster",color=(0.90,0.89,0.86),roughness=0.85)',
    'ash_opening = box(0.1,4.8,2.3,z0=0.1) | move(-1.95,0,0) | mat("shop_dark",color=(0.14,0.13,0.12),roughness=0.8)',
    'ash_canopy = box(4.3,6.2,0.08,z0=3.0) | move(-3.95,0,0) | mat("grey_sheet",color=(0.62,0.65,0.67),metallic=0.4,roughness=0.55)',
    ...[-2.9, 2.9].map((y, i) => `ash_post_${i} = box(0.12,0.12,3.0,z0=0) | move(-5.9,${y},0) | ${blue}`),
  ].join('\n') + '\n'
}

function toScultaRing(ring, cx, cz) {
  const pts = ring.slice(0, -1).map(([x, z]) => [x - cx, -(z - cz)])
  const closed = [...pts, pts[0]]
  if (signedArea(closed) < 0) pts.reverse()
  return pts
}

function fmtPts(pts) {
  return '[' + pts.map(([x, y]) => `(${x.toFixed(3)},${y.toFixed(3)})`).join(',') + ']'
}

export function generateOsmBuildingSculta(id, polygons, heightM, options = {}) {
  const allPts = polygons.flat(2)
  const xs = allPts.map(([x]) => x)
  const zs = allPts.map(([, z]) => z)
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2
  const spanX = Math.max(...xs) - Math.min(...xs)
  const spanZ = Math.max(...zs) - Math.min(...zs)

  const lines = [
    `# SSN ${id} reconstructed from verified OSM footprint and aerial reference.`,
    'units("m")',
  ]

  const scultaPolys = polygons.map(([outer, ...holes]) => ({
    outer: toScultaRing(outer, cx, cz),
    holes: holes.map((h) => toScultaRing(h, cx, cz)),
  }))

  scultaPolys.forEach(({ outer, holes }, idx) => {
    const holesArg = holes.length ? `,holes=[${holes.map(fmtPts).join(',')}]` : ''
    lines.push(
      `${id}_body_${idx} = extrude2d(${fmtPts(outer)},0,${heightM.toFixed(2)}${holesArg}) | mat("plaster",color=(0.94,0.93,0.90),roughness=0.88)`,
      `${id}_roof_${idx} = extrude2d(${fmtPts(outer)},${(heightM - 0.05).toFixed(2)},${(heightM + 0.14).toFixed(2)}${holesArg}) | mat("${options.roofMat ?? 'concrete_roof'}",color=${options.roofColor ?? '(0.74,0.73,0.70)'},roughness=0.92)`,
    )
    // Parapet strips along outer edges
    for (let i = 0; i < outer.length; i++) {
      const [ax, ay] = outer[i]
      const [bx, by] = outer[(i + 1) % outer.length]
      const len = Math.hypot(bx - ax, by - ay)
      if (len < 0.4) continue
      const ang = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI
      const mx = (ax + bx) / 2
      const my = (ay + by) / 2
      lines.push(
        `${id}_par_${idx}_${i} = box(${len.toFixed(3)},0.28,0.48,z0=${(heightM + 0.14).toFixed(2)}) | rot(0,0,${ang.toFixed(2)}) | move(${mx.toFixed(3)},${my.toFixed(3)},0) | mat("parapet",color=(0.96,0.95,0.92),roughness=0.84)`,
      )
      // Upper-floor window band on long exterior walls
      if (len >= 5.5) {
        const winLen = len - 1.4
        const levels = Math.max(1, Math.round(heightM / 3.2))
        for (let lv = 0; lv < levels; lv++) {
          const wz0 = lv * 3.1 + 1.05
          if (wz0 + 1.35 > heightM - 0.25) continue
          lines.push(
            `${id}_win_${idx}_${i}_${lv} = box(${winLen.toFixed(3)},0.14,1.25,z0=${wz0.toFixed(2)}) | rot(0,0,${ang.toFixed(2)}) | move(${mx.toFixed(3)},${my.toFixed(3)},0) | mat("glazing",color=(0.1,0.16,0.22),metallic=0.55,roughness=0.18)`,
          )
        }
      }
    }
  })

  // Raised central rooftop spine if requested (e.g., CSE, IT, Annexure)
  if (options.spine) {
    const alongZ = spanZ >= spanX
    const spineW = alongZ ? 5.6 : Math.max(8, spanX * 0.82)
    const spineD = alongZ ? Math.max(8, spanZ * 0.82) : 5.6
    lines.push(
      `${id}_spine = box(${spineW.toFixed(2)},${spineD.toFixed(2)},0.95,z0=${(heightM + 0.14).toFixed(2)}) | mat("plaster",color=(0.95,0.94,0.91),roughness=0.86)`,
    )
  }

  // Individual solar panel arrays placed strictly inside roof polygons
  if (options.solar !== false) {
    const minX = Math.min(...xs) - cx + 1.4
    const maxX = Math.max(...xs) - cx - 1.4
    const minY = -(Math.max(...zs) - cz) + 1.4
    const maxY = -(Math.min(...zs) - cz) - 1.4
    const stepX = 2.6
    const stepY = 2.0
    const pw = 2.15
    const pd = 1.45
    const insideSculta = (x, y) => scultaPolys.some(({ outer, holes }) => {
      const closed = [...outer, outer[0]]
      if (!pointInRing([x, y], closed)) return false
      return !holes.some((h) => pointInRing([x, y], [...h, h[0]]))
    })
    let pvIdx = 0
    for (let y = minY + pd / 2; y <= maxY - pd / 2; y += stepY) {
      for (let x = minX + pw / 2; x <= maxX - pw / 2; x += stepX) {
        if (options.spine) {
          const alongZ = spanZ >= spanX
          if (alongZ ? Math.abs(x) < 3.1 && Math.abs(y) < spanZ * 0.42 : Math.abs(y) < 3.1 && Math.abs(x) < spanX * 0.42) continue
        }
        const corners = [
          [x - pw / 2 - 0.35, y - pd / 2 - 0.35],
          [x + pw / 2 + 0.35, y - pd / 2 - 0.35],
          [x + pw / 2 + 0.35, y + pd / 2 + 0.35],
          [x - pw / 2 - 0.35, y + pd / 2 + 0.35],
        ]
        if (!corners.every(([px, py]) => insideSculta(px, py))) continue
        const zBase = heightM + 0.26
        lines.push(
          `${id}_pvf_${pvIdx} = box(${pw},${pd},0.04) | rot(10,0,0) | move(${x.toFixed(3)},${y.toFixed(3)},${zBase.toFixed(3)}) | mat("solar_frame",color=(0.74,0.77,0.8),metallic=0.75,roughness=0.35)`,
          `${id}_pvp_${pvIdx} = box(${(pw - 0.08).toFixed(2)},${(pd - 0.08).toFixed(2)},0.045) | rot(10,0,0) | move(${x.toFixed(3)},${y.toFixed(3)},${(zBase + 0.015).toFixed(3)}) | mat("solar_cell",color=(0.07,0.12,0.22),metallic=0.35,roughness=0.28)`,
        )
        pvIdx++
        if (pvIdx >= 140) break
      }
      if (pvIdx >= 140) break
    }
  }

  return { center: [cx, cz], scultaSource: lines.join('\n') + '\n' }
}

export async function compileScultaBuilding(id, scultaSource) {
  const sourceDir = join(root, 'assets/source/sculta/buildings')
  await mkdir(sourceDir, { recursive: true })
  await writeFile(join(sourceDir, `${id}.sculta`), scultaSource)

  const temp = await mkdtemp(join(tmpdir(), `ssn-${id}-`))
  await MeshoptEncoder.ready
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
  try {
    const input = join(temp, `${id}.sculta`)
    const rawGlb = join(temp, `${id}.glb`)
    await writeFile(input, scultaSource)
    requireSuccess(runCli(scultaCli, ['eval', '--strict', '--scene', '--out', rawGlb, input],
      { maxBuffer: 16 * 1024 * 1024 }), `Strict Sculta export for ${id}`)
    const document = await io.read(rawGlb)
    await document.transform(
      dedup(),
      joinMeshes({ keepNamed: false }),
      prune(),
      unpartition(),
      meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15 }),
    )
    const bytes = Buffer.from(await io.writeBinary(document))
    const assetName = `ssn-${id}-sculta.glb`
    const scene = await validateCampusMesh(bytes, assetName)
    const bounds = new Box3().setFromObject(scene, true)
    assert.ok(bounds.max.y > 1, `${id} bounds invalid`)
    const { file, sha256, artifact } = publishCampusMesh(bytes, assetName)
    return { bytes, file, sha256, artifact, bounds }
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

export async function compileScultaLandmark(id, fileName = 'architecture.sculta') {
  const sourcePath = join(root, 'assets/source/sculta/landmarks', id, fileName)
  const temp = await mkdtemp(join(tmpdir(), `ssn-${id}-`))
  await MeshoptEncoder.ready
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
  try {
    const rawGlb = join(temp, `${id}.glb`)
    requireSuccess(runCli(scultaCli, ['eval', '--strict', '--scene', '--out', rawGlb, sourcePath],
      { maxBuffer: 16 * 1024 * 1024 }), `Strict Sculta export for ${id}`)
    const document = await io.read(rawGlb)
    await document.transform(
      dedup(),
      joinMeshes({ keepNamed: false }),
      prune(),
      unpartition(),
      meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15 }),
    )
    const bytes = Buffer.from(await io.writeBinary(document))
    const assetName = `ssn-${id}-sculta.glb`
    const scene = await validateCampusMesh(bytes, assetName)
    const bounds = new Box3().setFromObject(scene, true)
    assert.ok(bounds.max.y > 1, `${id} bounds invalid`)
    const { file, sha256, artifact } = publishCampusMesh(bytes, assetName)
    return { bytes, file, sha256, artifact, bounds }
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}
