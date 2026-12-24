import assert from "node:assert/strict";
import fs from "node:fs/promises";
import B from "babylonjs";
import {CharacterRig,CHAINS,GODOT_STATES,worldPosition,replayPose,validateReplay} from "../src/rig.mjs";
const engine=new B.NullEngine();
const scene=new B.Scene(engine);scene.useRightHandedSystem=true;
const serialized=await fs.readFile(new URL("../assets/character-lab.babylon",import.meta.url),"utf8");
await B.SceneLoader.AppendAsync("","data:"+serialized,scene,null,".babylon");
const rig=new CharacterRig(B,scene);
Deno.test("Saved scene imports 33 shared joints, both skins, all 17 animations",()=>{
  assert.equal(scene.skeletons.length,2);
  assert.equal(rig.nodes.size,33);
  assert.equal(scene.animationGroups.length,17);
  for(const s of scene.skeletons)for(const b of s.bones)assert.equal(b.getTransformNode(),rig.nodes.get(b.name.slice(9)),b.name);
  for(const name of Object.values(GODOT_STATES))assert.ok(rig.clips.has(name),name);
  assert.ok(scene.activeCamera);
  assert.ok(rig.clips.get("Walk").targetedAnimations.length>30);
});
Deno.test("Animation time is sampled from real clip channels",()=>{
  rig.resetOffsets();rig.evaluate("Walk",0);const a=rig.capture();rig.evaluate("Walk",.4);const b=rig.capture();
  assert.notDeepEqual(a,b);rig.evaluate("Walk",0);assert.deepEqual(a,rig.capture());
});
Deno.test("Each limb solves reachable targets with stable bone lengths and no NaN",()=>{
  for(const [key,chain] of Object.entries(CHAINS)){
    rig.resetOffsets();rig.evaluate("Bind pose",0);rig.snapControls();
    const [a,b,c]=chain.map(k=>rig.nodes.get(k));
    const A=worldPosition(a),P=worldPosition(b),C=worldPosition(c);
    const lengths=[B.Vector3.Distance(A,P),B.Vector3.Distance(P,C)];
    const target=A.add(C.subtract(A).scale(.75)).add(new B.Vector3(0,0,.07));
    rig.controls.get(key).position.copyFrom(target);rig.weights[key]=1;
    rig.evaluate("Bind pose",0);
    const error=B.Vector3.Distance(worldPosition(c),target);
    assert.ok(error<.003,key+" error "+error);
    assert.ok(Math.abs(B.Vector3.Distance(worldPosition(a),worldPosition(b))-lengths[0])<.001);
    assert.ok(Math.abs(B.Vector3.Distance(worldPosition(b),worldPosition(c))-lengths[1])<.001);
    const pose=rig.capture();assert.ok(pose.flat().every(Number.isFinite));
    rig.evaluate("Bind pose",0);assert.deepEqual(rig.capture(),pose);
  }
});
Deno.test("Unreachable target is clamped, not stretched",()=>{
  rig.resetOffsets();rig.evaluate("Bind pose",0);rig.snapControls();rig.controls.get("LeftHand").position.set(20,20,20);rig.weights.LeftHand=1;rig.evaluate("Bind pose",0);
  assert.ok(rig.capture().flat().every(Number.isFinite));assert.ok(rig.errors.LeftHand>10);
});
Deno.test("FK, head and hips controls affect pose, repeatably",()=>{
  rig.resetOffsets();rig.evaluate("Bind pose",0);rig.snapControls();const initial=rig.capture();
  rig.fk.Spine1=[0,20,0];rig.hipsWeight=1;rig.controls.get("Hips").position.x+=.1;
  rig.headWeight=1;rig.controls.get("HeadLook").position.x+=.3;rig.evaluate("Bind pose",0);assert.notDeepEqual(rig.capture(),initial);
  const a=rig.capture();rig.evaluate("Bind pose",0);assert.deepEqual(a,rig.capture());
});
Deno.test("Replay endpoints, interpolation, roundtrip validation",()=>{
  rig.resetOffsets();rig.evaluate("Walk",0);const a=rig.capture();rig.evaluate("Walk",.5);const b=rig.capture();
  const frames=[{tick:0,pose:a},{tick:30,pose:b}];
  const obj=JSON.parse(JSON.stringify({format:"scriptfighter.pose-replay/v1",tickRate:60,joints:rig.names,frames}));
  assert.deepEqual(validateReplay(obj,rig.names),frames);assert.deepEqual(replayPose(B,frames,0),a);assert.deepEqual(replayPose(B,frames,30),b);
  assert.ok(replayPose(B,frames,15).flat().every(Number.isFinite));assert.throws(()=>validateReplay({...obj,tickRate:30},rig.names));assert.throws(()=>validateReplay({...obj,frames:[frames[1],frames[0]]},rig.names));
});
Deno.test("Cleanup",()=>engine.dispose());
