import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {createVisualHitRouter,validateVisualHitCue,VISUAL_HIT_REGIONS} from "../src/visual-hit-cue.mjs";
const event=(id,region="torso",intensity=.6,directionWorld=[2,0,0])=>({id,region,intensity,directionWorld});

Deno.test("validate explicit host cue, normalize direction, map robot regions, keep head pinned",()=>{
  for(const [region,proxy] of Object.entries(VISUAL_HIT_REGIONS)){
    const r=validateVisualHitCue(event(1,region));
    assert.equal(r.ok,true);
    assert.equal(r.cue.proxy,proxy.proxy);
    assert.deepEqual(r.cue.directionWorld,[1,0,0]);
    assert.equal(r.cue.pinnedHead,region==="head");
  }
  assert.equal(validateVisualHitCue(event(1,"head")).cue.proxy,"Spine2");
  assert.equal(validateVisualHitCue(event(0,"torso",0)).ok,true);
  // Reject sparse contact vectors, not just malformed directions.
  assert.equal(validateVisualHitCue({...event(0),contact:{sourceActorId:"A",targetActorId:"B",segmentId:"leftUpperArm",windowId:"sample",tick:1,pointWorld:[1,,0]}}).ok,false);
  for(const raw of [null,event(-1),event(.5),event("1"),event(1,"unknown"),event(1,"__proto__"),event(1,"torso",NaN),event(1,"torso",2),event(1,"torso",-.2),event(1,"torso",.5,[0,0,0]),event(1,"torso",.5,[1,2]),event(1,"torso",.5,[Infinity,0,0])])
    assert.equal(validateVisualHitCue(raw).ok,false);
});

Deno.test("per-actor monotonic routing, bounded pending cue, duplicate rejection and reset",()=>{
  const router=createVisualHitRouter(["A","B"]);
  assert.equal(router.submit("C",event(1)).ok,false);
  const a=router.submit("A",event(1,"leftArm"));assert.equal(a.ok,true);
  assert.equal(router.status("A").pendingId,1);
  assert.equal(router.status("B").phase,"idle");
  assert.equal(router.submit("A",event(1,"rightArm")).reason,"duplicate-or-old-id");
  assert.equal(router.submit("A",event(0)).ok,false);
  assert.equal(router.submit("B",event(1,"rightLeg")).ok,true);
  assert.equal(router.submit("A",event(2,"torso")).replacedId,1);
  assert.equal(router.take("A").id,2);assert.equal(router.take("A"),null);
  assert.equal(router.take("B").region,"rightLeg");
  assert.equal(router.status("A").visualReactionActive,false);
  assert.equal(router.submit("A",event(2)).ok,false);
  router.reset();assert.equal(router.submit("A",event(1)).ok,true);
});

Deno.test("valid and invalid OnHit routing never changes PlayerBody, source poses, physics masks or other actors",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const combatData=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
  const demo=createDuet(B,scene,{combatData});demo.enable({observers:false});demo.setPreset("playerbody");
  const pe=scene.getPhysicsEngine(),snapshot=()=>({
    poses:demo.actors.map(x=>x.rig.capture()),
    bodies:demo.playerBodies.map(x=>({p:x.snapshot().position.asArray(),q:x.snapshot().rotation.asArray(),mask:x.shape.filterMembershipMask,collide:x.shape.filterCollideMask})),
    visual:demo.actors.map(x=>x.ragdoll.items.map(y=>({p:y.node.position.asArray(),q:y.node.rotationQuaternion.asArray(),mask:y.shape.filterMembershipMask,collide:y.shape.filterCollideMask}))),
    count:pe.getBodies().length,
  });
  const before=snapshot();
  const cue=demo.onHit("B",event(11,"head"));assert.equal(cue.ok,true);
  assert.equal(demo.visualHitStatus("A").phase,"idle");
  assert.equal(demo.visualHitStatus("B").pendingId,11);
  assert.deepEqual(snapshot(),before);
  assert.equal(demo.onHit("B",event(11)).ok,false);
  assert.equal(demo.onHit("A",event(12,"unmapped")).ok,false);
  assert.deepEqual(snapshot(),before);
  assert.equal(demo.takeVisualHit("B").proxy,"Spine2");
  assert.equal(demo.takeVisualHit("B"),null);
  assert.deepEqual(snapshot(),before);
  demo.reset();assert.equal(demo.visualHitStatus("B").phase,"idle");
  demo.setPreset("authored");demo.setContact(true);
  for(let f=0;f<180;f++){
    demo.pose(f/(5.4*60));demo.beforeStep();pe._step(1/60);demo.afterStep();
  }
  assert.ok(demo.state.pairEvents>0,"fixture must include real cosmetic contacts");
  assert.equal(demo.visualHitStatus("A").phase,"idle");
  assert.equal(demo.visualHitStatus("B").phase,"idle");
  demo.setPreset("press");assert.equal(demo.onHit("A",event(1)).reason,"host-mode-inactive");
  demo.dispose();assert.equal(pe.getBodies().length,0);engine.dispose();
});
