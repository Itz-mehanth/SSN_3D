// Proposed gameplay dimensions and tuning; not measured asset dimensions.
export type VehicleKind = 'car' | 'motorcycle' | 'bicycle' | 'bus' | 'shuttle'
export interface VehicleProfile {
  id:string; kind:VehicleKind; length:number; width:number; seats:number;
  maxSpeed:number; acceleration:number; steeringRate:number;
  assetStatus:'pending-review' | 'missing'
}
const car=(id:string,length=4.5,width=1.8,seats=4,maxSpeed=9.5):VehicleProfile=>({id,kind:'car',length,width,seats,maxSpeed,acceleration:4,steeringRate:1.4,assetStatus:'pending-review'})
export const vehicleRegistry:readonly VehicleProfile[]=[
 car('normal-car-1'),car('normal-car-2'),car('police'),car('suv',4.8,1.95,5),car('sports-car-1',4.5,1.95,2,12),car('sports-car-2',4.5,1.95,2,12),car('taxi'),car('aventador',4.8,2,2,14),car('ambulance',5.8,2.1,3,9),
 {id:'motorcycle',kind:'motorcycle',length:2.1,width:.8,seats:2,maxSpeed:11,acceleration:4.5,steeringRate:2,assetStatus:'pending-review'},
 {id:'bicycle',kind:'bicycle',length:1.8,width:.6,seats:1,maxSpeed:5,acceleration:1.8,steeringRate:2.2,assetStatus:'pending-review'},
 {id:'bus',kind:'bus',length:10,width:2.5,seats:32,maxSpeed:7,acceleration:1.5,steeringRate:.65,assetStatus:'pending-review'},
 {id:'school-bus',kind:'bus',length:9,width:2.4,seats:30,maxSpeed:7,acceleration:1.5,steeringRate:.65,assetStatus:'pending-review'},
 {id:'electric-shuttle',kind:'shuttle',length:4.5,width:1.5,seats:8,maxSpeed:5,acceleration:2,steeringRate:1.2,assetStatus:'missing'}
]
export function getVehicleProfile(id:string):VehicleProfile|undefined{return vehicleRegistry.find(v=>v.id===id)}
