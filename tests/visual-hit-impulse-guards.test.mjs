// Guard paths of the impulse gate, without scene or Havok.
import assert from "node:assert/strict";
import B from "babylonjs";
import {createVisualImpulseGate} from "../src/actor/visual-hit-impulse.mjs";
import {LAYERS} from "../src/actor/visual-physics-profile.mjs";

function fixture({item={},shape={},motion=B.PhysicsMotionType.DYNAMIC}={}){
  const calls=[];
  const proxy={key:"LeftArm",link:{},mass:.5,node:{position:B.Vector3.Zero()},
    shape:{filterMembershipMask:LAYERS.VISUAL,filterCollideMask:LAYERS.VISUAL_WORLD,...shape},
    body:{getMotionType:()=>motion,applyImpulse:(impulse,point)=>calls.push({impulse,point})},...item};
  return {calls,target:{B,enabled:true,visualLayer:LAYERS.VISUAL,items:[proxy]}};
}
const cue={id:1,region:"leftArm",intensity:1,directionWorld:[1,0,0]};

Deno.test("impulse gate rejects inactive, unsafe and invalid proxies without applying",()=>{
  const cases=[
    ["not-a-visual-dynamic-proxy",{item:{link:null}}],
    ["not-a-visual-dynamic-proxy",{item:{follower:true}}],
    ["not-a-visual-dynamic-proxy",{item:{mass:0}}],
    ["not-a-visual-dynamic-proxy",{motion:B.PhysicsMotionType.ANIMATED}],
    ["not-a-visual-dynamic-proxy",{shape:{filterCollideMask:LAYERS.GAMEPLAY}}],
    ["invalid-visual-proxy-pose",{item:{node:{position:new B.Vector3(NaN,0,0)}}}],
  ];
  for(const [reason,options] of cases){
    const {target,calls}=fixture(options);
    assert.equal(createVisualImpulseGate().apply(target,cue).reason,reason);
    assert.equal(calls.length,0);
  }
  const {target}=fixture();
  assert.equal(createVisualImpulseGate().apply({...target,enabled:false},cue).reason,"visual-ragdoll-inactive");
});

Deno.test("impulse gate limits the contact lever arm",()=>{
  const {target,calls}=fixture();
  const contact={sourceActorId:"B",targetActorId:"A",segmentId:"hand",windowId:"w",tick:1,pointWorld:[0,5,0]};
  assert.ok(createVisualImpulseGate().apply(target,{...cue,contact}).applied);
  assert.ok(Math.abs(calls[0].point.length()-.08)<1e-6);
  assert.ok(Math.abs(calls[0].impulse.x-.35)<1e-6);
});

Deno.test("partial or disconnected JS proxies reject safely before native shape/body access",()=>{
  const rejected={ok:false,applied:false,reason:"not-a-visual-dynamic-proxy"};
  for(const item of [
    {key:"LeftArm",link:null,follower:true},
    {key:"LeftArm",link:null},
    {key:"LeftArm",link:{},follower:true},
    {key:"LeftArm",link:{},mass:.5},
    {key:"LeftArm",link:{},shape:{filterMembershipMask:LAYERS.VISUAL,filterCollideMask:0},mass:.5},
  ]){
    const target={B,enabled:true,visualLayer:LAYERS.VISUAL,items:[item]};
    assert.deepEqual(createVisualImpulseGate().apply(target,cue),rejected);
  }
  const {target,calls}=fixture({item:{node:undefined}});
  assert.equal(createVisualImpulseGate().apply(target,cue).reason,"invalid-visual-proxy-pose");
  assert.equal(calls.length,0);
});
