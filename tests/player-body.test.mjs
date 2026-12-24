import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {LAYERS} from "../src/active-ragdoll.mjs";

Deno.test("mock native PlayerBodies own independent transforms while cosmetic rig follows without writeback",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const combatData=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
  const demo=createDuet(B,scene,{combatData});demo.enable({observers:false});
  const pe=scene.getPhysicsEngine(),baselineCount=pe.getBodies().length;
  demo.setPreset("playerbody");
  assert.equal(demo.playerBodies.length,2);
  assert.equal(pe.getBodies().length,baselineCount+2);
  for(const [i,p] of demo.playerBodies.entries()){
    assert.notEqual(p.node,demo.actors[i].root);
    assert.equal(p.body.getMotionType(),B.PhysicsMotionType.ANIMATED);
    assert.equal(p.shape.filterMembershipMask,LAYERS.GAMEPLAY);
    assert.equal(p.shape.filterCollideMask,LAYERS.GAMEPLAY_WORLD);
    for(const item of demo.actors[i].ragdoll.items){
      assert.equal(item.shape.filterMembershipMask&LAYERS.GAMEPLAY,0);
      assert.equal(item.shape.filterCollideMask&(LAYERS.GAMEPLAY|LAYERS.GAMEPLAY_WORLD),0);
    }
  }
  let maxHostError=0,maxRootError=0,steps=0;
  const results=[];
  for(const contact of [true,false]){
    demo.reset();demo.setContact(contact);
    const trace=[];
    for(let i=0;i<180;i++){
      const expected=[
        {p:new B.Vector3(-.46+.10*Math.sin(i/23),0,.05*Math.cos(i/17)),q:B.Quaternion.RotationAxis(B.Axis.Y,Math.PI/2+.1*Math.sin(i/20))},
        {p:new B.Vector3(.46-.08*Math.cos(i/19),0,.15*Math.sin(i/25)),q:B.Quaternion.RotationAxis(B.Axis.Y,-Math.PI/2+.08*Math.cos(i/24))}
      ];
      expected.forEach(({p,q},j)=>demo.setPlayerBodyTransform(j,p,q));
      const source=demo.actors.map(x=>x.rig.capture());
      if(i===40)demo.actors[0].ragdoll.nudge(); // cosmetic perturbation only
      demo.beforeStep();pe._step(1/60);demo.afterStep();
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source,"visual physics does not change source local pose");
      const samples=demo.playerBodySamples();
      for(const [j,s] of samples.entries()){
        const hp=demo.playerBodies[j].snapshot(),err=B.Vector3.Distance(hp.position,expected[j].p);
        maxHostError=Math.max(maxHostError,err);
        maxRootError=Math.max(maxRootError,B.Vector3.Distance(s.body,s.root));
        assert.ok(err<.002,"host position remains authoritative");
        assert.ok(B.Vector3.Distance(s.body,s.root)<1e-6,"root follows actual host node");
        assert.ok(Math.abs(B.Quaternion.Dot(hp.rotation,expected[j].q))>.99999,"host orientation not driven by ragdoll");
        assert.ok(Math.abs(B.Quaternion.Dot(demo.actors[j].root.rotationQuaternion,hp.rotation))>.99999);
        assert.ok(s.visual.asArray().every(Number.isFinite));
      }
      trace.push(samples.map(s=>s.body.asArray().map(x=>Math.round(x*1e4)||0)));
      steps++;
    }
    results.push(trace);
  }
  assert.deepEqual(results[0],results[1],"contact on/off cannot affect host trajectory");
  const parked=demo.playerBodies.map(x=>x.snapshot().position);
  // No new host input for two seconds: native animated bodies must not
  // retain drift from the last commanded displacement.
  for(let i=0;i<120;i++){demo.beforeStep();pe._step(1/60);demo.afterStep();}
  for(const [i,p] of demo.playerBodySamples().entries()){
    assert.ok(B.Vector3.Distance(p.body,parked[i])<.00001,"stationary host must hold last input");
    assert.ok(B.Vector3.Distance(p.body,p.root)<1e-6);
  }
  demo.reset();assert.equal(demo.playerBodies.length,2);assert.equal(pe.getBodies().length,baselineCount+2);
  demo.setPreset("authored");assert.equal(demo.playerBodies.length,2);assert.equal(pe.getBodies().length,baselineCount+2);
  demo.setPreset("sparring");assert.equal(demo.playerBodies.length,0);assert.equal(pe.getBodies().length,baselineCount);
  demo.setPreset("playerbody");assert.equal(pe.getBodies().length,baselineCount+2);
  demo.dispose();assert.equal(pe.getBodies().length,0);
  console.log("PlayerBody proof:",{steps,maxHostError,maxRootError});
  engine.dispose();
});
