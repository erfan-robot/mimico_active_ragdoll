import assert from "node:assert/strict";
import fs from "node:fs/promises";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet,sparringFrame,SPARRING_DURATION} from "../src/duet-rig.mjs";
import {worldPosition} from "../src/rig.mjs";

Deno.test("scripted sparring cycles four animation gestures and returns to rest",()=>{
  assert.equal(sparringFrame(0).extension,0);
  assert.equal(sparringFrame(1).extension,0);
  const gestures=new Set();
  for(let f=0;f<=Math.round(SPARRING_DURATION*60);f++){
    const pose=sparringFrame(f/(SPARRING_DURATION*60));
    assert.ok(pose.extension>=0&&pose.extension<=1);
    if(pose.extension>.95)gestures.add(pose.actor+":"+pose.hand);
  }
  assert.deepEqual([...gestures],["0:LeftHand","1:RightHand","0:RightHand","1:LeftHand"]);
});

Deno.test("both independently animated actors contact and recover in the visual sparring demo",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await fs.readFile(new URL("../assets/character-lab.babylon",import.meta.url),"utf8"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await fs.readFile(new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url))});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const demo=createDuet(B,scene);demo.enable({observers:false});
  const pe=scene.getPhysicsEngine(),results=[];
  for(const [response,contact] of [[0,true],[1,true],[1,false]]){
    demo.setPreset("sparring");demo.setContact(contact);demo.setTorsoResponse(response);demo.reset();
    const pairs=new Set(),gestures=new Set(),maxResponse=[0,0],maxTorso=[0,0],receivingTicks=[0,0];
    const total=Math.round(SPARRING_DURATION*60);
    for(let f=0;f<=total+90;f++){
      demo.pose(Math.min(1,f/total));
      const source=demo.actors.map(x=>x.rig.capture()),roots=demo.actors.map(x=>x.root.position.clone());
      const frame=demo.state.sparring;if(frame.extension>.95)gestures.add(frame.actor+":"+frame.hand);
      demo.beforeStep();pe._step(1/60);demo.afterStep();
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source,"cosmetic simulation must not write to target pose");
      for(const [i,a] of demo.actors.entries()){
        assert.ok(a.root.position.equals(roots[i]));
        for(const [key,ref] of a.rig.nodes){
          const vis=a.ragdoll.visual.get(key);
          assert.ok(vis.position.equals(ref.position));
          assert.ok(worldPosition(vis).asArray().every(Number.isFinite));
        }
      }
      for(const pair of demo.state.lastPairs){
        pairs.add(pair);
        const [a,b]=pair.split(" / ");
        if(a==="Spine2"||a==="Hips")receivingTicks[0]++;
        if(b==="Spine2"||b==="Hips")receivingTicks[1]++;
      }
      demo.torsoSamples().forEach((x,i)=>{maxResponse[i]=Math.max(x.response,maxResponse[i]);maxTorso[i]=Math.max(x.angle,maxTorso[i]);});
    }
    const settled=demo.torsoSamples();assert.ok(settled.every(x=>x.response<.005&&x.angle<5),"both visual contact envelopes recover in the final rest");
    results.push({response,contact,contacts:demo.state.pairEvents,pairs:[...pairs],gestures:[...gestures],receivingTicks,maxResponse,maxTorso,settled});
  }
  console.log("Sparring comparison:",results);
  for(const r of results)assert.equal(r.gestures.length,4);
  assert.ok(results[0].contacts>0&&results[1].contacts>0);
  assert.ok(results[1].receivingTicks.every(x=>x>0),"both receivers should experience real contact");
  assert.ok(results[1].maxResponse.every(x=>x>.1),"each receiver should exhibit expressive response");
  assert.ok(results[1].maxTorso.every((x,i)=>x>results[0].maxTorso[i]+5),"expressive mode visibly increases torso deviation for both robots");
  assert.ok(results[0].maxResponse.every(x=>x===0));
  assert.equal(results[2].contacts,0);
  assert.ok(results[2].maxResponse.every(x=>x===0));
  demo.dispose();assert.equal(pe.getBodies().length,0);engine.dispose();
});
