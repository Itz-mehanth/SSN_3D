export const viewAdvice={
 Front:['Front elevation','Frame the entire entrance facade, including roofline and ground contact. If it is wide, walk sideways taking overlapping views.'],
 Rear:['Rear elevation','Capture the full accessible rear facade; include any stairs, service doors and roof edges. Skip restricted areas.'],
 Left:['Left side','Facing the front entrance, identify the building’s left facade. Photograph its full height and connect the view to a visible corner.'],
 Right:['Right side','Facing the front entrance, identify the right facade. Include shared features from a corner and the surrounding pathway.'],
 Corner:['Corner / oblique','Show two connected facades in one frame. Move in small safe steps to capture additional corners with substantial visual overlap.'],
 Context:['Surrounding context','Step back safely and include the building, connecting roads or paths, lawn, adjacent structures and entrances.'],
 Detail:['Material & details','Capture close views of windows, columns, doors, materials and signs. Include a wider linking frame to locate each detail.'],
 'Road sequence':['Road / path sequence','Take overlapping views forward, backward and toward both sides from safe positions. Include road boundaries, junctions and landmarks.']
}
export function planFor(id){
 if(id==='roads-and-paths')return ['Road sequence','Context','Detail'];
 if(['vegetation','street-furniture','other'].includes(id))return ['Context','Detail','Corner'];
 return ['Front','Corner','Left','Rear','Right','Context','Detail'];
}
export function guideState(photos,id,current){
 const plan=planFor(id),counts=Object.fromEntries(plan.map(view=>[view,photos.filter(p=>p.location_id===id&&p.view===view).length]));
 const complete=plan.filter(v=>counts[v]>0).length,next=plan.find(v=>counts[v]===0)??null;
 return {plan,counts,complete,total:plan.length,next,current:viewAdvice[current]??['Current view','Capture a clear, overlapping reference from a safe position.']};
}
