import {shortestArc} from "./rig.mjs";
import {LAB_PLAYER_CAPSULE} from "./lab-player-body.mjs";

// Render-only scene meshes. No physics bodies, masks or gameplay transforms
// are written by this module; visibility is an independent presentation choice.
export function createColliderDebug(B,scene){
  const visual=new Map(),host=new Map(),materials=new Map();
  function mat(name,color){
    if(materials.has(name))return materials.get(name);
    const m=new B.StandardMaterial(name,scene);m.diffuseColor=color;m.emissiveColor=color.scale(.32);m.backFaceCulling=false;
    materials.set(name,m);return m;
  }
  function shapeMesh(name,node,shape,material){
    let mesh;
    if(shape.kind==="sphere"){
      mesh=B.MeshBuilder.CreateSphere(name,{diameter:shape.radius*2,segments:12},scene);
      mesh.position.copyFrom(B.Vector3.FromArray(shape.center));
    }else{
      const a=B.Vector3.FromArray(shape.a),b=B.Vector3.FromArray(shape.b),d=b.subtract(a);
      mesh=B.MeshBuilder.CreateCapsule(name,{radius:shape.radius,height:d.length()+2*shape.radius,tessellation:12,subdivisions:4},scene);
      mesh.position.copyFrom(a.add(b).scale(.5));mesh.rotationQuaternion=shortestArc(B,B.Axis.Y,d);
    }
    mesh.parent=node;mesh.material=material;mesh.isPickable=false;mesh.checkCollisions=false;
    mesh.renderingGroupId=2;mesh.setEnabled(false);return mesh;
  }
  function removeMissing(map,keys){
    for(const [key,record] of map)if(!keys.has(key)){
      if(!record.mesh.isDisposed())record.mesh.dispose();
      map.delete(key);
    }
  }
  function sync(actors,playerBodies){
    const vkeys=new Set(),hkeys=new Set();
    for(const [i,a] of actors.entries()){
      const color=i?new B.Color3(1,.58,.23):new B.Color3(.34,.79,1);
      for(const [key,n] of a.ragdoll.proxies){
        vkeys.add(n.uniqueId);
        if(visual.has(n.uniqueId))continue;
        const isHead=key==="Head",isHand=key.endsWith("Hand");
        const m=mat(a.name+" visual "+(isHead?"head":isHand?"hand":"body"),isHead?new B.Color3(.98,.78,.28):color);
        const mesh=shapeMesh(a.name+"_DEBUG_"+key,n,n.metadata.visualPhysics.shape,m);
        visual.set(n.uniqueId,{mesh,head:isHead,hand:isHand,actorId:a.name});
      }
    }
    for(const body of playerBodies){
      const n=body.node;hkeys.add(n.uniqueId);
      if(host.has(n.uniqueId))continue;
      const m=mat("PlayerBody authority · green",new B.Color3(.35,1,.46));
      const mesh=shapeMesh(n.name+"_DEBUG",n,{kind:"capsule",...LAB_PLAYER_CAPSULE},m);
      host.set(n.uniqueId,{mesh});
    }
    removeMissing(visual,vkeys);removeMissing(host,hkeys);
  }
  function setVisibility({playerBody=false,ragdoll=false,wireframe=true,activeActors=null}={}){
    for(const {mesh,head,hand,actorId} of visual.values()){
      mesh.setEnabled(Boolean(ragdoll)&&(activeActors===null||activeActors.includes(actorId)));
      mesh.material.wireframe=wireframe;
      mesh.material.alpha=wireframe?(head?.32:.56):head?.25:hand?.9:.60;
    }
    for(const {mesh} of host.values()){
      mesh.setEnabled(Boolean(playerBody));mesh.material.wireframe=true;mesh.material.alpha=.95;
    }
  }
  function counts(){
    return {playerBody:host.size,ragdoll:visual.size,shownPlayerBody:[...host.values()].filter(x=>x.mesh.isEnabled()).length,shownRagdoll:[...visual.values()].filter(x=>x.mesh.isEnabled()).length};
  }
  function dispose(){
    removeMissing(visual,new Set());removeMissing(host,new Set());
    for(const m of materials.values())m.dispose();materials.clear();
  }
  return {sync,setVisibility,counts,dispose};
}
