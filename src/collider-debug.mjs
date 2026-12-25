import {shortestArc} from "./rig.mjs";
import {LAB_PLAYER_CAPSULE} from "./lab-player-body.mjs";

// Render-only scene meshes. No physics bodies, masks or gameplay transforms
// are written by this module; visibility is an independent presentation choice.
export function createColliderDebug(B,scene){
  const visual=new Map(),host=new Map(),hitboxes=new Map(),contacts=new Map(),materials=new Map();
  const queryColor=new B.Color3(.88,.52,1),activeColor=new B.Color3(1,.32,.88);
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
  function sync(actors,playerBodies,hitboxSnapshots){
    const vkeys=new Set(),hkeys=new Set();
    for(const [i,a] of actors.entries()){
      const color=i?new B.Color3(1,.58,.23):new B.Color3(.34,.79,1);
      for(const [key,n] of a.ragdoll.proxies){
        vkeys.add(n.uniqueId);
        if(visual.has(n.uniqueId))continue;
        const isHead=key==="Head",isHand=key.endsWith("Hand");
        const m=mat(a.name+" visual "+(isHead?"head":isHand?"hand":"body"),color);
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
    // Geometry is sampled from the host query rig as immutable world-space
    // endpoints. These meshes are only drawn, never used for overlap tests.
    if(hitboxSnapshots!==undefined){
      const keys=new Set();
      for(const snapshot of hitboxSnapshots)for(const shape of snapshot.shapes){
        const key=shape.actorId+":"+shape.id;keys.add(key);
        const a=B.Vector3.FromArray(shape.a),b=B.Vector3.FromArray(shape.b),d=b.subtract(a),length=d.length();
        let record=hitboxes.get(key);
        if(record&&Math.abs(record.length-length)>1e-4){record.mesh.dispose();hitboxes.delete(key);record=null;}
        const material=mat(snapshot.active?"Hitbox active":"Hitbox idle",snapshot.active?activeColor:queryColor);
        if(!record){
          record={mesh:shapeMesh("HITBOX_DEBUG_"+key,null,shape,material),length};hitboxes.set(key,record);
        }
        record.mesh.material=material;record.mesh.position.copyFrom(a.add(b).scale(.5));
        record.mesh.rotationQuaternion=shortestArc(B,B.Axis.Y,d);
        record.active=snapshot.active;
      }
      removeMissing(hitboxes,keys);
    }
  }
  function syncHitContacts(events=[]){
    const keep=new Set();
    for(const event of events){
      const cue=event.cue,c=cue.contact;if(!c)continue;
      const key=event.actorId;keep.add(key);
      const p=B.Vector3.FromArray(c.pointWorld),end=p.add(B.Vector3.FromArray(cue.directionWorld).scale(.22));
      let record=contacts.get(key);
      if(!record){
        const mesh=B.MeshBuilder.CreateSphere("HIT_QUERY_POINT_"+key,{diameter:.045,segments:10},scene);
        mesh.material=mat("Hit point",activeColor);mesh.isPickable=false;mesh.checkCollisions=false;mesh.renderingGroupId=3;
        const line=B.MeshBuilder.CreateLines("HIT_QUERY_DIRECTION_"+key,{points:[p,end],updatable:true},scene);
        line.color=activeColor;line.isPickable=false;line.renderingGroupId=3;
        record={mesh,line};contacts.set(key,record);
      }else B.MeshBuilder.CreateLines("HIT_QUERY_DIRECTION_"+key,{points:[p,end],instance:record.line},scene);
      record.mesh.position.copyFrom(p);
    }
    for(const [key,r] of contacts)if(!keep.has(key)){r.mesh.dispose();r.line.dispose();contacts.delete(key);}
  }
  function setVisibility({playerBody=false,hitbox=false,ragdoll=false,wireframe=true,activeActors=null}={}){
    for(const {mesh,head,hand,actorId} of visual.values()){
      mesh.setEnabled(Boolean(ragdoll)&&(activeActors===null||activeActors.includes(actorId)));
      mesh.material.wireframe=wireframe;
      mesh.material.alpha=wireframe?(head?.32:.56):head?.25:hand?.9:.60;
    }
    for(const {mesh} of host.values()){
      mesh.setEnabled(Boolean(playerBody));mesh.material.wireframe=true;mesh.material.alpha=.95;
    }
    for(const {mesh,active} of hitboxes.values()){
      mesh.setEnabled(Boolean(hitbox));mesh.material.wireframe=true;mesh.material.alpha=active?.98:.36;
    }
    for(const {mesh,line} of contacts.values()){mesh.setEnabled(Boolean(hitbox));line.setEnabled(Boolean(hitbox));}
  }
  function counts(){
    const shown=map=>[...map.values()].filter(x=>x.mesh.isEnabled()).length;
    return {playerBody:host.size,hitbox:hitboxes.size,ragdoll:visual.size,shownPlayerBody:shown(host),shownHitbox:shown(hitboxes),shownRagdoll:shown(visual),shownHitContacts:shown(contacts)};
  }
  function dispose(){
    removeMissing(visual,new Set());removeMissing(host,new Set());removeMissing(hitboxes,new Set());syncHitContacts([]);
    for(const m of materials.values())m.dispose();materials.clear();
  }
  return {sync,syncHitContacts,setVisibility,counts,dispose};
}
