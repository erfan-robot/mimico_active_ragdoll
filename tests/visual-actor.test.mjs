import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {bindLabActor} from "../src/lab-actor-binding.mjs";
import {cloneActorBinding} from "../src/actor-binding.mjs";
import {createVisualActor,ACTOR_FIXED_DT} from "../src/visual-actor.mjs";
import {authorVisualRig,LAYERS} from "../src/active-ragdoll.mjs";

async function fixture(){
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const a=bindLabActor(B,scene,"A"),b=cloneActorBinding(B,scene,a,"B");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  return {engine,scene,a,b,pe:scene.getPhysicsEngine()};
}
const env=(scene,membership,peer=0)=>({scene,visualMembership:membership,peerMask:peer});
const trackedB=()=>{
  const liveConstraints=new Set(),engineB=Object.create(B);let disposed=0;
  Object.defineProperty(engineB,"Physics6DoFConstraint",{value:class extends B.Physics6DoFConstraint{
    constructor(...args){super(...args);liveConstraints.add(this);}
    dispose(){assert.ok(liveConstraints.delete(this),"constraint disposed exactly once");disposed++;super.dispose();}
  }});
  return {engineB,liveConstraints,get disposed(){return disposed;}};
};
Deno.test("two explicit actors independently spawn, step, reset, disable and dispose; shared host resources survive",async()=>{
  const {engine,scene,a,b,pe}=await fixture(),tracked=trackedB();
  const floorNode=new B.TransformNode("Host visual floor",scene);floorNode.position.y=-.075;
  const floor=new B.PhysicsBody(floorNode,B.PhysicsMotionType.STATIC,false,scene);
  const floorShape=new B.PhysicsShapeBox(B.Vector3.Zero(),B.Quaternion.Identity(),new B.Vector3(8,.15,8),scene);
  floorShape.filterMembershipMask=LAYERS.VISUAL_WORLD;floorShape.filterCollideMask=LAYERS.VISUAL|LAYERS.VISUAL_PARTNER;floor.shape=floorShape;
  const hostNode=new B.TransformNode("Host gameplay body",scene);hostNode.position.set(0,1.05,0);
  const hostBody=new B.PhysicsBody(hostNode,B.PhysicsMotionType.DYNAMIC,false,scene);
  const hostShape=new B.PhysicsShapeSphere(B.Vector3.Zero(),.5,scene);
  hostShape.filterMembershipMask=LAYERS.GAMEPLAY;hostShape.filterCollideMask=LAYERS.GAMEPLAY_WORLD;
  hostBody.shape=hostShape;hostBody.setGravityFactor(0);hostBody.setMassProperties({mass:1});
  const baseBodies=pe.getBodies().length,baseNodes=scene.transformNodes.length,hostPos=hostNode.position.clone();
  const observers=()=>[scene.onBeforePhysicsObservable.observers.length,scene.onAfterPhysicsObservable.observers.length];
  const baseObservers=observers();let hostSteps=0;const actualStep=pe._step.bind(pe);
  pe._step=dt=>{hostSteps++;return actualStep(dt);};
  const sourcePose=()=>[a.rig.capture(),b.rig.capture()];
  const linked=actor=>[...actor.boneKeys].every(([bone,key])=>bone.getTransformNode()===actor.joints.get(key));
  const alive=diagnostics=>diagnostics.enabled&&!diagnostics.disposed&&diagnostics.bodies===13&&diagnostics.constraints===11;
  try{
    for(let cycle=0;cycle<3;cycle++){
      a.rig.evaluate("Bind pose",0);b.rig.evaluate("Bind pose",0);a.root.position.x=-.75;b.root.position.x=.75;
      const A=createVisualActor(tracked.engineB,env(scene,LAYERS.VISUAL,LAYERS.VISUAL_PARTNER),a),
        BActor=createVisualActor(tracked.engineB,env(scene,LAYERS.VISUAL_PARTNER,LAYERS.VISUAL),b);
      assert.throws(()=>createVisualActor(B,env(scene,LAYERS.VISUAL),a),/already in use/);
      const standard={torso:1,arms:1,legs:1},soft={torso:1,arms:.65,legs:1};
      assert.deepEqual(A.getTrackingProfile(),standard);
      assert.equal(A.getReactionStyle(),"grounded");
      assert.equal(A.setReactionStyle("playful"),"playful");
      assert.equal(BActor.getReactionStyle(),"grounded");
      assert.throws(()=>A.setReactionStyle("invalid"),/Unknown visual reaction style/);
      assert.equal(A.getReactionStyle(),"playful");
      A.setReactionStyle("grounded");
      assert.deepEqual(A.setTrackingProfile(soft),soft);
      assert.deepEqual(BActor.getTrackingProfile(),standard);
      assert.throws(()=>A.setTrackingProfile({...soft,arms:Infinity}),/Tracking gain/);
      assert.deepEqual(A.getTrackingProfile(),soft);
      A.setTrackingProfile(standard);
      assert.equal(scene.transformNodes.length,baseNodes+2*(33+13));
      assert.equal(pe.getBodies().length,baseBodies);
      A.reset();A.enable().enable();BActor.enable().enable();
      assert.ok(alive(A.diagnostics())&&alive(BActor.diagnostics()));
      assert.equal(pe.getBodies().length,baseBodies+26);assert.equal(tracked.liveConstraints.size,22);
      assert.deepEqual(observers(),baseObservers);
      assert.throws(()=>A.beforeStep(1/30),/fixed 1\/60/);assert.throws(()=>A.afterStep(),/requires beforeStep/);
      for(let i=0;i<24;i++){
        a.rig.evaluate("Walk",i/60);b.rig.evaluate("punch",i/60);
        a.root.position.x=-.75+.16*i/24;b.root.position.z=.13*i/24;
        const source=sourcePose(),roots=[a.root.position.clone(),b.root.position.clone()];
        const n=hostSteps;A.beforeStep();BActor.beforeStep(ACTOR_FIXED_DT);
        assert.equal(hostSteps,n);
        assert.throws(()=>A.beforeStep(),/called twice/);
        assert.throws(()=>A.setTrackingProfile(soft),/unfinished fixed step/);
        assert.throws(()=>A.setReactionStyle("playful"),/unfinished fixed step/);
        pe._step(ACTOR_FIXED_DT);A.afterStep();BActor.afterStep();
        assert.equal(hostSteps,n+1);
        assert.deepEqual(sourcePose(),source);
        assert.ok(a.root.position.equals(roots[0])&&b.root.position.equals(roots[1]));
        assert.deepEqual(observers(),baseObservers);
        assert.ok(B.Vector3.Distance(hostNode.position,hostPos)<1e-5);
      }
      const source=sourcePose(),bDiagnostics=BActor.diagnostics();A.reset().reset();
      assert.deepEqual(sourcePose(),source);assert.deepEqual(BActor.diagnostics(),bDiagnostics);
      A.disable().disable();
      assert.ok(linked(a));assert.equal(pe.getBodies().length,baseBodies+13);assert.equal(tracked.liveConstraints.size,11);
      assert.ok(alive(BActor.diagnostics()));assert.deepEqual(observers(),baseObservers);
      A.enable();assert.equal(pe.getBodies().length,baseBodies+26);assert.equal(tracked.liveConstraints.size,22);
      A.dispose();A.dispose();A.disable();
      assert.throws(()=>A.enable(),/disposed/);assert.throws(()=>A.beforeStep(),/disposed/);
      assert.ok(linked(a));assert.equal(pe.getBodies().length,baseBodies+13);
      assert.equal(tracked.liveConstraints.size,11);assert.ok(alive(BActor.diagnostics()));
      BActor.beforeStep();pe._step(ACTOR_FIXED_DT);BActor.afterStep();
      BActor.dispose();BActor.dispose();
      assert.equal(tracked.liveConstraints.size,0);assert.equal(pe.getBodies().length,baseBodies);
      assert.equal(scene.transformNodes.length,baseNodes);assert.deepEqual(observers(),baseObservers);
      assert.ok(linked(a)&&linked(b));assert.ok(pe.getBodies().includes(hostBody)&&pe.getBodies().includes(floor));
      assert.equal(hostShape.filterMembershipMask,LAYERS.GAMEPLAY);
      assert.equal(hostShape.filterCollideMask,LAYERS.GAMEPLAY_WORLD);
      assert.equal(floorShape.filterMembershipMask,LAYERS.VISUAL_WORLD);
      assert.ok(!a.root.isDisposed()&&!b.root.isDisposed()&&!hostNode.isDisposed()&&!floorNode.isDisposed());
      assert.ok(Object.isFrozen(A.diagnostics())&&A.diagnostics().disposed);
    }
    assert.equal(tracked.disposed,99);assert.equal(hostSteps,75);
  }finally{hostBody.dispose();hostShape.dispose();floor.dispose();floorShape.dispose();engine.dispose();}
});
Deno.test("explicit actor rejects invalid shared resources and releases failed native allocation; borrowed nodes survive",async()=>{
  const {engine,scene,a,pe}=await fixture(),tracked=trackedB();
  try{
    assert.throws(()=>createVisualActor(B,env(scene,LAYERS.GAMEPLAY),a),/collision layers/);
    assert.throws(()=>createVisualActor(B,env(scene,LAYERS.VISUAL,LAYERS.GAMEPLAY),a),/collision layers/);
    const baselineNodes=scene.transformNodes.length,baselineBodies=pe.getBodies().length;
    const maps=authorVisualRig(B,scene,a.rig,{prefix:"Borrowed_",createFloor:false});
    assert.equal(scene.transformNodes.length,baselineNodes+46);
    const wrong=new Map(maps.visualNodes);wrong.set("Head",a.joints.get("Head"));
    assert.throws(()=>createVisualActor(B,{...env(scene,LAYERS.VISUAL),visualNodes:wrong,physicsNodes:maps.physicsNodes},a),/cosmetic node/);
    assert.equal(pe.getBodies().length,baselineBodies);
    // Fail while creating a later capsule, after earlier bodies/constraints
    // have already been allocated. No source/host state or native residue.
    let remaining=4;
    Object.defineProperty(tracked.engineB,"PhysicsShapeCapsule",{value:class extends B.PhysicsShapeCapsule{
      constructor(...args){if(--remaining===0)throw Error("injected native shape failure");super(...args);}
    }});
    const actor=createVisualActor(tracked.engineB,{...env(scene,LAYERS.VISUAL),...maps},a);
    const source=a.rig.capture();
    assert.throws(()=>actor.enable(),/injected native shape failure/);
    assert.equal(pe.getBodies().length,baselineBodies);assert.equal(tracked.liveConstraints.size,0);
    assert.deepEqual(a.rig.capture(),source);assert.equal(actor.diagnostics().bodies,0);
    assert.ok([...a.boneKeys].every(([bone,key])=>bone.getTransformNode()===a.joints.get(key)));
    actor.enable();assert.equal(pe.getBodies().length,baselineBodies+13);
    actor.dispose();assert.equal(pe.getBodies().length,baselineBodies);assert.equal(tracked.liveConstraints.size,0);
    assert.equal(scene.transformNodes.length,baselineNodes+46);
    for(const node of [...maps.visualNodes.values(),...maps.physicsNodes.values()])assert.ok(!node.isDisposed());
    const next=createVisualActor(B,{...env(scene,LAYERS.VISUAL),...maps},a);
    next.enable();next.dispose();assert.equal(pe.getBodies().length,baselineBodies);
    for(const node of [...maps.physicsNodes.values(),...maps.visualNodes.values()].reverse())node.dispose(true);
    assert.equal(scene.transformNodes.length,baselineNodes);
  }finally{engine.dispose();}
});

