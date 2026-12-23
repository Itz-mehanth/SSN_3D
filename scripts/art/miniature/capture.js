// Runs inside the built site (?debug): hands back the building geometry and a flat, unlit picture of the campus from straight above.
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
  // Parked cars are instanced; a plain box each is all the model maker needs to find them.
  for (const { x, z, yaw } of world.parked.cars) {
    const long = Math.abs(Math.cos(yaw)) > 0.7, hx = long ? 1.95 : 0.85, hz = long ? 0.85 : 1.95
    for (const y of [0.3, 1.45]) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(x + a * hx, y, z + b * hz); C.push(0.5, 0.5, 0.5) }
    for (const [a, b, c, d] of [[4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0], [0, 1, 2, 3]]) { I.push(base + a, base + b, base + c, base + a, base + c, base + d); K.push(0, 0) }
    base += 8
  }
  // ---- picture
  for (const child of scene.children) { let mine = false; child.traverse((o) => { if (o === world) mine = true }); if (!mine) child.visible = false }
  const sun = world.sun
  for (const c of world.children) if (c.isLight || c.isInstancedMesh || c === world.forest || c === world.grass || c === world.sky.mesh || c === world.pools || c === world.parked) c.visible = false
  scene.traverse((o) => { if (o.isLight) o.visible = false; if (o.isMesh && o.material.transparent && o.geometry.type === 'PlaneGeometry') o.visible = false })
  scene.environment = null; scene.background = null; scene.fog = null
  // A flat white surrounding: the hemisphere light with equal sky and ground gives plain albedo.
  const fill = world.fill; fill.visible = true; fill.color.set(1, 1, 1); fill.groundColor?.set(1, 1, 1); fill.intensity = Math.PI
  const white = world.shared.light.value.clone(); white.image = (() => { const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 4, 4); return c })(); white.needsUpdate = true; world.shared.light.value = white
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
  return { P: b64(new Float32Array(P)), C: b64(new Float32Array(C)), I: b64(new Uint32Array(I)), K: b64(new Uint8Array(K)), png, size: [W, H, nx * tile, nz * tile], sun: world.rig.sun.toArray(), lamps: world.lamps.map((l) => [l.x, l.z, l.tall ? 1 : 0]) }
})
