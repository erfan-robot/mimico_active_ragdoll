import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {bindLabActor} from "../src/lab-actor-binding.mjs";
import {cloneActorBinding} from "../src/actor-binding.mjs";
import {createVisualActor,ACTOR_FIXED_DT} from "../src/visual-actor.mjs";
import {ACTOR_POSE_FORMAT,ACTOR_ROTATION_POSE_FORMAT} from "../src/actor-pose.mjs";
import {loadCombatCatalog,sampleCombatClip} from "../src/combat-clips.mjs";
import {LAYERS} from "../src/active-ragdoll.mjs";

Deno.test("host independently samples immutable clips and validated local poses across repeated native fixed-tick traces",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const a=bindLabActor(B,scene,"A"),b=cloneActorBinding(B,scene,a,"B"),names=a.rig.names;
  const catalog=await loadCombatCatalog(names,async url=>JSON.parse(await Deno.readTextFile(new URL(url))));
  const original=JSON.stringify(catalog);
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const A=createVisualActor(B,{scene,visualMembership:LAYERS.VISUAL,combatCatalog:catalog},a),
    C=createVisualActor(B,{scene,visualMembership:LAYERS.VISUAL_PARTNER},b);
  const pe=scene.getPhysicsEngine(),rest=[a.rig.rest,b.rig.rest];
  const snapshot=()=>[a.rig.capture(),b.rig.capture()];
  const positionsAndScales=pose=>pose.map(v=>[...v.slice(0,3),...v.slice(7,10)]);
  const qDistance=(p,q)=>1-Math.abs(B.Quaternion.Dot(B.Quaternion.FromArray(p,3),q));
  try{
    C.setHostCatalog(catalog);
    assert.equal(A.hostClipIds().combat.length,11);assert.deepEqual(A.hostClipIds(),C.hostClipIds());
    assert.ok(A.hostClipIds().native.includes("Walk"));
    // The host can set inputs before enabling. Native and combat namespaces
    // are explicit, even though both have a clip called punch.
    const bInitial=b.rig.capture();
    A.sampleHostClip("Walk",.4,{source:"native"});
    assert.deepEqual(b.rig.capture(),bInitial);
    assert.notDeepEqual(a.rig.capture(),a.rig.rest);
    assert.deepEqual(positionsAndScales(a.rig.capture()),positionsAndScales(rest[0]));
    C.sampleHostClip("punch",.45,{source:"combat"});
    const q=sampleCombatClip(B,catalog.clips.punch,.45);
    assert.ok(b.rig.capture().every((p,i)=>qDistance(p,q[i])<1e-6));
    assert.deepEqual(A.diagnostics().source,{kind:"native",id:"Walk",seconds:.4});
    assert.deepEqual(C.diagnostics().source,{kind:"combat",id:"punch",canonical:"punch",seconds:.45});
    // Source catalog is copied; later caller mutations cannot change sampling.
    const old=catalog.clips["hook-punch"].frames[0][0];
    catalog.clips["hook-punch"].frames[0][0]=999;
    A.sampleHostClip("hook-punch",0);
    catalog.clips["hook-punch"].frames[0][0]=old;
    const hook=sampleCombatClip(B,catalog.clips["hook-punch"],0);
    assert.ok(a.rig.capture().every((p,i)=>qDistance(p,hook[i])<1e-6));
    A.sampleHostClip("punching-2",.3);assert.equal(A.diagnostics().source.canonical,"punching-1");
    assert.equal(JSON.stringify(catalog),original);
    // Input frames are immutable to the actor. A calibrated local hips offset
    // is an explicit host pose, never an update to root world position.
    const local=structuredClone(a.rig.rest),hip=names.indexOf("Hips");
    local[hip][0]+=3;
    const localFrame={format:ACTOR_POSE_FORMAT,joints:[...names],pose:local};
    const rotations={format:ACTOR_ROTATION_POSE_FORMAT,joints:[...names],rotations:b.rig.rest.map(v=>v.slice(3,7))};
    rotations.rotations[names.indexOf("LeftArm")]=B.Quaternion.RotationAxis(B.Axis.X,.24).asArray();
    const localOriginal=JSON.stringify(localFrame),rotationOriginal=JSON.stringify(rotations);
    A.applyHostPose(localFrame);C.applyHostPose(rotations);
    assert.deepEqual(a.rig.capture()[hip].slice(0,3),local[hip].slice(0,3));
    assert.deepEqual(positionsAndScales(b.rig.capture()),positionsAndScales(rest[1]));
    const before=snapshot(),status=A.diagnostics().source;
    for(const mutate of [
      p=>p.joints.reverse(),p=>p.pose[32][0]=NaN,p=>p.pose[32][3]=20,
      p=>p.pose[32][7]=99,p=>p.pose[32][1]+=100,p=>delete p.pose[32]
    ]){const invalid=structuredClone(localFrame);mutate(invalid);assert.throws(()=>A.applyHostPose(invalid));assert.deepEqual(snapshot(),before);assert.deepEqual(A.diagnostics().source,status);}
    const sparse=structuredClone(rotations);delete sparse.rotations[32];assert.throws(()=>A.applyHostPose(sparse));
    assert.throws(()=>A.sampleHostClip("missing",.1));assert.throws(()=>A.sampleHostClip("Walk",Infinity));
    const broken=structuredClone(catalog);broken.joints.reverse();assert.throws(()=>A.setHostCatalog(broken));
    assert.deepEqual(snapshot(),before);
    A.enable();C.enable();
    const traces=[];
    for(let run=0;run<2;run++){
      const trace=[];
      // Reset current target explicitly at trace start. Reset does NOT
      // revert the host-selected animation or pose/root by itself.
      A.sampleHostClip("Bind pose",0);C.sampleHostClip("Bind pose",0);
      a.root.position.set(-1,0,0);b.root.position.set(1,0,0);
      a.root.rotationQuaternion=B.Quaternion.RotationAxis(B.Axis.Y,.5);
      b.root.rotationQuaternion=B.Quaternion.RotationAxis(B.Axis.Y,-.5);
      A.reset();C.reset();
      for(let tick=0;tick<120;tick++){
        a.root.position.x=-1+.002*tick;b.root.position.z=.002*tick;
        if(tick<40){A.sampleHostClip("Walk",tick/60,{source:"native"});C.sampleHostClip("receive",tick/60,{source:"combat"});}
        else if(tick<80){A.sampleHostClip("roundhouse-kick",(tick-40)/30);C.sampleHostClip("outward-block",(tick-40)/60);}
        else{A.applyHostPose(localFrame);C.applyHostPose(rotations);}
        const target=snapshot(),root=[a.root,b.root].map(r=>[...r.position.asArray(),...r.rotationQuaternion.asArray()]);
        if(tick===70){A.reset();assert.deepEqual(snapshot(),target);}
        A.beforeStep();C.beforeStep();
        assert.throws(()=>A.sampleHostClip("punch",0),/unfinished fixed step/);
        pe._step(ACTOR_FIXED_DT);A.afterStep();C.afterStep();
        assert.deepEqual(snapshot(),target);
        assert.deepEqual([a.root,b.root].map(r=>[...r.position.asArray(),...r.rotationQuaternion.asArray()]),root);
        assert.equal(pe.getBodies().length,26);
        trace.push({target,root,source:[A.diagnostics().source,C.diagnostics().source]});
      }
      traces.push(trace);
    }
    assert.deepEqual(traces[0],traces[1],"same explicit host input trace yields same source target, not a determinism claim for Havok");
    assert.equal(JSON.stringify(localFrame),localOriginal);assert.equal(JSON.stringify(rotations),rotationOriginal);
    assert.equal(JSON.stringify(catalog),original);
    A.dispose();C.dispose();assert.equal(pe.getBodies().length,0);
    assert.throws(()=>A.applyHostPose(localFrame),/disposed/);
  }finally{A.dispose();C.dispose();engine.dispose();}
});

