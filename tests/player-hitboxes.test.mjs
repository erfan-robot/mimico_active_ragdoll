import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {createPlayerHitboxRig,PLAYER_HIT_QUERY,PLAYER_HITBOX_PROFILE} from "../src/player-hitboxes.mjs";
import {LAYERS} from "../src/active-ragdoll.mjs";
import {VISUAL_HIT_REGIONS} from "../src/visual-hit-cue.mjs";
import {worldPosition} from "../src/rig.mjs";

const midpoint=s=>s.a.map((v,i)=>(v+s.b[i])*.5);
const qpos=(B,shape)=>B.Vector3.FromArray(midpoint(shape));
Deno.test("query-only host hitboxes track source segments without allocating physics or visual objects",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const combatData=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
  const demo=createDuet(B,scene,{combatData});demo.enable({observers:false});
  const pe=scene.getPhysicsEngine(),baseline=pe.getBodies().length,nodes=scene.transformNodes.length,meshes=scene.meshes.length;
  const [a,b]=demo.actors;
  assert.equal(PLAYER_HIT_QUERY&Object.values(LAYERS).reduce((a,b)=>a|b,0),0);
  assert.throws(()=>createPlayerHitboxRig({actorId:"",root:a.root,joints:a.rig.nodes}),/binding/);
  assert.throws(()=>createPlayerHitboxRig({actorId:"A",root:a.root,joints:b.rig.nodes}),/source segment/);
  const duplicate=new Map(a.rig.nodes);duplicate.set("Head",duplicate.get("Neck"));
  assert.throws(()=>createPlayerHitboxRig({actorId:"A",root:a.root,joints:duplicate}),/duplicate/);
  const own=createPlayerHitboxRig({actorId:"A",root:a.root,joints:a.rig.nodes});
  const ownBefore=own.snapshot();
  assert.equal(ownBefore.shapes.length,17);
  assert.equal(new Set(ownBefore.shapes.map(s=>s.id)).size,17);
  assert.deepEqual(new Set(ownBefore.shapes.map(s=>s.region)),new Set(Object.keys(VISUAL_HIT_REGIONS)));
  assert.equal(ownBefore.active,false);
  assert.throws(()=>own.setActive("true"),/boolean/);
  own.setActive(true);
  const head=ownBefore.shapes.find(s=>s.id==="head");
  assert.deepEqual(own.querySphere({actorId:"B",layer:PLAYER_HIT_QUERY,center:midpoint(head),radius:.01})[0].region,"head");
  const axis=B.Vector3.FromArray(head.b).subtract(B.Vector3.FromArray(head.a)).normalize();
  const perpendicular=B.Vector3.Cross(axis,Math.abs(axis.x)<.8?B.Axis.X:B.Axis.Z).normalize();
  const outside=qpos(B,head).add(perpendicular.scale(head.radius+.02));
  const edge=own.querySphere({actorId:"B",layer:PLAYER_HIT_QUERY,center:outside.asArray(),radius:.03}).find(h=>h.segmentId==="head");
  assert.ok(edge);
  assert.ok(Math.abs(B.Vector3.Distance(B.Vector3.FromArray(edge.pointWorld),outside)-.02)<1e-6);
  assert.ok(!own.querySphere({actorId:"B",layer:PLAYER_HIT_QUERY,center:outside.asArray(),radius:.01}).some(h=>h.segmentId==="head"));
  const local=a.rig.nodes.get("LeftForeArm").position.clone();
  a.rig.nodes.get("LeftForeArm").position.scaleInPlace(2);
  assert.throws(()=>own.snapshot(),/length changed/);
  a.rig.nodes.get("LeftForeArm").position.copyFrom(local);
  own.dispose();own.dispose();assert.throws(()=>own.snapshot(),/disposed/);
  assert.equal(pe.getBodies().length,baseline);assert.equal(scene.transformNodes.length,nodes);assert.equal(scene.meshes.length,meshes);

  demo.setPreset("playerbody");
  const count=pe.getBodies().length,hostNodes=scene.transformNodes.length,hostMeshes=scene.meshes.length;
  assert.equal(count,baseline+2);assert.equal(hostNodes,nodes+2);assert.equal(hostMeshes,meshes);
  assert.equal(demo.playerHitboxSnapshots().length,2);
  const trace=[];
  const nativeState=()=>[...demo.playerBodies,...demo.actors.flatMap(a=>a.ragdoll.items)].map(x=>[
    x.node.position.asArray(),x.node.rotationQuaternion.asArray(),x.body.getLinearVelocity().asArray(),x.body.getAngularVelocity().asArray()]);
  let candidates=0,steps=0,maxEndpointError=0,readOnlyChecks=0;
  // Same host motion twice, with queries active/inactive. Compare native
  // positions and velocities immediately around each query: native dynamics
  // can diverge after resets, independently of queries.
  for(const active of [true,false]){
    demo.reset();demo.setContact(true);
    demo.setPlayerHitboxActive("B",active);
    const samples=[];
    for(let i=0;i<120;i++){
      demo.pose(i/119,1.13,.1);
      const snapshots=demo.playerHitboxSnapshots();
      const target=snapshots[1];
      assert.equal(target.active,active);
      assert.equal(snapshots[0].active,false);
      for(const [j,shot] of snapshots.entries())for(const s of shot.shapes){
        const def=PLAYER_HITBOX_PROFILE.find(x=>x.id===s.id),actor=demo.actors[j];
        const from=worldPosition(actor.rig.nodes.get(def.from)),to=worldPosition(actor.rig.nodes.get(def.to));
        maxEndpointError=Math.max(maxEndpointError,B.Vector3.Distance(from,B.Vector3.FromArray(s.a)),B.Vector3.Distance(to,B.Vector3.FromArray(s.b)));
        assert.equal(s.actorId,actor.name);assert.equal(s.layer,PLAYER_HIT_QUERY);
        assert.ok(Object.isFrozen(s)&&Object.isFrozen(s.a));
      }
      const chest=target.shapes.find(s=>s.id==="chest");
      const query={center:midpoint(chest),radius:.01};
      const nativeBefore=nativeState(),source=demo.actors.map(x=>x.rig.capture());
      const hits=demo.queryPlayerHitboxes("A","B",query);
      if(active){
        assert.ok(hits.some(h=>h.segmentId==="chest"&&h.region==="torso"));
        for(const h of hits)assert.ok(B.Vector3.Distance(B.Vector3.FromArray(h.pointWorld),B.Vector3.FromArray(query.center))<=query.radius+1e-8);
        candidates+=hits.length;
      }else assert.equal(hits.length,0);
      assert.deepEqual(demo.queryPlayerHitboxes("B","B",query),[]);
      assert.deepEqual(demo.queryPlayerHitboxes("ghost","B",query),[]);
      assert.deepEqual(demo.queryPlayerHitboxes("A","ghost",query),[]);
      assert.deepEqual(demo.queryPlayerHitboxes("A","B",{...query,layer:LAYERS.VISUAL}),[]);
      assert.deepEqual(demo.queryPlayerHitboxes("A","B",{...query,layer:LAYERS.GAMEPLAY}),[]);
      assert.deepEqual(demo.queryPlayerHitboxes("A","B",{center:[50,0,50],radius:.05}),[]);
      assert.deepEqual(nativeState(),nativeBefore,"queries cannot move or impart velocity to native bodies");
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source);readOnlyChecks++;
      if(i===35)demo.actors[1].ragdoll.nudge();
      demo.beforeStep();pe._step(1/60);demo.afterStep();
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source);
      assert.equal(pe.getBodies().length,count);assert.equal(scene.transformNodes.length,hostNodes);assert.equal(scene.meshes.length,hostMeshes);
      assert.ok(pe.getBodies().every(body=>!body.shape||!(body.shape.filterMembershipMask&PLAYER_HIT_QUERY)&&!(body.shape.filterCollideMask&PLAYER_HIT_QUERY)));
      const round=p=>p.asArray().map(x=>Math.round(x*1e5)||0);
      samples.push(demo.playerBodySamples().map(s=>round(s.body)));
      steps++;
    }
    trace.push(samples);
  }
  assert.deepEqual(trace[0],trace[1]);
  assert.equal(maxEndpointError,0);
  demo.setPlayerHitboxActive("B",true);
  const finalShape=demo.playerHitboxSnapshots()[1].shapes.find(s=>s.id==="head");
  assert.ok(demo.queryPlayerHitboxes("A","B",{center:qpos(B,finalShape).asArray(),radius:.01}).some(h=>h.region==="head"));
  assert.throws(()=>demo.queryPlayerHitboxes("A","B",{center:[NaN,0,0],radius:.01}),/invalid host hit query/i);
  demo.reset();assert.ok(demo.playerHitboxSnapshots().every(s=>!s.active));
  demo.setPlayerHitboxActive("B",true);
  demo.setPreset("sparring");assert.deepEqual(demo.playerHitboxSnapshots(),[]);
  assert.equal(pe.getBodies().length,baseline);assert.equal(scene.transformNodes.length,nodes);
  demo.setPreset("playerbody");assert.ok(demo.playerHitboxSnapshots().every(s=>!s.active));
  demo.dispose();assert.equal(pe.getBodies().length,0);assert.deepEqual(demo.playerHitboxSnapshots(),[]);
  console.log("PlayerBody query proof:",{segments:PLAYER_HITBOX_PROFILE.length,steps,candidates,maxEndpointError,readOnlyChecks});
  engine.dispose();
});
