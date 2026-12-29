import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {bindLabActor} from "../src/lab-actor-binding.mjs";
import {ActiveVisualRagdoll,BOXING_GLOVE_RADIUS} from "../src/actor/active-visual-ragdoll.mjs";
import {createBoxingGloves} from "../src/actor/boxing-gloves.mjs";
import {createDuet} from "../src/duet-rig.mjs";
import {headSphere} from "../src/head-clearance.mjs";
import {COMPACT_HEAD_SCALE,COMPACT_HEAD_RADIUS} from "../src/actor/head-clearance-profile.mjs";
import {createSoloClipSource,loadCombatCatalog,soloClipGroups} from "../src/combat-clips.mjs";
import {createColliderDebug} from "../src/collider-debug.mjs";
import {worldPosition} from "../src/rig.mjs";

async function sceneFixture(){
 const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
 await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
 return {engine,scene};
}
function sampleHead(a){
 const head=a.rig.nodes.get("Head"),pivot=worldPosition(head),result=[];
 for(const m of a.meshes){
  m.skeleton.prepare(true);const p=m.getPositionData(true,false),idx=m.getVerticesData(B.VertexBuffer.MatricesIndicesKind),w=m.getVerticesData(B.VertexBuffer.MatricesWeightsKind);
  const keys=m.skeleton.bones.map(b=>b.name),ids=new Set(keys.map((n,i)=>n.endsWith("Head")||n.endsWith("HeadTop_End")?i:-1).filter(i=>i>=0));
  const mw=m.computeWorldMatrix(true);
  for(let i=0;i<p.length/3;i++){
   let weight=0;for(let j=0;j<4;j++)if(ids.has(idx[4*i+j]))weight+=w[4*i+j];
   if(weight>.7)result.push({mesh:m.name,id:i,weight,world:B.Vector3.TransformCoordinates(B.Vector3.FromArray(p,3*i),mw),pivot});
  }
 }
 return result;
}
Deno.test("compact head scales body and face skin about head joint while source poses and round glove slot parents remain independent",async()=>{
 const {engine,scene}=await sceneFixture();const a=bindLabActor(B,scene,"Solo");a.rig.resetOffsets();a.rig.evaluate("Bind pose",0);
 const old=sampleHead(a),capture=a.rig.capture(),root=a.root.position.clone();
 const rag=new ActiveVisualRagdoll(B,scene,a.rig,{skeletons:a.skeletons,boneKeys:a.boneKeys,compactHead:true});
 const gloves=createBoxingGloves(B,scene,"Solo",rag,"#214F9B");gloves.setView("target");gloves.setBoth(true);
 try{
  rag.syncSkinAppearance();const reduced=sampleHead(a);assert.equal(reduced.length,old.length);
  const sphere=headSphere(B,{rig:a.rig,ragdoll:rag},false),fullErrors=[],radius=[];
  for(let i=0;i<old.length;i++){
   assert.equal(old[i].id,reduced[i].id);assert.equal(old[i].mesh,reduced[i].mesh);
   if(old[i].weight>.9999){
    const expected=old[i].pivot.add(old[i].world.subtract(old[i].pivot).scale(COMPACT_HEAD_SCALE));
    fullErrors.push(B.Vector3.Distance(expected,reduced[i].world));
   }
   radius.push(B.Vector3.Distance(reduced[i].world,sphere.center));
  }
  console.log("Compact skin fit",{selected:reduced.length,fullWeight:fullErrors.length,maxShrinkError:Math.max(...fullErrors),p95:radius.sort((a,b)=>a-b)[Math.floor(radius.length*.95)],maxFitRadius:Math.max(...radius),sphereRadius:sphere.radius});
  assert.ok(fullErrors.length>1000);assert.ok(Math.max(...fullErrors)<.002,"skin head scale is actually 80% of original");
  assert.ok(Math.max(...radius)<=sphere.radius+.02,"sphere encloses nearly all head-weighted vertices");
  assert.equal(sphere.radius,COMPACT_HEAD_RADIUS);assert.deepEqual(a.rig.capture(),capture);assert.ok(a.root.position.equals(root));
  const catalog=await loadCombatCatalog(a.rig.names,async url=>JSON.parse(await Deno.readTextFile(new URL(url))));
  const source=createSoloClipSource(a.rig,catalog),groups=soloClipGroups(source,a.rig,true);
  let clips=0,samples=0;
  for(const g of groups)for(const clip of g.options){
   const dur=clip.value==="Bind pose"?1:source.duration(clip.value);
   for(const time of [0,dur*.45,dur*.95]){
    source.evaluate(clip.value,time);const before=a.rig.capture();rag.syncSkinAppearance();gloves.sync();
    for(const slot of gloves.snapshot()){
     assert.equal(slot.radius,BOXING_GLOVE_RADIUS);const anchor=scene.getTransformNodeByName("Solo boxing glove "+slot.hand);
     assert.equal(anchor.parent,a.rig.nodes.get(slot.hand));
     assert.ok(B.Vector3.Distance(worldPosition(anchor),worldPosition(a.rig.nodes.get(slot.hand)))<1e-6);
     assert.ok(B.Vector3.Distance(B.Vector3.FromArray(slot.sourceCenter),B.Vector3.FromArray(slot.displayedCenter))<1e-5);
     assert.ok(scene.getMeshByName("Solo padded "+slot.hand).isEnabled());
    }
    assert.deepEqual(a.rig.capture(),before);samples++;
   }
   clips++;
  }
  console.log("All Solo clip attachments",{clips,samples});
  assert.ok(clips>=23); 
 }finally{gloves.dispose();rag.dispose();assert.ok(a.skeletons.every(sk=>sk.bones.every(b=>b.getTransformNode()===a.rig.nodes.get(a.boneKeys.get(b)))));engine.dispose();}
});

