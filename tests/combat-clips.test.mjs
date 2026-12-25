import assert from "node:assert/strict";
import B from "babylonjs";
import {createDuet} from "../src/duet-rig.mjs";
import {validateCombatClips,sampleCombatClip,applyCombatRotations} from "../src/combat-clips.mjs";
import {worldPosition} from "../src/rig.mjs";

Deno.test("supplied rotation clips retarget to independent actual Mimico rigs without changing root/lengths",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const demo=createDuet(B,scene),[a,b]=demo.actors;
  const data=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json")),clips=validateCombatClips(data,a.rig.names);
  assert.equal(clips.punch.source,"Punching.fbx");
  assert.equal(clips.receive.source,"Receive Uppercut To The Face.fbx");
  assert.throws(()=>validateCombatClips({...data,joints:data.joints.slice(1)},a.rig.names));
  const rootA=a.root.position.clone(),rootB=b.root.position.clone();
  const bStart=b.rig.capture(),aStart=a.rig.capture();
  for(const [actor,clip,other,otherPose] of [[a,clips.punch,b,bStart],[b,clips.receive,a,null]]){
    const base=actor.rig.capture();
    let maxChange=0;
    const first=sampleCombatClip(B,clip,0);
    for(let i=0;i<clip.frames.length*2;i++){
      const sampled=sampleCombatClip(B,clip,i/(clip.fps*2));
      applyCombatRotations(actor.rig,sampled);
      maxChange=Math.max(maxChange,...sampled.map((q,j)=>1-Math.abs(B.Quaternion.Dot(q,first[j]))));
      actor.rig.capture().forEach((v,j)=>{
        assert.deepEqual(v.slice(0,3),base[j].slice(0,3));
        assert.deepEqual(v.slice(7,10),base[j].slice(7,10));
        assert.ok(v.every(Number.isFinite));
      });
      for(const node of actor.rig.nodes.values())assert.ok(worldPosition(node).asArray().every(Number.isFinite));
      if(otherPose)assert.deepEqual(other.rig.capture(),otherPose);
    }
    assert.ok(maxChange>.05,"authored motion is nontrivial");
  }
  assert.ok(a.root.position.equals(rootA)&&b.root.position.equals(rootB));
  assert.notDeepEqual(a.rig.capture(),aStart);
  engine.dispose();
});

import {loadCombatCatalog,resolveCombatClip} from "../src/combat-clips.mjs";
import {LAB_FILES} from "../tools/lab-files.mjs";

Deno.test("full supplied catalog has 11 distinct rotations, one verified alias and runtime exports",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const [a,b]=createDuet(B,scene).actors;
  const read=async url=>JSON.parse(await Deno.readTextFile(new URL(url)));
  try{
    const catalog=await loadCombatCatalog(a.rig.names,read);
    const base=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
    assert.deepEqual(catalog.clips.punch,base.clips.punch);
    assert.deepEqual(catalog.clips.receive,base.clips.receive);
    const expected={"hook-punch":["Hook Punch.fbx",66],"mutant-punch":["Mutant Punch.fbx",34],"punching-1":["Punching (1).fbx",32],"punching-3":["Punching (3).fbx",39],"punching-bag":["Punching Bag.fbx",98],"body-block":["Body Block.fbx",104],"inward-block":["Inward Block.fbx",45],"outward-block":["Outward Block.fbx",77],"roundhouse-kick":["Roundhouse Kick.fbx",76]};
    for(const [id,[source,count]] of Object.entries(expected)){
      assert.equal(catalog.clips[id].source,source);
      assert.equal(catalog.clips[id].frames.length,count);
      assert.equal(catalog.clips[id].fps,30);
    }
    assert.equal(Object.keys(catalog.clips).length,11);
    assert.equal(Object.keys(catalog.aliases).length,1);
    for(const [id,horizontal,vertical] of [["body-block",.1100693,.0619962],["inward-block",.0623142,.0173511],["outward-block",.0762525,.0375201],["roundhouse-kick",.5114447,.110845]]){
      const clip=catalog.clips[id],m=clip.sourcePelvisExcursion;
      assert.equal(m.space,"blender-world-z-up");
      assert.equal(m.relativeTo,"first-sample");
      assert.equal(m.applied,false);
      assert.ok(Math.abs(m.horizontalMetres-horizontal)<.00001,id);
      assert.ok(Math.abs(m.verticalMetres-vertical)<.00001,id);
      assert.ok(m.totalMetres>=Math.max(m.horizontalMetres,m.verticalMetres));
      assert.ok(clip.frames.every(frame=>frame.length===a.rig.names.length*4));
    }
    assert.equal(catalog.aliases["punching-2"].source,"Punching (2).fbx");
    assert.notEqual(catalog.aliases["punching-2"].sourceSHA256,catalog.clips["punching-1"].sourceSHA256);
    assert.equal(resolveCombatClip(catalog,"punching-2"),catalog.clips["punching-1"]);
    assert.equal(resolveCombatClip(catalog,"missing"),null);
    const m=JSON.parse(await Deno.readTextFile("assets/animations/combat-catalog.json"));
    for(const f of ["combat-catalog.json",...m.files])assert.ok(LAB_FILES.includes("/assets/animations/"+f),f);
    // All supplied catalog clips work on both actors, with interpolation and
    // no changes to the other actor or either authoritative root.
    const roots=[a,b].map(x=>({p:x.root.position.clone(),q:x.root.rotationQuaternion?.clone(),r:x.root.rotation.clone()}));
    for(const actor of [a,b]){
      const other=actor===a?b:a,otherPose=other.rig.capture(),rest=actor.rig.capture();
      for(const [id,clip] of Object.entries(catalog.clips)){
        const first=sampleCombatClip(B,clip,0);let maxChange=0;
        for(let i=0;i<clip.frames.length*2;i++){
          const pose=sampleCombatClip(B,clip,i/(clip.fps*2));
          applyCombatRotations(actor.rig,pose);
          maxChange=Math.max(maxChange,...pose.map((q,j)=>1-Math.abs(B.Quaternion.Dot(q,first[j]))));
          actor.rig.capture().forEach((v,j)=>{
            assert.deepEqual(v.slice(0,3),rest[j].slice(0,3),id);
            assert.deepEqual(v.slice(7,10),rest[j].slice(7,10),id);
            assert.ok(v.every(Number.isFinite),id);
          });
          for(const node of actor.rig.nodes.values())assert.ok(worldPosition(node).asArray().every(Number.isFinite));
          assert.deepEqual(other.rig.capture(),otherPose,id);
        }
        assert.ok(maxChange>.005,id+" meaningful pose variation");
      }
    }
    [a,b].forEach((actor,i)=>{
      assert.ok(actor.root.position.equals(roots[i].p));
      assert.ok(actor.root.rotation.equals(roots[i].r));
      if(roots[i].q)assert.ok(actor.root.rotationQuaternion.equals(roots[i].q));
    });
    await assert.rejects(()=>loadCombatCatalog(a.rig.names,async url=>{
      const d=await read(url);
      if(url.endsWith("combat-catalog.json"))d.files.push("../private.json");
      return d;
    }),/Invalid combat catalog filename/);
    await assert.rejects(()=>loadCombatCatalog(a.rig.names,async url=>{
      const d=await read(url);
      if(url.endsWith("combat-catalog.json"))d.aliases.bad={clip:"not-a-clip",source:"a",sourceSHA256:"a".repeat(64)};
      return d;
    }),/Invalid combat alias/);
  }finally{engine.dispose();}
});
