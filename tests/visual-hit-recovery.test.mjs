import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {worldPosition} from "../src/rig.mjs";
import {ActiveVisualRagdoll} from "../src/active-ragdoll.mjs";
const event=(id,region="leftArm")=>({id,region,directionWorld:[1,0,0],intensity:1});
const angularDifference=(a,b)=>2*Math.acos(Math.min(1,Math.abs(B.Quaternion.Dot(a,b))))*180/Math.PI;
const worldQ=n=>{const r=B.Quaternion.Identity();n.computeWorldMatrix(true).decompose(undefined,r,undefined);return r.normalize();};

Deno.test("fixed-step OnHit composes animation, impulse and temporary slack and recovers to moving PlayerBody",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const demo=createDuet(B,scene,{combatData:JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"))});
  demo.enable({observers:false});demo.setPreset("playerbody");demo.setContact(false);
  const a=demo.actors[0],pe=scene.getPhysicsEngine(),results=[];
  for(const options of [
    {animation:false,impulse:false,slack:false},
    {animation:true,impulse:false,slack:false},
    {animation:false,impulse:true,slack:false},
    {animation:false,impulse:false,slack:true},
    {animation:true,impulse:true,slack:true},
  ]){
    demo.reset();demo.setVisualHitOptions(options);
    const baselineWeight=a.ragdoll.endpointWeight("LeftHand"),baselineSlack=a.ragdoll.endpointSlack("LeftHand");
    let maxAnimationOrSlack=0,minWeight=baselineWeight,maxSlack=baselineSlack,sawImpulse=false,sawRecovery=false,coalesced=0;
    for(let i=0;i<180;i++){
      const expected=new B.Vector3(-.72+.35*Math.min(1,i/55),0,.1*Math.min(1,i/55));
      demo.setPlayerBodyTransform(0,expected,B.Quaternion.RotationAxis(B.Axis.Y,Math.PI/2+.18*Math.min(1,i/55)));
      if(i===12)assert.ok(demo.onHit("A",event(1)).ok);
      // A repeated new cue is accepted by the router but coalesced by the
      // active visual window, without a second injection or infinite extension.
      if(i===25)assert.ok(demo.onHit("A",event(2,"rightArm")).ok);
      const source=demo.actors.map(x=>x.rig.capture());
      demo.beforeStep();pe._step(1/60);demo.afterStep();
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source,"cosmetic response is not a source animation write");
      assert.ok(B.Vector3.Distance(demo.playerBodies[0].node.position,expected)<.002);
      assert.ok(B.Vector3.Distance(a.root.position,demo.playerBodies[0].node.position)<1e-6);
      const state=demo.visualHitStatus("A");
      if(state.visualReactionActive){
        sawImpulse||=state.impulseApplied;
        sawRecovery||=state.reactionPhase==="recovery";
        coalesced=Math.max(coalesced,state.coalescedCount);
        const base=ActiveVisualRagdoll.prototype.goalPoses.call(a.ragdoll).get("LeftArm");
        const goal=a.ragdoll.goalPoses().get("LeftArm");
        maxAnimationOrSlack=Math.max(maxAnimationOrSlack,angularDifference(base.q,goal.q));
        minWeight=Math.min(minWeight,a.ragdoll.endpointWeight("LeftHand"));
        maxSlack=Math.max(maxSlack,a.ragdoll.endpointSlack("LeftHand"));
      }
      assert.equal(demo.visualHitStatus("B").visualReactionActive,false);
      for(const actor of demo.actors)for(const [key,ref] of actor.rig.nodes){
        const vis=actor.ragdoll.visual.get(key);
        assert.ok(vis.position.equals(ref.position));
        assert.ok(worldPosition(vis).asArray().every(Number.isFinite));
      }
      for(const key of ["Neck","Head"])assert.ok(angularDifference(worldQ(a.rig.nodes.get(key)),worldQ(a.ragdoll.visual.get(key)))<.08);
    }
    const final=demo.visualHitStatus("A");
    assert.equal(final.visualReactionActive,false);
    assert.ok(sawRecovery&&coalesced===1);
    assert.equal(sawImpulse,options.impulse);
    assert.equal(a.ragdoll.endpointWeight("LeftHand"),baselineWeight);
    assert.equal(a.ragdoll.endpointSlack("LeftHand"),baselineSlack);
    if(options.slack){assert.ok(minWeight<baselineWeight*.8);assert.ok(maxSlack>baselineSlack+.01);}
    else{assert.equal(minWeight,baselineWeight);assert.equal(maxSlack,baselineSlack);}
    if(options.animation)assert.ok(maxAnimationOrSlack>3,"authored visual animation target must change");
    if(!options.animation&&!options.slack)assert.ok(maxAnimationOrSlack<.001,"no additive goal when toggles off");
    const finalWrist=worldPosition(a.ragdoll.visual.get("LeftHand")).asArray();
    const finalTorso=worldQ(a.ragdoll.visual.get("Spine2")).asArray();
    results.push({options,maxAnimationOrSlack,minWeight,maxSlack,sawImpulse,coalesced,finalWrist,finalTorso});
  }
  const baseline=results[0];
  const combined=results[4];
  assert.ok(B.Vector3.Distance(B.Vector3.FromArray(baseline.finalWrist),B.Vector3.FromArray(combined.finalWrist))<.035,"returns to moved current host target rather than old world pose");
  assert.ok(angularDifference(B.Quaternion.FromArray(baseline.finalTorso),B.Quaternion.FromArray(combined.finalTorso))<3);
  assert.ok(demo.onHit("A",event(3,"rightArm")).ok);
  demo.beforeStep();pe._step(1/60);demo.afterStep();assert.ok(demo.visualHitStatus("A").visualReactionActive);
  demo.reset();assert.equal(demo.visualHitStatus("A").visualReactionActive,false);
  assert.ok(demo.onHit("A",{...event(1),intensity:0}).ok);
  assert.ok(demo.onHit("B",event(1,"rightLeg")).ok);
  for(let i=0;i<3;i++){demo.beforeStep();pe._step(1/60);demo.afterStep();}
  assert.equal(demo.visualHitStatus("A").visualReactionActive,false);
  assert.equal(demo.visualHitStatus("B").visualReactionActive,true);
  demo.reset();
  assert.ok(demo.onHit("A",event(1,"leftArm")).ok);
  assert.ok(demo.onHit("B",event(1,"rightArm")).ok);
  for(let i=0;i<10;i++){demo.beforeStep();pe._step(1/60);demo.afterStep();}
  assert.equal(demo.visualHitStatus("A").visualReactionActive,true);
  assert.equal(demo.visualHitStatus("B").visualReactionActive,true);
  demo.setPreset("press");
  assert.equal(demo.visualHitStatus("A").visualReactionActive,false);
  assert.equal(demo.visualHitStatus("B").visualReactionActive,false);
  demo.dispose();assert.equal(pe.getBodies().length,0);engine.dispose();
  console.log("Visual reaction/recovery comparison:",results);
});
