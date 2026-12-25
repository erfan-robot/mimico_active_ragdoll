import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {HEAD_CLEARANCE_PROFILE,clearanceMeasure} from "../src/head-clearance.mjs";
const q=n=>{const out=B.Quaternion.Identity();n.computeWorldMatrix(true).decompose(undefined,out,undefined);return out.normalize();};
const angle=(a,b)=>2*Math.acos(Math.min(1,Math.abs(B.Quaternion.Dot(a,b))))*180/Math.PI;

Deno.test("head-clearance direction remains host-relative for crossed heads and attenuates vertical separation",()=>{
  const rootA=new B.Vector3(-.5,0,0),rootB=new B.Vector3(.5,0,0);
  const x=clearanceMeasure(B,rootA,rootB,new B.Vector3(.15,2,0),new B.Vector3(-.15,2,0));
  assert.ok(x.axis.x>.99&&x.projection<0&&x.demand===1);
  const y=clearanceMeasure(B,rootA,rootB,new B.Vector3(.15,0,0),new B.Vector3(-.15,2,0));
  assert.equal(y.demand,0);
  const z=clearanceMeasure(B,B.Vector3.Zero(),B.Vector3.Zero(),B.Vector3.Zero(),B.Vector3.Zero(),B.Axis.Z);
  assert.ok(z.axis.z>.99&&Number.isFinite(z.demand));
});

Deno.test("optional fixed-step head clearance reduces overlap with connected animated heads and untouched host authority",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const demo=createDuet(B,scene,{combatData:JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"))});
  demo.enable({observers:false});demo.setPreset("authored");demo.setContact(true);
  const pe=scene.getPhysicsEngine(),bodyCount=pe.getBodies().length;
  const masks=()=>[...demo.playerBodies.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]),...demo.actors.flatMap(a=>a.ragdoll.items.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]))];
  const initialMasks=masks();
  const step=()=>{demo.beforeStep();pe._step(1/60);demo.afterStep();};
  const results=[];
  assert.equal(demo.headClearanceStatus().enabled,false,"existing actor default stays pinned");
  for(const on of [false,true]){
    demo.reset();demo.setContact(true);demo.setHeadClearance(on,1);
    let native=0,fit=0,frames=0,peakHead=0,minSigned=Infinity,handFrames=0,peakAmount=0;
    for(let i=0;i<384;i++){
      demo.pose(Math.min(i,323)/324);
      const source=demo.actors.map(x=>x.rig.capture()),roots=demo.playerBodies.map(p=>p.snapshot().position);
      step();
      const status=demo.headClearanceStatus();
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source,"source anim unchanged");
      assert.deepEqual(masks(),initialMasks,"no gameplay or collision layer mutations");
      assert.equal(pe.getBodies().length,bodyCount);
      for(const [j,a] of demo.actors.entries()){
        assert.ok(B.Vector3.Distance(a.root.position,demo.playerBodies[j].snapshot().position)<1e-6);
        assert.ok(B.Vector3.Distance(roots[j],demo.playerBodies[j].snapshot().position)<.05);
        for(const [k,n] of a.rig.nodes){
          const vis=a.ragdoll.visual.get(k);assert.ok(vis.position.equals(n.position));assert.ok(q(vis).asArray().every(Number.isFinite));
        }
        assert.ok(angle(q(a.rig.nodes.get("Neck")),q(a.ragdoll.visual.get("Neck")))<.08);
        const delta=angle(q(a.rig.nodes.get("Head")),q(a.ragdoll.visual.get("Head")));
        assert.ok(delta<=HEAD_CLEARANCE_PROFILE.maxHeadDegrees+.08);if(!on)assert.ok(delta<.08);
        peakHead=Math.max(peakHead,delta);
        const item=a.ragdoll.items.find(x=>x.key==="Head");
        assert.equal(item.body.getMotionType(),B.PhysicsMotionType.ANIMATED);assert.equal(item.link,null);
      }
      if(i>=30&&i<324){native+=status.nativeOverlap;fit+=status.estimatedDeficit;frames++;minSigned=Math.min(minSigned,status.signedSeparation);handFrames+=Number(demo.state.lastPairs.some(p=>p.includes("Hand")));}
      peakAmount=Math.max(peakAmount,status.amount);
    }
    results.push({on,meanNative:native/frames,meanFit:fit/frames,peakHead,minSigned,handFrames,peakAmount});
  }
  console.log("Integrated head clearance comparison:",JSON.stringify(results));
  const [off,on]=results;assert.ok(off.meanNative>.1);assert.ok(on.meanNative<off.meanNative*.3);assert.ok(on.meanFit<off.meanFit*.65);assert.ok(on.minSigned>off.minSigned+.2);assert.ok(on.handFrames>0,"real hand contacts remain");assert.ok(on.peakHead>10&&on.peakAmount>.5);
  demo.setPreset("onhit");demo.setHeadClearance(true);
  for(const [i,a] of demo.actors.entries())demo.setPlayerBodyTransform(i,new B.Vector3(0,0,0),B.Quaternion.RotationAxis(B.Axis.Y,i?-Math.PI/2:Math.PI/2));
  for(let i=0;i<90;i++)step();assert.ok(Number.isFinite(demo.headClearanceStatus().estimatedDeficit));
  assert.ok(demo.headClearanceStatus().amount>.5);
  // Release with widely separated host positions: no root motion is owned
  // by the cosmetic profile, and the head eases back to its source.
  for(const [i,a] of demo.actors.entries())demo.setPlayerBodyTransform(i,new B.Vector3(i?2:-2,0,0),B.Quaternion.RotationAxis(B.Axis.Y,i?-Math.PI/2:Math.PI/2));
  for(let i=0;i<180;i++)step();assert.ok(demo.headClearanceStatus().amount<.001);
  for(const a of demo.actors)assert.ok(angle(q(a.rig.nodes.get("Head")),q(a.ragdoll.visual.get("Head")))<.08);
  demo.setPreset("authored");demo.setHeadClearance(true);for(let i=0;i<40;i++){demo.pose(i/324);step();}
  assert.ok(demo.headClearanceStatus().amount>.2);
  demo.setHeadClearance(false);assert.equal(demo.headClearanceStatus().amount,0);
  for(const a of demo.actors)assert.ok(angle(q(a.rig.nodes.get("Head")),q(a.ragdoll.visual.get("Head")))<.08);
  demo.setHeadClearance(true);for(let i=0;i<40;i++)step();demo.reset();assert.equal(demo.headClearanceStatus().amount,0);
  demo.dispose();assert.equal(pe.getBodies().length,0);engine.dispose();
});
