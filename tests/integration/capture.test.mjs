import test from 'node:test'
import assert from 'node:assert/strict'
import {fresh,pose,dataset,crc32,zip} from '../../apps/web/public/capture/core.mjs'
test('missing, stale and relative sensor data cannot become absolute camera heading',()=>{assert.equal(fresh({timestamp:0},16000),null);assert.equal(pose({alpha:null,beta:null,gamma:null}).camera_heading_deg,null);assert.equal(pose({alpha:0,beta:90,gamma:0,absolute:false}).camera_heading_deg,null);assert.equal(pose({alpha:0,beta:90,gamma:0,absolute:true}).camera_heading_deg,0)})
test('GeoJSON leaves unknown positions null and imported bytes out of metadata',()=>{const p={id:'a',location_id:'cdc',extension:'jpg',gps:null,blob:new Blob(['x'])};const d=dataset([p],[],{origin:[80,12],locations:[]});assert.equal(d.geojson.features[0].geometry,null);assert.equal(d.manifest.photos[0].blob,undefined);assert.equal(d.manifest.public_redistribution,false)})
test('ZIP CRC and signatures',async()=>{assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);const b=await zip([['a.txt','abc']]);const d=new DataView(await b.arrayBuffer());assert.equal(d.getUint32(0,true),0x04034b50);assert.equal(d.getUint32(d.byteLength-22,true),0x06054b50)})

import {guideState,planFor} from '../../apps/web/public/capture/guide.mjs'
test('guide recommends only missing views for the selected building',()=>{
  const photos=[{location_id:'cdc',view:'Front'},{location_id:'cdc',view:'Front'},{location_id:'library',view:'Corner'}]
  const s=guideState(photos,'cdc','Front')
  assert.equal(s.complete,1)
  assert.equal(s.next,'Corner')
  assert.equal(s.total,7)
  assert.equal(guideState(s.plan.map(view=>({location_id:'cdc',view})),'cdc','Rear').next,null)
})
test('road and landscape guidance does not require building elevations',()=>{
  assert.deepEqual(planFor('roads-and-paths'),['Road sequence','Context','Detail'])
  assert.equal(planFor('vegetation').includes('Front'),false)
})
