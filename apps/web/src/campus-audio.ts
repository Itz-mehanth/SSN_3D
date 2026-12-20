import { useEffect, useRef, useState } from 'react'
import type { CampusData } from './campus-scene'
import type { DriveReport } from './drive-scene'

class CampusAudio {
  ctx = new AudioContext()
  master = this.ctx.createGain()
  noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 3, this.ctx.sampleRate)
  engine = this.ctx.createOscillator()
  engine2 = this.ctx.createOscillator()
  motor = this.ctx.createGain()
  wind = this.ctx.createGain()
  water = this.ctx.createGain()
  tyre = this.ctx.createGain()
  skid = this.ctx.createGain()
  engineFilter = this.ctx.createBiquadFilter()
  pan = this.ctx.createStereoPanner()
  previous?: DriveReport
  stepDistance = 0
  birdTime = 0
  foliage = this.ctx.createGain()
  foliagePan = this.ctx.createStereoPanner()
  birdPan = this.ctx.createStereoPanner()
  trees?: {x:number;z:number}[]
  treeData?: CampusData
  constructor() {
    this.master.gain.value = .45
    this.master.connect(this.ctx.destination)
    const samples = this.noise.getChannelData(0)
    for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1
    this.motor.gain.value=0
    const filter=this.engineFilter;filter.type='lowpass';filter.frequency.value=260
    this.engine.type='triangle';this.engine2.type='sawtooth'
    this.engine.connect(filter);this.engine2.connect(filter);filter.connect(this.motor);this.motor.connect(this.master)
    this.engine.start();this.engine2.start()
    this.loop(this.wind, 'lowpass', 430)
    this.loop(this.tyre, 'bandpass', 900)
    this.loop(this.skid, 'bandpass', 2400)
    this.pan.connect(this.master)
    this.loop(this.water,'bandpass',1800,this.pan)
    this.foliagePan.connect(this.master)
    this.birdPan.connect(this.master)
    this.loop(this.foliage,'bandpass',1250,this.foliagePan)
  }
  loop(gain:GainNode,type:BiquadFilterType,hz:number,dest:AudioNode=this.master) {
    const source=this.ctx.createBufferSource();source.buffer=this.noise;source.loop=true
    const f=this.ctx.createBiquadFilter();f.type=type;f.frequency.value=hz;f.Q.value=.5
    gain.gain.value=0;source.connect(f);f.connect(gain);gain.connect(dest);source.start()
  }
  level(node:GainNode,value:number){node.gain.setTargetAtTime(value,this.ctx.currentTime,.12)}
  burst(hz:number,duration:number,volume:number) {
    const source=this.ctx.createBufferSource();source.buffer=this.noise
    const filter=this.ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=hz
    const gain=this.ctx.createGain();const t=this.ctx.currentTime
    gain.gain.setValueAtTime(volume,t);gain.gain.exponentialRampToValueAtTime(.0001,t+duration)
    source.connect(filter);filter.connect(gain);gain.connect(this.master)
    source.start(t,Math.random());source.stop(t+duration)
    source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect()}
  }
  bird(volume:number){
    const o=this.ctx.createOscillator(),g=this.ctx.createGain(),t=this.ctx.currentTime
    o.frequency.setValueAtTime(2300,t);o.frequency.exponentialRampToValueAtTime(3600,t+.09);o.frequency.exponentialRampToValueAtTime(1900,t+.2)
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),t+.025);g.gain.exponentialRampToValueAtTime(.0001,t+.22)
    o.connect(g);g.connect(this.birdPan);o.start();o.stop(t+.23);o.onended=()=>{o.disconnect();g.disconnect()}
  }
  update(r:DriveReport,data?:CampusData){
    const last=this.previous;this.previous=r
    const walking=r.mode==='walk',speed=r.speed/3.6,t=this.ctx.currentTime
    const load = Math.max(0, Math.min(1, r.throttle ?? 0))
    const moving = !walking && !!r.position
    const bicycle = r.vehicle === 'bicycle'
    const motorcycle = r.vehicle === 'motorcycle'
    const rpm = motorcycle ? Math.max(20, (r.rpm ?? 1100) / 30) : bicycle ? 32 + speed * 18 : 32 + speed * 7 + load * 18
    this.engine.frequency.setTargetAtTime(rpm,t,.13)
    this.engine2.frequency.setTargetAtTime(rpm*2,t,.13)
    this.engineFilter.frequency.setTargetAtTime(bicycle ? 1400+speed*80 : 180+load*420+speed*18,t,.15)
    this.level(this.motor,moving ? bicycle ? Math.min(speed*.0035+load*.005,.023) :
      motorcycle && !r.ignition ? 0 : .035+Math.min(speed*.004,.04)+load*.035 : 0)
    this.level(this.wind,.045+Math.min(speed*.004,.04))
    this.level(this.tyre,moving?Math.min(speed*(bicycle ? .004 : .009),.09):0)
    const slip = Math.max(0, (r.slipAngle ?? 0) - .06)
    this.level(this.skid,moving?Math.min(.14, slip * speed * .065 + (r.braking ? speed * .004 : 0)):0)
    const fountain=data?.scenicSpots.find(s=>s.id==='water-fountain')
    const dx=fountain&&r.position?fountain.position[0]-r.position[0]:0
    const dz=fountain&&r.position?fountain.position[1]-r.position[1]:0
    this.level(this.water,fountain&&r.position? .13/(1+Math.pow(Math.hypot(dx,dz)/12,2)):0)
    this.pan.pan.setTargetAtTime(Math.max(-1,Math.min(1,(dx*Math.cos(r.yaw)-dz*Math.sin(r.yaw))/15)),t,.15)
    if(data!==this.treeData){
      this.treeData=data
      this.trees=data?[...data.landscape.vegetation,...data.landscape.campusVegetation,...data.landscape.park.vegetation].filter(p=>p.kind!=='shrub').map(p=>({x:p.position[0],z:p.position[1]})):[]
    }
    let density=0,nearest=Infinity,treeX=0,treeZ=0
    if(r.position)for(const tree of this.trees??[]){
      const x=tree.x-r.position[0],z=tree.z-r.position[1],d=x*x+z*z
      if(d<625)density+=1-Math.sqrt(d)/25
      if(d<nearest){nearest=d;treeX=x;treeZ=z}
    }
    const canopy=Math.min(1,density/8)
    const gust=.72+.18*Math.sin(t*.8)+.1*Math.sin(t*1.7)
    this.level(this.foliage,canopy*.075*gust)
    const side=Math.max(-1,Math.min(1,(treeX*Math.cos(r.yaw)-treeZ*Math.sin(r.yaw))/15))
    this.foliagePan.pan.setTargetAtTime(side,t,.3)
    if(t>this.birdTime){
      if(canopy>.08&&r.position){
        this.birdPan.pan.setTargetAtTime(side,t,.15)
        this.bird(.008+canopy*.022)
      }
      this.birdTime=t+4+Math.random()*8
    }
    if(!last)return
    if(r.doorMoving!==last.doorMoving)this.burst(r.doorMoving?1800:450,.19,.16)
    if(r.blocked&&!last.blocked&&!walking)this.burst(220,.28,Math.min(.45,.12+last.speed*.008))
    if(r.airborne!==last.airborne&&walking)this.burst(r.airborne?650:350,.16,.13)
    if(walking&&!r.airborne&&last.position&&r.position){
      const delta=Math.hypot(r.position[0]-last.position[0],r.position[1]-last.position[1])
      if(delta<3&&speed>.2)this.stepDistance+=delta
      if(this.stepDistance>(speed>3?.95:.65)){this.stepDistance=0;this.burst(850,.11,.13)}
    }else this.stepDistance=0
  }
  close(){void this.ctx.close()}
}

