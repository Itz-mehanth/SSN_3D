import { Group, Object3D, Quaternion, Vector3 } from 'three'
import { rideableProfiles, type RideableKind } from './rideables'

/** Height of a chair's seat above the feet of whoever sits on it. */
export const chairHeight = 0.46
/** Seat, handlebar and foot positions for everything that shows its rider. */
const seats: Record<RideableKind | 'auto' | 'bench' | 'chair', { seat: readonly number[]; grip: readonly number[]; peg: readonly number[]; axis: number; tilt: number }> = {
  bicycle: { ...rideableProfiles.bicycle, axis: 0.42, tilt: 0.25 },
  motorcycle: { ...rideableProfiles.motorcycle, axis: 0.49, tilt: 0.28 },
  auto: { seat: [0, 0.53, -0.04], grip: [0.27, 1.02, 0.5], peg: [0.15, 0.42, 0.42], axis: 0.56, tilt: 0.06 },
  /** The back seat of an auto, hands on knees. */
  bench: { seat: [0, 0.5, -0.86], grip: [0.13, 0.76, -0.5], peg: [0.1, 0.36, -0.34], axis: 0, tilt: 0.03 },
  /** A chair or bench on the ground: feet on the floor, hands on knees. */
  chair: { seat: [0, chairHeight - 0.01, -0.1], grip: [0.13, 0.72, 0.26], peg: [0.11, 0.05, 0.36], axis: 0, tilt: 0.03 },
}

export interface RiderPose {
  id: RideableKind | 'auto' | 'bench' | 'chair'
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
  // The hoodie model names its arm bones another way; only reaching for food looks for those names.
  const reaching = limbs.map((limb, i) => {
    const s = i ? 'R' : 'L'
    return { sign: limb.sign, arm: limb.arm.map((node, part) => node ?? find(['UpperArm', 'LowerArm', 'Wrist'][part] + s)) }
  })
  const animated = [...new Set([hips, spine, ...limbs.flatMap(limb => [...limb.arm, ...limb.leg]), ...reaching.flatMap(limb => limb.arm)])]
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
    const profile = seats[ride.id]
    const weight = ride.blend
    keep()
    root.getWorldQuaternion(direction)
    target.set(profile.seat[0], profile.seat[1] + 0.11, profile.seat[2] + 0.06)
    hips.position.lerp(hips.parent.worldToLocal(root.localToWorld(target)), weight)
    if (spine) spine.rotateX(profile.tilt * weight)
    hips.updateWorldMatrix(true, true)
    for (const limb of limbs) {
      const steeringAxis = profile.axis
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
  const hand = new Vector3()
  /** Remembers the animation's own pose once a frame, before the first change to it. */
  const keep = () => {
    if (!applied) for (const bone of animated) { bone.position.copy(bone.node.position); bone.rotation.copy(bone.node.quaternion) }
    applied = true
  }
  /** Puts the wrists at places given in metres from the character's feet, facing +Z. A hand left out goes on as it was. */
  const reach = (root: Group, hands: { left?: readonly number[]; right?: readonly number[] }, weight: number) => {
    keep()
    root.getWorldQuaternion(direction)
    for (const limb of reaching) {
      const to = limb.sign > 0 ? hands.left : hands.right
      if (!to) continue
      hand.set(to[0], to[1], to[2])
      solve(limb.arm, root.localToWorld(hand), bend.set(limb.sign * 0.8, -0.6, -0.1).applyQuaternion(direction), weight)
    }
  }
  /** Reaches for hand positions given in metres from the character's feet, facing +Z. */
  const gesture = (root: Group, kind: string, t: number, weight: number) => {
    if (kind === 'sit') return
    keep()
    root.getWorldQuaternion(direction)
    for (const limb of limbs) {
      const s = limb.sign, beat = Math.sin(t * 8)
      if (kind === 'wave') { if (s > 0) continue; hand.set(-0.42 + Math.sin(t * 9) * 0.13, 1.62, 0.16) }
      else if (kind === 'talk') { const lift = Math.max(0, Math.sin(t * 2.1 + s)) ** 2; hand.set(s * (0.2 + lift * 0.1), 0.98 + lift * 0.26 + Math.sin(t * 6 + s) * 0.02 * lift, 0.24 + lift * 0.12) }
      else if (kind === 'greeting') hand.set(s * 0.035, 1.16, 0.3)
      else if (kind === 'clap') hand.set(s * (0.05 + Math.abs(Math.sin(t * 9)) * 0.16), 1.14, 0.34)
      else if (kind === 'celebrate') hand.set(s * 0.36, 1.68 + Math.sin(t * 7) * 0.1, 0.06)
      else if (kind === 'dance') hand.set(s * 0.4, 1.32 + s * beat * 0.3, 0.2)
      else hand.set(s * 0.12, 0.98 + Math.sin(t * 12) * 0.02, 0.26)
      solve(limb.arm, root.localToWorld(hand), bend.set(s * 0.8, -0.6, -0.1).applyQuaternion(direction), weight)
    }
  }
  return {
    apply,
    gesture,
    reach,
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
