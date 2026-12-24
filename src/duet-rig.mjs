import {CharacterRig,CONTROL_NAMES,worldPosition,clamp} from "./rig.mjs";
import {ActiveVisualRagdoll,authorVisualRig,LAYERS} from "./active-ragdoll.mjs";

// A second independent reference rig and two independently linked skins.
// Geometry and textures are shared; skeletons, transforms, IK and bodies aren't.
function cloneActor(B,scene,source,sourceMeshes,root){
  const copyLocal=(original,node)=>{
    node.position.copyFrom(original.position);node.scaling.copyFrom(original.scaling);
    node.rotationQuaternion=original.rotationQuaternion?.clone()||B.Quaternion.FromEulerVector(original.rotation);
    return node;
  };
  const copied=new Map();
  const cloneNode=n=>{
    if(copied.has(n))return copied.get(n);
    const c=copyLocal(n,new B.TransformNode("B_"+n.name,scene));copied.set(n,c);
    if(n.parent)c.parent=cloneNode(n.parent);
    return c;
  };
  const nodes=new Map([...source.nodes].map(([key,node])=>[key,cloneNode(node)]));
  const controls=new Map(CONTROL_NAMES.map(k=>[k,new B.TransformNode("B_CTRL_"+k,scene)]));
  const meshes=sourceMeshes.map(original=>{
    const mesh=original.clone("B_"+original.name,cloneNode(original.parent),true);
    mesh.skeleton=original.skeleton.clone("B_"+original.skeleton.name,"B_"+original.skeleton.id);
    for(const bone of mesh.skeleton.bones)bone.linkTransformNode(nodes.get(bone.name.replace(/^mixamorig/,"")));
    if(original.name==="body"){mesh.material=original.material.clone("Partner orange");mesh.material.albedoColor=B.Color3.FromHexString("#FFAD68");}
    mesh.isPickable=false;mesh.alwaysSelectAsActiveMesh=true;
    return mesh;
  });
  const rig=new CharacterRig(B,scene,{nodes,controls,clips:new Map()});
  return {rig,meshes,root:cloneNode(root)};
}

