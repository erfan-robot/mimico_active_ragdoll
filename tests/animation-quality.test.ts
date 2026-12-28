// Fixed-input native Havok regression witness, not a rendered appearance test.
import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {CharacterRig,CHAINS} from "../src/rig.mjs";
import {ActiveVisualRagdoll} from "../src/active-ragdoll.mjs";
import fixture from "./fixtures/animation-quality-v1.json" with {type:"json"};
import type {TransformNode} from "babylonjs";

interface Aggregate {count:number;sum:number;max:number}
const aggregate=():Aggregate=>({count:0,sum:0,max:0});
function add(a:Aggregate,value:number){assert.ok(Number.isFinite(value)&&value>=0,"finite nonnegative metric");a.count++;a.sum+=value;a.max=Math.max(a.max,value);}
function report(a:Aggregate){assert.ok(a.count>0,"metric has samples");return {samples:a.count,mean:+(a.sum/a.count).toFixed(6),max:+a.max.toFixed(6)};}
const worldPosition=(n:TransformNode)=>n.computeWorldMatrix(true).getTranslation();
function worldRotation(n:TransformNode){const q=B.Quaternion.Identity();n.computeWorldMatrix(true).decompose(undefined,q,undefined);return q.normalize();}
function angle(a:TransformNode,b:TransformNode){return 2*Math.acos(Math.min(1,Math.max(0,Math.abs(B.Quaternion.Dot(worldRotation(a),worldRotation(b))))))*180/Math.PI;}
const finite=(values:readonly number[])=>values.every(Number.isFinite);

