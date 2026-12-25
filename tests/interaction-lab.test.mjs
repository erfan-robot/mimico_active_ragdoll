import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {INTERACTION_PREVIEW as F,sampleInteractionPreview} from "../src/interaction-preview.mjs";

Deno.test("native interaction rehearsal replays authored roles and explicit cues through one shared clock",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const demo=createDuet(B,scene,{combatData:JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"))});
  demo.enable({observers:false});demo.setPreset("interaction");demo.setHeadClearance(true);
  const pe=scene.getPhysicsEngine(),bodyCount=pe.getBodies().length;
  const masks=()=>[...demo.playerBodies.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]),...demo.actors.flatMap(a=>a.ragdoll.items.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]))];
  const initialMasks=masks(),results=[];
  for(let loop=0;loop<2;loop++){
    demo.reset();const emitted=[],active=new Set(),roles=new Set();let nativeContacts=0,maxHostError=0;
    for(let i=0;i<F.durationTicks;i++){
      demo.pose(i/F.durationTicks);const sample=sampleInteractionPreview(i);
      for(const actor of sample.actors)if(actor.blend>.9)roles.add(actor.id+"/"+actor.clip);
      const source=demo.actors.map(x=>x.rig.capture());
      emitted.push(...demo.emitInteractionCue(i));
      assert.deepEqual(demo.emitInteractionCue(i),[],"same frame must not reinject cue");
      demo.beforeStep();pe._step(1/60);demo.afterStep();
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source,"cosmetic simulation must not write animation source");
      assert.deepEqual(masks(),initialMasks);assert.equal(pe.getBodies().length,bodyCount);
      nativeContacts+=demo.state.stepContacts;
      for(const [j,a] of demo.actors.entries()){
        const p=demo.playerBodies[j].snapshot().position;
        maxHostError=Math.max(maxHostError,B.Vector3.Distance(p,B.Vector3.FromArray(sample.actors[j].position)));
        assert.ok(B.Vector3.Distance(p,a.root.position)<1e-6);
        for(const [k,n] of a.rig.nodes)assert.ok(a.ragdoll.visual.get(k).position.equals(n.position));
        for(const x of a.ragdoll.items){
          assert.ok(x.node.position.asArray().every(Number.isFinite));
          assert.ok(x.body.getLinearVelocity().asArray().every(Number.isFinite));
        }
        const status=demo.visualHitStatus(a.name);
        if(status.visualReactionActive)active.add(a.name+"/"+status.region);
      }
    }
    assert.deepEqual(emitted.map(c=>c.markerId),[1,2,3,4]);
    assert.deepEqual(emitted.map(c=>c.actorId),["B","A","B","A"]);
    assert.equal(demo.interactionStatus().cuesEmitted,4);
    assert.deepEqual([...roles].sort(),["A/punch","A/receive","B/punch","B/receive"]);
    assert.ok(active.has("B/torso")&&active.has("A/leftArm")&&active.has("B/head")&&active.has("A/torso"));
    assert.ok(maxHostError<.003);assert.ok(nativeContacts>0);
    for(const a of demo.actors)assert.equal(demo.visualHitStatus(a.name).visualReactionActive,false);
    results.push({loop,nativeContacts,maxHostError,cues:emitted.length});
  }
  demo.reset();assert.equal(demo.interactionStatus().cuesEmitted,0);
  demo.setPreset("press");assert.deepEqual(demo.emitInteractionCue(91),[]);
  demo.dispose();assert.equal(pe.getBodies().length,0);engine.dispose();
  console.log("Interaction replay run metrics",results);
});
