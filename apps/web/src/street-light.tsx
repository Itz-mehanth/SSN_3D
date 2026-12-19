import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BackSide, Color, DirectionalLight, Mesh } from 'three'

const skyVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`
const skyFragment = /* glsl */ `
  varying vec3 vWorld;
  uniform vec3 horizon;
  uniform vec3 zenith;
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
      mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  void main() {
    vec3 sight = normalize(vWorld - cameraPosition);
    float rise = max(sight.y, 0.0);
    vec3 color = mix(horizon, zenith, pow(clamp(rise * 1.43, 0.0, 1.0), 0.72));
    vec2 p = sight.xz / (rise + 0.27) * 1.7 + vec2(7.3, -3.1);
    float cloud = 0.59 * noise(p) + 0.27 * noise(p * 2.15) + 0.14 * noise(p * 4.6);
    float layer = smoothstep(0.53, 0.69, cloud) * smoothstep(0.02, 0.23, rise);
    color = mix(color, vec3(0.97, 0.94, 0.86), layer * 0.83);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function StreetLight({shadowSize=1536}:{shadowSize?:number} = {}) {
  const light = useRef<DirectionalLight>(null)
  const sky = useRef<Mesh>(null)
  const uniforms = useMemo(() => ({
    horizon: { value: new Color('#ccdbe2') },
    zenith: { value: new Color('#669bc9') },
  }), [])
  useFrame(({ camera }) => {
    sky.current?.position.copy(camera.position)
    if (!light.current) return
    const x = Math.round(camera.position.x)
    const z = Math.round(camera.position.z)
    light.current.position.set(x - 31, 43, z - 24)
    light.current.target.position.set(x, 0, z)
    light.current.target.updateMatrixWorld()
  })

  return <>
    <fog attach="fog" args={['#cad8dc', 49, 265]} />
    <mesh ref={sky} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[449, 30, 20]} />
      <shaderMaterial uniforms={uniforms} vertexShader={skyVertex} fragmentShader={skyFragment}
        side={BackSide} depthWrite={false} fog={false} />
    </mesh>
    <directionalLight ref={light} position={[-32, 43, -24]} color="#fff0d9" intensity={2.0}
      castShadow shadow-mapSize={[shadowSize,shadowSize]} shadow-camera-left={-31} shadow-camera-right={31}
      shadow-camera-top={35} shadow-camera-bottom={-35} shadow-camera-near={1} shadow-camera-far={125}
      shadow-normalBias={0.037} shadow-bias={-0.00012} />
  </>
}
