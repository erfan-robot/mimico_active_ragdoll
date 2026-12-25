import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {ACTOR_JOINT_NAMES,createActorBinding,cloneActorBinding} from "../src/actor-binding.mjs";
import {bindLabActor} from "../src/lab-actor-binding.mjs";
import {ActiveVisualRagdoll} from "../src/active-ragdoll.mjs";
import {ensureHandProxies} from "../src/hand-proxies.mjs";

async function sceneFixture(){
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  return {engine,scene};
}
Deno.test("explicit actor binding clones isolated source joints, controls, skin links, mutable materials and clip channels",async()=>{
  const {engine,scene}=await sceneFixture();
  try{
    const a=bindLabActor(B,scene,"alpha");a.rig.evaluate("Bind pose",0);
    // Generic binding must not depend on original node names or scene lookups.
    for(const [k,n] of a.joints)n.name="custom_asset_joint_"+k;
    a.root.name="custom_root";for(const [k,n] of a.controls)n.name="custom_control_"+k;
    const originalNames=scene.getTransformNodeByName,originalMesh=scene.getMeshByName;
    scene.getTransformNodeByName=()=>{throw Error("unexpected global node lookup");};
    scene.getMeshByName=()=>{throw Error("unexpected global mesh lookup");};
    const b=cloneActorBinding(B,scene,a,"beta");
    scene.getTransformNodeByName=originalNames;scene.getMeshByName=originalMesh;
    assert.deepEqual(a.rig.names,ACTOR_JOINT_NAMES);
    assert.deepEqual(a.rig.names,b.rig.names);
    assert.equal(a.clips.size,17);assert.equal(b.clips.size,17);
    assert.notEqual(a.root,b.root);
    for(const k of a.joints.keys()){
      assert.notEqual(a.joints.get(k),b.joints.get(k));
      assert.ok(a.joints.get(k).position.equals(b.joints.get(k).position));
    }
    for(const k of a.controls.keys())assert.notEqual(a.controls.get(k),b.controls.get(k));
    for(let i=0;i<a.meshes.length;i++){
      assert.notEqual(a.meshes[i],b.meshes[i]);
      assert.notEqual(a.meshes[i].skeleton,b.meshes[i].skeleton);
      assert.notEqual(a.meshes[i].material,b.meshes[i].material);
      assert.equal(a.meshes[i].geometry,b.meshes[i].geometry);
    }
    for(const actor of [a,b])for(const [bone,key] of actor.boneKeys)assert.equal(bone.getTransformNode(),actor.joints.get(key));
    for(const [name,clip] of a.clips){
      const other=b.clips.get(name);assert.notEqual(clip,other);
      for(const [i,t] of clip.targetedAnimations.entries()){
        assert.notEqual(t.animation,other.targetedAnimations[i].animation);
        assert.notEqual(t.target,other.targetedAnimations[i].target);
        assert.ok([...b.joints.values()].includes(other.targetedAnimations[i].target));
      }
    }
    const aStart=a.rig.capture(),bStart=b.rig.capture(),aRoot=a.root.position.clone();
    b.root.position.x+=1.2;b.controls.get("LeftHand").position.y+=.4;
    const aColor=a.meshes[0].material.albedoColor.clone(),aFaceAlpha=a.meshes[1].material.alpha;
    b.meshes[0].material.albedoColor=B.Color3.Red();b.meshes[1].material.alpha=.4;
    b.rig.evaluate("Walk",.4);
    assert.notDeepEqual(b.rig.capture(),bStart);
    assert.deepEqual(a.rig.capture(),aStart);
    assert.ok(a.root.position.equals(aRoot));
    assert.ok(a.meshes[0].material.albedoColor.equals(aColor));
    assert.equal(a.meshes[1].material.alpha,aFaceAlpha);
    const bPose=b.rig.capture(),bControl=b.controls.get("LeftHand").position.clone();
    a.rig.evaluate("Walk",.7);a.controls.get("LeftHand").position.x+=.2;
    assert.deepEqual(b.rig.capture(),bPose);assert.ok(b.controls.get("LeftHand").position.equals(bControl));
    assert.notDeepEqual(a.rig.capture(),aStart);

    const counts=()=>[scene.meshes.length,scene.transformNodes.length,scene.skeletons.length,scene.getPhysicsEngine()?.getBodies().length??0];
    const before=counts(),links=[...a.boneKeys].map(([bone])=>bone.getTransformNode());
    const missing=new Map(a.joints);missing.delete("LeftHand");
    assert.throws(()=>createActorBinding(B,scene,{...a,joints:missing}),/Missing required joint LeftHand/);
    const wrong=new Map(a.joints);wrong.set("LeftHand",b.joints.get("LeftHand"));
    assert.throws(()=>createActorBinding(B,scene,{...a,joints:wrong}),/Invalid joint parent LeftHand/);
    const foreign=new Map(a.clips);foreign.set("foreign",b.clips.get("Walk"));
    assert.throws(()=>createActorBinding(B,scene,{...a,clips:foreign}),/Clip target is outside actor joints/);
    const missingBone=new Map(a.boneKeys);missingBone.delete(missingBone.keys().next().value);
    assert.throws(()=>createActorBinding(B,scene,{...a,boneKeys:missingBone}),/Missing or extra explicit skin bone mapping/);
    assert.deepEqual(counts(),before);assert.deepEqual([...a.boneKeys].map(([bone])=>bone.getTransformNode()),links);
  }finally{engine.dispose();}
});
Deno.test("solo lab adapter initializes authored scene and explicit native visual skin links",async()=>{
  const {engine,scene}=await sceneFixture();
  try{
    ensureHandProxies(B,scene);
    const binding=bindLabActor(B,scene,"Solo"),rig=binding.rig;
    assert.equal(binding.joints.size,33);assert.equal(binding.skeletons.length,2);
    assert.ok(scene.activeCamera&&rig.controls.size===10);
    rig.evaluate("Walk",.2);rig.snapControls();
    const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
    scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
    const rag=new ActiveVisualRagdoll(B,scene,rig,{skeletons:binding.skeletons,boneKeys:binding.boneKeys});
    rag.enable({observers:false});
    assert.equal(rag.skinLinks.length,66);
    assert.ok(rag.skinLinks.every(x=>x.bone.getTransformNode()===rag.visual.get(x.key)));
    const source=rig.capture();rag.beforeStep();scene.getPhysicsEngine()._step(1/60);rag.afterStep();
    assert.deepEqual(rig.capture(),source);
    rag.disable();for(const [bone,key] of binding.boneKeys)assert.equal(bone.getTransformNode(),binding.joints.get(key));
    assert.equal(scene.getPhysicsEngine().getBodies().length,0);
  }finally{engine.dispose();}
});