Deno.test("typed rotation catalog preserves original identity and rejects malformed or sparse frame data",async()=>{
  const {validateCombatClips,copyRotationCatalog,resolveCombatClip}=await import("../src/actor/rotation-catalog.mjs");
  const clip={fps:60,duration:1/60,frames:[[0,0,0,1],[0,0,0,1]],source:"source.fbx",sourceSHA256:"a".repeat(64)};
  const catalog={format:"mimico.combat-catalog/v1",joints:["Hips"],sourceArchiveSHA256:"b".repeat(64),clips:{punch:clip,receive:clip},aliases:{copy:{clip:"punch",source:"copy.fbx",sourceSHA256:"c".repeat(64)}}};
  const source={...catalog,format:"mimico.combat-rotation-clip/v1"};
  assert.equal(validateCombatClips(source,["Hips"]).punch,clip);
  const frozen=copyRotationCatalog(catalog,["Hips"]);assert.ok(Object.isFrozen(frozen.clips.punch.frames[0]));
  assert.equal(resolveCombatClip(frozen,"copy"),frozen.clips.punch);
  assert.equal(resolveCombatClip(frozen,"toString"),null);
  clip.frames[0][0]=.2;assert.equal(frozen.clips.punch.frames[0][0],0);clip.frames[0][0]=0;
  const invalid=structuredClone(source);delete invalid.clips.punch.frames[0][0];assert.throws(()=>validateCombatClips(invalid,["Hips"]));
  assert.throws(()=>copyRotationCatalog({...catalog,aliases:{bad:{...catalog.aliases.copy,clip:"unavailable"}}},["Hips"]));
  assert.throws(()=>validateCombatClips({...source,joints:["Hips|Spine"]},["Hips","Spine"]));
});
