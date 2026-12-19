import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
const source = fileURLToPath(new URL('../apps/web/public/brand/social-preview.svg', import.meta.url))
const output = fileURLToPath(new URL('../apps/web/public/brand/social-preview.png', import.meta.url))
await sharp(source, { density: 144 }).resize(1200, 630).png().toFile(output)

const icon = fileURLToPath(new URL('../apps/web/public/brand/favicon.svg', import.meta.url))
for (const size of [192,512]) {
  await sharp(icon,{density:288}).resize(size,size,{fit:'contain',background:'#101D3D'}).flatten({background:'#101D3D'}).png().toFile(fileURLToPath(new URL(`../apps/web/public/brand/icon-${size}.png`,import.meta.url)))
}

 // Pre-render the original ink wordmark at build time, never on the client.
const splashPaths=['M87 28C65 9 28 20 28 43C28 66 84 54 87 79C91 104 46 111 25 91','M174 28C152 9 115 20 115 43C115 66 171 54 174 79C178 104 133 111 112 91','M204 99V23L273 99V23']
const drops=[[28,43,-110,-65],[87,79,40,90],[115,43,-30,-100],[174,79,10,100],[204,23,80,-90],[273,99,100,60]]
const W=400,H=200,F=60
const clamp=v=>Math.max(0,Math.min(1,v))
const ease=v=>v*v*(3-2*v)
function frame(t){
 const letters=splashPaths.map((d,i)=>{const p=ease(clamp((t-i*.18)/1.05));return p<=0?'':`<path d="${d}" stroke-dasharray="${[176,176,255][i]}" stroke-dashoffset="${[176,176,255][i]*(1-p)}"/>`}).join('')
 const dots=drops.map(([x,y,dx,dy])=>{const p=clamp(t/1.25),q=ease(clamp(p/.65)),r=10*(1-clamp((p-.65)/.35));return `<circle cx="${x+dx*(1-q)}" cy="${y+dy*(1-q)}" r="${r}" fill="#111" stroke="none" opacity="${clamp(p/.15)*(1-clamp((p-.65)/.35))}"/>`}).join('')
 return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="-40 -35 380 190"><rect x="-40" y="-35" width="380" height="190" fill="white"/><g fill="none" stroke="#111" stroke-width="15" stroke-linecap="round" stroke-linejoin="round">${letters}${dots}</g></svg>`)
}
const still=frame(2)
await sharp(still).webp({lossless:true}).toFile(fileURLToPath(new URL('../apps/web/public/brand/splash-still.webp',import.meta.url)))
const frames=[]
for(let i=0;i<F;i++)frames.push(await sharp(frame(i/30)).removeAlpha().raw().toBuffer())
await sharp(Buffer.concat(frames),{raw:{width:W,height:H*F,channels:3,pageHeight:H}}).webp({lossless:true,loop:1,delay:Array(F).fill(33)}).toFile(fileURLToPath(new URL('../apps/web/public/brand/splash.webp',import.meta.url)))
