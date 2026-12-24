import assert from "node:assert/strict";
import B from "babylonjs";
import Havok from "@babylonjs/havok";
import {createDuet} from "../src/duet-rig.mjs";
import {worldPosition} from "../src/rig.mjs";
import {sampleCombatClip,applyCombatRotations,validateCombatClips} from "../src/combat-clips.mjs";
import {VISUAL_HIT_REGIONS} from "../src/visual-hit-cue.mjs";

Deno.test("all OnHit regions remain bounded and recover on independently moving actors with changing authored targets",async()=>{
  const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
  await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
  const hk=await Havok({wasmBinary:await Deno.readFile("node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm")});
  scene.enablePhysics(new B.Vector3(0,-9.81,0),new B.HavokPlugin(true,hk));
  const data=JSON.parse(await Deno.readTextFile("assets/animations/combat-preview.json"));
  const demo=createDuet(B,scene,{combatData:data}),pe=scene.getPhysicsEngine();
  demo.enable({observers:false});demo.setPreset("onhit");demo.setContact(false);
  const clips=validateCombatClips(data,demo.actors[0].rig.names);
  const regions=Object.keys(VISUAL_HIT_REGIONS);
  const mask=()=>[...demo.playerBodies.map(b=>[b.shape.filterMembershipMask,b.shape.filterCollideMask]),...demo.actors.flatMap(a=>a.ragdoll.items.map(b=>[b.shape.filterMembershipMask,b.shape.filterCollideMask]))];
  const initialMasks=mask(),bodyCount=pe.getBodies().length,proxyCount=demo.actors.reduce((n,a)=>n+a.ragdoll.items.length,0),jointCount=demo.actors.reduce((n,a)=>n+a.ragdoll.links.length,0);
  assert.equal(proxyCount,26);assert.equal(jointCount,22);assert.equal(demo.playerBodies.length,2);
  const step=()=>{demo.beforeStep();pe._step(1/60);demo.afterStep();};
  const cue=(id,region,i)=>({id,region,intensity:1,directionWorld:[i?1:-1,.1,.2]});
  const pose=(i)=>{
    const frac=Math.min(1,i/76);
    for(const [j,actor] of demo.actors.entries()){
      const sign=j?1:-1;
      const pos=new B.Vector3(sign*(.85-.15*frac),0,sign*.15*frac);
      demo.setPlayerBodyTransform(j,pos,B.Quaternion.RotationAxis(B.Axis.Y,-sign*(Math.PI/2+.24*frac)));
      applyCombatRotations(actor.rig,sampleCombatClip(B,clips.punch,frac*.7));
    }
  };
  const maxes={visualDeviation:0,bodyError:0,rootError:0,recoveryDifference:0};
  const results=[];
  for(const [index,region] of regions.entries()){
    const pair=[region,regions[(index+3)%regions.length]];
    let baseline;
    for(const hit of [false,true]){
      demo.reset();demo.setVisualHitOptions({animation:true,impulse:true,slack:true});
      for(let warm=0;warm<60;warm++){pose(0);step();}
      const saw=[false,false],recover=[false,false],coalesced=[0,0],maxError=[0,0],finishedAt=[null,null];
      for(let i=0;i<180;i++){
        pose(i);
        if(hit&&i===25)for(const [j,actor] of demo.actors.entries()){
          assert.ok(demo.onHit(actor.name,cue(1,pair[j],j)).ok);
          assert.equal(demo.onHit(actor.name,cue(1,pair[j],j)).ok,false);
        }
        if(hit&&[27,28,30,39].includes(i))for(const [j,actor] of demo.actors.entries()){
          assert.ok(demo.onHit(actor.name,cue(i,pair[(j+1)%2],j)).ok);
        }
        const source=demo.actors.map(a=>a.rig.capture());
        step();
        assert.deepEqual(demo.actors.map(a=>a.rig.capture()),source,"visual effects must not alter source pose");
        assert.deepEqual(mask(),initialMasks,"visual layers must stay isolated");
        assert.equal(pe.getBodies().length,bodyCount);
        for(const [j,actor] of demo.actors.entries()){
          const sample=demo.playerBodySamples()[j],status=demo.visualHitStatus(actor.name);
          const f=Math.min(1,i/76),sign=j?1:-1,expected=new B.Vector3(sign*(.85-.15*f),0,sign*.15*f);
          maxes.bodyError=Math.max(maxes.bodyError,B.Vector3.Distance(sample.body,expected));
          maxes.rootError=Math.max(maxes.rootError,B.Vector3.Distance(sample.body,sample.root));
          if(status.visualReactionActive){
            assert.ok(hit);assert.equal(status.region,pair[j]);
            saw[j] ||= status.impulseApplied;
            recover[j] ||= status.reactionPhase==="recovery";
            coalesced[j]=Math.max(coalesced[j],status.coalescedCount);
          }else if(hit&&saw[j]&&finishedAt[j]===null)finishedAt[j]=i;
          for(const [key,ref] of actor.rig.nodes){
            const vis=actor.ragdoll.visual.get(key);
            assert.ok(vis.position.equals(ref.position),"bone length/local translation invariant");
            const a=worldPosition(vis),b=worldPosition(ref);
            assert.ok(a.asArray().every(Number.isFinite));
            assert.ok(vis.rotationQuaternion.asArray().every(Number.isFinite));
            maxError[j]=Math.max(maxError[j],B.Vector3.Distance(a,b));
          }
          for(const proxy of actor.ragdoll.items){
            assert.ok(proxy.body.getLinearVelocity().asArray().every(Number.isFinite));
            assert.ok(proxy.body.getAngularVelocity().asArray().every(Number.isFinite));
          }
        }
      }
      maxes.visualDeviation=Math.max(maxes.visualDeviation,...maxError);
      const final=demo.actors.map(a=>[...a.rig.nodes.keys()].map(k=>worldPosition(a.ragdoll.visual.get(k))));
      if(!hit)baseline=final;
      else{
        assert.deepEqual(saw,[true,true]);assert.deepEqual(recover,[true,true]);
        assert.deepEqual(coalesced,[4,4]);
        for(const j of [0,1]){
          assert.ok(finishedAt[j]>=65&&finishedAt[j]<=70,"repeated cues cannot extend fixed reaction window");
          assert.equal(demo.visualHitStatus(demo.actors[j].name).visualReactionActive,false);
          assert.equal(demo.visualHitStatus(demo.actors[j].name).pendingId,null);
        }
        const delta=Math.max(...final.flatMap((xs,j)=>xs.map((x,k)=>B.Vector3.Distance(x,baseline[j][k]))));
        maxes.recoveryDifference=Math.max(maxes.recoveryDifference,delta);
        results.push({regions:pair,maxVisualMetres:maxError,settledDeltaMetres:delta,finishedAt});
      }
    }
  }
  console.log("OnHit stress region pairs / metrics",JSON.stringify({results,maxes,bodyCount,proxyCount,jointCount}));
  assert.ok(maxes.visualDeviation<.35,"bounded visual/source deviation");
  assert.ok(maxes.bodyError<.002&&maxes.rootError<1e-6,"host position remains authoritative");
  assert.ok(maxes.recoveryDifference<.02,"settled pose returns to the latest animated baseline");
  assert.ok(demo.onHit("A",cue(100,"head",0)).ok);step();assert.equal(demo.visualHitStatus("A").visualReactionActive,true);
  demo.reset();assert.equal(demo.visualHitStatus("A").visualReactionActive,false);
  assert.equal(demo.visualHitStatus("A").pendingId,null);
  // Run a distinct authored-preview workload with real cosmetic peer contacts
  // enabled, all regions cycled and both actors changing animation together.
  demo.setPreset("authored");demo.setContact(true);
  const contactMasks=mask();let contactPeak=0,contactDeviation=0,accepted=0;
  for(let i=0;i<600;i++){
    demo.pose((i%360)/360,1.13,.03);
    if(i%60===10)for(const [j,actor] of demo.actors.entries()){
      assert.ok(demo.onHit(actor.name,cue(i,regions[(Math.floor(i/60)+j)%regions.length],j)).ok);accepted++;
    }
    const source=demo.actors.map(x=>x.rig.capture());step();
    assert.deepEqual(demo.actors.map(x=>x.rig.capture()),source);
    assert.deepEqual(mask(),contactMasks);assert.equal(pe.getBodies().length,bodyCount);
    contactPeak=Math.max(contactPeak,demo.state.pairEvents);
    for(const [j,a] of demo.actors.entries()){
      const sample=demo.playerBodySamples()[j];
      assert.ok(B.Vector3.Distance(sample.body,sample.root)<1e-6);
      for(const [key,ref] of a.rig.nodes){
        const vis=a.ragdoll.visual.get(key),v=worldPosition(vis);
        assert.ok(v.asArray().every(Number.isFinite)&&vis.rotationQuaternion.asArray().every(Number.isFinite));
        assert.ok(vis.position.equals(ref.position));
        contactDeviation=Math.max(contactDeviation,B.Vector3.Distance(v,worldPosition(ref)));
      }
    }
  }
  console.log("Authored contact workload",JSON.stringify({accepted,contactPeak,contactDeviation}));
  assert.equal(accepted,20);assert.ok(contactPeak>0);assert.ok(contactDeviation<.8);
  demo.reset();assert.ok(demo.onHit("B",cue(1,"torso",1)).ok);for(let i=0;i<5;i++)step();assert.equal(demo.visualHitStatus("B").visualReactionActive,true);
  demo.dispose();assert.equal(pe.getBodies().length,0);assert.equal(demo.visualHitStatus("B").visualReactionActive,false);
  engine.dispose();
});