Deno.test("compact head follower, dynamic sphere and authoritative source head hitbox share the same fitted geometry",async()=>{
 const {engine,scene}=await sceneFixture(),hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
 scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
 const demo=createDuet(B,scene,{combatData:JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json")),compactHead:true,persistentGloves:true});
 demo.enable({observers:false});demo.setPreset("interaction");demo.setPhysicalHeadContact(true);
 const pe=scene.getPhysicsEngine(),debug=createColliderDebug(B,scene);
 try{
  const ticks=demo.interactionStatus().durationTicks;let maxRootError=0;
  for(let tick=0;tick<ticks;tick++){
   demo.pose(tick/ticks);demo.emitInteractionCue(tick);
   const before=demo.actors.map(x=>x.rig.capture());
   for(const [i,a] of demo.actors.entries()){
    const s=headSphere(B,a),head=demo.playerHitboxSnapshots()[i].shapes.find(s=>s.id==="head");
    assert.equal(head.kind,"sphere");assert.equal(head.radius,COMPACT_HEAD_RADIUS);assert.equal(s.radius,head.radius);
    assert.ok(B.Vector3.Distance(B.Vector3.FromArray(head.center),s.center)<1e-6);
    assert.equal(a.ragdoll.visualShape("Head").radius,COMPACT_HEAD_RADIUS);
    if(tick===0){
     demo.setPlayerHitboxActive(a.name,true);
     assert.ok(demo.queryPlayerHitboxes(demo.actors[1-i].name,a.name,{center:head.center,radius:.001}).some(h=>h.segmentId==="head"));
     demo.setPlayerHitboxActive(a.name,false);
    }
   }
   demo.beforeStep();pe._step(1/60);demo.afterStep();
   assert.deepEqual(demo.actors.map(x=>x.rig.capture()),before);
   for(const s of demo.playerBodySamples())maxRootError=Math.max(maxRootError,B.Vector3.Distance(s.body,s.root));
   assert.ok(demo.gloveStatus().slots.every(x=>x.physicalCenter?.every(Number.isFinite)));
  }
  const h=demo.physicalHeadStatus();assert.equal(h.radius,COMPACT_HEAD_RADIUS);assert.ok(h.events>0);assert.ok(maxRootError<1e-6);
  debug.sync(demo.actors,demo.playerBodies,demo.playerHitboxSnapshots());
  assert.equal(scene.getMeshByName("HITBOX_DEBUG_A:head").getBoundingInfo().boundingSphere.radius,scene.getMeshByName("A_DEBUG_Head").getBoundingInfo().boundingSphere.radius);
  for(const preset of ["press","gloveClash","sweep","torso","sparring","authored","playerbody","movement","onhit","hitquery","clips","interaction"]){
   demo.setPreset(preset);assert.equal(demo.gloveStatus().slots.length,4);for(const slot of demo.gloveStatus().slots)assert.equal(slot.radius,BOXING_GLOVE_RADIUS);
  }
  demo.setGlovesEquipped(false);demo.setPreset("clips");assert.equal(demo.gloveStatus().slots.length,0);demo.setGlovesEquipped(true);
  console.log("Compact head native and host fit",{ticks,maxRootError,headContacts:h.events,headRadius:h.radius});
 }finally{debug.dispose();demo.dispose();assert.equal(pe.getBodies().length,0);engine.dispose();}
});
