import {CHAINS,solveTwoBone,worldPosition} from "./rig.mjs";
// Cosmetic physics only. The original mixamorig nodes, animation groups and replay
// state are read-only to this controller. All writes go to VIS_ / PHY_ nodes.
export const LAYERS = Object.freeze({GAMEPLAY:1, GAMEPLAY_WORLD:2, VISUAL:4, VISUAL_WORLD:8, VISUAL_PARTNER:16});
export const VIS_PREFIX="VIS_";
export const PHY_PREFIX="PHY_";
export const SEGMENTS=Object.freeze([
  {key:"Hips",parent:null,from:"Hips",to:"Spine",radius:.125,mass:4,limit:0},
  {key:"Spine2",parent:"Hips",from:"Spine1",to:"Neck",radius:.135,mass:3,limit:.65},
  {key:"Head",parent:null,from:"Head",to:"HeadTop_End",radius:.40,mass:2.6,limit:0,sphere:true,follower:true},
  ...["Left","Right"].flatMap(side=>[
    {key:side+"Arm",parent:"Spine2",from:side+"Arm",to:side+"ForeArm",radius:.065,mass:.65,limit:2.2},
    {key:side+"ForeArm",parent:side+"Arm",from:side+"ForeArm",to:side+"Hand",radius:.055,mass:.48,limit:2.2},
    // Mimico has a long mitten-shaped hand; fit a capsule from wrist through Index4.
    {key:side+"Hand",parent:side+"ForeArm",from:side+"Hand",to:side+"HandIndex4",radius:.065,mass:.18,limit:.85},
    {key:side+"UpLeg",parent:"Hips",from:side+"UpLeg",to:side+"Leg",radius:.095,mass:1.25,limit:1.75},
    {key:side+"Leg",parent:side+"UpLeg",from:side+"Leg",to:side+"Foot",radius:.075,mass:.9,limit:2.2}
  ])
]);
// Skylab neutral body posture (NASA SP-3000): interior angles 122° elbow,
// 128° hip and 133° knee. These become flexion angles, NOT range limits.
// The shoulders are adapted for Mimico; the neck and head remain original.
export const NEUTRAL_PROFILE=Object.freeze({
  elbowFlex:58,hipFlex:52,kneeFlex:47,shoulderForward:36,
  shoulderAbduction:15,hipAbduction:8,headPitch:0,defaultBlend:.15
});
export const ENDPOINT_PROFILE=Object.freeze({hands:.9,feet:.97,handSlack:.025,footSlack:.015});
const rad=d=>d*Math.PI/180;
function limitLength(v,max){const l=v.length();if(l>max&&l>1e-8)v.scaleInPlace(max/l);return v;}
// Remove only the part of the displacement inside the tolerance sphere.
export function outsideSlack(v,slack){const d=v.length();return d>slack&&d>1e-8?v.scale((d-slack)/d):v.scale(0);}
function endpointInBody(B,shape){
  const a=B.Vector3.FromArray(shape.a),b=B.Vector3.FromArray(shape.b),d=b.subtract(a);
  // Undo the inset used in the authored capsule geometry to recover the
  // actual wrist/ankle joint centre, rather than the rounded capsule tip.
  const inset=Math.min(shape.radius*.65,d.length()*.24/.52);
  return b.add(d.normalize().scale(inset));
}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function rotate(B,v,q){const out=B.Vector3.Zero();v.rotateByQuaternionToRef(q,out);return out;}
function pose(B,n){
  const scale=B.Vector3.One(),q=B.Quaternion.Identity(),p=B.Vector3.Zero();
  n.computeWorldMatrix(true).decompose(scale,q,p);
  return {p,q:q.normalize(),scale};
}
function pos(n){return n.computeWorldMatrix(true).getTranslation();}
function localVector(B,v,q){return rotate(B,v,q.conjugate());}
function copyLocal(B,source,copy){
  copy.position.copyFrom(source.position);
  copy.scaling.copyFrom(source.scaling);
  if(!copy.rotationQuaternion)copy.rotationQuaternion=B.Quaternion.Identity();
  copy.rotationQuaternion.copyFrom(source.rotationQuaternion||B.Quaternion.FromEulerVector(source.rotation));
}
function finite(v){return v.asArray().every(Number.isFinite);}
export function setWorldRotation(B,target,sourcePose,goal){
  const world=B.Matrix.Compose(sourcePose.scale,goal,sourcePose.p);
  const inverse=target.parent.computeWorldMatrix(true).clone().invert();
  const local=world.multiply(inverse),q=B.Quaternion.Identity();
  local.decompose(undefined,q,undefined);
  if(finite(q))target.rotationQuaternion.copyFrom(q.normalize());
}
function topological(rig){
  const entries=[...rig.nodes];const depth=n=>{let i=0;while(n.parent){n=n.parent;i++;}return i;};
  return entries.sort((a,b)=>depth(a[1])-depth(b[1]));
}