Deno.test("transition smoothing is opt-in, actor-local, lifecycle-safe and validates before mutation",async()=>{
  const {engine,scene,a,b,pe}=await fixture();
  try{
    const first=createVisualActor(B,env(scene,LAYERS.VISUAL),a);
    const second=createVisualActor(B,env(scene,LAYERS.VISUAL_PARTNER),b);
    assert.equal(first.getTransitionSmoothing(),false);
    assert.equal(first.setTransitionSmoothing(true),true);
    assert.equal(second.getTransitionSmoothing(),false);
    assert.throws(()=>first.setTransitionSmoothing("true"),/boolean/);
    assert.equal(first.getTransitionSmoothing(),true);
    first.enable();second.enable();
    first.beforeStep(ACTOR_FIXED_DT);second.beforeStep(ACTOR_FIXED_DT);
    assert.throws(()=>first.setTransitionSmoothing(false),/fixed step/);
    pe._step(ACTOR_FIXED_DT);first.afterStep();second.afterStep();
    first.reset();assert.equal(first.getTransitionSmoothing(),true);
    first.disable();first.enable();assert.equal(first.getTransitionSmoothing(),true);
    assert.equal(first.setTransitionSmoothing(false),false);
    first.dispose();second.dispose();
  }finally{engine.dispose();}
});
