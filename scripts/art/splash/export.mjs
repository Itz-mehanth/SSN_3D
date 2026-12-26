import fs from 'node:fs'
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
const WORK=(process.env.SPLASH_WORK??'/tmp/ssn-splash')+'/',REPO=new URL('../../../',import.meta.url).pathname
const port=4700+Math.floor(Math.random()*90),srv=spawn('npx',['vite','preview','--port',String(port),'--strictPort','--host','127.0.0.1'],{cwd:REPO+'apps/web',stdio:'ignore',detached:true})
await new Promise(r=>setTimeout(r,2500));const b=await chromium.launch({channel:'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
try{const p=await b.newPage({viewport:{width:320,height:240}});p.on('pageerror',e=>console.log('PAGEERR',e.message.slice(0,300)))
await p.addInitScript(()=>{localStorage.setItem('ssn-graphics','balanced');localStorage.setItem('ssn-world-onboarded-v2','1');localStorage.setItem('ssn-notice','9')})
await p.goto(`http://127.0.0.1:${port}/?debug&light=day`);await p.waitForFunction(()=>window.ssnWorld?.world,null,{timeout:90000})
const r=await p.evaluate(fs.readFileSync(new URL('export.js',import.meta.url),'utf8'));for(const [k,v] of Object.entries(r)){if(typeof v==='string')fs.writeFileSync(WORK+'data/'+k+'.bin',Buffer.from(v,'base64'));else console.log(k,JSON.stringify(v).slice(0,600))}
}finally{await b.close();try{process.kill(-srv.pid)}catch{}}
