import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet,authoredFrame,AUTHORED_DURATION} from "../src/duet-rig.mjs";
import {worldPosition} from "../src/rig.mjs";

Deno.test("authored Punching/Receive preview alternates actor roles and evaluates real Havok contacts",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const combatData=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
  const demo=createDuet(B,scene,{combatData});demo.enable({observers:false});
  const pe=scene.getPhysicsEngine(),results=[],reference=[];
  for(const contacts of [true,false]){
    demo.setPreset("authored");assert.equal(demo.playerBodies.length,2);demo.setContact(contacts);demo.setTorsoResponse(1);demo.reset();
    const pairs=new Set(),roles=new Set(),responses=[0,0];
    let callbacks=0;
    for(let f=0;f<=Math.round(AUTHORED_DURATION*60)+90;f++){
      const progress=Math.min(1,f/(AUTHORED_DURATION*60));
      demo.pose(progress);
      const frame=authoredFrame(progress);if(frame.actor>=0&&frame.punchBlend>.5&&frame.receiveBlend>.5)roles.add(frame.actor);
      const source=demo.actors.map(x=>x.rig.capture()),roots=demo.actors.map(x=>x.root.position.clone());
      if(contacts)reference.push(source);else assert.deepEqual(source,reference[f],"source animation independent of contact toggle");
      demo.beforeStep();pe._step(1/60);demo.afterStep();
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source,"visual contact cannot modify source animation");
      for(const [i,a] of demo.actors.entries()){
        assert.ok(B.Vector3.Distance(a.root.position,roots[i])<.000002);
        assert.ok(B.Vector3.Distance(a.root.position,demo.playerBodies[i].node.position)<1e-6);
        for(const [key,ref] of a.rig.nodes){
          const vis=a.ragdoll.visual.get(key);assert.ok(vis.position.equals(ref.position));
          assert.ok(worldPosition(vis).asArray().every(Number.isFinite));
        }
      }
      for(const pair of demo.state.lastPairs)pairs.add(pair);
      callbacks+=demo.state.stepContacts;
      demo.torsoSamples().forEach((p,i)=>{responses[i]=Math.max(responses[i],p.response);});
    }
    const settled=demo.torsoSamples();
    results.push({contacts,callbacks,pairs:[...pairs],roles:[...roles],responses,settled});
    assert.equal(roles.size,2,"both robots use authored punch and receive roles");
  }
  console.log("Authored preview actual Havok:",results);
  assert.ok(results[0].callbacks>0,"real peer contacts present");
  assert.equal(results[1].callbacks,0);
  assert.ok(results[0].responses.every(r=>r>.1),"both actors have a cosmetic torso response driven by contact");
  assert.ok(results[0].settled.every((x,i)=>x.response<.005&&Math.abs(x.angle-results[1].settled[i].angle)<2),"contact response recovers to the no-contact authored guard baseline");
  assert.ok(results[1].responses.every(r=>r===0));
  demo.dispose();assert.equal(pe.getBodies().length,0);engine.dispose();
});
