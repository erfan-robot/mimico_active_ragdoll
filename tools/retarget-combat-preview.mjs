// Deno-only baking stage from optional offline Blender samples.
// deno run --no-lock --allow-read --allow-write=assets/animations tools/retarget-combat-preview.mjs <samples.json> [output.json]
import B from "babylonjs";
import {CharacterRig} from "../src/rig.mjs";
const source=JSON.parse(await Deno.readTextFile(Deno.args[0]));
const engine=new B.NullEngine(),scene=new B.Scene(engine);scene.useRightHandedSystem=true;
await B.SceneLoader.AppendAsync("","data:"+await Deno.readTextFile("assets/character-lab.babylon"),scene,null,".babylon");
const rig=new CharacterRig(B,scene);rig.evaluate("Bind pose",0);
const names=rig.names,key=s=>s.toLowerCase().replace(/[^a-z0-9]/g,"");
const q=a=>B.Quaternion.FromArray(a).normalize(),v=a=>B.Vector3.FromArray(a);
function world(n){const p=B.Vector3.Zero(),q=B.Quaternion.Identity(),scale=B.Vector3.One();n.computeWorldMatrix(true).decompose(scale,q,p);return {p,q:q.normalize()};}
const target=new Map(names.map(name=>{
  const n=rig.nodes.get(name),w=world(n),parent=[...rig.nodes].find(([,node])=>node===n.parent)?.[0]||null;
  return [name,{...w,parent,local:n.rotationQuaternion.clone(),parentWorld:n.parent?world(n.parent).q:B.Quaternion.Identity()}];
}));
function basis(pos){
  const x=pos("leftarm").subtract(pos("rightarm")).normalize();
  let y=pos("neck").subtract(pos("hips"));y=y.subtract(x.scale(B.Vector3.Dot(x,y))).normalize();
  const z=B.Vector3.Cross(x,y).normalize();return B.Quaternion.RotationQuaternionFromAxis(x,y,z).normalize();
}
const targetLookup=new Map(names.map(n=>[key(n),target.get(n)]));
const targetBasis=basis(n=>targetLookup.get(n).p);
const output={format:"mimico.combat-rotation-clip/v1",joints:names,sourceArchiveSHA256:"a047f530634a495acefa5cc7a5411caa7039dc396d5d207c310161330c57658a",rootMotion:"ignored; host owns root and all local rest translations",clips:{}};
const rounded=x=>Math.round(x*1e7)/1e7;
const deg=(a,b)=>2*Math.acos(Math.min(1,Math.abs(B.Quaternion.Dot(a,b))))*180/Math.PI;
const rotate=(p,r)=>{const a=B.Vector3.Zero();p.rotateByQuaternionToRef(r,a);return a;};
for(const [id,clip] of Object.entries(source.clips)){
  const sourceBasis=basis(n=>v(clip.rest[n].p)),align=targetBasis.multiply(sourceBasis.conjugate()).normalize();
  let worldError=0,directionSum=0,directionCount=0,maxDirection=0;
  const frames=clip.frames.map(frame=>{
    const goal=new Map();
    for(const n of names){
      const k=key(n),original=clip.rest[k],animated=frame[k],t=target.get(n);
      if(!original||!animated||original.parent!==(t.parent?key(t.parent):null))throw Error("Rig mismatch: "+n);
      // World-space rotation change cancels differing source/target rest axes.
      // Align skeleton frames, apply the delta to the actual Babylon rest frame.
      const delta=q(animated.q).multiply(q(original.q).conjugate());
      goal.set(n,align.multiply(delta).multiply(align.conjugate()).multiply(t.q).normalize());
    }
    const locals=names.map(n=>{
      const t=target.get(n),parent=t.parent?goal.get(t.parent):t.parentWorld;
      return parent.conjugate().multiply(goal.get(n)).normalize().asArray().map(rounded);
    });
    rig.apply(rig.rest);
    names.forEach((n,i)=>rig.nodes.get(n).rotationQuaternion.copyFrom(q(locals[i])));
    for(const n of names){
      const t=target.get(n),actual=world(rig.nodes.get(n));
      worldError=Math.max(worldError,deg(goal.get(n),actual.q));
      if(t.parent){
        const sourceVector=v(frame[key(n)].p).subtract(v(frame[key(t.parent)].p));
        const targetVector=actual.p.subtract(world(rig.nodes.get(t.parent)).p);
        if(sourceVector.length()>.08&&targetVector.length()>.08){
          const expected=rotate(sourceVector,align).normalize();
          const error=Math.acos(Math.max(-1,Math.min(1,B.Vector3.Dot(expected,targetVector.normalize()))))*180/Math.PI;
          directionSum+=error;directionCount++;maxDirection=Math.max(maxDirection,error);
        }
      }
    }
    return locals.flat();
  });
  if(worldError>.2)throw Error(id+" target world orientation rebase failed: "+worldError);
  // Informational source displacement only: Blender uses Z-up world
  // metres. Never bake a translation track into the target or host.
  const firstHips=clip.frames[0].hips.p;
  let horizontalMetres=0,verticalMetres=0,totalMetres=0;
  for(const frame of clip.frames){
    const [x,y,z]=frame.hips.p.map((n,i)=>n-firstHips[i]);
    horizontalMetres=Math.max(horizontalMetres,Math.hypot(x,y));
    verticalMetres=Math.max(verticalMetres,Math.abs(z));
    totalMetres=Math.max(totalMetres,Math.hypot(x,y,z));
  }
  const sourcePelvisExcursion={space:"blender-world-z-up",relativeTo:"first-sample",horizontalMetres:rounded(horizontalMetres),verticalMetres:rounded(verticalMetres),totalMetres:rounded(totalMetres),applied:false};
  output.clips[id]={source:clip.source,sourceSHA256:clip.sha256,fps:clip.fps,duration:(frames.length-1)/clip.fps,sourcePelvisExcursion,frames};
  console.log(id,JSON.stringify({frames:frames.length,duration:output.clips[id].duration,maxWorldRebaseDeg:worldError,meanBoneDirectionDifferenceDeg:directionSum/Math.max(1,directionCount),maxBoneDirectionDifferenceDeg:maxDirection}));
}
await Deno.writeTextFile(Deno.args[1]??"assets/animations/combat-preview.json",JSON.stringify(output)+"\n");
scene.dispose();engine.dispose();
