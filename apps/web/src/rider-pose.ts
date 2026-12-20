import { Group, Object3D, Quaternion, Vector3 } from 'three'
import { rideableProfiles, type RideableKind } from './rideables'

export interface RiderPose {
  id: RideableKind
  steer: number
  lean: number
  pitch?: number
  crank: number
  blend: number
}

export function createRiderRig(model: Object3D) {
  const find = (name: string) => model.getObjectByName(name) ?? model.getObjectByName(`mixamorig${name}`)
  const hips = find('Hips')
  const spine = find('Spine')
  const limbs = ['Left', 'Right'].map(side => ({
    arm: [find(side + 'Arm'), find(side + 'ForeArm'), find(side + 'Hand')],
    leg: [find(side + 'UpLeg'), find(side + 'Leg'), find(side + 'Foot')],
    toes: find(side + 'Toes') ?? find(side + 'ToeBase'),
    sign: side === 'Left' ? 1 : -1,
  }))
  const start = new Vector3(), middle = new Vector3(), end = new Vector3()
  const axis = new Vector3(), bend = new Vector3(), knee = new Vector3()
  const actual = new Vector3(), desired = new Vector3(), target = new Vector3()
  const jointRotation = new Quaternion(), correction = new Quaternion(), parentRotation = new Quaternion()
  const lateralAxis = new Vector3(1, 0, 0), verticalAxis = new Vector3(0, 1, 0)
  const direction = new Quaternion()
  const animated = [hips, spine, ...limbs.flatMap(limb => [...limb.arm, ...limb.leg])]
    .filter((node): node is Object3D => Boolean(node))
    .map(node => ({ node, position: new Vector3(), rotation: new Quaternion() }))
  let applied = false

  function aim(joint: Object3D, child: Object3D, destination: Vector3, blend: number) {
    joint.getWorldPosition(actual)
    child.getWorldPosition(desired).sub(actual).normalize()
    actual.subVectors(destination, actual).normalize()
    correction.setFromUnitVectors(desired, actual)
    joint.getWorldQuaternion(jointRotation).premultiply(correction)
    if (joint.parent) jointRotation.premultiply(joint.parent.getWorldQuaternion(parentRotation).invert())
    joint.quaternion.slerp(jointRotation, blend)
    joint.updateWorldMatrix(false, true)
  }

  function solve(limb: (Object3D | undefined)[], destination: Vector3, pole: Vector3, blend: number) {
    const [upper, lower, tip] = limb
    if (!upper || !lower || !tip) return
    upper.getWorldPosition(start)
    lower.getWorldPosition(middle)
    tip.getWorldPosition(end)
    const a = start.distanceTo(middle), b = middle.distanceTo(end)
    axis.subVectors(destination, start)
    const distance = Math.min(a+b-0.001, Math.max(Math.abs(a-b)+0.001, axis.length()))
    axis.normalize()
    const along = (a*a - b*b + distance*distance) / (2*distance)
    bend.copy(pole).addScaledVector(axis, -pole.dot(axis)).normalize()
    knee.copy(start).addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, a*a-along*along)))
    aim(upper, lower, knee, blend)
    aim(lower, tip, destination, blend)
  }

  const apply = (root: Group, ride: RiderPose) => {
    if (!hips?.parent || ride.blend <= 0) return
    const profile = rideableProfiles[ride.id]
    const weight = ride.blend
    for (const bone of animated) {
      bone.position.copy(bone.node.position)
      bone.rotation.copy(bone.node.quaternion)
    }
    applied = true
    root.getWorldQuaternion(direction)
    target.set(profile.seat[0], profile.seat[1] + 0.11, profile.seat[2] + 0.06)
    hips.position.lerp(hips.parent.worldToLocal(root.localToWorld(target)), weight)
    if (spine) spine.rotateX((ride.id === 'motorcycle' ? 0.28 : 0.25) * weight)
    hips.updateWorldMatrix(true, true)
    for (const limb of limbs) {
      const steeringAxis = ride.id === 'bicycle' ? 0.42 : 0.49
      target.set(limb.sign * profile.grip[0], profile.grip[1], profile.grip[2] - steeringAxis)
      target.applyAxisAngle(verticalAxis, ride.steer)
      target.z += steeringAxis
      solve(limb.arm, root.localToWorld(target), bend.set(limb.sign * 0.35, -1, -0.15).applyQuaternion(direction), weight)

      target.set(limb.sign * profile.peg[0], ride.id === 'bicycle' ? limb.sign * 0.09 : 0, 0)
      target.applyAxisAngle(lateralAxis, ride.crank)
      target.y += profile.peg[1] + 0.065
      target.z += profile.peg[2] - 0.07
      solve(limb.leg, root.localToWorld(target), bend.set(limb.sign * 0.28, 0, 1).applyQuaternion(direction), weight)
      const foot = limb.leg[2]
      if (foot && limb.toes) {
        foot.getWorldPosition(target)
        target.add(bend.set(0, -0.07, 0.18).applyQuaternion(direction))
        aim(foot, limb.toes, target, weight)
      }
    }
  }
  return {
    apply,
    restore() {
      if (!applied) return
      for (const bone of animated) {
        bone.node.position.copy(bone.position)
        bone.node.quaternion.copy(bone.rotation)
      }
      applied = false
    },
  }
}