export function createDuet(B,scene){
  const rig=new CharacterRig(B,scene);
  const meshes=["body","face"].map(name=>scene.getMeshByName(name));
  const root=scene.getMeshByName("__root__");
  for(const mesh of meshes){
    mesh.isPickable=false;mesh.alwaysSelectAsActiveMesh=true;
    for(const bone of mesh.skeleton.bones)bone.linkTransformNode(rig.nodes.get(bone.name.replace(/^mixamorig/,"")));
  }
  rig.resetOffsets();rig.evaluate("Bind pose",0);
  for(const mesh of rig.controls.values())mesh.setEnabled(false);
  const actors=[{rig,meshes,root},cloneActor(B,scene,rig,meshes,root)];
  // Calibrate clone in original bind frame before moving roots.
  const authored=authorVisualRig(B,scene,actors[1].rig,{prefix:"B_"});
  for(const [index,actor] of actors.entries()){
    actor.name=index?"B":"A";actor.hand=index?"RightHand":"LeftHand";
    actor.ragdoll=new ActiveVisualRagdoll(B,scene,actor.rig,{
      ...(index?{...authored,ownFloor:false}:{}),
      skeletons:actor.meshes.map(m=>m.skeleton),
      visualLayer:index?LAYERS.VISUAL_PARTNER:LAYERS.VISUAL,
      peerLayer:index?LAYERS.VISUAL:LAYERS.VISUAL_PARTNER
    });
    actor.ragdoll.contactCompliance=.85;
  }
  const state={preset:"press",approach:0,height:1.13,offset:0,contact:true,stepContacts:0,pairEvents:0,lastImpulse:0,peakImpulse:0,lastPairs:[],recentContacts:[],lastPair:""};
  function pose(approach=state.approach,height=state.height,offset=state.offset){
    state.approach=clamp(approach,0,1);state.height=clamp(height,.9,1.35);state.offset=clamp(offset,-.25,.25);
    const t=state.approach,torso=state.preset==="torso",sweep=state.preset==="sweep",half=.70-(torso?.28:sweep?.20:.23)*t;
    for(const [index,a] of actors.entries()){
      const sign=index?1:-1;
      a.root.position.set(sign*half,0,0);
      a.root.rotationQuaternion=B.Quaternion.RotationAxis(B.Axis.Y,-sign*Math.PI/2);
      const local=(x,y,z)=>B.Vector3.TransformCoordinates(new B.Vector3(x,y,z),a.root.computeWorldMatrix(true));
      const inHand=a.hand,freeHand=index?"LeftHand":"RightHand";
      a.rig.resetOffsets();
      const p=torso&&index?local(-sign*.26,.73,.11):
        sweep&&index?local(-sign*.20,state.height,.36):
        local(torso?.08:-sign*.20,.76+(state.height-.76)*t,.15+((torso?.56:sweep?.44:.47)-.15)*t);
      if(index)p.z+=state.offset;
      if(sweep&&!index)p.z+=-.30+.40*t;
      a.rig.controls.get(inHand).position.copyFrom(p);
      a.rig.controls.get(inHand+"Pole").position.copyFrom(local(-sign*.55,1.02,.08));
      a.rig.controls.get(freeHand).position.copyFrom(local(sign*.25,.73,.11));
      a.rig.controls.get(freeHand+"Pole").position.copyFrom(local(sign*.55,.95,-.10));
      a.rig.weights[inHand]=1;a.rig.weights[freeHand]=1;
      a.rig.evaluate("Bind pose",0);
      a.ragdoll.syncHead();
    }
  }
  function setPreset(preset){if(!["press","sweep","torso"].includes(preset))throw Error("Unknown contact preset");state.preset=preset;reset();}
  pose();
  let observers=[],enabled=false;
  function enable({observers:automatic=true}={}){
    if(enabled)return;
    try{actors.forEach(a=>a.ragdoll.enable({observers:false}));}catch(e){actors.forEach(a=>a.ragdoll.disable());throw e;}
    enabled=true;
    const other=new Map(actors[1].ragdoll.items.map(i=>[i.body,i.key]));
    for(const item of actors[0].ragdoll.items){
      item.body.setCollisionCallbackEnabled(true);
      item.body.getCollisionObservable().add(ev=>{
        const otherBody=ev.collider===item.body?ev.collidedAgainst:ev.collider;
        if(!state.contact||!other.has(otherBody))return;
        state.stepContacts++;state.pairEvents++;
        const impulse=Math.abs(ev.impulse||0),otherKey=other.get(otherBody);
        state.lastImpulse=Math.max(state.lastImpulse,impulse);state.peakImpulse=Math.max(state.peakImpulse,impulse);
        const name=item.key+" / "+otherKey;state.lastPair=name;if(!state.lastPairs.includes(name))state.lastPairs.push(name);
        actors[0].ragdoll.touchHand(item.key);actors[1].ragdoll.touchHand(otherKey);
        // Keep the most recent real contact point per pair briefly visible.
        if(ev.point&&ev.point.asArray().every(Number.isFinite)){
          state.recentContacts=state.recentContacts.filter(c=>c.pair!==name);
          state.recentContacts.push({pair:name,point:ev.point.clone(),normal:ev.normal?.clone()||null,impulse,ttl:18});
          if(state.recentContacts.length>12)state.recentContacts.shift();
        }
      });
    }
    if(automatic)observers=[scene.onBeforePhysicsObservable.add(beforeStep),scene.onAfterPhysicsObservable.add(afterStep)];
  }
  function beforeStep(){
    state.stepContacts=0;state.lastPairs=[];state.lastImpulse=0;
    state.recentContacts=state.recentContacts.filter(c=>--c.ttl>0);
    for(const a of actors)a.ragdoll.beforeStep();
  }
  function afterStep(){for(const a of actors)a.ragdoll.afterStep();}
  function clearContactStats(){state.stepContacts=0;state.pairEvents=0;state.lastPairs=[];state.lastImpulse=0;state.peakImpulse=0;state.recentContacts=[];state.lastPair="";}
  function setContact(on){
    state.contact=Boolean(on);clearContactStats();
    for(const a of actors)a.ragdoll.setPeerContact(on);
  }
  function reset(){
    pose(0,state.height,state.offset);clearContactStats();
    for(const a of actors)a.ragdoll.reset();
  }
  function setCompliance(value){for(const a of actors)a.ragdoll.contactCompliance=clamp(value,0,1);}
  function setTolerance(hand,foot){for(const a of actors){a.ragdoll.handSlack=clamp(hand,0,.1);a.ragdoll.footSlack=clamp(foot,0,.1);}}
  function setView(mode){
    for(const a of actors){
      for(const link of a.ragdoll.skinLinks){const n=mode==="target"?link.original:a.ragdoll.visual.get(link.key);if(link.bone.getTransformNode()!==n)link.bone.linkTransformNode(n);}
      for(const m of a.meshes)m.isVisible=mode!=="colliders";
    }
  }
  function dispose(){
    if(observers.length){scene.onBeforePhysicsObservable.remove(observers[0]);scene.onAfterPhysicsObservable.remove(observers[1]);observers=[];}
    for(const a of actors)a.ragdoll.dispose();enabled=false;
  }
  return {actors,state,pose,setPreset,enable,beforeStep,afterStep,setContact,setTolerance,setCompliance,setView,reset,dispose,
    wristSamples:()=>actors.map(a=>({target:worldPosition(a.rig.nodes.get(a.hand)),raw:a.ragdoll.rawEndpoint(a.hand),skin:worldPosition(a.ragdoll.visual.get(a.hand)),contact:a.ragdoll.handContact(a.hand)})),
    handGap:()=>B.Vector3.Distance(...actors.map(a=>worldPosition(a.ragdoll.visual.get(a.hand)))),
    rawHandGap:()=>B.Vector3.Distance(...actors.map(a=>a.ragdoll.rawEndpoint(a.hand)))};
}
