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
