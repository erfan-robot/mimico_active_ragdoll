import type * as Babylon from "babylonjs";
import type { Mesh, Scene, StandardMaterial, TransformNode, Vector3 } from "babylonjs";
import {type ActiveVisualRagdoll, type HandKey} from "./active-visual-ragdoll.mjs";
import {pose,rotate} from "./visual-geometry.mjs";
import type {SphereShape,VisualProxyKey} from "./visual-physics-profile.mjs";

export type BoxingGloveEngine=Pick<typeof Babylon,"Vector3"|"Quaternion"|"Axis"|"MeshBuilder"|"StandardMaterial"|"Color3"|"TransformNode">;
type Binding=Pick<ActiveVisualRagdoll,"visual"|"rig"|"proxies"|"handItems"|"visualShape"|"hasBoxingGlove"|"setBoxingGlove">;
type Point=readonly [number,number,number];
const hands=["LeftHand","RightHand"] as const;
const isHand=(key:VisualProxyKey):key is HandKey=>hands.some(h=>h===key);
const point=(v:Vector3):Point=>Object.freeze([v.x,v.y,v.z]);
interface Slot {hand:HandKey;anchor:TransformNode;meshes:Mesh[];shape:SphereShape;tip:Vector3;center:Vector3;}
export interface GloveSlotSnapshot {
 readonly actorId:string;readonly hand:HandKey;readonly localContactPoint:Point;
 readonly sourceContactPoint:Point;readonly sourceCenter:Point;
 readonly physicalContactPoint:Point|null;readonly displayedContactPoint:Point;
 readonly physicalCenter:Point|null;readonly displayedCenter:Point;readonly radius:number;
}
export interface GloveContactRecord {
 readonly kind:"glove-clash"|"glove-body";
 readonly a:Readonly<{actorId:string;segment:VisualProxyKey;glove:boolean}>;
 readonly b:Readonly<{actorId:string;segment:VisualProxyKey;glove:boolean}>;
 readonly pointWorld:Point;readonly normalWorld:Point|null;readonly impulse:number;
 readonly tick:number;
}

