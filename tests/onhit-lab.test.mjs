import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {createColliderDebug} from "../src/collider-debug.mjs";

Deno.test("OnHit lab test mode triggers either robot and filters cosmetic debug display by active reaction only",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const demo=createDuet(B,scene,{combatData:JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"))});
  demo.enable({observers:false});demo.setPreset("onhit");demo.setContact(false);
  assert.equal(demo.playerBodies.length,2);
  const pe=scene.getPhysicsEngine(),debug=createColliderDebug(B,scene);
  debug.sync(demo.actors,demo.playerBodies);
  const count=pe.getBodies().length,masks=()=>[...demo.playerBodies.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]),...demo.actors.flatMap(a=>a.ragdoll.items.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]))];
  const initialMasks=masks();
  const step=()=>{demo.beforeStep();pe._step(1/60);demo.afterStep();};
  for(let i=0;i<30;i++)step();
  const parked=demo.playerBodies.map(x=>x.snapshot().position);
  demo.setVisualHitOptions({animation:true,impulse:true,slack:true});
  for(const [actor,region] of [["A","leftArm"],["B","rightLeg"]]){
    const id=(demo.visualHitStatus(actor).lastAcceptedId??-1)+1;
    assert.ok(demo.onHit(actor,{id,region,intensity:.85,directionWorld:actor==="A"?[-1,0,0]:[1,0,0]}).ok);
    for(let i=0;i<10;i++)step();
    const active=demo.actors.filter(a=>demo.visualHitStatus(a.name).visualReactionActive).map(a=>a.name);
    assert.deepEqual(active,[actor]);
    debug.setVisibility({playerBody:true,ragdoll:true,activeActors:active});
    assert.deepEqual(debug.counts(),{playerBody:2,hitbox:0,ragdoll:26,shownPlayerBody:2,shownHitbox:0,shownRagdoll:13,shownHitContacts:0});
    assert.equal(demo.visualHitStatus(actor).region,region);
    assert.equal(demo.visualHitStatus(actor).impulseApplied,true);
    for(let i=0;i<80;i++)step();
    assert.equal(demo.visualHitStatus(actor).visualReactionActive,false);
    debug.setVisibility({playerBody:false,ragdoll:true,activeActors:[]});
    assert.equal(debug.counts().shownPlayerBody,0);assert.equal(debug.counts().shownRagdoll,0);
    assert.deepEqual(masks(),initialMasks);assert.equal(pe.getBodies().length,count);
    for(const [i,p] of demo.playerBodySamples().entries())assert.ok(B.Vector3.Distance(p.body,parked[i])<.00001,"optional host hold can keep actual body stationary");
  }
  demo.reset();assert.equal(demo.visualHitStatus("A").lastAcceptedId,null);
  demo.setPreset("sparring");debug.sync(demo.actors,demo.playerBodies);assert.equal(debug.counts().playerBody,0);
  debug.setVisibility({playerBody:false,ragdoll:true});assert.equal(debug.counts().shownRagdoll,26);
  debug.dispose();demo.dispose();assert.equal(pe.getBodies().length,0);engine.dispose();
});
