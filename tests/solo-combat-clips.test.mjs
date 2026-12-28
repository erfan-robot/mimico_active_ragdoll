import assert from "node:assert/strict";
import B from "babylonjs";
import {bindLabActor} from "../src/lab-actor-binding.mjs";
import {cloneActorBinding} from "../src/actor-binding.mjs";
import {createSoloClipSource,loadCombatCatalog,sampleCombatClip,soloClipGroups} from "../src/combat-clips.mjs";
import {replayPose,validateReplay} from "../src/rig.mjs";

Deno.test("solo catalog keeps original clips and samples, edits, bakes and replays all unique supplied motions",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  try{
    await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
    const a=bindLabActor(B,scene,"Solo"),b=cloneActorBinding(B,scene,a,"Partner"),rig=a.rig;
    const native=createSoloClipSource(rig);
    const catalog=await loadCombatCatalog(rig.names,async url=>JSON.parse(await Deno.readTextFile(new URL(url))));
    const original=JSON.stringify(catalog),source=createSoloClipSource(rig,catalog);
    assert.equal(native.options.length,0);
    assert.equal(source.options.length,11);
    assert.equal(new Set(source.options.map(x=>x.value)).size,11);
    assert.ok(source.options.every(x=>x.value==="combat:"+x.id&&rig.clips.has(x.value)===false));
    assert.ok(!source.options.some(x=>x.id==="punching-2"));
    const groups=soloClipGroups(source,rig);
    assert.deepEqual(groups.map(g=>g.label),["Stance · Grundhaltung","Movement · Bewegung","Combat · Szenenclips","Combat · Gelieferte Animationen"]);
    const menu=groups.flatMap(g=>g.options);
    assert.deepEqual(menu.slice(0,12).map(m=>m.value),["idle_02","idle","idle_01","Walk","Run","running","dash","jump","fall","fall_01","punch","stunned"]);
    assert.equal(menu.length,23);
    assert.equal(new Set(menu.map(m=>m.value)).size,23);
    assert.ok(menu.every(m=>m.label.includes(source.duration(m.value).toFixed(2)+" s")));
    for(const hidden of ["Bind pose","sitting","sitting_01","taunt","flying","Tot"])assert.ok(!menu.some(m=>m.value===hidden));
    assert.deepEqual(soloClipGroups(source,rig,true).at(-1),{label:"Technik",options:[{value:"Bind pose",label:"Bind pose / FK"}]});
    for(const hidden of ["sitting","sitting_01","taunt","flying","Tot"])assert.ok(rig.clips.has(hidden));
    assert.deepEqual(soloClipGroups(native,rig).flatMap(g=>g.options),menu.slice(0,12));
    const root=()=>[...a.root.position.asArray(),...(a.root.rotationQuaternion?.asArray()??a.root.rotation.asArray()),...a.root.scaling.asArray()];
    const host=root(),partner=b.rig.capture(),nativeIds=[...rig.clips.keys()];
    for(const id of nativeIds){
      rig.evaluate(id,.1);const expected=rig.capture();
      source.evaluate(id,.1);assert.deepEqual(rig.capture(),expected);
      assert.equal(source.duration(id),rig.duration(id));
    }
    const compare=(pose,rotations)=>pose.forEach((v,i)=>{
      assert.deepEqual(v.slice(0,3),rig.rest[i].slice(0,3));
      assert.deepEqual(v.slice(7,10),rig.rest[i].slice(7,10));
      assert.ok(Math.abs(B.Quaternion.Dot(B.Quaternion.FromArray(v,3),rotations[i]))>.999999);
    });
    for(const motion of source.options){
      const clip=catalog.clips[motion.id];
      assert.equal(source.duration(motion.value),clip.duration);
      assert.ok(motion.label.includes(clip.duration.toFixed(2)+" s"));
      for(const seconds of [0,clip.duration*.5,clip.duration,0]){
        source.evaluate(motion.value,seconds);
        compare(rig.capture(),sampleCombatClip(B,clip,seconds));
        assert.deepEqual(root(),host);assert.deepEqual(b.rig.capture(),partner);
      }
    }
    assert.throws(()=>source.evaluate("combat:punching-2",0),/Unknown catalog clip/);
    const id="combat:punch",seconds=.3,arm=rig.names.indexOf("LeftArm");
    source.evaluate(id,seconds);const baseline=rig.capture();rig.fk.LeftArm=[20,0,0];
    source.evaluate(id,seconds);assert.notDeepEqual(rig.capture()[arm],baseline[arm]);
    rig.fk={};source.evaluate(id,seconds);assert.deepEqual(rig.capture(),baseline);
    rig.snapControls();
    rig.controls.get("LeftHand").position.x+=.1;rig.weights.LeftHand=1;
    source.evaluate(id,seconds);assert.notDeepEqual(rig.capture(),baseline);
    rig.resetOffsets();
    const frames=[];
    for(let tick=0;tick<=Math.ceil(source.duration(id)*60-1e-8);tick++){
      source.evaluate(id,tick/60);frames.push({tick,pose:rig.capture()});
    }
    const replay=validateReplay({format:"scriptfighter.pose-replay/v1",tickRate:60,joints:rig.names,frames},rig.names);
    for(const tick of [0,Math.floor(frames.length/2),frames.length-1]){
      rig.apply(replayPose(B,replay,tick));
      compare(rig.capture(),sampleCombatClip(B,catalog.clips.punch,tick/60));
    }
    assert.deepEqual(root(),host);assert.deepEqual(b.rig.capture(),partner);
    assert.deepEqual([...rig.clips.keys()],nativeIds);
    assert.equal(JSON.stringify(catalog),original);
  }finally{engine.dispose();}
});