// Calibrate in the actual bind-pose world frame instead of assuming Mixamo
// local axes. Both native LH and browser RH scenes use this same routine.
function arc(B,a,b){
  const u=a.normalizeToNew(),v=b.normalizeToNew(),d=clamp(B.Vector3.Dot(u,v),-1,1);
  if(d>.999999)return B.Quaternion.Identity();
  if(d<-.999999)return B.Quaternion.RotationAxis(B.Vector3.Cross(u,Math.abs(u.x)<.8?B.Axis.X:B.Axis.Y).normalize(),Math.PI);
  const c=B.Vector3.Cross(u,v);return new B.Quaternion(c.x,c.y,c.z,1+d).normalize();
}
const perpendicular=(B,v,axis)=>{
  let p=v.subtract(axis.scale(B.Vector3.Dot(v,axis)));
  if(p.lengthSquared()<1e-8)p=B.Vector3.Cross(axis,Math.abs(axis.x)<.8?B.Axis.X:B.Axis.Y);
  return p.normalize();
};
function alignFrame(B,from,fromBend,to,toBend){
  const swing=arc(B,from,to);
  return arc(B,rotate(B,fromBend,swing),toBend).multiply(swing).normalize();
}
function authorNeutralProfile(B,rig,proxyPose,proxies){
  const joint=k=>pos(rig.nodes.get(k));
  const up=joint("Neck").subtract(joint("Hips")).normalize();
  const side=perpendicular(B,joint("LeftArm").subtract(joint("RightArm")),up);
  const forward=B.Vector3.Cross(side,up).normalize();
  if(B.Vector3.Dot(forward,joint("LeftToeBase").subtract(joint("LeftFoot")))<0)forward.scaleInPlace(-1);
  const down=up.scale(-1),neutral=new Map([...proxyPose].map(([key,t])=>[key,t.q.clone()]));
  const P=NEUTRAL_PROFILE;
  const direction=(a,b)=>joint(b).subtract(joint(a)).normalize();
  function chain(upper,lower,end,flex,spread,bend,toward,sign){
    const u0=direction(upper,lower),l0=direction(lower,end);
    const bend0=perpendicular(B,toward,u0);
    const u=down.scale(Math.cos(rad(flex))*Math.cos(rad(spread)))
      .add(forward.scale(Math.sin(rad(flex))*Math.cos(rad(spread))))
      .add(side.scale(sign*Math.sin(rad(spread)))).normalize();
    const bend1=perpendicular(B,toward,u);
    const l=u.scale(Math.cos(rad(bend))).add(bend1.scale(Math.sin(rad(bend)))).normalize();
    const delta=alignFrame(B,u0,bend0,u,bend1);
    neutral.set(upper,delta.multiply(proxyPose.get(upper).q).normalize());
    const lowerDelta=arc(B,rotate(B,l0,delta),l);
    neutral.set(lower,lowerDelta.multiply(delta).multiply(proxyPose.get(lower).q).normalize());
    const parent=proxyPose.get(upper),child=proxyPose.get(lower);
    const hingeAxis=B.Vector3.Cross(u0,bend0).normalize();
    const link=proxies.get(lower).metadata.visualPhysics.link;
    Object.assign(link,{
      axisA:localVector(B,hingeAxis,parent.q).asArray(),axisB:localVector(B,hingeAxis,child.q).asArray(),
      perpAxisA:localVector(B,u0,parent.q).asArray(),perpAxisB:localVector(B,u0,child.q).asArray(),
      angularLimits:lower.endsWith("ForeArm")?[[-12,150],[-45,45],[-24,24]]:[[-10,145],[-24,24],[-20,20]],
      jointType:lower.endsWith("ForeArm")?"elbow":"knee"
    });
  }
  for(const [name,sign] of [["Left",1],["Right",-1]]){
    chain(name+"Arm",name+"ForeArm",name+"Hand",P.shoulderForward,P.shoulderAbduction,P.elbowFlex,forward,sign);
    chain(name+"UpLeg",name+"Leg",name+"Foot",P.hipFlex,P.hipAbduction,P.kneeFlex,forward.scale(-1),sign);
  }
  // Relax wrists with their forearms, not independently towards the world bind orientation.
  for(const side of ["Left","Right"]){
    const hand=side+"Hand",fore=side+"ForeArm";
    neutral.set(hand,neutral.get(fore).multiply(proxyPose.get(fore).q.conjugate().multiply(proxyPose.get(hand).q)).normalize());
  }
  for(const def of SEGMENTS){
    if(!def.parent)continue;
    const link=proxies.get(def.key).metadata.visualPhysics.link;
    link.neutralRotation=neutral.get(def.parent).conjugate().multiply(neutral.get(def.key)).normalize().asArray();
    link.servoScale=def.key==="Spine2"?1.12:def.key.endsWith("Hand")?1.15:def.key.endsWith("ForeArm")?.92:1;
    if(def.key.endsWith("Hand"))link.jointType="wrist";
    link.dampingScale=1;
  }
}
// Called only by the scene-authoring build tool, not by normal play.
export function authorVisualRig(B,scene,rig,{prefix="",createFloor=true}={}){
  const copies=new Map(),bySource=new Map(),proxies=new Map();
  for(const [key,n] of topological(rig)){
    const copy=new B.TransformNode(prefix+VIS_PREFIX+key,scene);
    copy.parent=bySource.get(n.parent)||n.parent;
    copyLocal(B,n,copy);copies.set(key,copy);bySource.set(n,copy);
    copy.metadata={visualJoint:key};
  }
  const proxyPose=new Map();
  for(const def of SEGMENTS){
    const t=pose(B,rig.nodes.get(def.key)),node=new B.TransformNode(prefix+PHY_PREFIX+def.key,scene);
    node.position.copyFrom(t.p);node.rotationQuaternion=t.q.clone();
    const p0=pos(rig.nodes.get(def.from)),p1=pos(rig.nodes.get(def.to));
    const a=localVector(B,p0.subtract(t.p),t.q),b=localVector(B,p1.subtract(t.p),t.q);
    const delta=b.subtract(a),len=delta.length();
    const inset=Math.min(def.radius*.65,len*.24);
    const dir=delta.normalize();
    const shape=def.sphere?{kind:"sphere",center:a.add(delta.scale(.46)).asArray(),radius:def.radius}
      :{kind:"capsule",a:a.add(dir.scale(inset)).asArray(),b:b.subtract(dir.scale(inset)).asArray(),radius:def.radius};
    const parent=def.parent?proxyPose.get(def.parent):null;
    const link=parent?{
      parent:def.parent,
      pivotA:localVector(B,t.p.subtract(parent.p),parent.q).asArray(),
      // A and B have coincident axes in the bind pose, in each body's local space.
      axisA:localVector(B,B.Axis.X,parent.q).asArray(),axisB:localVector(B,B.Axis.X,t.q).asArray(),
      perpAxisA:localVector(B,B.Axis.Y,parent.q).asArray(),perpAxisB:localVector(B,B.Axis.Y,t.q).asArray(),
      limit:def.limit
    }:null;
    node.metadata={visualPhysics:{joint:def.key,shape,link,mass:def.mass,motion:def.follower?"visualFollower":link?"dynamic":"animated"}};
    proxyPose.set(def.key,t);proxies.set(def.key,node);
  }
  authorNeutralProfile(B,rig,proxyPose,proxies);
  const floor=createFloor?new B.TransformNode(prefix+PHY_PREFIX+"Floor",scene):null;
  if(floor){
    floor.position.set(0,-.075,0);floor.rotationQuaternion=B.Quaternion.Identity();
    floor.metadata={visualFloor:true};
  }
  return {visualNodes:copies,physicsNodes:proxies,floorNode:floor};
}

