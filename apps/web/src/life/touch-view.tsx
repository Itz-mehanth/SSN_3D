import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, ShaderMaterial, Vector3 } from 'three'
import { live } from './live'
import { stampVehicle, type Stamp } from './touching'

const most = 240, up = new Vector3(0, 1, 0), turn = new Quaternion(), at = new Vector3(), size = new Vector3(), matrix = new Matrix4()

/** The dark patches under every wheel nearby, all in one draw call. Without them cars seem to hover. */
export function TouchShades({ walk, ride }: { walk: (x: number, z: number) => number; ride: (x: number, z: number) => number }) {
  const mesh = useMemo(() => {
    const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2); plane.setAttribute('strength', new InstancedBufferAttribute(new Float32Array(most), 1).setUsage(DynamicDrawUsage))
    const made = new InstancedMesh(plane, new ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -10,
      vertexShader: 'attribute float strength; varying vec2 vAt; varying float vA; void main() { vAt = uv * 2. - 1.; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); vA = strength * (1. - smoothstep(38., 60., -p.z)); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec2 vAt; varying float vA; void main() { vec2 q = vAt * vAt; float d = pow(dot(pow(q, vec2(1.4)), vec2(1.)), .357); float a = 1. - smoothstep(.25, 1., d); gl_FragColor = vec4(.010, .011, .008, a * a * vA); }',
    }), most)
    made.instanceMatrix.setUsage(DynamicDrawUsage); made.frustumCulled = false; made.renderOrder = 2
    return made
  }, [])
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as ShaderMaterial).dispose(); mesh.dispose() }, [mesh])
  useFrame(({ camera }) => {
    let n = 0; const strength = mesh.geometry.getAttribute('strength') as InstancedBufferAttribute, { player, car } = live
    const stamp: Stamp = (x, y, z, yaw, width, length, dark) => { if (n >= most) return; mesh.setMatrixAt(n, matrix.compose(at.set(x, y, z), turn.setFromAxisAngle(up, yaw), size.set(width, 1, length))); strength.setX(n++, dark) }
    const close = (o: { x: number; z: number }) => Math.hypot(o.x - camera.position.x, o.z - camera.position.z) < 60
    if (close(car)) stampVehicle(stamp, car, player.body, ride)
    for (const c of live.traffic) if (c.visible && close(c)) stampVehicle(stamp, c, c.ride, ride)
    if (player.mode === 'bike') for (const s of [-0.55, 0.55]) { const x = player.x + Math.sin(player.yaw) * s, z = player.z + Math.cos(player.yaw) * s; stamp(x, walk(x, z) + 0.008, z, player.yaw, 0.2, 0.42, 0.8) }
    mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = strength.needsUpdate = true
  })
  return <primitive object={mesh} dispose={null} />
}
