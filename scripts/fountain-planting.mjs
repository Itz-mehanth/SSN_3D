// R054 shows a continuous canopy, short trailing growth and clipped lawn edges.
// Work in the existing fountain model's Z-up metres. Plant sizes are estimates.
const greens = [[.19,.29,.13], [.25,.39,.17], [.34,.46,.21], [.42,.53,.25]]
const pinks = [[.54,.18,.43], [.65,.24,.50], [.75,.33,.57], [.82,.41,.65]]
const material = (name, color) => `mat("${name}",color=(${color}),roughness=0.94)`
const leaf = index => material(`leaf${index+1}`, greens[index])
const bloom = index => material(`flower${index+1}`, pinks[index])
const tuple = values => values.map(value => Number(value.toFixed(5))).join(',')

function sample(index, salt) {
  let hash = Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(salt + 71, 0x85ebca6b)
  hash = Math.imul(hash ^ hash >>> 16, 0x7feb352d)
  return ((hash ^ hash >>> 15) >>> 0) / 0x100000000
}

function plant(name, position, size, surface, { detail = 0, tilt = 0, yaw = 0 } = {}) {
  return `${name} = icosphere(1,subdiv=${detail}) | scale(${tuple(size)}) | rot(${tuple([tilt,0,yaw])}) | move(${tuple(position)}) | ${surface}`
}

export function refineFountainPlanting(source) {
  const lines = source.filter(line => !/^(bougainvillea|drape_bloom|vine_leaf|vine_drape)_/.test(line))
  const foliageTone = /mat\("leaf([1-4])",.*\)$/
  for (let i = 0, authoredCount = lines.length; i < authoredCount; i++) {
    const color = foliageTone.exec(lines[i])
    if (!color) continue
    const index = Number(color[1]) - 1
    lines[i] = lines[i].replace(foliageTone, leaf(index))
    // Interleave leaf tips with the authored clipped hedge clusters. Keep the
    // smaller tips over the crowns so the bordering paving stays clear.
    if (!/^hedge_\d/.test(lines[i]) || i % 3 !== 0) continue
    const center = /move\(([-\d.]+),([-\d.]+),([-\d.]+)\)/.exec(lines[i])
    if (!center) continue
    const [x,y,z] = center.slice(1).map(Number)
    for (let j = 0; j < 3; j++) {
      lines.push(plant(`hedge_tip_${i}_${j}`, [x+(sample(i,j)-.5)*.31,y+(sample(i,j+17)-.5)*.31,z+.20],
        [.068,.041,.02], leaf(2+j%2), { tilt:25+j*17, yaw:sample(i,j+45)*360 }))
    }
  }

  const sectors = 164
  const lanes = [10.38, 11.10, 11.88, 12.55]
  for (let sector = 0; sector < sectors; sector++) {
    const angle = sector * 2 * Math.PI / sectors
    const swell = .25*Math.sin(angle*9) + .16*Math.cos(angle*17)
    for (const [lane, centerRadius] of lanes.entries()) {
      const index = sector * lanes.length + lane
      const heading = angle + (sample(index,1)-.5)*.028
      const radius = centerRadius + swell + (sample(index,2)-.5)*.29
      const z = [3.52,3.77,3.81,3.55][lane] + swell*.57 + (sample(index,3)-.5)*.30
      const x = Math.cos(heading)*radius, y = Math.sin(heading)*radius
      const yaw = heading * 180 / Math.PI
      const edge = lane === 0 || lane === lanes.length - 1
      const flowerTone = Math.floor(sample(index,4)*pinks.length)
      const blooming = !edge || sample(index,5) > .44
      const width = .35 + sample(index,6)*.16
      lines.push(plant(`canopy_${index}`, [x,y,z], [width,.46,.22+sample(index,7)*.10],
        blooming ? bloom(Math.max(0,flowerTone-1)) : leaf(Math.floor(sample(index,9)*greens.length)),
        { detail:1, tilt:(sample(index,10)-.5)*34, yaw }))

      // Put bracts on the lit crown and side surfaces, with smaller green
      // leaves underneath. The solid core avoids gaps at aerial distance.
      for (let tip = 0; tip < 4; tip++) {
        const a = sample(index,tip+21)*Math.PI*2
        const distance = .20+sample(index,tip+31)*.17
        const dx = Math.cos(a)*distance, dy = Math.sin(a)*distance
        const height = z + (tip === 3 ? -.14 : .15+sample(index,tip+41)*.10)
        const flowers = tip !== 3 && (blooming || sample(index,tip+51) > .54)
        const scale = .073 + sample(index,tip+61)*.069
        lines.push(plant(`canopy_tip_${index}_${tip}`, [x+dx,y+dy,height], [scale,scale*.68,scale*.29],
          flowers ? bloom((flowerTone+tip)%pinks.length) : leaf(1+tip%3),
          { tilt:28+sample(index,tip+71)*96, yaw:sample(index,tip+81)*360 }))
      }
    }
  }

  // Short, uneven trails tuck around either edge of the pergola. The walk
  // stays clear below the original beams and at all four entrances.
  for (const side of [-1,1]) {
    for (let i = 0; i < 84; i++) {
      const index = i+(side === 1 ? 84 : 0)
      const heading = (i + sample(index,91)*.76) * 2*Math.PI/84
      const radius = 11.52+side*(1.35+sample(index,92)*.33) + .22*Math.sin(heading*9)
      const drop = .23+sample(index,93)*.65
      const z = 3.48-drop*.58
      const x = Math.cos(heading)*radius, y = Math.sin(heading)*radius
      const yaw = heading*180/Math.PI
      const flowers = sample(index,94) > .31
      lines.push(plant(`trail_${index}`, [x,y,z], [.26,.28,.18+drop*.20],
        flowers ? bloom(Math.floor(sample(index,95)*3)) : leaf(1), { detail:1, tilt:22*side, yaw }))
      for (let j = 0; j < 3; j++) {
        lines.push(plant(`trail_tip_${index}_${j}`, [x+(sample(index,j+101)-.5)*.39,y+(sample(index,j+111)-.5)*.39,z+.12-j*.16],
          [.105,.071,.027], flowers ? bloom(1+j%3) : leaf(1+j%3), { tilt:50+j*28,yaw:yaw+j*79 }))
      }
    }
  }

  // Tufted groundcover is held behind the inner hedge in the lawn pockets.
  for (let quadrant = 0; quadrant < 4; quadrant++) {
    for (let i = 0; i < 16; i++) {
      const index = quadrant*16+i
      const heading = quadrant*Math.PI/2+.31+(i+.5)*(Math.PI/2-.62)/16
      const radius = 6.30+sample(index,121)*.33
      const x = Math.cos(heading)*radius, y = Math.sin(heading)*radius
      for (let j = 0; j < 3; j++) {
        const turn = j*2.094+sample(index,122)*1.15
        lines.push(plant(`bed_tip_${index}_${j}`, [x+Math.cos(turn)*.055,y+Math.sin(turn)*.055,.075],
          [.026,.034,.08+sample(index,j+123)*.072], leaf(1+j%3), { tilt:26+j*10, yaw:turn*180/Math.PI }))
      }
    }
  }
  return lines
}
