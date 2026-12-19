import {useEffect,useRef,useState,type RefObject,type PointerEvent} from 'react'
import type {DriveControls} from './drive-scene'
export function MovementStick({controls}:{controls:RefObject<DriveControls>}){
 const [offset,setOffset]=useState({x:0,y:0})
 const pointer=useRef<number|null>(null)
 function move(e:PointerEvent<HTMLDivElement>){
  const r=e.currentTarget.getBoundingClientRect(), radius=r.width*.32
  let x=(e.clientX-r.left-r.width/2)/radius,y=(e.clientY-r.top-r.height/2)/radius
  const n=Math.hypot(x,y);if(n>1){x/=n;y/=n}
  if(n<.12){x=0;y=0}
  setOffset({x:x*radius,y:y*radius})
  controls.current.stick={forward:-y,lateral:-x}
 }
 function clear(){pointer.current=null;controls.current.stick=undefined;setOffset({x:0,y:0})}
 useEffect(()=>()=>{controls.current.stick=undefined},[controls])
 return <div className="game-stick" aria-label="Movement joystick" onPointerDown={e=>{if(pointer.current!==null)return;e.preventDefault();pointer.current=e.pointerId;e.currentTarget.setPointerCapture(e.pointerId);move(e)}} onPointerMove={e=>{if(pointer.current===e.pointerId)move(e)}} onPointerUp={clear} onPointerCancel={clear} onLostPointerCapture={clear}><span className="game-stick-thumb" style={{transform:`translate(${offset.x}px,${offset.y}px)`}}/></div>
}