// Independently equipped Actor slots. The procedural padded meshes and
// native sphere share the calibrated hand-local geometry. The pose-follow
// node borrows the wrist's world orientation/translation, not skin scaling.
export function createBoxingGloves(B:BoxingGloveEngine,scene:Scene,actorId:string,rag:Binding,color:string){
 const slots=new Map<HandKey,Slot>();
 let view:"target"|"ragdoll"|"compare"|"colliders"="ragdoll",disposed=false;
 let material:StandardMaterial|null=null;
 function materials(){
  if(!material){material=new B.StandardMaterial(actorId+" glove padding",scene);material.diffuseColor=B.Color3.FromHexString(color);material.specularColor=new B.Color3(.34,.34,.34);}
 }
 function drop(s:Slot){for(const m of s.meshes)m.dispose();s.anchor.dispose();}
 function make(hand:HandKey):Slot {
  const shape=rag.visualShape(hand),bare=rag.proxies.get(hand)?.metadata.visualPhysics.shape;
  if(shape.kind!=="sphere"||bare?.kind!=="capsule")throw Error("Invalid glove fit");
  materials();
  const axis=B.Vector3.FromArray(bare.b).subtract(B.Vector3.FromArray(bare.a)).normalize(),center=B.Vector3.FromArray(shape.center);
  // A real TransformNode attachment parented to the selected hand rig node.
  // Mesh children are replaceable; the native sphere and slot never depend
  // on the eventual model. Counter-scale imported rig units at the anchor.
  const anchor=new B.TransformNode(actorId+" boxing glove "+hand,scene),meshes:Mesh[]=[];
  anchor.rotationQuaternion=B.Quaternion.Identity();
  try{
   const m=B.MeshBuilder.CreateSphere(actorId+" padded "+hand,{diameter:shape.radius*2,segments:24},scene);
   meshes.push(m);m.parent=anchor;m.position.copyFrom(center);m.material=material!;m.isPickable=false;m.checkCollisions=false;
   return {hand,anchor,meshes,shape,tip:center.add(axis.scale(shape.radius)),center};
  }catch(error){for(const m of meshes)m.dispose();anchor.dispose();throw error;}
 }
 function sync(){
  for(const s of slots.values()){
   const n=(view==="target"?rag.rig.nodes:rag.visual).get(s.hand);
   if(!n)throw Error("Missing glove slot "+s.hand);
   const p=pose(B,n);
   if(!p.scale.asArray().every(v=>Number.isFinite(v)&&Math.abs(v)>1e-8))throw Error("Invalid hand attachment scale");
   if(s.anchor.parent!==n)s.anchor.parent=n;
   s.anchor.position.setAll(0);s.anchor.rotationQuaternion!.copyFrom(B.Quaternion.Identity());
   s.anchor.scaling.copyFromFloats(1/p.scale.x,1/p.scale.y,1/p.scale.z);
   s.anchor.computeWorldMatrix(true);s.anchor.setEnabled(view!=="colliders");
  }
 }
 function setEquipped(hand:HandKey,value:boolean){
  if(disposed||!isHand(hand)||typeof value!=="boolean")throw Error("Invalid glove operation");
  if(value===slots.has(hand))return;
  if(value){
   rag.setBoxingGlove(hand,true);
   try{slots.set(hand,make(hand));sync();}catch(error){const s=slots.get(hand);if(s){drop(s);slots.delete(hand);}rag.setBoxingGlove(hand,false);throw error;}
  }else{
   rag.setBoxingGlove(hand,false);drop(slots.get(hand)!);slots.delete(hand);
  }
 }
 function setBoth(value:boolean){
  const before=hands.map(h=>slots.has(h));
  try{for(const h of hands)setEquipped(h,value);}catch(error){hands.forEach((h,i)=>setEquipped(h,before[i]));throw error;}
 }
 function snapshot():readonly GloveSlotSnapshot[]{
  sync();
  return Object.freeze([...slots.values()].map(s=>{
   const phys=rag.handItems.get(s.hand)?.node,p=pose(B,s.anchor);
   const raw=phys?pose(B,phys):null,sourceNode=rag.rig.nodes.get(s.hand);
   if(!sourceNode)throw Error("Missing source glove slot "+s.hand);
   const src=pose(B,sourceNode);
   return Object.freeze({actorId,hand:s.hand,localContactPoint:point(s.tip),
    sourceContactPoint:point(src.p.add(rotate(B,s.tip,src.q))),sourceCenter:point(src.p.add(rotate(B,s.center,src.q))),
    physicalContactPoint:raw?point(raw.p.add(rotate(B,s.tip,raw.q))):null,
    displayedContactPoint:point(p.p.add(rotate(B,s.tip,p.q))),
    physicalCenter:raw?point(raw.p.add(rotate(B,s.center,raw.q))):null,
    displayedCenter:point(p.p.add(rotate(B,s.center,p.q))),radius:s.shape.radius});
  }));
 }
 function dispose(){if(disposed)return;setBoth(false);material?.dispose();disposed=true;}
 return {setEquipped,setBoth,isEquipped:(h:HandKey)=>slots.has(h),snapshot,sync,setView:(v:typeof view)=>{view=v;sync();},dispose};
}
export type BoxingGloves=ReturnType<typeof createBoxingGloves>;

// Observational contact records only: no game state, hit windows or damage.
// An authoritative host must decide whether any observation is a valid hit.
export function createGloveContactLog(){
 let clashes=0,bodyContacts=0,tick=0,peakImpulse=0;let recent:GloveContactRecord[]=[];
 function reset(){clashes=bodyContacts=tick=peakImpulse=0;recent=[];}
 function record(aId:string,a:VisualProxyKey,aGloves:BoxingGloves,bId:string,b:VisualProxyKey,bGloves:BoxingGloves,p:Vector3|undefined,n:Vector3|undefined,impulse:number){
  const ag=isHand(a)&&aGloves.isEquipped(a),bg=isHand(b)&&bGloves.isEquipped(b);
  if((!ag&&!bg)||!p||!p.asArray().every(Number.isFinite)||!Number.isFinite(impulse)||impulse<0)return;
  const kind=ag&&bg?"glove-clash":"glove-body";
  if(kind==="glove-clash")clashes++;else bodyContacts++;
  peakImpulse=Math.max(peakImpulse,impulse);
  const e=Object.freeze({kind,a:Object.freeze({actorId:aId,segment:a,glove:ag}),b:Object.freeze({actorId:bId,segment:b,glove:bg}),pointWorld:point(p),normalWorld:n&&n.asArray().every(Number.isFinite)?point(n):null,impulse,tick});
  recent=recent.filter(x=>x.a.segment!==a||x.b.segment!==b);recent.push(e);if(recent.length>32)recent.shift();
 }
 return {reset,beforeStep:()=>{tick++;},record,status:()=>Object.freeze({clashes,bodyContacts,peakImpulse,tick,recent:Object.freeze([...recent])})};
}
