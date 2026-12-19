// Visual-only local character physics; coordinates relative to a flat ground plane.
export interface Point { x:number; y:number; z:number }
export interface Joint extends Point { previous:Point }
export interface Link { a:number; b:number; length:number }
export interface Ragdoll { joints:Joint[]; links:Link[]; accumulator:number }
const skeleton:Point[] = [
  {x:0,y:1.65,z:0},{x:0,y:1.38,z:0},{x:0,y:.9,z:0},
  {x:-.23,y:1.35,z:0},{x:-.42,y:1.08,z:0},{x:-.43,y:.82,z:0},
  {x:.23,y:1.35,z:0},{x:.42,y:1.08,z:0},{x:.43,y:.82,z:0},
  {x:-.13,y:.88,z:0},{x:-.13,y:.47,z:0},{x:-.13,y:.08,z:0},
  {x:.13,y:.88,z:0},{x:.13,y:.47,z:0},{x:.13,y:.08,z:0}
]
const pairs = [[0,1],[1,2],[1,3],[3,4],[4,5],[1,6],[6,7],[7,8],[2,9],[9,10],[10,11],[2,12],[12,13],[13,14],[3,6],[9,12],[3,9],[6,12]]
export function createRagdoll():Ragdoll {
  return { accumulator:0, joints:skeleton.map(p=>({...p,previous:{...p}})),links:pairs.map(([a,b])=>({a,b,length:Math.hypot(skeleton[a].x-skeleton[b].x,skeleton[a].y-skeleton[b].y,skeleton[a].z-skeleton[b].z)})) }
}
const h=1/120
export function stepRagdoll(body:Ragdoll,delta:number):void {
  body.accumulator+=Number.isFinite(delta)?Math.max(0,Math.min(.05,delta)):0
  while(body.accumulator>=h){
    body.accumulator-=h
    for(const p of body.joints){
      const old={x:p.x,y:p.y,z:p.z}
      p.x+=(p.x-p.previous.x)*.985
      p.y+=(p.y-p.previous.y)*.985-9.81*h*h
      p.z+=(p.z-p.previous.z)*.985
      p.previous=old
    }
    for(let i=0;i<8;i++){
      for(const link of body.links){
        const a=body.joints[link.a],b=body.joints[link.b]
        const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,d=Math.hypot(dx,dy,dz)
        if(d<1e-8)continue
        const k=(d-link.length)/d*.5
        a.x+=dx*k;a.y+=dy*k;a.z+=dz*k
        b.x-=dx*k;b.y-=dy*k;b.z-=dz*k
      }
      for(const p of body.joints)if(p.y<.06){
        p.y=.06;p.previous.y=.06
        p.previous.x+=(p.x-p.previous.x)*.25
        p.previous.z+=(p.z-p.previous.z)*.25
      }
    }
  }
}
