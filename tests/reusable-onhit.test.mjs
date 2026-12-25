import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {bindLabActor} from "../src/lab-actor-binding.mjs";
import {cloneActorBinding} from "../src/actor-binding.mjs";
import {createVisualActor,ACTOR_FIXED_DT} from "../src/visual-actor.mjs";
import {loadCombatCatalog} from "../src/combat-clips.mjs";
import {LAYERS} from "../src/active-ragdoll.mjs";

Deno.test("standalone visual actors reuse the lab OnHit queue, regional response, bounded recovery and lifecycle",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const a=bindLabActor(B,scene,"A"),b=cloneActorBinding(B,scene,a,"B");
  const catalog=await loadCombatCatalog(a.rig.names,async url=>JSON.parse(await Deno.readTextFile(new URL(url))));
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  a.root.position.x=-.9;b.root.position.x=.9;
  a.root.rotationQuaternion??=B.Quaternion.FromEulerVector(a.root.rotation);
  b.root.rotationQuaternion??=B.Quaternion.FromEulerVector(b.root.rotation);
  const A=createVisualActor(B,{scene,visualMembership:LAYERS.VISUAL,combatCatalog:catalog},a),
    C=createVisualActor(B,{scene,visualMembership:LAYERS.VISUAL_PARTNER,combatCatalog:catalog},b);
  const pe=scene.getPhysicsEngine(),cue=(id,region="torso",intensity=.8)=>({id,region,intensity,directionWorld:[1,.1,0]});
  const snapshot=()=>[a.rig.capture(),b.rig.capture()];
  const roots=()=>[a.root,b.root].map(r=>[...r.position.asArray(),...r.rotationQuaternion.asArray()]);
  const masks=()=>pe.getBodies().map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]);
  try{
    assert.equal(A.onHit(cue(1)).ok,false);
    A.enable();C.enable();
    const bodies=pe.getBodies().length,initialMasks=masks();assert.equal(bodies,26);
    C.setVisualHitOptions({animation:false,impulse:true,slack:false});
    assert.deepEqual(A.getVisualHitOptions(),{animation:true,impulse:true,slack:true});
    assert.ok(A.onHit(cue(1)).ok);
    assert.equal(A.onHit(cue(1)).reason,"duplicate-or-old-id");
    assert.equal(A.onHit(cue(2,"wrong-region")).reason,"invalid-region");
    assert.equal(A.visualHitStatus().pendingId,1);
    assert.equal(A.visualHitStatus().visualReactionActive,false);
    assert.equal(C.visualHitStatus().lastAcceptedId,null);
    let aActivated=false,bActivated=false,progressA=0,progressB=0;
    for(let i=0;i<120;i++){
      a.root.position.x=-.9+.001*i;b.root.position.z=.001*i;
      A.sampleHostClip("punch",i/60,{source:"combat"});
      C.sampleHostClip("Walk",i/60,{source:"native"});
      if(i===12){assert.ok(A.onHit(cue(2,"leftArm",.7)).ok);}
      if(i===20){assert.ok(C.onHit(cue(1,"rightArm",.7)).ok);}
      if(i===30){A.setHeadClearance(.5,[1,0,0]);}
      if(i===45)A.setHeadClearance(0,[0,0,0]);
      const source=snapshot(),hostRoots=roots();
      A.beforeStep();C.beforeStep();
      assert.equal(A.onHit(cue(999)).reason,"step-in-progress");
      pe._step(ACTOR_FIXED_DT);A.afterStep();C.afterStep();
      assert.deepEqual(snapshot(),source);assert.deepEqual(roots(),hostRoots);
      assert.equal(pe.getBodies().length,bodies);assert.deepEqual(masks(),initialMasks);
      const sa=A.visualHitStatus(),sb=C.visualHitStatus();
      if(i<20)assert.equal(sb.visualReactionActive,false);
      if(sa.visualReactionActive){
        aActivated=true;progressA=Math.max(progressA,sa.progress);assert.equal(sa.cueId,1);
        assert.equal(sa.region,"torso");assert.equal(sa.animationSource,"Receive");assert.equal(sa.impulseApplied,true);
        assert.ok(Object.isFrozen(sa)&&Object.isFrozen(sa.options));
      }
      if(sb.visualReactionActive){
        bActivated=true;progressB=Math.max(progressB,sb.progress);assert.equal(sb.region,"rightArm");
        assert.equal(sb.animationSource,null);assert.equal(sb.impulseApplied,true);
      }
      for(const body of pe.getBodies()){
        assert.ok(body.transformNode.position.asArray().every(Number.isFinite));
        assert.ok(body.getLinearVelocity().asArray().every(Number.isFinite));
      }
    }
    assert.ok(aActivated&&bActivated&&progressA>.9&&progressB>.9);
    const sa=A.visualHitStatus(),sb=C.visualHitStatus();
    assert.equal(sa.coalescedCount,1);assert.equal(sa.lastAcceptedId,2);
    for(const s of [sa,sb]){assert.equal(s.visualReactionActive,false);assert.equal(s.pendingId,null);assert.equal(s.progress,1);}
    const end=snapshot();A.reset();assert.deepEqual(snapshot(),end);assert.equal(A.visualHitStatus().lastAcceptedId,null);
    assert.equal(C.visualHitStatus().lastAcceptedId,1);
    assert.ok(A.onHit(cue(1)).ok);A.disable();assert.equal(A.visualHitStatus().pendingId,null);
    assert.equal(pe.getBodies().length,13);assert.ok(C.diagnostics().enabled);
    A.enable();assert.ok(A.onHit(cue(1)).ok);A.dispose();assert.equal(A.visualHitStatus().visualReactionActive,false);
    assert.equal(A.visualHitStatus().pendingId,null);assert.throws(()=>A.onHit(cue(2)),/disposed/);
    C.dispose();assert.equal(pe.getBodies().length,0);
  }finally{A.dispose();C.dispose();engine.dispose();}
});
