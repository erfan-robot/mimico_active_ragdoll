import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {bindLabActor} from "../src/lab-actor-binding.mjs";
import {cloneActorBinding} from "../src/actor/index.mjs";
import {loadCombatCatalog} from "../src/combat-clips.mjs";
import {createReplayScene} from "../src/lab/replay-scene.mjs";
import {checkReplayFileSize,MAX_REPLAY_FILE_BYTES,parseReplayFile,POSE_REPLAY_FORMAT,sampleImportedPose} from "../src/lab/replay-import.mjs";
import {replayPose} from "../src/rig.mjs";

Deno.test("bounded local imports use the actual calibrated rig, both actor assignments and one shared clock",async()=>{
 const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
 await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
 const a=bindLabActor(B,scene,"A"),b=cloneActorBinding(B,scene,a,"B");
 const rigs={A:a.rig,B:b.rig};
 const catalog=await loadCombatCatalog(a.rig.names,async url=>JSON.parse(await Deno.readTextFile(new URL(url))));
 const durations=new Map(Object.entries(catalog.clips).map(([k,c])=>[k,c.duration]));
 const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
 scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));scene.physicsEnabled=false;
 const pe=scene.getPhysicsEngine(),baseline=pe.getBodies().length;
 const replay=createReplayScene(B,scene,{A:a,B:b},catalog);
 const file=await Deno.readTextFile("examples/walk.replay.json");
 const interactionText=await Deno.readTextFile("examples/interaction/sparring.json");
 const parse=(text,actor=null)=>parseReplayFile(text,durations,rigs,actor);
 const timeline=parse(interactionText),initial=replay.load(timeline);
 initial.seek(13);const before=[a,b].map(x=>x.rig.capture()),status=initial.status(),steps=replay.steps();
 try{
  assert.throws(()=>checkReplayFileSize(MAX_REPLAY_FILE_BYTES+1),/12 MiB/);
  assert.throws(()=>checkReplayFileSize(0),/empty/);
  assert.throws(()=>parse("x".repeat(MAX_REPLAY_FILE_BYTES+1)),/12 MiB/);
  assert.throws(()=>parse("{broken"),/JSON|position|property/);
  assert.throws(()=>parse(file),/explicit actor/);
  for(const mutate of [
    p=>p.joints.reverse(),
    p=>p.tickRate=30,
    p=>p.frames.at(-1).tick=p.frames.at(-2).tick,
    p=>p.frames.at(-1).tick=1800,
    p=>p.frames.at(-1).pose[0][0]=200000,
    p=>p.frames.at(-1).pose[0][3]=.1,
    p=>p.frames.at(-1).pose[0][7]=99,
    p=>p.url="https://invalid.example/",
    p=>p.frames=Array(1801).fill(p.frames[0]),
  ]){
   const raw=JSON.parse(file);mutate(raw);assert.throws(()=>parse(JSON.stringify(raw),"A"));
  }
  const duplicate=JSON.parse(interactionText);duplicate.cues.push({...duplicate.cues[0]});assert.throws(()=>parse(JSON.stringify(duplicate)),/order|id/);
  assert.deepEqual([a,b].map(x=>x.rig.capture()),before);assert.deepEqual(initial.status(),status);assert.equal(replay.steps(),steps);
  for(const actor of ["A","B"]){
   const info=parse(file,actor);assert.equal(info.format,POSE_REPLAY_FORMAT);assert.equal(info.durationTicks,63);
   assert.ok(Object.isFrozen(info.poseTrack.frames[0].pose[0]));
   // Legacy fixture is dense; remove one middle key to verify actual interpolation.
   const sparse=JSON.parse(file);sparse.frames=sparse.frames.filter(f=>f.tick!==20);
   const sparseInfo=parse(JSON.stringify(sparse),actor);
   const expected=replayPose(B,sparse.frames,20),actual=sampleImportedPose(B,sparseInfo.poseTrack,20).pose;
   assert.ok(actual.every((p,i)=>p.every((v,j)=>Math.abs(v-expected[i][j])<1e-8)));
   const player=replay.load(info);
   assert.throws(()=>initial.step(),/expired/);
   assert.equal(replay.steps(),0);
   player.seek(33);assert.equal(replay.steps(),33);
   const target=rigs[actor].capture(),other=actor==="A"?rigs.B:rigs.A;
   const source=sampleImportedPose(B,info.poseTrack,32).pose;
   assert.ok(target.every((p,i)=>p.every((v,j)=>Math.abs(v-source[i][j])<.001)));
   assert.ok(other.capture().every((p,i)=>p.every((v,j)=>Math.abs(v-other.rest[i][j])<.001)));
   assert.equal(replay.actors[actor].diagnostics().source.kind,"pose");
   assert.equal(replay.actors[actor==="A"?"B":"A"].diagnostics().source.id,"Bind pose");
   player.seek(63);assert.equal(player.step(),false);assert.equal(replay.steps(),63);
   player.seek(33);assert.deepEqual(rigs[actor].capture(),target);assert.equal(player.status().cueCount,0);
   player.restart();assert.equal(replay.steps(),0);assert.equal(player.status().tick,0);assert.equal(pe.getBodies().length,baseline+27);
  }
  console.log("Local replay import passed: 63 actual legacy frames, A and B, no mutation on invalid input, single native world step per tick.");
 }finally{replay.dispose();assert.equal(pe.getBodies().length,baseline);engine.dispose();}
});
