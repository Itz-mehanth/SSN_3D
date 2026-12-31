import { Suspense, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import {
  AnimationMixer,
  Box3,
  Color,
  Group,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshPhongMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector3,
} from 'three'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import type { ActiveEmote, AvatarId, KenneySkinId } from './multiplayer/types'
import { bodyClip } from './drive-model'
import { createRiderRig, type RiderPose } from './rider-pose'
import { dress } from './outfits'
import { litByLamps } from './world/night'
import { createEating } from './food/eating'
import type { Meal } from './food/store'

export interface PlayerPose {
  x: number
  y: number
  z: number
  yaw: number
  speed: number
  airborne?: boolean
  punchPhase?: import('./combat-model').CombatPhase
  reactionTilt?: number
  seated?: boolean
  ride?: RiderPose
  emote?: ActiveEmote | null
  /** Where the character really is, when x and z are measured inside a vehicle. */
  at?: { x: number; z: number }
  /** Moves the hands as if in conversation. */
  talking?: boolean
  /** What the character is eating or drinking. */
  meal?: Meal | null
}

const skin = '#b98460'
const shirt = '#42677d'
const trousers = '#303a49'
const shoes = '#e3e5df'

const KENNEY_MODEL_FILES: Record<Exclude<AvatarId, 'casual-hoodie'>, string> = {
  'kenney-medium': 'character-medium.glb',
  'kenney-feminine': 'character-feminine.glb',
  'kenney-large': 'character-large.glb',
  'kenney-small': 'character-small.glb',
}

function applyProceduralEmote(
  group: Group,
  emote: ActiveEmote | null | undefined,
  now: number,
  moving: boolean,
) {
  if (!emote || (moving && emote.emote !== 'sit')) {
    group.position.y = 0
    group.rotation.x = 0
    group.rotation.z = 0
    return
  }
  const elapsed = Math.max(0, (now - emote.startedAt) / 1000)
  if (elapsed * 1000 > emote.durationMs) {
    group.position.y = 0
    group.rotation.x = 0
    group.rotation.z = 0
    return
  }
  switch (emote.emote) {
    case 'wave':
      group.rotation.z = Math.sin(elapsed * 4) * 0.02
      group.rotation.x = 0
      group.position.y = 0
      break
    case 'greeting':
      group.rotation.x = Math.sin(Math.min(1, elapsed / 1.1) * Math.PI) * 0.12
      group.rotation.z = 0
      group.position.y = 0
      break
    case 'celebrate':
      group.position.y = Math.abs(Math.sin(elapsed * 7)) * 0.24
      group.rotation.z = Math.sin(elapsed * 7) * 0.08
      group.rotation.x = 0
      break
    case 'dance':
      group.position.y = Math.abs(Math.sin(elapsed * 8)) * 0.05
      group.rotation.z = Math.sin(elapsed * 4) * 0.1
      group.rotation.x = Math.cos(elapsed * 4) * 0.06
      break
    case 'clap':
      group.position.y = Math.abs(Math.sin(elapsed * 10)) * 0.03
      group.rotation.x = 0.08
      group.rotation.z = 0
      break
    case 'laugh':
      group.position.y = Math.abs(Math.sin(elapsed * 12)) * 0.06
      group.rotation.x = -0.08 + Math.sin(elapsed * 12) * 0.05
      group.rotation.z = 0
      break
    case 'sit':
      group.position.y = -0.32
      group.rotation.x = 0
      group.rotation.z = 0
      break
  }
}

/** The food in this character's hands, made when there is some and thrown away with the character. */
function useEating(body?: 'student' | 'tall') {
  const eating = useMemo(() => createEating(body), [body])
  useEffect(() => () => eating.dispose(), [eating])
  return eating
}

function Capsule({ radius, length, color, y = 0 }: { radius: number; length: number; color: string; y?: number }) {
  return (
    <mesh position={[0, y, 0]} castShadow receiveShadow>
      <capsuleGeometry args={[radius, length, 5, 10]} />
      <meshStandardMaterial color={color} roughness={0.85} />
    </mesh>
  )
}

function PrimitiveCharacter({ pose, shirtColor = shirt }: { pose: RefObject<PlayerPose>; shirtColor?: string }) {
  const root = useRef<Group>(null)
  const torso = useRef<Group>(null)
  const leftArm = useRef<Group>(null)
  const rightArm = useRef<Group>(null)
  const leftLeg = useRef<Group>(null)
  const rightLeg = useRef<Group>(null)
  const leftKnee = useRef<Group>(null)
  const rightKnee = useRef<Group>(null)
  const phase = useRef(0)
  const blend = useRef(0)
  useFrame((_, delta) => {
    const p = pose.current
    if (!p || !root.current) return
    const dt = Math.min(delta, 0.05)
    root.current.position.set(p.x, p.y, p.z)
    root.current.rotation.set(p.reactionTilt ?? 0, p.yaw, 0, 'YXZ')
    const moving = Math.min(1, Math.abs(p.speed) / 1.8)
    blend.current += (moving - blend.current) * (1 - Math.exp(-dt * 12))
    phase.current += dt * Math.min(15, Math.abs(p.speed) * 3.5)
    const stride = Math.sin(phase.current) * blend.current * (p.speed > 2.5 ? 0.85 : 0.48)
    const swing = p.seated ? 0 : p.airborne ? -0.35 : stride
    const emote = p.emote && Date.now() - p.emote.startedAt < p.emote.durationMs ? p.emote.emote : null
    const isSit = p.seated || emote === 'sit'
    if (leftLeg.current) leftLeg.current.rotation.x = isSit ? -1.4 : swing
    if (rightLeg.current) rightLeg.current.rotation.x = isSit ? -1.4 : -swing
    if (leftKnee.current) leftKnee.current.rotation.x = isSit ? 1.45 : Math.max(0, -stride) * 0.9
    if (rightKnee.current) rightKnee.current.rotation.x = isSit ? 1.45 : Math.max(0, stride) * 0.9

    const t = Date.now() / 1000
    if (leftArm.current && rightArm.current) {
      if (!isSit && p.punchPhase && p.punchPhase !== 'idle') {
        leftArm.current.rotation.x = -0.8
        rightArm.current.rotation.x = p.punchPhase === 'windup' ? 0.55 : p.punchPhase === 'active' ? -1.55 : -0.45
        leftArm.current.rotation.z = 0
        rightArm.current.rotation.z = 0
      } else if (!isSit && moving < 0.1 && emote === 'wave') {
        leftArm.current.rotation.x = 0
        rightArm.current.rotation.x = -2.4
        rightArm.current.rotation.z = Math.sin(t * 9) * 0.35
      } else if (!isSit && moving < 0.1 && emote === 'celebrate') {
        leftArm.current.rotation.x = -2.6 + Math.sin(t * 8) * 0.25
        rightArm.current.rotation.x = -2.6 - Math.sin(t * 8) * 0.25
        rightArm.current.rotation.z = 0
      } else if (!isSit && moving < 0.1 && emote === 'clap') {
        leftArm.current.rotation.x = -1.1
        rightArm.current.rotation.x = -1.1
        leftArm.current.rotation.z = -0.35 - Math.abs(Math.sin(t * 12)) * 0.25
        rightArm.current.rotation.z = 0.35 + Math.abs(Math.sin(t * 12)) * 0.25
      } else {
        leftArm.current.rotation.x = isSit ? -0.8 : -swing * 0.8
        rightArm.current.rotation.x = isSit ? -0.8 : swing * 0.8
        leftArm.current.rotation.z = 0
        rightArm.current.rotation.z = 0
      }
    }
    if (torso.current) {
      torso.current.position.y = isSit ? -0.32 : Math.abs(Math.sin(phase.current)) * blend.current * 0.025
      torso.current.rotation.x = p.speed > 2.5 ? 0.12 : emote === 'greeting' ? 0.25 : 0
    }
  })
  return (
    <group ref={root}>
      <group ref={torso}>
        <mesh position={[0, 1.19, 0]} castShadow>
          <boxGeometry args={[0.36, 0.43, 0.22]} />
          <meshStandardMaterial color={shirtColor} roughness={0.9} />
        </mesh>
        <Capsule radius={0.065} length={0.06} color={skin} y={1.45} />
        <mesh position={[0, 1.61, 0]} castShadow>
          <sphereGeometry args={[0.115, 16, 12]} />
          <meshStandardMaterial color={skin} />
        </mesh>
        <mesh position={[0, 1.675, -0.012]} castShadow>
          <sphereGeometry args={[0.118, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
          <meshStandardMaterial color="#28221f" />
        </mesh>
        <mesh position={[0, 1.22, -0.17]} castShadow>
          <boxGeometry args={[0.28, 0.36, 0.15]} />
          <meshStandardMaterial color="#253e36" roughness={0.95} />
        </mesh>
        {[-1, 1].map((side) => (
          <group key={side} ref={side < 0 ? leftArm : rightArm} position={[side * 0.23, 1.37, 0]}>
            <Capsule radius={0.072} length={0.13} color={shirtColor} y={-0.09} />
            <Capsule radius={0.052} length={0.23} color={skin} y={-0.29} />
          </group>
        ))}
      </group>
      {[-1, 1].map((side) => (
        <group key={side} ref={side < 0 ? leftLeg : rightLeg} position={[side * 0.095, 0.96, 0]}>
          <Capsule radius={0.083} length={0.31} color={trousers} y={-0.21} />
          <group ref={side < 0 ? leftKnee : rightKnee} position={[0, -0.43, 0]}>
            <Capsule radius={0.067} length={0.32} color={trousers} y={-0.21} />
            <mesh position={[0, -0.48, 0.045]} castShadow>
              <boxGeometry args={[0.15, 0.1, 0.25]} />
              <meshStandardMaterial color={shoes} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  )
}

function RiggedHoodieCharacter({ pose, shirtColor }: { pose: RefObject<PlayerPose>; shirtColor?: string }) {
  const source = useLoader(FBXLoader, `${import.meta.env.BASE_URL}characters/Casual_Hoodie.fbx`)
  const root = useRef<Group>(null)
  const bodyRef = useRef<Group>(null)
  const throttle = useRef(0)
  const { model, mixer, clips } = useMemo(() => {
    const model = clone(source)
    model.updateMatrixWorld(true)
    const box = new Box3().setFromObject(model)
    const size = box.getSize(new Vector3())
    const center = box.getCenter(new Vector3())
    const scale = 1.75 / Math.max(0.001, size.y)
    model.scale.multiplyScalar(scale)
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
    model.traverse((o) => {
      if (!(o instanceof Mesh)) return
      o.castShadow = true
      o.receiveShadow = true
      const materials = Array.isArray(o.material) ? o.material : [o.material]
      const adjusted = materials.map((original) => {
        const m = litByLamps(original.clone())
        if (m instanceof MeshPhongMaterial) {
          m.shininess = 4
          m.specular.setScalar(0.035)
        }
        if (m instanceof MeshStandardMaterial) {
          m.roughness = 0.88
          m.metalness = 0
        }
        if (shirtColor && /shirt|hoodie|top|torso|body/i.test(o.name + ' ' + m.name) && 'color' in m) {
          m.color.set(shirtColor).lerp(m.color, 0.35)
        }
        return m
      })
      o.material = Array.isArray(o.material) ? adjusted : adjusted[0]
    })
    const mixer = new AnimationMixer(model)
    const clips = source.animations.map((clip) => {
      const copy = clip.clone()
      copy.tracks = copy.tracks.filter((t) => !(/(?:hips|pelvis|root).*\.position$/i.test(t.name)))
      return copy
    })
    return { model, mixer, clips }
  }, [source, shirtColor])
  const rider = useMemo(() => createRiderRig(model), [model])
  const eating = useEating('tall')
  const current = useRef<ReturnType<AnimationMixer['clipAction']> | null>(null)
  const running = useRef(false)
  useEffect(() => () => {
    mixer.stopAllAction()
    mixer.uncacheRoot(model)
  }, [mixer, model])
  useFrame(({ camera }, dt) => {
    const p = pose.current
    if (!root.current) return
    root.current.position.set(p.x, p.y, p.z)
    root.current.rotation.set(p.ride?.pitch ?? p.reactionTilt ?? 0, p.yaw, p.ride?.lean ?? 0, 'YXZ')
    const dist = Math.hypot(camera.position.x - (p.at ?? p).x, camera.position.z - (p.at ?? p).z)
    root.current.visible = p.y > -20 && dist < 85
    if (!root.current.visible) return
    if (dist > 30) {
      throttle.current += dt
      if (throttle.current < 0.065) return
      dt = throttle.current
      throttle.current = 0
    }
    const match = (re: RegExp) => clips.find((c) => re.test(c.name))
    const idle =
      match(/(?:^|[|_: ])idle[ _-]*neutral$/i) ??
      match(/(?:^|[|_: ])neutral[ _-]*idle$/i) ??
      match(/(?:^|[|_: ])idle$/i) ??
      match(/idle.*neutral|neutral.*idle/i)
    running.current = !p.seated && !p.airborne && p.speed > (running.current ? 2.3 : 2.8)
    const clip = p.seated
      ? match(/sit|drive/i) ?? idle
      : p.airborne
        ? match(/jump/i) ?? idle
        : p.punchPhase && p.punchPhase !== 'idle' && match(/punch|melee|attack/i)
          ? match(/punch|melee|attack/i)
        : running.current
          ? match(/(?:^|[|_ ])run$/i) ?? match(/run/i) ?? idle
          : p.speed > 0.15
            ? match(/walk/i) ?? idle
            : idle
    if (clip) {
      const next = mixer.clipAction(clip)
      if (current.current !== next) {
        current.current?.fadeOut(0.18)
        next.reset()
        const jumping = Boolean(p.airborne) && /jump/i.test(clip.name)
        next.setLoop(jumping ? LoopOnce : LoopRepeat, jumping ? 1 : Infinity)
        next.clampWhenFinished = jumping
        next.fadeIn(jumping ? 0.08 : 0.18).play()
        current.current = next
      }
    }
    if (clip && current.current) {
      const nominal = /run/i.test(clip.name) ? 5.2 : /walk/i.test(clip.name) ? 1.8 : 0
      const rate = nominal && !p.airborne && !p.seated ? Math.max(0.45, Math.min(1.6, Math.abs(p.speed) / nominal)) : 1
      current.current.setEffectiveTimeScale(current.current.timeScale + (rate - current.current.timeScale) * (1 - Math.exp(-dt * 10)))
    }
    if (!clip && current.current) {
      current.current.stop()
      current.current = null
      mixer.setTime(0)
    }
    rider.restore()
    mixer.update(Math.min(dt, 0.1))
    if (p.ride) rider.apply(root.current, p.ride)
    if (bodyRef.current) {
      applyProceduralEmote(bodyRef.current, p.emote, Date.now(), p.speed > 0.2 || Boolean(p.airborne))
    }
    const hands = eating.step(p.meal, performance.now())
    if (hands) { root.current.updateMatrixWorld(true); rider.reach(root.current, hands, hands.weight) }
    else if (p.talking && !p.ride && p.speed <= 0.2) { root.current.updateMatrixWorld(true); rider.gesture(root.current, 'talk', Date.now() / 1000 + root.current.id, 1) }
    else if (p.emote && !p.ride && p.speed <= 0.2 && !p.airborne) {
      const seconds = (Date.now() - p.emote.startedAt) / 1000, left = p.emote.durationMs / 1000 - seconds
      if (left > 0) { root.current.updateMatrixWorld(true); rider.gesture(root.current, p.emote.emote, seconds, Math.min(1, seconds * 5, left * 4)) }
    }
  })
  return (
    <group ref={root}>
      <group ref={bodyRef}>
        <primitive object={model} />
      </group>
      <primitive object={eating.group} />
    </group>
  )
}

/** Half-transparent texels mark cloth that takes the given colour (see scripts/art/make-students.py). */
export function studentMaterial(map: Texture, tint: { value: Color }) {
  const material = new MeshStandardMaterial({ map, roughness: 0.85 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.cloth = tint
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 cloth;')
      .replace('#include <map_fragment>', 'vec4 texel = texture2D(map, vMapUv);\ndiffuseColor.rgb *= texel.rgb * mix(cloth, vec3(1.0), smoothstep(0.6, 0.9, texel.a));')
  }
  material.customProgramCacheKey = () => 'student'
  return litByLamps(material)
}

function KenneyCharacter({
  pose,
  avatar,
  skinId,
  shirtColor = shirt,
}: {
  pose: RefObject<PlayerPose>
  avatar: Exclude<AvatarId, 'casual-hoodie'>
  skinId: KenneySkinId
  shirtColor?: string
}) {
  const base = `${import.meta.env.BASE_URL}characters/kenney/`
  const gltf = useLoader(GLTFLoader, `${base}models/${KENNEY_MODEL_FILES[avatar]}`)
  const [idleGltf, walkGltf, runGltf, jumpGltf, crouchGltf] = useLoader(GLTFLoader, [
    `${base}animations/idle.glb`,
    `${base}animations/walk.glb`,
    `${base}animations/run.glb`,
    `${base}animations/jump.glb`,
    `${base}animations/crouch.glb`,
  ])
  const skinTexture = useLoader(TextureLoader, `${import.meta.env.BASE_URL}characters/students/${skinId}.webp`)
  const root = useRef<Group>(null)
  const bodyRef = useRef<Group>(null)
  const throttle = useRef(0)

  const tint = useMemo(() => ({ value: new Color() }), [])
  tint.value.set(shirtColor)
  const { model, material, mixer, actions, clothes } = useMemo(() => {
    skinTexture.flipY = false
    skinTexture.colorSpace = SRGBColorSpace
    skinTexture.needsUpdate = true
    skinTexture.anisotropy = 4
    const mat = studentMaterial(skinTexture, tint)
    const cloned = clone(gltf.scene)
    cloned.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(cloned)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const scale = 1.72 / Math.max(0.01, size.y)
    cloned.scale.setScalar(scale)
    cloned.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale)
    cloned.traverse((node) => {
      if (node instanceof Mesh) {
        node.material = mat
        node.castShadow = true
        node.receiveShadow = true
      }
    })
    const clothes = dress(cloned, skinId, tint.value)
    const mixer = new AnimationMixer(cloned)
    const findClip = (src: typeof idleGltf, name: string) =>
      src.animations.find((clip) => clip.name.toLowerCase() === name.toLowerCase()) ??
      src.animations.find((clip) => !/targeting|bind.?pose|rest.?pose|t.?pose/i.test(clip.name)) ?? null
    const map = {
      idle: findClip(idleGltf, 'idle'),
      walk: findClip(walkGltf, 'walk'),
      run: findClip(runGltf, 'run'),
      jump: findClip(jumpGltf, 'jump'),
      crouch: findClip(crouchGltf, 'crouch'),
    }
    return { model: cloned, material: mat, mixer, actions: map, clothes }
  }, [gltf, idleGltf, walkGltf, runGltf, jumpGltf, crouchGltf, skinTexture, skinId, tint])

  const rider = useMemo(() => createRiderRig(model), [model])
  const eating = useEating()
  const currentAction = useRef<ReturnType<AnimationMixer['clipAction']> | null>(null)
  const running = useRef(false)
  useEffect(() => () => {
    mixer.stopAllAction()
    mixer.uncacheRoot(model)
    material.dispose()
    clothes.dispose()
  }, [mixer, model, material, clothes])

  useFrame(({ camera }, dt) => {
    const p = pose.current
    if (!root.current) return
    root.current.position.set(p.x, p.y, p.z)
    root.current.rotation.set(p.ride?.pitch ?? p.reactionTilt ?? 0, p.yaw, p.ride?.lean ?? 0, 'YXZ')
    const dist = Math.hypot(camera.position.x - (p.at ?? p).x, camera.position.z - (p.at ?? p).z)
    root.current.visible = p.y > -20 && dist < 85
    if (!root.current.visible) return
    if (dist > 30) {
      throttle.current += dt
      if (throttle.current < 0.065) return
      dt = throttle.current
      throttle.current = 0
    }
    const emoteActive = p.emote && Date.now() - p.emote.startedAt < p.emote.durationMs ? p.emote.emote : null
    running.current = !p.seated && !p.airborne && p.speed > (running.current ? 2.3 : 2.8)
    const targetClip = actions[bodyClip(p, emoteActive === 'sit', running.current)] ?? actions.idle
    if (targetClip) {
      const next = mixer.clipAction(targetClip)
      if (currentAction.current !== next) {
        currentAction.current?.fadeOut(0.16)
        next.reset()
        const jumping = targetClip === actions.jump
        // Going down happens once and is held. Repeated, it jerks the body up and down.
        const once = jumping || targetClip === actions.crouch
        next.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity)
        next.clampWhenFinished = once
        next.fadeIn(jumping ? 0.08 : 0.16).play()
        currentAction.current = next
      }
    }
    if (targetClip && currentAction.current) {
      const nominal = targetClip === actions.run ? 5.2 : targetClip === actions.walk ? 1.8 : 0
      const rate = nominal && !p.airborne && !p.seated ? Math.max(0.45, Math.min(1.6, Math.abs(p.speed) / nominal)) : 1
      currentAction.current.setEffectiveTimeScale(currentAction.current.timeScale + (rate - currentAction.current.timeScale) * (1 - Math.exp(-dt * 10)))
    }
    rider.restore()
    mixer.update(Math.min(dt, 0.1))
    if (p.ride) rider.apply(root.current, p.ride)
    clothes.sit(p.ride && p.ride.id !== 'bicycle' && p.ride.id !== 'motorcycle' ? p.ride.blend : 0)
    if (bodyRef.current) {
      applyProceduralEmote(bodyRef.current, p.emote, Date.now(), p.speed > 0.2 || Boolean(p.airborne))
    }
    const hands = eating.step(p.meal, performance.now())
    if (hands) { root.current.updateMatrixWorld(true); rider.reach(root.current, hands, hands.weight) }
    else if (p.emote && !p.ride && p.speed <= 0.2 && !p.airborne) {
      const seconds = (Date.now() - p.emote.startedAt) / 1000, left = p.emote.durationMs / 1000 - seconds
      if (left > 0) { root.current.updateMatrixWorld(true); rider.gesture(root.current, p.emote.emote, seconds, Math.min(1, seconds * 5, left * 4)) }
    }
  })

  return (
    <group ref={root}>
      <group ref={bodyRef}>
        <primitive object={model} />
      </group>
      <primitive object={eating.group} />
    </group>
  )
}

export function PlayerCharacter({
  pose,
  avatar = 'kenney-medium',
  skinId = 'skater-masculine',
  shirtColor,
  preview = false,
}: {
  pose: RefObject<PlayerPose>
  preview?: boolean
  avatar?: AvatarId
  skinId?: KenneySkinId
  shirtColor?: string
}) {
  const [hoodieAvailable, setHoodieAvailable] = useState(false)
  useEffect(() => {
    if (avatar !== 'casual-hoodie') return
    let live = true
    fetch(`${import.meta.env.BASE_URL}characters/Casual_Hoodie.fbx`, { method: 'HEAD' })
      .then((r) => {
        if (live && r.ok && !r.headers.get('content-type')?.includes('text/html')) setHoodieAvailable(true)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [avatar])

  if (preview) {
    return avatar === 'casual-hoodie'
      ? <RiggedHoodieCharacter pose={pose} shirtColor={shirtColor} />
      : <KenneyCharacter pose={pose} avatar={avatar} skinId={skinId} shirtColor={shirtColor} />
  }
  if (avatar !== 'casual-hoodie') {
    return (
      <Suspense fallback={<PrimitiveCharacter pose={pose} shirtColor={shirtColor} />}>
        <KenneyCharacter pose={pose} avatar={avatar} skinId={skinId} shirtColor={shirtColor} />
      </Suspense>
    )
  }
  return hoodieAvailable ? (
    <Suspense fallback={<PrimitiveCharacter pose={pose} shirtColor={shirtColor} />}>
      <RiggedHoodieCharacter pose={pose} shirtColor={shirtColor} />
    </Suspense>
  ) : (
    <PrimitiveCharacter pose={pose} shirtColor={shirtColor} />
  )
}
