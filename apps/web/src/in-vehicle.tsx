import { useMemo, type ReactNode, type RefObject } from 'react'
import { Group, type Object3D } from 'three'

/**
 * Keeps what's inside fixed to a vehicle, whichever of the two was moved first this frame. Without it, someone on the
 * back seat trails a frame behind and shivers at speed. With no vehicle, the contents stand in the world as usual.
 */
export function InVehicle({ vehicle, children }: { vehicle: RefObject<Object3D | null>; children: ReactNode }) {
  const group = useMemo(() => {
    const g = new Group(), world = g.updateMatrixWorld.bind(g), single = g.updateWorldMatrix.bind(g)
    const follow = () => {
      const host = vehicle.current
      if (host) { host.updateWorldMatrix(true, false); g.matrix.copy(host.matrixWorld) } else g.matrix.identity()
      g.matrixWorldNeedsUpdate = true
    }
    g.matrixAutoUpdate = false
    g.updateMatrixWorld = (force) => { follow(); world(force) }
    g.updateWorldMatrix = (parents, children) => { follow(); single(parents, children) }
    return g
  }, [vehicle])
  return <primitive object={group}>{children}</primitive>
}
