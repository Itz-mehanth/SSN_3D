import fs from 'node:fs'
const WORK=(process.env.SPLASH_WORK??'/tmp/ssn-splash')+'/',REPO=new URL('../../../',import.meta.url).pathname
const {buildSpecies,speciesModels}=await import(REPO+'apps/web/src/world/tree-models.ts')
const out={}
for(const n of Object.keys(speciesModels)){const g=buildSpecies(n,0);out[n]={p:[...g.getAttribute('position').array],n:[...g.getAttribute('normal').array],uv:[...g.getAttribute('uv').array],t:[...g.getAttribute('tone').array],i:[...g.index.array],size:[speciesModels[n].height,speciesModels[n].crown]}}
fs.writeFileSync(WORK+'data/trees.json',JSON.stringify(out))