export function useCampusAudio(active:boolean,report:DriveReport,data?:CampusData){
  const audio=useRef<CampusAudio|null>(null)
  const [enabled,setEnabled]=useState(false)
  const toggle=()=>{
    if(audio.current){audio.current.close();audio.current=null;setEnabled(false);return}
    try{const instance=new CampusAudio();audio.current=instance;void instance.ctx.resume().then(()=>{if(audio.current===instance)setEnabled(true)}).catch(()=>{if(audio.current===instance){instance.close();audio.current=null;setEnabled(false)}})}catch{setEnabled(false)}
  }
  useEffect(()=>{if(!active){audio.current?.close();audio.current=null;setEnabled(false)}},[active])
  useEffect(()=>{if(active&&enabled)audio.current?.update(report,data)},[active,enabled,report,data])
  useEffect(()=>{const timer=window.setInterval(()=>{if(active&&enabled)audio.current?.update(report,data)},1000);return()=>window.clearInterval(timer)},[active,enabled,report,data])
  useEffect(()=>{const visibility=()=>{const ctx=audio.current?.ctx;if(ctx){if(document.hidden)void ctx.suspend();else void ctx.resume()}};document.addEventListener('visibilitychange',visibility);return()=>{document.removeEventListener('visibilitychange',visibility);audio.current?.close();audio.current=null}},[])
  return {enabled,toggle}
}
