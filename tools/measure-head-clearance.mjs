// RAG-53 standalone diagnostic only; temporary goal overrides do not change runtime.
import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
const demo=createDuet(B,scene,{combatData:JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"))});
const a=demo.actors[0],node=a.ragdoll.proxies.get("Head"),shape=node.metadata.visualPhysics.shape;
console.log("head authored",shape,"node",node.position.asArray());
function sphere(actor,visual=false){
 const n=visual?actor.ragdoll.visual.get("Head"):actor.rig.nodes.get("Head"),s=actor.ragdoll.proxies.get("Head").metadata.visualPhysics.shape;
 const p=B.Vector3.Zero(),q=B.Quaternion.Identity(),scale=B.Vector3.One(); n.computeWorldMatrix(true).decompose(scale,q,p); const v=B.Vector3.FromArray(s.center); const rotated=B.Vector3.Zero();v.rotateByQuaternionToRef(q,rotated);return {center:p.add(rotated),radius:s.radius};
}
function fit(a){
 const center=sphere(a).center;let values=[],points=[];
 for(const m of a.meshes){
   m.skeleton.prepare(true);
   const p=m.getPositionData(true,false),idx=m.getVerticesData(B.VertexBuffer.MatricesIndicesKind),w=m.getVerticesData(B.VertexBuffer.MatricesWeightsKind),
     iHead=m.skeleton.bones.findIndex(b=>b.name.endsWith("Head"));
   let best=0,n=0,allMin=Infinity,allMax=0;
   for(let i=0;i<p.length/3;i++){
     let weight=0;
     for(let j=0;j<4;j++)if(idx[4*i+j]===iHead)weight+=w[4*i+j];
     if(weight>.7){
       const world=B.Vector3.TransformCoordinates(B.Vector3.FromArray(p,3*i),m.computeWorldMatrix(true));
       const d=B.Vector3.Distance(world,center);allMin=Math.min(allMin,d);allMax=Math.max(allMax,d);n++;if(d>best)best=d;values.push(d);points.push(world);
     }
   }
   console.log("mesh",m.name,"head idx",iHead,"n",n,"min",allMin,"max",allMax,"bones",m.skeleton.bones.filter(b=>b.name.endsWith("Head")).map(b=>b.name));
 }
 values.sort((a,b)=>a-b);console.log("head fit radii",values.length,values[Math.floor(values.length*.95)],values.at(-1));
 const lo=new B.Vector3(Infinity,Infinity,Infinity),hi=new B.Vector3(-Infinity,-Infinity,-Infinity);
 for(const p of points){lo.minimizeInPlace(p);hi.maximizeInPlace(p);}
 const mid=lo.add(hi).scale(.5),r=Math.max(...points.map(p=>B.Vector3.Distance(p,mid)));
 const src=a.rig.nodes.get("Head"),q=B.Quaternion.Identity(),pos=B.Vector3.Zero();src.computeWorldMatrix(true).decompose(undefined,q,pos);
 const local=B.Vector3.Zero();mid.subtract(pos).rotateByQuaternionToRef(q.conjugate(),local);
 console.log("mesh binding box",lo.asArray(),hi.asArray(),"fitted midpoint",mid.asArray(),"local",local.asArray(),"radius",r,"collider center",center.asArray(),"head pos",pos.asArray());

}
fit(a);
demo.enable({observers:false});demo.setPreset("authored");demo.setContact(true);
const pe=scene.getPhysicsEngine(),original=demo.actors.map(x=>x.ragdoll.goalPoses.bind(x.ragdoll));
let dir=B.Axis.X.clone(),strength=0,cap=0,headCap=0;
function tiltQ(i,angle){const away=dir.scale(i?1:-1),axis=B.Vector3.Cross(B.Axis.Y,away).normalize();return B.Quaternion.RotationAxis(axis,angle*Math.PI/180*strength);}
function updateVisual(i){
 const a=demo.actors[i],ref=a.rig.nodes.get("Head"),vis=a.ragdoll.visual.get("Head");
 const scale=B.Vector3.One(),p=B.Vector3.Zero(),q=B.Quaternion.Identity();ref.computeWorldMatrix(true).decompose(scale,q,p);
 const goal=tiltQ(i,headCap).multiply(q).normalize(),world=B.Matrix.Compose(scale,goal,p);
 const local=world.multiply(vis.parent.computeWorldMatrix(true).clone().invert()),lq=B.Quaternion.Identity();local.decompose(undefined,lq,undefined);vis.rotationQuaternion.copyFrom(lq.normalize());vis.computeWorldMatrix(true);
}
for(const [i,x] of demo.actors.entries()){
 x.ragdoll.goalPoses=()=>{
  const goals=original[i](),torso=goals.get("Spine2"),head=goals.get("Head");
  if(torso&&strength>0&&cap>0)goals.set("Spine2",{...torso,q:tiltQ(i,cap).multiply(torso.q).normalize()});
  if(head&&strength>0&&headCap>0)goals.set("Head",{...head,q:tiltQ(i,headCap).multiply(head.q).normalize()});
  return goals;
 };
}
function signed(visual=true){
 const centers=demo.actors.map(a=>sphere(a,visual).center),delta=centers[1].subtract(centers[0]);
 return {projection:B.Vector3.Dot(delta,dir),distance:delta.length()};
}
for(const pair of [[0,0],[25,0],[25,35],[35,45]]){
 [cap,headCap]=pair;demo.setPreset("authored");demo.setContact(true);strength=0;
 let mins=Infinity,sum=0,visual=0,count=0,angle=0,contacts=0,handContacts=0,headAng=0;
 for(let i=0;i<384;i++){
  demo.pose(Math.min(i,323)/324);
  dir=demo.actors[1].root.position.subtract(demo.actors[0].root.position);dir.y=0;dir.normalize();
  const src=signed(false),wanted=Math.max(0,Math.min(1,(1.28-src.projection)/.55));
  strength+=(wanted-strength)*(1-Math.exp(-1/60/.12));
  if(headCap)for(let j of [0,1])updateVisual(j);
  const source=demo.actors.map(x=>x.rig.capture()),roots=demo.playerBodies.map(x=>x.snapshot().position);
  demo.beforeStep();pe._step(1/60);demo.afterStep();
  assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source,"visual work cannot write source pose");
  for(const [j,actor] of demo.actors.entries()){
    assert.ok(B.Vector3.Distance(actor.root.position,demo.playerBodies[j].snapshot().position)<1e-6);
    assert.ok(B.Vector3.Distance(roots[j],demo.playerBodies[j].snapshot().position)<.05);
    for(const [key,n] of actor.rig.nodes)assert.ok(actor.ragdoll.visual.get(key).position.equals(n.position));
  }
  if(headCap)for(let j of [0,1])updateVisual(j);
  if(i>=30&&i<324){const s=signed();mins=Math.min(mins,s.projection);sum+=Math.max(0,1.28-s.projection);visual+=Math.max(0,.8-s.distance);count++;angle=Math.max(angle,...demo.torsoSamples().map(t=>t.angle));contacts+=demo.state.stepContacts;handContacts+=demo.state.lastPairs.some(p=>p.includes("Hand"));}
 }
 console.log("tilt",pair,{minSigned:mins,meanFitPen:sum/count,meanNativeSphereOverlap:visual/count,maxTorsoAngle:angle,contacts,handContacts});
}
demo.dispose();engine.dispose();
