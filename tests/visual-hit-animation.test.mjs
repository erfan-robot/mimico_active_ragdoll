import assert from "node:assert/strict";
import B from "babylonjs";
import {validateVisualHitCue,VISUAL_HIT_REGIONS} from "../src/visual-hit-cue.mjs";
import {sampleRegionReaction,reactionEnvelope,composeVisualReactionGoals,HIT_REACTION_DURATION} from "../src/visual-hit-animation.mjs";
const data=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
const angle=q=>2*Math.acos(Math.min(1,Math.abs(q.w)))*180/Math.PI;
const make=(region,intensity=1)=>validateVisualHitCue({id:1,region,intensity,directionWorld:[1,0,0]}).cue;
const joints=data.joints,clip=data.clips.receive;
Deno.test("supplied Receive clip drives distinct bounded region reactions that blend to identity",()=>{
  assert.equal(clip.source,"Receive Uppercut To The Face.fbx");
  assert.throws(()=>sampleRegionReaction(B,clip,joints,{region:"unknown",intensity:1},.2));
  for(const [region,{proxy}] of Object.entries(VISUAL_HIT_REGIONS)){
    let peak=0;const cue=make(region);
    for(let i=0;i<=60;i++){
      const time=HIT_REACTION_DURATION*i/60,deltas=sampleRegionReaction(B,clip,joints,cue,time);
      assert.ok(deltas.has(proxy));
      assert.ok(!deltas.has("Head")&&!deltas.has("Neck"));
      for(const q of deltas.values()){
        assert.ok(q.asArray().every(Number.isFinite));
        assert.ok(Math.abs(q.length()-1)<1e-5);
        assert.ok(angle(q)<=40.001);
        if(i===0||i===60)assert.ok(angle(q)<.001);
      }
      peak=Math.max(peak,angle(deltas.get(proxy)));
    }
    assert.ok(peak>.5,region+" must have a nontrivial local visual animation");
  }
  const left=sampleRegionReaction(B,clip,joints,make("leftArm"),.3);
  const right=sampleRegionReaction(B,clip,joints,make("rightArm"),.3);
  assert.ok(left.has("LeftArm")&&!left.has("RightArm")&&right.has("RightArm")&&!right.has("LeftArm"));
  for(const x of sampleRegionReaction(B,clip,joints,make("torso",0),.3).values())assert.ok(angle(x)<.001);
  assert.equal(reactionEnvelope(0),0);assert.equal(reactionEnvelope(HIT_REACTION_DURATION),0);
});
Deno.test("compose region reaction changes only visual goal rotations, not supplied target transforms",()=>{
  const goals=new Map(joints.map(j=>[j,{q:B.Quaternion.Identity(),p:new B.Vector3(1,2,3),scale:B.Vector3.One()}]));
  const before=JSON.stringify([...goals].map(([n,g])=>[n,g.q.asArray(),g.p.asArray(),g.scale.asArray()]));
  const delta=sampleRegionReaction(B,clip,joints,make("leftLeg"),.3);
  const output=composeVisualReactionGoals(goals,delta);
  assert.notEqual(output,goals);
  assert.ok(angle(output.get("LeftUpLeg").q)>.1);
  assert.equal(output.get("RightLeg"),goals.get("RightLeg"));
  assert.equal(output.get("Hips"),goals.get("Hips"));
  assert.equal(output.get("Head"),goals.get("Head"));
  assert.equal(JSON.stringify([...goals].map(([n,g])=>[n,g.q.asArray(),g.p.asArray(),g.scale.asArray()])),before);
  for(const [n,g] of output){assert.ok(g.p.equals(goals.get(n).p));assert.ok(g.scale.equals(goals.get(n).scale));}
});
