import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {loadCombatCatalog,sampleCombatClip,describeCombatCatalog} from "../src/combat-clips.mjs";

Deno.test("all supplied unique clips can be chosen independently in the actual native duet preview",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const demo=createDuet(B,scene);demo.enable({observers:false});
  assert.equal(demo.clipPreviewStatus().available,false);
  assert.throws(()=>demo.setPreset("clips"),/unknown contact preset/i);
  demo.setPreset("movement");assert.equal(demo.playerBodies.length,2);
  const names=demo.actors[0].rig.names;
  const catalog=await loadCombatCatalog(names,async url=>JSON.parse(await Deno.readTextFile(new URL(url))));
  assert.throws(()=>describeCombatCatalog(catalog.clips,{"punching-2":{...catalog.aliases["punching-2"],clip:"unknown"}}),/invalid preview alias/i);
  demo.setCombatClips({format:"mimico.combat-rotation-clip/v1",joints:names,clips:catalog.clips,aliases:catalog.aliases});
  demo.setPreset("clips");
  const pe=scene.getPhysicsEngine(),count=pe.getBodies().length,status=demo.clipPreviewStatus();
  assert.equal(status.motions.length,11);assert.equal(status.aliases.length,1);
  assert.deepEqual(status.aliases[0],{id:"punching-2",clip:"punching-1",source:"Punching (2).fbx",canonicalSource:"Punching (1).fbx"});
  assert.ok(Object.isFrozen(status.motions)&&Object.isFrozen(status.actors));
  for(const entry of status.motions){
    const c=catalog.clips[entry.id];assert.equal(entry.duration,c.duration);assert.equal(entry.source,c.source);
    assert.equal(entry.frames,c.frames.length);assert.equal(entry.fps,c.fps);
  }
  const roots=()=>demo.actors.map(x=>[x.root.position.asArray(),x.root.rotationQuaternion.asArray()]);
  const bodies=()=>demo.playerBodies.map(x=>[x.targetPosition.asArray(),x.targetRotation.asArray(),x.node.position.asArray(),x.node.rotationQuaternion.asArray()]);
  const checkPose=(actor,info)=>{
    const source=actor.rig.capture(),expected=sampleCombatClip(B,catalog.clips[info.id],info.seconds);
    source.forEach((v,i)=>{
      assert.deepEqual(v.slice(0,3),actor.rig.rest[i].slice(0,3));
      assert.deepEqual(v.slice(7,10),actor.rig.rest[i].slice(7,10));
      assert.ok(Math.abs(B.Quaternion.Dot(B.Quaternion.FromArray(v.slice(3,7)),expected[i]))>.999999);
    });
  };
  let selections=0;
  demo.pose(.32,1.13,0);
  for(const [i,a] of demo.actors.entries())for(const entry of status.motions){
    const sourceOther=demo.actors[1-i].rig.capture(),oldRoots=roots(),oldBodies=bodies();
    const next=demo.setActorPreviewClip(a.name,entry.id);
    assert.deepEqual(roots(),oldRoots);assert.deepEqual(bodies(),oldBodies);
    assert.deepEqual(demo.actors[1-i].rig.capture(),sourceOther,"selection cannot sample partner");
    assert.equal(next.actors[i].id,entry.id);assert.equal(demo.sourceProfile(a.name),entry.source.replace(/\.fbx$/i,""));
    checkPose(a,next.actors[i]);selections++;
    assert.equal(pe.getBodies().length,count);
  }
  const selection=demo.clipPreviewStatus();
  assert.throws(()=>demo.setActorPreviewClip("A","missing"),/unknown or inactive/i);
  assert.throws(()=>demo.setActorPreviewClip("A","punching-2"),/unknown or inactive/i);
  assert.throws(()=>demo.setActorPreviewClip("ghost","punch"),/unknown or inactive/i);
  assert.deepEqual(demo.clipPreviewStatus(),selection);

  // The host timeline is quantized to fixed ticks and each source clip
  // holds its final pose when shorter than the common duration.
  const sorted=[...status.motions].sort((a,b)=>a.duration-b.duration);
  const shorter=sorted[0],longer=sorted.at(-1);
  assert.ok(shorter.duration<longer.duration);
  demo.setActorPreviewClip("A",shorter.id);demo.setActorPreviewClip("B",longer.id);
  const duration=demo.clipPreviewStatus().durationTicks;
  assert.equal(duration,Math.ceil(longer.duration*60-1e-8));
  let maxHostError=0,maxRootError=0,steps=0;
  const traces=[];
  for(const contact of [false,true]){
    demo.reset();demo.setContact(contact);const trace=[];
    for(let tick=0;tick<=duration;tick++){
      demo.pose(tick/duration,1.13,0);
      const s=demo.clipPreviewStatus(),source=demo.actors.map(x=>x.rig.capture());
      assert.equal(s.tick,tick);
      for(const [i,a] of demo.actors.entries()){
        assert.equal(s.actors[i].seconds,Math.min(s.actors[i].duration,tick/60));checkPose(a,s.actors[i]);
      }
      const expected=demo.playerBodies.map(x=>x.targetPosition.clone());
      demo.beforeStep();pe._step(1/60);demo.afterStep();steps++;
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source);
      for(const [i,sample] of demo.playerBodySamples().entries()){
        maxHostError=Math.max(maxHostError,B.Vector3.Distance(sample.body,expected[i]));
        maxRootError=Math.max(maxRootError,B.Vector3.Distance(sample.body,sample.root));
      }
      assert.equal(pe.getBodies().length,count);
      assert.ok(demo.actors.every(a=>a.ragdoll.items.every(x=>x.body.getLinearVelocity().asArray().every(Number.isFinite))));
      assert.ok(demo.actors.every(a=>demo.visualHitStatus(a.name).lastAcceptedId===null));
      trace.push(demo.playerBodySamples().map(s=>s.body.asArray().map(x=>Math.round(x*1e5)||0)));
    }
    const s=demo.clipPreviewStatus();assert.equal(s.actors[0].seconds,shorter.duration);assert.equal(s.actors[1].seconds,longer.duration);
    const final=demo.actors[0].rig.capture();demo.pose(Math.ceil(shorter.duration*60)/duration,1.13,0);
    assert.deepEqual(demo.actors[0].rig.capture(),final,"shorter clip holds final pose");
    traces.push(trace);
  }
  assert.deepEqual(traces[0],traces[1]);
  assert.ok(maxHostError<.002&&maxRootError<1e-6);
  demo.reset();assert.equal(demo.clipPreviewStatus().tick,0);assert.equal(demo.clipPreviewStatus().actors[0].id,shorter.id);
  demo.setPreset("interaction");assert.equal(demo.clipPreviewStatus().active,false);
  const fallback=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
  demo.setCombatClips(fallback);assert.equal(demo.clipPreviewStatus().motions.length,2);assert.equal(demo.clipPreviewStatus().aliases.length,0);
  demo.setPreset("clips");assert.equal(demo.clipPreviewStatus().actors[0].id,"punch");assert.equal(demo.clipPreviewStatus().actors[1].id,"receive");
  demo.dispose();assert.equal(pe.getBodies().length,0);
  console.log("Independent clips proof:",{selections,durationTicks:duration,steps,maxHostError,maxRootError,shorter:shorter.id,longer:longer.id});
  engine.dispose();
});
