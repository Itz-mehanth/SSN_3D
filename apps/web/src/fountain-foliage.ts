import { CanvasTexture, RepeatWrapping, type MeshStandardMaterial } from 'three'

export function fountainFoliageTexture() {
  const canvas = document.createElement('canvas')
  const size = canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#535353'
  ctx.fillRect(0, 0, size, size)
  let seed = 65327
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 0x100000000
  }
  for (let i = 0; i < 180; i++) {
    const x = random() * size, y = random() * size, angle = random() * Math.PI
    const length = 4 + random() * 8, width = length * (.30 + random() * .22)
    const gray = Math.floor(118 + random() * 118)
    for (const dx of [-size,0,size]) for (const dy of [-size,0,size]) {
      ctx.save()
      ctx.translate(x+dx,y+dy)
      ctx.rotate(angle)
      ctx.fillStyle = `rgb(${gray},${gray},${gray})`
      ctx.beginPath()
      ctx.moveTo(-length,0)
      ctx.quadraticCurveTo(0,-width*2,length,0)
      ctx.quadraticCurveTo(0,width*2,-length,0)
      ctx.fill()
      ctx.strokeStyle = '#ffffff48'
      ctx.lineWidth = .6
      ctx.beginPath()
      ctx.moveTo(-length*.60,0)
      ctx.lineTo(length*.65,0)
      ctx.stroke()
      ctx.restore()
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  return texture
}

export function applyFountainFoliage(material: MeshStandardMaterial, detail: CanvasTexture) {
  material.customProgramCacheKey = () => 'ssn-fountain-leaves'
  material.onBeforeCompile = shader => {
    shader.uniforms.fountainLeafDetail = { value: detail }
    shader.vertexShader = `varying vec3 vFountainPosition;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vFountainPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
    `)
    shader.fragmentShader = `varying vec3 vFountainPosition; uniform sampler2D fountainLeafDetail;\n${shader.fragmentShader}`
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        vec3 position = vFountainPosition * 1.55;
        vec3 normalWeights = abs(normalize(cross(dFdx(position), dFdy(position))));
        normalWeights *= normalWeights;
        float grain = normalWeights.x * texture2D(fountainLeafDetail, position.zy).r
                    + normalWeights.y * texture2D(fountainLeafDetail, position.xz).r
                    + normalWeights.z * texture2D(fountainLeafDetail, position.xy).r;
        diffuseColor.rgb *= mix(0.52, 1.37, grain);
      `)
  }
}
