import assert from "node:assert/strict";
import B from "babylonjs";
import {bindLabActor} from "../src/lab-actor-binding.mjs";
import {authorVisualRig as legacyEntry} from "../src/active-ragdoll.mjs";
import {authorVisualRig} from "../src/actor/visual-rig-authoring.mjs";

// Captured from the pre-migration authorVisualRig at ba2b54f with the
// unchanged original scene in both coordinate systems. Every authored
// position, rotation, capsule/sphere, axis, pivot, range and neutral servo
// value is compared (small numeric tolerance across native platforms).
function compare(actual,expected,path="calibration"){
  if(typeof expected==="number"){
    assert.ok(typeof actual==="number"&&Number.isFinite(actual)&&Math.abs(actual-expected)<1e-8,
      `${path}: ${actual} vs ${expected}`);
  }else if(expected!==null&&typeof expected==="object"){
    assert.ok(actual!==null&&typeof actual==="object",path);
    assert.deepEqual(Object.keys(actual),Object.keys(expected),path);
    for(const k of Object.keys(expected))compare(actual[k],expected[k],`${path}.${k}`);
  }else assert.equal(actual,expected,path);
}
Deno.test("typed authoring preserves all original left/right handed proxy metadata and source hierarchy",async()=>{
  assert.equal(legacyEntry,authorVisualRig);
  const sceneText=await Deno.readTextFile("assets/character-lab.babylon"),expected=JSON.parse(await Deno.readTextFile("tests/fixtures/author-rig-calibration.json"));
  for(const rightHanded of [false,true]){
    const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=rightHanded;
    try{
      await B.SceneLoader.AppendAsync("","data:"+sceneText,scene,null,".babylon");
      const a=bindLabActor(B,scene,"A"),sourcePose=a.rig.capture(),sourceParents=[...a.rig.nodes.values()].map(n=>n.parent);
      const baseline=scene.transformNodes.length,physics=scene.getPhysicsEngine();
      const maps=authorVisualRig(B,scene,a.rig,{prefix:"Calibration_",createFloor:rightHanded});
      assert.equal(maps.visualNodes.size,33);
      assert.equal(maps.physicsNodes.size,13);
      assert.equal(scene.transformNodes.length,baseline+46+Number(rightHanded));
      const sourceToKey=new Map([...a.rig.nodes].map(([key,node])=>[node,key]));
      for(const [key,copy] of maps.visualNodes){
        const source=a.rig.nodes.get(key);
        assert.notEqual(copy,source);
        assert.equal(copy.name,"Calibration_VIS_"+key);
        assert.deepEqual(copy.metadata,{visualJoint:key});
        const sourceParent=sourceToKey.get(source.parent);
        assert.equal(copy.parent,sourceParent?maps.visualNodes.get(sourceParent):source.parent);
        assert.deepEqual(copy.position.asArray(),source.position.asArray());
        assert.deepEqual(copy.scaling.asArray(),source.scaling.asArray());
        assert.deepEqual(copy.rotationQuaternion.asArray(),source.rotationQuaternion.asArray());
      }
      const snapshot=Object.fromEntries([...maps.physicsNodes].map(([key,node])=>[key,{position:node.position.asArray(),rotation:node.rotationQuaternion.asArray(),physics:node.metadata.visualPhysics}]));
      compare(snapshot,expected[rightHanded?"RH":"LH"]);
      for(const proxy of maps.physicsNodes.values())assert.ok(!proxy.physicsBody);
      if(rightHanded){
        assert.deepEqual(maps.floorNode.position.asArray(),[0,-.075,0]);
        assert.deepEqual(maps.floorNode.rotationQuaternion.asArray(),[0,0,0,1]);
        assert.deepEqual(maps.floorNode.metadata,{visualFloor:true});
      }else assert.equal(maps.floorNode,null);
      assert.deepEqual(a.rig.capture(),sourcePose);
      assert.deepEqual([...a.rig.nodes.values()].map(n=>n.parent),sourceParents);
      assert.equal(scene.getPhysicsEngine(),physics);
    }finally{engine.dispose();}
  }
});
