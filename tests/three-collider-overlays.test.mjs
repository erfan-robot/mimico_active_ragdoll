import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet,AUTHORED_DURATION} from "../src/duet-rig.mjs";
import {createColliderDebug} from "../src/collider-debug.mjs";

Deno.test("all eight three-layer display combinations are render-only and preserve the actual host-hit trace",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const combatData=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
  const demo=createDuet(B,scene,{combatData});demo.enable({observers:false});demo.setPreset("hitquery");
  const pe=scene.getPhysicsEngine(),count=pe.getBodies().length,debug=createColliderDebug(B,scene),traces=[];
  let checks=0,steps=0;
  const native=()=>({
    source:demo.actors.map(x=>x.rig.capture()),
    bodies:[...demo.playerBodies,...demo.actors.flatMap(a=>a.ragdoll.items)].map(x=>[x.node.position.asArray(),x.node.rotationQuaternion.asArray(),x.body.getLinearVelocity().asArray(),x.body.getAngularVelocity().asArray(),x.shape.filterMembershipMask,x.shape.filterCollideMask]),
    hitboxes:demo.playerHitboxSnapshots(),state:demo.hitQueryStatus(),visual:demo.actors.map(a=>demo.visualHitStatus(a.name)),count:pe.getBodies().length
  });
  const visibility=bits=>({playerBody:!!(bits&1),hitbox:!!(bits&2),ragdoll:!!(bits&4)});
  const durationTicks=Math.round(AUTHORED_DURATION*60);
  for(const cycle of [false,true]){
    demo.reset();const trace=[];
    for(let tick=0;tick<durationTicks;tick++){
      demo.pose(tick/durationTicks,1.13,0);
      const event=demo.stepHitQuery(tick);
      const snapshots=demo.playerHitboxSnapshots(),status=demo.hitQueryStatus();
      debug.sync(demo.actors,demo.playerBodies,snapshots);
      const cues=status.accepted.filter(e=>{const s=demo.visualHitStatus(e.actorId);return s.pendingId===e.cue.id||(s.visualReactionActive&&s.cueId===e.cue.id);});
      debug.syncHitContacts(cues);
      if(tick===21||tick===153){
        assert.ok(event);const before=native();
        const active=status.activeWindow,hand=snapshots.find(s=>s.actorId===active.sourceActorId).shapes.find(s=>s.id==="rightHand");
        const query={center:hand.a.map((v,i)=>(v+hand.b[i])*.5),radius:hand.radius};
        const hits=demo.queryPlayerHitboxes(active.sourceActorId,active.targetActorId,query);
        const hitbox=scene.getMeshByName("HITBOX_DEBUG_"+active.targetActorId+":leftUpperArm");
        const shape=snapshots.find(s=>s.actorId===active.targetActorId).shapes.find(s=>s.id==="leftUpperArm");
        assert.ok(B.Vector3.Distance(hitbox.position,B.Vector3.FromArray(shape.a.map((v,i)=>(v+shape.b[i])*.5)))<1e-6);
        assert.equal(hitbox.material.name,"Hitbox active");assert.equal(hitbox.isPickable,false);
        for(let bits=0;bits<8;bits++){
          const v=visibility(bits);debug.setVisibility(v);
          assert.deepEqual(debug.counts(),{playerBody:2,hitbox:34,ragdoll:26,shownPlayerBody:v.playerBody?2:0,shownHitbox:v.hitbox?34:0,shownRagdoll:v.ragdoll?26:0,shownHitContacts:v.hitbox?1:0});
          assert.deepEqual(native(),before,"all eight toggle combinations are read-only");
          assert.deepEqual(demo.queryPlayerHitboxes(active.sourceActorId,active.targetActorId,query),hits);
          assert.deepEqual(scene.getMeshByName("HIT_QUERY_POINT_"+event.actorId).position.asArray(),event.cue.contact.pointWorld);
          checks++;
        }
      }
      debug.setVisibility(visibility(cycle?tick%8:0));
      demo.beforeStep();pe._step(1/60);demo.afterStep();steps++;
      assert.equal(pe.getBodies().length,count);
      trace.push({event:event?{id:event.cue.id,target:event.actorId,region:event.cue.region,contact:event.cue.contact}:null,
        host:demo.playerBodySamples().map(s=>s.body.asArray().map(x=>Math.round(x*1e5)||0)),
        reception:demo.actors.map(a=>{const s=demo.visualHitStatus(a.name);return [s.cueId,s.reactionPhase,s.impulseApplied,s.progress];})});
    }
    traces.push(trace);
    assert.equal(demo.hitQueryStatus().accepted.length,2);
  }
  assert.deepEqual(traces[0],traces[1]);
  demo.setPreset("sparring");debug.sync(demo.actors,demo.playerBodies,demo.playerHitboxSnapshots());debug.syncHitContacts([]);
  assert.equal(debug.counts().hitbox,0);assert.equal(debug.counts().playerBody,0);
  debug.dispose();assert.equal(debug.counts().ragdoll,0);assert.equal(scene.meshes.filter(m=>m.name.startsWith("HITBOX_DEBUG_")||m.name.startsWith("HIT_QUERY_")).length,0);
  demo.dispose();assert.equal(pe.getBodies().length,0);
  console.log("Three-layer proof:",{checks,steps,events:traces[0].filter(x=>x.event).length});
  engine.dispose();
});
