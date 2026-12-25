import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {resolvePlayerBodyMovementPair,LAB_PLAYER_CAPSULE} from "../src/lab-player-body.mjs";
import {createColliderDebug} from "../src/collider-debug.mjs";
import {LAYERS} from "../src/active-ragdoll.mjs";

Deno.test("grounded host capsules sweep to first contact rather than tunnel",()=>{
  const start=[[-1,0,0],[1,0,0]],cross=[[1,0,0],[-1,0,0]];
  const hit=resolvePlayerBodyMovementPair(start,cross);
  assert.ok(Math.abs(hit.fraction-.35)<1e-10);
  assert.ok(Math.abs(hit.positions[1][0]-hit.positions[0][0]-.6)<1e-10);
  assert.equal(resolvePlayerBodyMovementPair(hit.positions,cross).fraction,0);
  assert.equal(resolvePlayerBodyMovementPair(hit.positions,start).fraction,1);
  assert.deepEqual(resolvePlayerBodyMovementPair(start,[[0,0,1],[2,0,1]]).positions,[[0,0,1],[2,0,1]]);
  const pass=[[-1,0,0],[1,0,.61]],end=[[1,0,0],[-1,0,.61]];
  assert.deepEqual(resolvePlayerBodyMovementPair(pass,end).positions,end);
  const oblique=resolvePlayerBodyMovementPair([[-1,0,0],[1,0,.3]],[[1,0,0],[-1,0,.3]]);
  assert.ok(Math.abs(Math.hypot(oblique.positions[0][0]-oblique.positions[1][0],.3)-.6)<1e-10);
  assert.throws(()=>resolvePlayerBodyMovementPair([[0,0,0],[0,0,0]],start),/interpenetrating/);
  assert.throws(()=>resolvePlayerBodyMovementPair(start,[[1,1,0],[-1,0,0]]),/grounded/);
  assert.throws(()=>resolvePlayerBodyMovementPair(start,[[NaN,0,0],[-1,0,0]]),/finite/);
  assert.deepEqual(start,[[-1,0,0],[1,0,0]]);
});

Deno.test("native movement preview holds host separation despite cosmetic contact and debug visibility",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const combatData=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
  const demo=createDuet(B,scene,{combatData});demo.enable({observers:false});
  const pe=scene.getPhysicsEngine(),debug=createColliderDebug(B,scene);
  demo.setPreset("movement");
  debug.sync(demo.actors,demo.playerBodies);
  const count=pe.getBodies().length, traces=[];
  let minGap=Infinity,maxRootError=0,maxHostError=0,stopped=0,contacts=0;
  for(const on of [true,false]){
    demo.reset();demo.setContact(on);
    debug.setVisibility({playerBody:on,ragdoll:on});
    assert.equal(debug.counts().shownPlayerBody,on?2:0);
    const trace=[];
    for(let i=0;i<=240;i++){
      demo.pose(i/240,1.13,0);
      const positions=demo.state.movement.positions;
      if(demo.state.movement.fraction<1)stopped++;
      const source=demo.actors.map(x=>x.rig.capture());
      if(i===90)demo.actors[0].ragdoll.nudge();
      demo.beforeStep();pe._step(1/60);demo.afterStep();
      assert.equal(pe.getBodies().length,count);
      assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source);
      const samples=demo.playerBodySamples();
      const distance=B.Vector3.Distance(samples[0].body,samples[1].body);
      minGap=Math.min(minGap,distance);
      assert.ok(distance>=2*LAB_PLAYER_CAPSULE.radius-.00001,"native capsules cannot pass through");
      assert.ok(samples[0].body.x<samples[1].body.x,"actors retain their sides");
      for(const [j,s] of samples.entries()){
        const hostError=B.Vector3.Distance(s.body,B.Vector3.FromArray(positions[j]));
        const rootError=B.Vector3.Distance(s.root,s.body);
        maxHostError=Math.max(maxHostError,hostError);maxRootError=Math.max(maxRootError,rootError);
        assert.ok(hostError<.00001);assert.ok(rootError<1e-6);
        assert.ok(Math.abs(s.body.y)<.00001,"grounded world plane unchanged");
        const p=demo.playerBodies[j];
        assert.equal(p.shape.filterMembershipMask,LAYERS.GAMEPLAY);
        assert.equal(p.shape.filterCollideMask,LAYERS.GAMEPLAY_WORLD);
      }
      trace.push(samples.map(s=>s.body.asArray().map(x=>Math.round(x*1e5)||0)));
    }
    if(on)contacts=demo.state.pairEvents;else assert.equal(demo.state.pairEvents,0);
    traces.push(trace);
  }
  assert.deepEqual(traces[0],traces[1]);
  assert.ok(stopped>100);
  assert.ok(contacts>0,"visual collision response exercised");
  // No dependency on previous playback samples when scrubbing.
  demo.pose(.5,1.13,.2);const midpoint=demo.state.movement.positions;
  demo.pose(.99,1.13,.2);demo.pose(.5,1.13,.2);
  assert.deepEqual(demo.state.movement.positions,midpoint);
  debug.dispose();demo.dispose();assert.equal(pe.getBodies().length,0);
  console.log("PlayerBody movement proof:",{minGap,maxRootError,maxHostError,stopped,contacts});
  engine.dispose();
});
