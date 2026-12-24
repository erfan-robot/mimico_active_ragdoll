import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import B from "babylonjs";
import {ensureHandProxies} from "../src/hand-proxies.mjs";
import {CharacterRig} from "../src/rig.mjs";
import {ActiveVisualRagdoll} from "../src/active-ragdoll.mjs";

test("small browser patch installs only the missing authored hand proxies, without rewriting the original scene",async()=>{
 const source=JSON.parse(await fs.readFile(new URL("../assets/character-lab.babylon",import.meta.url),"utf8"));
 const hands=source.transformNodes.filter(n=>/^PHY_(Left|Right)Hand$/.test(n.name));
 assert.equal(hands.length,2);
 source.transformNodes=source.transformNodes.filter(n=>!hands.includes(n));
 const e=new B.NullEngine(),scene=new B.Scene(e);scene.useRightHandedSystem=true;
 await B.SceneLoader.AppendAsync("","data:"+JSON.stringify(source),scene,null,".babylon");
 const rig=new CharacterRig(B,scene),before=rig.capture();
 assert.equal(ensureHandProxies(B,scene),2);
 assert.equal(ensureHandProxies(B,scene),0);
 for(const d of hands){
  const n=scene.getTransformNodeByName(d.name);assert.deepEqual(n.metadata,d.metadata);
  assert.deepEqual(n.position.asArray(),d.position);
  assert.deepEqual(n.rotationQuaternion.asArray(),d.rotationQuaternion);
 }
 const rag=new ActiveVisualRagdoll(B,scene,rig);assert.equal(rag.proxies.size,13);assert.deepEqual(rig.capture(),before);
 e.dispose();
});
