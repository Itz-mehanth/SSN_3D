// Runs inside the site (?debug): hands back the building geometry and a flat, unlit picture of the campus from straight above.
(async ({ x0, z0, w, h, perMetre, tile }) => {
  const { gl, world, get } = window.ssnWorld, { scene } = get()
  const b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s) }
  window.requestAnimationFrame = () => -1 // the game loop would keep moving things
  await new Promise((r) => setTimeout(r, 400))
  world.updateMatrixWorld(true)
  const detail = new Set(world.facades.flatMap((f) => f.detail)), key = (o) => o.material.customProgramCacheKey?.() || ''
  for (const f of world.facades) { f.detail.forEach((m) => { m.visible = false }); f.simple.forEach((m) => { m.visible = true }) }
  // ---- geometry
  const P = [], C = [], I = [], K = []
  let base = 0
  world.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || detail.has(o)) return
    const g = o.geometry, t = g.getAttribute('tone')
    if (!t || t.itemSize !== 4) return
    const p = g.getAttribute('position'), glass = /glass/.test(key(o))
    for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); C.push(t.getX(i) ** 2, t.getY(i) ** 2, t.getZ(i) ** 2) }
    const ix = g.index
    for (let i = 0; i < ix.count; i++) I.push(ix.getX(i) + base)
    for (let i = 0; i < ix.count / 3; i++) K.push(glass ? 200 : Math.round(t.getW(ix.getX(i * 3)) * 255))
    base += p.count
  })
  // Neighbouring houses, tanks and pylons are instanced: every copy near the campus is written out in full. Trees and grass are planted by build.py instead.
  const V = scene.position.constructor, M = world.matrix.constructor, at = new M(), v = new V(), skip = new Set(), tally = {}
  for (const g of [world.forest, world.grass, world.parked, world.sky.mesh, world.air?.points]) g?.traverse((o) => skip.add(o))
  world.traverse((o) => {
    if (!o.isInstancedMesh || skip.has(o)) return
    const g = o.geometry, p = g.getAttribute('position'), ix = g.index, n = ix ? ix.count : p.count, paint = o.material.color ?? { r: 1, g: 1, b: 1 }
    if (!/^(Box|Cylinder)Geometry$/.test(g.type)) return
    for (let k = 0; k < o.count; k++) {
      o.getMatrixAt(k, at); at.premultiply(o.matrixWorld); v.setFromMatrixPosition(at)
      if (v.x < x0 - 30 || v.x > x0 + w + 30 || v.z < z0 - 30 || v.z > z0 + h + 30) continue
      const c = o.instanceColor ? [o.instanceColor.getX(k), o.instanceColor.getY(k), o.instanceColor.getZ(k)] : [1, 1, 1]
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(at); P.push(v.x, v.y, v.z); C.push(c[0] * paint.r, c[1] * paint.g, c[2] * paint.b) }
      for (let i = 0; i < n; i++) I.push((ix ? ix.getX(i) : i) + base)
      for (let i = 0; i < n / 3; i++) K.push(0)
      base += p.count; tally[g.type] = (tally[g.type] ?? 0) + 1
    }
  })
  // Water, by the material that draws it: the model gives it a depth of its own.
  const water = []
  world.traverse((o) => { if (o.isMesh && /ssn-water/.test(key(o))) { const p = o.geometry.getAttribute('position'), ix = o.geometry.index, flat = []; for (let i = 0; i < ix.count; i++) { v.fromBufferAttribute(p, ix.getX(i)).applyMatrix4(o.matrixWorld); flat.push(+v.x.toFixed(2), +v.z.toFixed(2)) } water.push(flat) } })
  // ---- picture
  for (const child of scene.children) { let mine = false; child.traverse((o) => { if (o === world) mine = true }); if (!mine) child.visible = false }
  const sun = world.sun
  for (const c of world.children) if (c.isLight || c.isPoints || c.isLine || c === world.forest || c === world.grass || c === world.sky.mesh || c === world.pools || c === world.parked) c.visible = false
  scene.traverse((o) => { if (o.isInstancedMesh && o.geometry.type === 'BufferGeometry' && (o.geometry.computeBoundingBox(), o.geometry.boundingBox.max.y) > 15) o.visible = false }) // pylons: from above only a smudge
  scene.traverse((o) => { if (o.isLight) o.visible = false; if (o.isMesh && o.material.transparent && o.geometry.type === 'PlaneGeometry') o.visible = false })
  scene.environment = null; scene.background = null; scene.fog = null
  // A flat white surrounding: the hemisphere light with equal sky and ground gives plain albedo.
  const fill = world.fill; fill.visible = true; fill.color.set(1, 1, 1); fill.groundColor?.set(1, 1, 1); fill.intensity = Math.PI
  // A texture of its own: a clone would share the shade map's memory on the graphics chip, and the old shadows would stay.
  const blank = document.createElement('canvas'); blank.width = blank.height = 4
  const ink = blank.getContext('2d'); ink.fillStyle = '#fff'; ink.fillRect(0, 0, 4, 4)
  const white = new world.shared.light.value.constructor(blank); white.needsUpdate = true; world.shared.light.value = white
  world.shared.wet.value = 0
  gl.shadowMap.autoUpdate = false; sun.shadow.needsUpdate = false; gl.toneMapping = 0; gl.toneMappingExposure = 1
  const px = 1024
  const camera = get().camera.clone(); camera.isPerspectiveCamera = false; camera.isOrthographicCamera = true
  const near = 1, far = 400, height = 70, s = tile / 2
  camera.updateProjectionMatrix = () => {}
  camera.projectionMatrix.set(1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (far - near), -(far + near) / (far - near), 0, 0, 0, 1)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  gl.setPixelRatio(1); gl.setSize(px, px, false)
  const out = Math.round(tile * perMetre), nx = Math.ceil(w / tile), nz = Math.ceil(h / tile), W = nx * out, H = nz * out
  const sheet = document.createElement('canvas'); sheet.width = W; sheet.height = H
  const ctx = sheet.getContext('2d'); ctx.imageSmoothingQuality = 'high'
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const cx = x0 + (i + 0.5) * tile, cz = z0 + (j + 0.5) * tile
    camera.position.set(cx, height, cz); camera.up.set(0, 0, -1); camera.lookAt(cx, 0, cz); camera.updateMatrixWorld(true)
    gl.setRenderTarget(null); gl.render(scene, camera)
    let c = gl.domElement
    for (let q = px; q / 2 >= out; q /= 2) { const n = document.createElement('canvas'); n.width = n.height = q / 2; const x = n.getContext('2d'); x.drawImage(c, 0, 0, q / 2, q / 2); c = n }
    ctx.drawImage(c, i * out, j * out, out, out)
  }
  const blob = await new Promise((r) => sheet.toBlob(r, 'image/png')), png = b64(new Uint8Array(await blob.arrayBuffer()))
  return { P: b64(new Float32Array(P)), C: b64(new Float32Array(C)), I: b64(new Uint32Array(I)), K: b64(new Uint8Array(K)), water, cars: world.parked.cars.map((c) => [c.x, c.z, c.yaw]), note: tally, png, size: [W, H, nx * tile, nz * tile], sun: world.rig.sun.toArray(), lamps: world.lamps.map((l) => [l.x, l.z, l.tall ? 1 : 0]) }
})