export class ActiveVisualRagdoll {
  constructor(B,scene,rig,{visualNodes,physicsNodes,floorNode,skeletons=scene.skeletons,boneKeys=null,ownFloor=true,visualLayer=LAYERS.VISUAL,peerLayer=0}={}){
    this.B=B;this.scene=scene;this.rig=rig;
    this.visual=new Map();this.proxies=new Map();this.entries=topological(rig);
    const neck=rig.nodes.get("Neck");
    this.headEntries=this.entries.filter(([,n])=>{for(let p=n;p;p=p.parent)if(p===neck)return true;return false;});
    this.visualLayer=visualLayer;this.peerLayer=peerLayer;this.peerContact=Boolean(peerLayer);
    this.ownFloor=ownFloor;this.floorNode=floorNode||(ownFloor?scene.getTransformNodeByName(PHY_PREFIX+"Floor"):null);
    this.links=[];this.items=[];this.enabled=false;this.stiffness=13;this.damping=16;this.blend=1;this.neutralBlend=NEUTRAL_PROFILE.defaultBlend;this.gravityScale=1;this.baseGravityFactor=1;
    this.handPositionWeight=ENDPOINT_PROFILE.hands;this.footPositionWeight=ENDPOINT_PROFILE.feet;
    this.handSlack=ENDPOINT_PROFILE.handSlack;this.footSlack=ENDPOINT_PROFILE.footSlack;
    this.endpointItems=new Map();this.handItems=new Map();
    this.contactCompliance=0;this.handContacts={LeftHand:0,RightHand:0};
    this.stats={stepMs:0,peakMs:0,steps:0,bodies:0,constraints:0,error:0,handError:0,footError:0,handPhysicsError:0,footPhysicsError:0};
    this.beforeObserver=null;this.afterObserver=null;this.floor=null;this.floorShape=null;this.needsReset=false;this.measureStart=0;
    for(const [key] of this.entries){
      const n=visualNodes?.get(key)||scene.getTransformNodeByName(VIS_PREFIX+key);
      if(!n)throw new Error("Missing authored visual joint "+key);
      this.visual.set(key,n);
    }
    for(const def of SEGMENTS){
      const n=physicsNodes?.get(def.key)||scene.getTransformNodeByName(PHY_PREFIX+def.key);
      if(!n?.metadata?.visualPhysics)throw new Error("Missing authored physics proxy "+def.key);
      this.proxies.set(def.key,n);
    }
    this.skinLinks=[];
    for(const s of skeletons)for(const bone of s.bones){
      const key=boneKeys?boneKeys.get(bone):bone.name.replace(/^mixamorig/,"");
      if(this.visual.has(key))this.skinLinks.push({bone,key,original:rig.nodes.get(key)});
    }
  }
  enable({observers=true}={}){
    if(this.enabled)return;
    const B=this.B,scene=this.scene,pe=scene.getPhysicsEngine();
    if(!pe||pe.getPluginVersion()!==2)throw new Error("Havok Physics V2 must be enabled first.");
    let pendingBody=null,pendingShape=null,pendingConstraint=null;
    try{
      if(this.ownFloor){
      const floorNode=this.floorNode;
      // An independent STATIC visual floor: it can never push a gameplay body.
      this.floor=new B.PhysicsBody(floorNode,B.PhysicsMotionType.STATIC,false,scene);
      this.floorShape=new B.PhysicsShapeBox(B.Vector3.Zero(),B.Quaternion.Identity(),new B.Vector3(8,.15,8),scene);
      this.floorShape.filterMembershipMask=LAYERS.VISUAL_WORLD;this.floorShape.filterCollideMask=this.visualLayer|this.peerLayer;
      this.floorShape.material={friction:.5,restitution:.08};
      this.floor.shape=this.floorShape;
      }
      this.baseGravityFactor=clamp(9.81/Math.max(.001,pe.gravity.length()),0,1);
      const gravityFactor=this.baseGravityFactor*this.gravityScale;
      const byKey=new Map();
      for(const def of SEGMENTS){
        const n=this.proxies.get(def.key),{shape,mass}=n.metadata.visualPhysics;
        const follower=Boolean(def.follower);
        // Ignore an older serialized head link too, so no head mass/constraint
        // can pull on the torso. The head collider is an independent follower.
        const link=follower?null:n.metadata.visualPhysics.link;
        const target=pose(B,this.rig.nodes.get(def.key));
        n.position.copyFrom(target.p);n.rotationQuaternion.copyFrom(target.q);
        n.computeWorldMatrix(true);
        const body=pendingBody=new B.PhysicsBody(n,link?B.PhysicsMotionType.DYNAMIC:B.PhysicsMotionType.ANIMATED,false,scene);
        let s;
        if(shape.kind==="sphere")s=pendingShape=new B.PhysicsShapeSphere(B.Vector3.FromArray(shape.center),shape.radius,scene);
        else s=pendingShape=new B.PhysicsShapeCapsule(B.Vector3.FromArray(shape.a),B.Vector3.FromArray(shape.b),shape.radius,scene);
        // Self and gameplay never collide. Peer contact is an explicit opt-in.
        s.filterMembershipMask=this.visualLayer;s.filterCollideMask=LAYERS.VISUAL_WORLD|(this.peerContact?this.peerLayer:0);
        s.material={friction:.42,restitution:.08};
        body.shape=s;body.setMassProperties({mass});body.setGravityFactor(link?gravityFactor:0);
        body.setLinearDamping(.25);body.setAngularDamping(.3);
        body.setPrestepType(B.PhysicsPrestepType.DISABLED);
        const props=body.getMassProperties();
        const inertia=props.inertia||new B.Vector3(mass*.02,mass*.02,mass*.02);
        const item={key:def.key,node:n,body,shape:s,link,follower,neutralQ:link?.neutralRotation?B.Quaternion.FromArray(link.neutralRotation).normalize():null,inertia:inertia.clone(),inertiaQ:props.inertiaOrientation?.clone()||B.Quaternion.Identity(),mass:props.mass||mass,com:props.centerOfMass?.clone()||B.Vector3.Zero()};
        this.items.push(item);pendingBody=pendingShape=null;byKey.set(def.key,item);
        if(def.key.endsWith("Hand"))this.handItems.set(def.key,item);
        if(def.key.endsWith("ForeArm")||def.key.endsWith("Leg")&&!def.key.endsWith("UpLeg")){
          const endpoint=def.key.replace(/ForeArm$/,"Hand").replace(/Leg$/,"Foot");
          item.endpoint=endpoint;item.endLocal=endpointInBody(B,shape);
          this.endpointItems.set(endpoint,item);
        }
        if(link){
          const parent=byKey.get(link.parent);
          const A=B.PhysicsConstraintAxis;
          const limits=[A.LINEAR_X,A.LINEAR_Y,A.LINEAR_Z].map(axis=>({axis,minLimit:0,maxLimit:0}));
          // Keep the calibrated elbow/knee directional limits from the NBP profile.
          for(const [i,axis] of [A.ANGULAR_X,A.ANGULAR_Y,A.ANGULAR_Z].entries()){
            const range=link.angularLimits?.[i];
            limits.push({axis,minLimit:range?rad(range[0]):-link.limit,maxLimit:range?rad(range[1]):link.limit});
          }
          const constraint=pendingConstraint=new B.Physics6DoFConstraint({
            pivotA:B.Vector3.FromArray(link.pivotA),pivotB:B.Vector3.Zero(),
            axisA:B.Vector3.FromArray(link.axisA),axisB:B.Vector3.FromArray(link.axisB),
            perpAxisA:B.Vector3.FromArray(link.perpAxisA),perpAxisB:B.Vector3.FromArray(link.perpAxisB)
          },limits,scene);
          parent.body.addConstraint(body,constraint);
          constraint.isCollisionsEnabled=false;this.links.push(constraint);pendingConstraint=null;
        }
      }
      this.stats.bodies=this.items.length;this.stats.constraints=this.links.length;
      for(const x of this.skinLinks)x.bone.linkTransformNode(this.visual.get(x.key));
      this.enabled=true;this.reset();
      if(observers){
        this.beforeObserver=scene.onBeforePhysicsObservable.add(()=>this.beforeStep());
        this.afterObserver=scene.onAfterPhysicsObservable.add(()=>this.afterStep());
      }
    }catch(error){
      pendingConstraint?.dispose();pendingBody?.dispose();pendingShape?.dispose();
      this.disable();throw error;
    }
  }
  reset(){
    if(!this.enabled)return;
    const B=this.B;
    this.needsReset=true;this.clearHandContacts();
    for(const item of this.items){
      const p=pose(B,this.rig.nodes.get(item.key));
      item.node.position.copyFrom(p.p);item.node.rotationQuaternion.copyFrom(p.q);
      item.node.computeWorldMatrix(true);
      item.body.setLinearVelocity(B.Vector3.Zero());item.body.setAngularVelocity(B.Vector3.Zero());
      item.body.setPrestepType(B.PhysicsPrestepType.TELEPORT);
      item.previousEndTarget=null;
    }
    for(const [key,n] of this.entries)copyLocal(B,n,this.visual.get(key));
  }
  // Scale only dynamic cosmetic bodies; world/gameplay gravity never changes.
  setGravityScale(value){
    const scale=clamp(value,0,1);
    if(scale===this.gravityScale)return;
    this.gravityScale=scale;
    for(const item of this.items)if(item.link)item.body.setGravityFactor(this.baseGravityFactor*scale);
  }
  goalPoses(){
    const B=this.B,output=new Map(),reference=new Map(),blend=clamp(this.neutralBlend,0,1);
    for(const item of this.items){
      const target=pose(B,this.rig.nodes.get(item.key));reference.set(item.key,target);
      if(!item.link||!item.neutralQ||blend===0){output.set(item.key,target);continue;}
      const parentRef=reference.get(item.link.parent),parentGoal=output.get(item.link.parent);
      const refRelative=parentRef.q.conjugate().multiply(target.q).normalize();
      const side=item.key.startsWith("Left")?"Left":item.key.startsWith("Right")?"Right":"";
      const chain=item.key.endsWith("Arm")?side+"Hand":item.key.endsWith("Leg")?side+"Foot":"";
      const ik=chain?(this.rig.weights?.[chain]||0):0;
      const influence=blend*(1-.9*clamp(ik,0,1)*(1-blend));
      const relaxed=B.Quaternion.Slerp(refRelative,item.neutralQ,influence).normalize();
      output.set(item.key,{p:target.p,q:parentGoal.q.multiply(relaxed).normalize(),scale:target.scale});
    }
    return output;
  }
  clearHandContacts(){this.handContacts.LeftHand=0;this.handContacts.RightHand=0;}
  touchHand(key){
    const side=key.startsWith("Left")?"Left":key.startsWith("Right")?"Right":"";
    if(side&&(key.endsWith("Hand")||key.endsWith("Arm")))this.handContacts[side+"Hand"]=1;
  }
  handContact(key){return clamp(this.contactCompliance,0,1)*(this.handContacts[key]||0);}
  rawEndpoint(key){
    // The true wrist joint is the origin of the independently simulated hand body.
    const hand=this.handItems.get(key);return hand?hand.node.position.clone():this.endpointPosition(this.endpointItems.get(key));
  }
  endpointWeight(key){
    const base=key.endsWith("Hand")?this.handPositionWeight:this.footPositionWeight;
    // The full NBP 0g demonstration must retain the relaxed pose. In the
    // normal (15% bias) profile the requested weights apply in full.
    const relax=clamp((this.neutralBlend-NEUTRAL_PROFILE.defaultBlend)/(1-NEUTRAL_PROFILE.defaultBlend),0,1);
    return clamp(base,0,1)*(1-relax)*(1-.48*this.handContact(key));
  }
  setPeerContact(enabled){
    this.peerContact=Boolean(enabled)&&Boolean(this.peerLayer);
    if(!this.peerContact)this.clearHandContacts();
    for(const item of this.items)item.shape.filterCollideMask=LAYERS.VISUAL_WORLD|(this.peerContact?this.peerLayer:0);
  }
  endpointSlack(key){return clamp(key.endsWith("Hand")?this.handSlack:this.footSlack,0,.1);}
  endpointPosition(item){
    return item.node.position.add(rotate(this.B,item.endLocal,item.node.rotationQuaternion));
  }
  // Apply a bounded Cartesian velocity servo at the real distal joint.
  // Effective mass includes the lever arm and inverse inertia so the impulse
  // will translate AND rotate the physical segment without teleporting it.
  driveEndpoint(item,dt){
    const B=this.B,w=this.endpointWeight(item.endpoint);
    const target=pos(this.rig.nodes.get(item.endpoint));
    const feed=item.previousEndTarget?limitLength(target.subtract(item.previousEndTarget).scale(1/Math.max(dt,1e-5)),8):B.Vector3.Zero();
    item.previousEndTarget=target;
    if(w<=0)return;
    const q=item.node.rotationQuaternion,point=this.endpointPosition(item);
    const r=point.subtract(item.node.position.add(rotate(B,item.com,q)));
    const velocity=item.body.getLinearVelocity().add(B.Vector3.Cross(item.body.getAngularVelocity(),r));
    const goal=limitLength(outsideSlack(target.subtract(point),this.endpointSlack(item.endpoint)).scale(item.endpoint.endsWith("Foot")?36:32).add(feed.scale(.75)),12);
    const dv=goal.subtract(velocity),speed=dv.length();
    if(!finite(dv)||speed<1e-6)return;
    const axis=dv.scale(1/speed),torque=B.Vector3.Cross(r,axis),iq=q.multiply(item.inertiaQ);
    const local=localVector(B,torque,iq);
    const invMass=1/Math.max(.05,item.mass)
      +local.x*local.x/Math.max(.00005,item.inertia.x)
      +local.y*local.y/Math.max(.00005,item.inertia.y)
      +local.z*local.z/Math.max(.00005,item.inertia.z);
    const effective=1/Math.max(.001,invMass);
    const response=(1-Math.exp(-30*dt))*w;
    const magnitude=Math.min(speed*effective*response*2.3,item.mass*.65);
    const impulse=axis.scale(magnitude);
    if(finite(impulse))item.body.applyImpulse(impulse,point);
  }
  // Final render-only positional correction. The actual simulated bend plane
  // supplies the pole; only the endpoint is moved towards the reference.
  // The analytical solver preserves both bone lengths and clamps unreachable targets.
  correctVisualEndpoints(){
    const B=this.B;
    const sums={hand:0,foot:0,handRaw:0,footRaw:0};
    for(const [key,chain] of Object.entries(CHAINS)){
      const item=this.endpointItems.get(key);if(!item)continue;
      const contact=this.handContact(key)*clamp(this.blend,0,1),w=this.endpointWeight(key)*clamp(this.blend,0,1)*(1-.72*contact);
      const [a,b,c]=chain.map(k=>this.visual.get(k));
      const ref=this.rig.nodes.get(key),target=worldPosition(ref);
      if(w>1e-5||contact>1e-5){
        const mid=worldPosition(b),end=worldPosition(c),root=worldPosition(a);
        // During actual peer contact use the measured physical wrist as a candidate.
        // Never translate bones: solve within their fixed reach and let IK regain
        // the recorded target smoothly after the contact fades.
        const natural=B.Vector3.Lerp(end,this.rawEndpoint(key),contact*.85*clamp(this.blend,0,1));
        const desired=natural.add(outsideSlack(target.subtract(natural),this.endpointSlack(key)+.08*contact).scale(w));
        const direction=desired.subtract(root);
        let pole=mid;
        // A nearly straight chain has no reliable simulated bend plane.
        // Fall back to the original elbow/knee or authored pole in that case.
        if(direction.lengthSquared()>1e-6){
          const d=direction.normalize(),p=mid.subtract(root);
          if(p.subtract(d.scale(B.Vector3.Dot(p,d))).length()<.009){
            const referenceMid=worldPosition(this.rig.nodes.get(chain[1]));
            pole=this.rig.controls?.get(key+"Pole")?worldPosition(this.rig.controls.get(key+"Pole")):referenceMid;
          }
        }
        const limits=this.rig.limits?.[key]||{minFlex:1,maxFlex:key.endsWith("Foot")?145:155};
        solveTwoBone(B,a,b,c,desired,pole,{...limits,weight:1});
        // Use the measured hand orientation, then blend back toward the source.
        // Feet keep the original ankle orientation treatment.
        const src=pose(B,ref),current=pose(B,c),physical=this.handItems.get(key)?.node.rotationQuaternion||current.q;
        const orientation=B.Quaternion.Slerp(physical,src.q,w).normalize();
        setWorldRotation(B,c,src,orientation);c.computeWorldMatrix(true);
      }
      const type=key.endsWith("Hand")?"hand":"foot";
      sums[type]+=B.Vector3.Distance(worldPosition(c),target);
      sums[type+"Raw"]+=B.Vector3.Distance(this.rawEndpoint(key),target);
    }
    this.stats.handError=sums.hand/2;this.stats.footError=sums.foot/2;
    this.stats.handPhysicsError=sums.handRaw/2;this.stats.footPhysicsError=sums.footRaw/2;
  }
  beforeStep(dt=1/60){
    if(!this.enabled)return;
    this.measureStart=performance.now();
    for(const key of Object.keys(this.handContacts))this.handContacts[key]*=Math.exp(-dt/.22);
    const B=this.B;
    if(this.needsReset)return;
    const goals=this.goalPoses();
    for(const item of this.items){
      const target=goals.get(item.key);
      if(item.follower){
        // Follow the connected visual neck/head position, but use the current
        // source orientation. This body is kinematic and cannot pull on Spine2.
        item.body.setTargetTransform(pose(B,this.visual.get(item.key)).p,target.q);
        continue;
      }
      if(!item.link){item.body.setTargetTransform(target.p,target.q);continue;}
      // Quaternion position servo with physically applied angular impulses.
      // No direct writes to the source rig or gameplay bodies.
      const current=item.node.rotationQuaternion;
      const err=target.q.multiply(current.conjugate()).normalize();
      if(err.w<0)err.scaleInPlace(-1);
      const vec=new B.Vector3(err.x,err.y,err.z),vlen=vec.length();
      const angle=2*Math.atan2(vlen,clamp(err.w,0,1));
      const endpoint=item.endpoint||(item.key.endsWith("Hand")?item.key:item.key.endsWith("Arm")?item.key.replace(/Arm$/,"Hand"):item.key.endsWith("UpLeg")?item.key.replace(/UpLeg$/,"Foot"):null);
      // Do not demand exact elbow/knee rotation while asking the wrist/ankle
      // to hit a different point. Give the point servo priority.
      const priority=endpoint?this.endpointWeight(endpoint):0;
      const angularFactor=(1-priority*(item.endpoint ? .45 : .22))*(1-.65*(endpoint?this.handContact(endpoint):0));
      const goal=vlen>1e-6?vec.scale(clamp(this.stiffness*(item.link.servoScale||1)*angularFactor*angle,0,24)/vlen):B.Vector3.Zero();
      const velocity=item.body.getAngularVelocity();
      if(!finite(velocity)||!finite(current)){this.reset();return;}
      const dv=goal.subtract(velocity).scale(1-Math.exp(-clamp(this.damping*(item.link.dampingScale||1),2,28)*dt));
      const dvLen=dv.length();if(dvLen>10)dv.scaleInPlace(10/dvLen);
      // Convert desired delta-omega into impulse using the shape's inertia tensor.
      const iq=current.multiply(item.inertiaQ);
      const local=localVector(B,dv,iq);
      const impulse=rotate(B,local.multiply(item.inertia),iq);
      if(finite(impulse))item.body.applyAngularImpulse(impulse);
    }
    for(const item of this.endpointItems.values())this.driveEndpoint(item,dt);
  }
  afterStep(){
    if(!this.enabled)return;
    const B=this.B;
    if(this.needsReset){
      for(const item of this.items)item.body.setPrestepType(B.PhysicsPrestepType.DISABLED);
      this.needsReset=false;
    }
    const items=new Map(this.items.map(i=>[i.key,i]));
    let error=0,dynamicCount=0;
    for(const [key,ref] of this.entries){
      const target=this.visual.get(key);copyLocal(B,ref,target);
      const item=items.get(key),pinned=key==="Neck"||key==="Head";
      if(item||pinned){
        // Neck and head: compensate for the simulated parent's rotation so
        // absolute orientation is exactly the original animation / HeadLook.
        // Leave local positions and scale intact; this preserves neck continuity.
        const src=pose(B,ref),rot=pinned?src.q:item.node.rotationQuaternion;
        if(!finite(rot)||!pinned&&(!finite(item.node.position)||B.Vector3.Distance(src.p,item.node.position)>3)){this.reset();return;}
        const goal=pinned?src.q:B.Quaternion.Slerp(src.q,rot,this.blend).normalize();
        setWorldRotation(B,target,src,goal);
        if(item?.link){error+=2*Math.acos(clamp(Math.abs(B.Quaternion.Dot(src.q,rot)),0,1));dynamicCount++;}
      }
      target.computeWorldMatrix(true);
    }
    this.correctVisualEndpoints();
    const ms=performance.now()-this.measureStart;
    this.stats.stepMs=this.stats.steps?this.stats.stepMs*.93+ms*.07:ms;
    this.stats.peakMs=Math.max(this.stats.peakMs,ms);this.stats.steps++;
    this.stats.error=error/Math.max(1,dynamicCount)*180/Math.PI;
  }
  // The target rig may be evaluated between two physics steps (or after
  // physics in the native Editor lifecycle). Keep the head exact at render time.
  syncHead(){
    if(!this.enabled)return;
    const B=this.B;
    for(const [key,ref] of this.headEntries){
      const target=this.visual.get(key);copyLocal(B,ref,target);
      if(key==="Neck"||key==="Head"){
        const src=pose(B,ref);setWorldRotation(B,target,src,src.q);
      }
      target.computeWorldMatrix(true);
    }
  }
  nudge(){
    if(!this.enabled)return;
    const B=this.B;
    const torso=this.items.find(x=>x.key==="Spine2");
    const hand=this.items.find(x=>x.key==="LeftForeArm");
    // Cartoon wobble test only, applied to the cosmetic bodies.
    for(const [item,axis] of [[torso,new B.Vector3(0,0,1)],[hand,new B.Vector3(1,0,0)]]){
      if(item)item.body.applyAngularImpulse(axis.scale(Math.max(item.inertia.x,item.inertia.y,item.inertia.z)*4));
    }
  }
  disable(){
    const scene=this.scene;
    if(this.beforeObserver)scene.onBeforePhysicsObservable.remove(this.beforeObserver);
    if(this.afterObserver)scene.onAfterPhysicsObservable.remove(this.afterObserver);
    this.beforeObserver=this.afterObserver=null;
    for(const x of this.skinLinks)x.bone.linkTransformNode(x.original);
    for(const link of this.links)link.dispose();
    for(const item of this.items){item.body.dispose();item.shape.dispose();}
    this.floor?.dispose();this.floorShape?.dispose();
    this.floor=null;this.floorShape=null;this.links=[];this.items=[];this.endpointItems.clear();this.handItems.clear();this.clearHandContacts();this.enabled=false;this.needsReset=false;
    this.stats.bodies=0;this.stats.constraints=0;
  }
  dispose(){this.disable();}
}
