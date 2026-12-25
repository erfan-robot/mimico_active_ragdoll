import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {createColliderDebug} from "../src/collider-debug.mjs";
import {LAYERS} from "../src/active-ragdoll.mjs";

Deno.test("native PlayerBody collider pushes a gameplay-world probe identically with or without cosmetic ragdoll; debug layers do not alter physics",async()=>{
  const data=await Deno.readTextFile("assets/character-lab.babylon"),combatData=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
  const wasmBinary=await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm"),results=[];
  for(const visualEnabled of [true,false]){
    const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
    await B.SceneLoader.AppendAsync("","data:"+data,scene,null,".babylon");
    const hk=await Havok({wasmBinary});
    scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
    const demo=createDuet(B,scene,{combatData});if(visualEnabled)demo.enable({observers:false});demo.setPreset("playerbody");
    const pe=scene.getPhysicsEngine(),host=demo.playerBodies[0];
    const obstacle=new B.TransformNode("Authoritative world probe",scene);
    obstacle.position.set(0,.84,0);
    const witness=new B.PhysicsBody(obstacle,B.PhysicsMotionType.DYNAMIC,false,scene);
    const shape=new B.PhysicsShapeSphere(B.Vector3.Zero(),.18,scene);
    shape.filterMembershipMask=LAYERS.GAMEPLAY_WORLD;
    shape.filterCollideMask=LAYERS.GAMEPLAY;
    witness.shape=shape;witness.setGravityFactor(0);witness.setMassProperties({mass:1});
    witness.setCollisionCallbackEnabled(true);
    let nativeContacts=0,unexpected=0;
    witness.getCollisionObservable().add(ev=>{
      const other=ev.collider===witness?ev.collidedAgainst:ev.collider;
      if(demo.playerBodies.some(x=>x.body===other))nativeContacts++;else unexpected++;
    });
    let overlays;
    if(visualEnabled){
      overlays=createColliderDebug(B,scene);overlays.sync(demo.actors,demo.playerBodies);
      const before=pe.getBodies().length,source=demo.actors.map(x=>x.rig.capture());
      const masks=()=>[...demo.playerBodies.map(x=>[x.shape.filterMembershipMask,x.shape.filterCollideMask]),
        ...demo.actors.flatMap(x=>x.ragdoll.items.map(y=>[y.shape.filterMembershipMask,y.shape.filterCollideMask]))];
      const savedMasks=masks();
      for(const [h,v] of [[false,false],[true,false],[false,true],[true,true],[false,false]]){
        overlays.setVisibility({playerBody:h,ragdoll:v});
        assert.deepEqual(overlays.counts(),{playerBody:2,hitbox:0,ragdoll:26,shownPlayerBody:h?2:0,shownHitbox:0,shownRagdoll:v?26:0,shownHitContacts:0});
        assert.equal(pe.getBodies().length,before);assert.deepEqual(masks(),savedMasks);
        assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source);
      }
    }
    const positionTrace=[];
    for(let i=0;i<180;i++){
      const x=-1.05+1.85*Math.min(1,i/125);
      demo.setPlayerBodyTransform(0,new B.Vector3(x,0,0),B.Quaternion.RotationAxis(B.Axis.Y,Math.PI/2));
      demo.setPlayerBodyTransform(1,new B.Vector3(4,0,0),B.Quaternion.RotationAxis(B.Axis.Y,-Math.PI/2));
      if(visualEnabled&&i===25)demo.actors[0].ragdoll.nudge();
      if(overlays&&i%20===0)overlays.setVisibility({playerBody:i%40===0,ragdoll:i%60===0});
      demo.beforeStep();pe._step(1/60);demo.afterStep();
      positionTrace.push(obstacle.position.asArray());
      assert.ok(B.Vector3.Distance(host.node.position,new B.Vector3(x,0,0))<.002);
    }
    assert.ok(nativeContacts>0,"gameplay capsule must actually contact gameplay-world probe");
    assert.equal(unexpected,0,"no cosmetic contact with authoritative witness");
    assert.ok(obstacle.position.x>.15,"actual native body displacement, not just a layer assertion");
    results.push({visualEnabled,nativeContacts,final:obstacle.position.asArray(),positionTrace});
    if(overlays){demo.setPreset("press");overlays.sync(demo.actors,demo.playerBodies);assert.equal(overlays.counts().playerBody,0);overlays.dispose();assert.equal(overlays.counts().ragdoll,0);}
    demo.dispose();assert.equal(pe.getBodies().length,1);witness.dispose();shape.dispose();obstacle.dispose();assert.equal(pe.getBodies().length,0);
    engine.dispose();
  }
  let maxDifference=0;
  for(let i=0;i<results[0].positionTrace.length;i++){
    maxDifference=Math.max(maxDifference,B.Vector3.Distance(B.Vector3.FromArray(results[0].positionTrace[i]),B.Vector3.FromArray(results[1].positionTrace[i])));
  }
  assert.ok(maxDifference<.001,"native gameplay probe trajectory must match with visual physics on/off");
  console.log("Host collision proof:",results.map(({visualEnabled,nativeContacts,final})=>({visualEnabled,nativeContacts,final})),{maxDifference});
});
