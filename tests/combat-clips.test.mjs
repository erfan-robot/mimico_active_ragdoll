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
