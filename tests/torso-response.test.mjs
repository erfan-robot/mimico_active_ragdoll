import assert from "node:assert/strict";
import fs from "node:fs/promises";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {worldPosition} from "../src/rig.mjs";
import {LAYERS} from "../src/active-ragdoll.mjs";

const orientation=n=>{
  const q=B.Quaternion.Identity();
  n.computeWorldMatrix(true).decompose(undefined,q,undefined);
  return q.normalize();
};
const angle=(a,b)=>2*Math.acos(Math.min(1,Math.abs(B.Quaternion.Dot(a,b))))*180/Math.PI;
Deno.test("expressive torso response enhances visual contact and recovers without changing reference pose or gameplay",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await fs.readFile(new URL("../assets/character-lab.babylon",import.meta.url),"utf8"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await fs.readFile(new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url))});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const duet=createDuet(B,scene);duet.enable({observers:false});
  const pe=scene.getPhysicsEngine(),receiver=duet.actors[1];
  const gameplay=new B.TransformNode("Independent host body",scene);gameplay.position.set(0,1.1,0);
  const start=gameplay.position.clone();
  const body=new B.PhysicsBody(gameplay,B.PhysicsMotionType.DYNAMIC,false,scene),shape=new B.PhysicsShapeSphere(B.Vector3.Zero(),.5,scene);
  shape.filterMembershipMask=LAYERS.GAMEPLAY;shape.filterCollideMask=LAYERS.GAMEPLAY_WORLD;
  body.shape=shape;body.setGravityFactor(0);body.setMassProperties({mass:1});
  const results=[];
  for(const [response,contacts] of [[0,true],[1,true],[1,false]]){
    duet.setPreset("torso");duet.setContact(contacts);duet.setTorsoResponse(response);duet.reset();
    let peak=0,peakAway=0,meanAway=0,meanFrames=0,peakResponse=0,torsoContacts=0;
    for(let f=0;f<420;f++){
      // Same approach, short hold, release and settled separated interval.
      const t=f<120?f/120:f<210?1:f<270?1-(f-210)/60:0;
      duet.pose(t);
      const source=duet.actors.map(x=>x.rig.capture()),roots=duet.actors.map(x=>x.root.position.clone());
      duet.beforeStep();pe._step(1/60);duet.afterStep();
      assert.deepEqual(duet.actors.map(x=>x.rig.capture()),source,"cosmetic response must not change source poses");
      for(const [i,actor] of duet.actors.entries()){
        assert.ok(actor.root.position.equals(roots[i]));
        for(const [key,ref] of actor.rig.nodes){
          const vis=actor.ragdoll.visual.get(key);
          assert.ok(vis.position.equals(ref.position),"local bone lengths preserved");
          assert.ok(worldPosition(vis).asArray().every(Number.isFinite));
        }
        for(const key of ["Neck","Head"])assert.ok(angle(orientation(actor.rig.nodes.get(key)),orientation(actor.ragdoll.visual.get(key)))<.08,"locked head orientation");
      }
      const sample=duet.torsoSamples()[1];
      assert.ok(Number.isFinite(sample.angle)&&sample.response>=0&&sample.response<=1);
      const ref=receiver.rig.nodes,vis=receiver.ragdoll.visual;
      const away=worldPosition(vis.get("Neck")).subtract(worldPosition(vis.get("Spine2"))).x-
        worldPosition(ref.get("Neck")).subtract(worldPosition(ref.get("Spine2"))).x;
      if(f>=100&&f<240){peak=Math.max(peak,sample.angle);peakAway=Math.max(peakAway,away);meanAway+=away;meanFrames++;}
      peakResponse=Math.max(peakResponse,sample.response);
      if(duet.state.lastPairs.some(pair=>pair.endsWith("/ Spine2")||pair.endsWith("/ Hips")))torsoContacts++;
    }
    const settled=duet.torsoSamples()[1];
    results.push({response,contacts,torsoContacts,peakAngle:peak,peakAway,meanAway:meanAway/meanFrames,peakResponse,settled});
    assert.ok(settled.response<.005,"contact signal must decay on separation");
    assert.ok(settled.angle<12,"receiver must settle near target pose");
  }
  console.log("Torso contact comparison:",results);
  assert.ok(results[0].torsoContacts>0&&results[1].torsoContacts>0);
  assert.equal(results[0].peakResponse,0);
  assert.ok(results[1].peakResponse>.15);
  assert.equal(results[2].torsoContacts,0);assert.equal(results[2].peakResponse,0);
  assert.ok(results[1].peakAway>results[0].peakAway+.015,"expressive mode should visibly lean away further");
  assert.ok(B.Vector3.Distance(gameplay.position,start)<.00001,"visual bodies cannot push host gameplay body");
  function activateContact(){
    duet.setPreset("torso");duet.setContact(true);duet.setTorsoResponse(1);
    for(let i=0;i<240&&duet.torsoSamples()[1].response<=.15;i++){
      duet.pose(Math.min(1,i/120));duet.beforeStep();pe._step(1/60);duet.afterStep();
    }
    assert.ok(duet.torsoSamples()[1].response>.15);
  }
  activateContact();duet.setContact(false);
  assert.ok(duet.torsoSamples().every(x=>x.response===0),"disabling peer contact clears active response");
  activateContact();duet.reset();
  assert.ok(duet.torsoSamples().every(x=>x.response===0),"reset clears active response");
  duet.dispose();assert.equal(pe.getBodies().length,1);body.dispose();shape.dispose();gameplay.dispose();assert.equal(pe.getBodies().length,0);
  engine.dispose();
});
