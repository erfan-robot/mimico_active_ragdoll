import assert from "node:assert/strict";
import {INTERACTION_PREVIEW as F,validateInteractionPreview,sampleInteractionPreview,interactionCuesAtTick} from "../src/interaction-preview.mjs";
Deno.test("authored rehearsal is bounded, smooth, varied and repeatably sampled without state changes",()=>{
  const original=JSON.stringify(F);let prior=null,seen=new Set(),moved=0,markers=[];
  for(let t=0;t<=F.durationTicks;t++){
    const f=sampleInteractionPreview(t);
    assert.deepEqual(f,sampleInteractionPreview(t));
    for(const [i,a] of f.actors.entries()){
      assert.ok([...a.position,a.yaw,a.seconds,a.blend].every(Number.isFinite));
      assert.ok(a.blend>=0&&a.blend<=1);
      if(a.blend>.9)seen.add(a.id+"/"+a.clip);
      if(prior){const delta=Math.hypot(...a.position.map((v,k)=>v-prior.actors[i].position[k]));assert.ok(delta<.035);moved+=delta;}
    }
    assert.ok(f.actors[1].position[0]-f.actors[0].position[0]>=.5);
    for(const c of interactionCuesAtTick(t)){assert.equal(c.tick,t);assert.ok(Math.abs(Math.hypot(...c.directionWorld)-1)<1e-8);markers.push(c);}
    prior=f;
  }
  assert.ok(moved>3);assert.deepEqual([...seen].sort(),["A/punch","A/receive","B/punch","B/receive"]);
  assert.deepEqual(markers.map(c=>c.id),[1,2,3,4]);assert.deepEqual(markers.map(c=>c.actor),["B","A","B","A"]);
  assert.deepEqual(sampleInteractionPreview(0).actors,sampleInteractionPreview(F.durationTicks).actors);
  assert.equal(sampleInteractionPreview(-1).tick,0);assert.equal(sampleInteractionPreview(1e6).tick,F.durationTicks);
  assert.throws(()=>sampleInteractionPreview(NaN));assert.equal(JSON.stringify(F),original);
});
Deno.test("malformed fixture is rejected before use",()=>{
  for(const mutate of [
    f=>f.tickRate=30,f=>f.durationTicks=9999,f=>f.roots[2][1]=Infinity,
    f=>f.roots[2][0]=f.roots[1][0],f=>f.tracks.A[0].clip="unknown",
    f=>f.tracks.B[1].start=f.tracks.B[0].start, f=>f.cues[1].id=f.cues[0].id,
    f=>f.cues[0].actor="C", f=>f.cues[0].intensity=2
  ]){const f=structuredClone(F);mutate(f);assert.throws(()=>validateInteractionPreview(f));}
  assert.equal(validateInteractionPreview(F),F);
});
