import assert from "node:assert/strict";
import B from "babylonjs";
import {sampleCombatClip,sampleJointRotation} from "../src/actor/rotation-catalog.mjs";
const data=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
Deno.test("single-joint sampling matches full-pose sampling, including clamped times",()=>{
  const clip=data.clips.receive;
  for(const t of [-1,NaN,0,.013,clip.duration/3,clip.duration,clip.duration+1]){
    const full=sampleCombatClip(B,clip,t);
    full.forEach((q,joint)=>assert.deepEqual(sampleJointRotation(B,clip,joint,t).asArray(),q.asArray()));
  }
});

Deno.test("single-joint sampling fails explicitly for invalid or out-of-range indices",()=>{
  const clip=data.clips.receive, count=clip.frames[0].length/4;
  for(const joint of [-1,count,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER]){
    assert.throws(()=>sampleJointRotation(B,clip,joint,.1),RangeError);
  }
  const short={...clip,frames:[clip.frames[0],clip.frames[1].slice(0,4)]};
  assert.throws(()=>sampleJointRotation(B,short,1,0),RangeError);
});

Deno.test("regional reaction rejects required joints outside the supplied clip frame",async()=>{
  const {sampleRegionReaction}=await import("../src/actor/visual-hit-animation.mjs");
  const clip=data.clips.receive;
  const joints=[...Array(data.joints.length).fill("unknown"),"Spine2","LeftArm","RightArm"];
  assert.throws(()=>sampleRegionReaction(B,clip,joints,{region:"torso",proxy:"Spine2",intensity:1},.3),RangeError);
});