Deno.test("fixed animation baseline measures visual/raw tracking, per-joint error, bone lengths and recovery",async()=>{
  assert.equal(fixture.format,"mimico.animation-quality/v1");
  assert.equal(fixture.tickRate,60);
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  let rag:ActiveVisualRagdoll|undefined;
  try{
    const source=await Deno.readTextFile(new URL("../assets/character-lab.babylon",import.meta.url));
    await B.SceneLoader.AppendAsync("","data:"+source,scene,null,".babylon");
    const hk=await Havok({wasmBinary:await Deno.readFile(new URL("../node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",import.meta.url))});
    assert.ok(scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk)));
    const rig=new CharacterRig(B,scene);rig.resetOffsets();rig.evaluate("Bind pose",0);
    rag=new ActiveVisualRagdoll(B,scene,rig);rag.enable({observers:false});
    const pe=scene.getPhysicsEngine()!,sourceNodeKeys=new Map([...rig.nodes].map(([key,node])=>[node,key]));
    assert.equal(rig.nodes.size,33);
    const jointMetrics=new Map(rig.names.map(key=>[key,{positionM:aggregate(),angleDeg:aggregate()}] as const));
    const phases:Record<string,unknown>={};
    const earlyRecovery=aggregate(),lateRecovery=aggregate();
    let samples=0,sourcePoseMutations=0,invalidFrames=0,maxBodyOffsetM=0,maxHeadAngleDeg=0,maxBoneLengthErrorM=0;
    for(const phase of fixture.phases){
      assert.ok(phase.clip==="Bind pose"||rig.clips.has(phase.clip),"fixture uses actual saved clip");
      const metrics={handVisualM:aggregate(),footVisualM:aggregate(),handRawM:aggregate(),footRawM:aggregate(),jointAngleDeg:aggregate(),bodyOffsetM:aggregate(),boneLengthErrorM:aggregate()};
      for(let f=0;f<phase.ticks;f++){
        // Each phase has a fixed local sampling clock and intentionally
        // samples the clamped native clip instead of inventing new motion.
        rig.evaluate(phase.clip,f/fixture.tickRate);
        if(f===phase.nudgeAt)rag.nudge();
        const expected=rig.capture();
        rag.beforeStep(1/fixture.tickRate);pe._step(1/fixture.tickRate);rag.afterStep();
        const actual=rig.capture();
        if(JSON.stringify(actual)!==JSON.stringify(expected))sourcePoseMutations++;
        assert.deepEqual(actual,expected,"cosmetic simulation preserves source pose");
        let allFinite=expected.every(finite);
        for(const [key,ref] of rig.nodes){
          const visual=rag.visual.get(key)!;
          allFinite&&=finite(worldPosition(visual).asArray())&&finite(worldRotation(visual).asArray());
          const positionM=B.Vector3.Distance(worldPosition(ref),worldPosition(visual)),angleDeg=angle(ref,visual);
          const joint=jointMetrics.get(key)!;
          add(joint.positionM,positionM);add(joint.angleDeg,angleDeg);add(metrics.jointAngleDeg,angleDeg);
          if(["Neck","Head","HeadTop_End"].includes(key))maxHeadAngleDeg=Math.max(maxHeadAngleDeg,angleDeg);
          const parent=sourceNodeKeys.get(ref.parent as TransformNode);
          if(parent){
            const referenceLength=B.Vector3.Distance(worldPosition(ref),worldPosition(rig.nodes.get(parent)!));
            const visualLength=B.Vector3.Distance(worldPosition(visual),worldPosition(rag.visual.get(parent)!));
            const err=Math.abs(referenceLength-visualLength);add(metrics.boneLengthErrorM,err);
            maxBoneLengthErrorM=Math.max(maxBoneLengthErrorM,err);
          }
        }
        for(const item of rag.items){
          allFinite&&=finite(item.node.position.asArray())&&finite(item.node.rotationQuaternion!.asArray());
          const d=B.Vector3.Distance(worldPosition(rig.nodes.get(item.key)!),item.node.position);
          add(metrics.bodyOffsetM,d);maxBodyOffsetM=Math.max(maxBodyOffsetM,d);
        }
        for(const key of Object.keys(CHAINS) as (keyof typeof CHAINS)[]){
          const hand=key.endsWith("Hand");
          const target=worldPosition(rig.nodes.get(key)!);
          const v=B.Vector3.Distance(worldPosition(rag.visual.get(key)!),target);
          const raw=B.Vector3.Distance(rag.rawEndpoint(key),target);
          add(hand?metrics.handVisualM:metrics.footVisualM,v);add(hand?metrics.handRawM:metrics.footRawM,raw);
        }
        if(!allFinite)invalidFrames++;
        if(phase.name==="recovery"){
          if(f<fixture.recoveryWindowTicks)add(earlyRecovery,rag.stats.error);
          if(f>=phase.ticks-fixture.recoveryWindowTicks)add(lateRecovery,rag.stats.error);
        }
        samples++;
      }
      phases[phase.name]={clip:phase.clip,ticks:phase.ticks,...Object.fromEntries(Object.entries(metrics).map(([k,a])=>[k,report(a)]))};
    }
    const limits=fixture.invariants;
    assert.equal(samples,fixture.phases.reduce((n,p)=>n+p.ticks,0));
    assert.equal(sourcePoseMutations,limits.sourcePoseMutations);assert.equal(invalidFrames,limits.invalidFrames);
    assert.ok(maxBodyOffsetM<limits.maxBodyOffsetM,"bounded raw physics bodies");
    assert.ok(maxHeadAngleDeg<limits.maxHeadAngleDeg,"pinned head orientation");
    assert.ok(maxBoneLengthErrorM<limits.maxBoneLengthErrorM,"visual bone lengths preserved");
    const beforeReset=rig.capture();rag.reset();rag.beforeStep();pe._step(1/60);rag.afterStep();rag.disable();
    assert.deepEqual(rig.capture(),beforeReset);assert.equal(pe.getBodies().length,0,"cleanup all owned bodies");
    console.log("ANIMATION_QUALITY_RESULT "+JSON.stringify({
      format:fixture.format,tickRate:fixture.tickRate,samples,sourcePoseMutations,invalidFrames,
      maxBodyOffsetM,maxHeadAngleDeg,maxBoneLengthErrorM,
      phases,perJoint:Object.fromEntries([...jointMetrics].map(([k,m])=>[k,{positionM:report(m.positionM),angleDeg:report(m.angleDeg)}])),
      recovery:{earlyMeanAngleDeg:report(earlyRecovery),lateMeanAngleDeg:report(lateRecovery)}
    }));
  }finally{if(rag?.enabled)rag.disable();engine.dispose();}
});
