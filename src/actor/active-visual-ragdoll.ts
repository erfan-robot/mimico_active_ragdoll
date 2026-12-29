import {CHAINS, LIMB_NAMES, JOINT_PARENTS, type ActorJointName, type ActorControlName, type LimbName} from "./rig-profile.mjs";
import {solveTwoBone,worldPosition,clamp,jointRotation} from "./rig-math.mjs";
import {LAYERS,VIS_PREFIX,PHY_PREFIX,SEGMENTS,NEUTRAL_PROFILE,ENDPOINT_PROFILE,TRACKING_PROFILE_DEFAULT,validateTrackingProfile,trackingRegion,type TrackingProfile,type VisualMembershipLayer,type VisualProxyKey,type VisualPhysicsMetadata,type SphereShape,type VisualProxyShape} from "./visual-physics-profile.mjs";
import {limitLength,outsideSlack,endpointInBody,rotate,pose,pos,localVector,copyLocal,finite,setWorldRotation,topological,type WorldPose} from "./visual-geometry.mjs";

// Cosmetic physics only. The original mixamorig nodes, animation groups and replay
// state are read-only to this controller. All writes go to VIS_ / PHY_ nodes.
import type {Bone, Node, Observer, PhysicsBody, PhysicsShape, Scene, Skeleton, TransformNode, Vector3, Quaternion} from "babylonjs";
import {compactHeadShape,COMPACT_HEAD_SCALE} from "./head-clearance-profile.mjs";
import type {CharacterRig} from "./character-rig.mjs";
import {nativeConstraintLimits,type NativeVisualEngine,type NativeVisualItem,type NativeEndpointItem,type NativeVisualConstraint} from "./visual-native-resources.mjs";

export type NativeSourceRig = Pick<CharacterRig,"nodes"> & Partial<Pick<CharacterRig,"controls"|"weights"|"limits"|"names">>;
export interface NativeVisualOptions {
  visualNodes?:ReadonlyMap<ActorJointName,TransformNode>;
  physicsNodes?:ReadonlyMap<VisualProxyKey,TransformNode>;
  floorNode?:TransformNode|null;
  skeletons?:readonly Skeleton[];
  boneKeys?:ReadonlyMap<Bone,ActorJointName>|null;
  ownFloor?:boolean;
  visualLayer?:VisualMembershipLayer;
  peerLayer?:VisualMembershipLayer|0;
  compactHead?:boolean;
}
interface SerializedProxy extends TransformNode {metadata:{visualPhysics:VisualPhysicsMetadata};}
interface SkinLink {bone:Bone;key:ActorJointName;original:TransformNode;}
export type HandKey="LeftHand"|"RightHand";
export const BOXING_GLOVE_RADIUS=.19;
export interface VisualRagdollStats {stepMs:number;peakMs:number;steps:number;bodies:number;constraints:number;error:number;handError:number;footError:number;handPhysicsError:number;footPhysicsError:number;}
function required<K,V>(map:ReadonlyMap<K,V>,key:K):V {
  const value=map.get(key);
  if(value===undefined)throw Error("Missing visual rig entry: "+String(key));
  return value;
}
const isJoint=(key:unknown):key is ActorJointName=>typeof key==="string"&&Object.hasOwn(JOINT_PARENTS,key);
const isLimb=(key:unknown):key is LimbName=>typeof key==="string"&&Object.hasOwn(CHAINS,key);
const isHand=(key:string):key is HandKey=>key==="LeftHand"||key==="RightHand";

export class ActiveVisualRagdoll {
  declare B:NativeVisualEngine;
  declare scene:Scene;
  declare rig:NativeSourceRig;
  declare visual:Map<ActorJointName,TransformNode>;
  declare proxies:Map<VisualProxyKey,SerializedProxy>;
  declare entries:[ActorJointName,TransformNode][];
  declare headEntries:[ActorJointName,TransformNode][];
  declare visualLayer:VisualMembershipLayer;
  declare peerLayer:VisualMembershipLayer|0;
  declare peerContact:boolean;
  declare ownFloor:boolean;
  declare floorNode:TransformNode|null;
  declare links:NativeVisualConstraint[];
  declare items:NativeVisualItem[];
  declare enabled:boolean;
  private tracking:TrackingProfile=TRACKING_PROFILE_DEFAULT;
  setTrackingProfile(profile:TrackingProfile):TrackingProfile{
    this.tracking=validateTrackingProfile(profile);return this.tracking;
  }
  getTrackingProfile():TrackingProfile{return this.tracking;}
  // Optional cosmetic goal filter, advanced once per native fixed tick.
  // The host pose, animated pelvis, head and collision/query layers are never filtered.
  private smoothTransitions=false;
  private filteredAngles=new Map<VisualProxyKey,Quaternion>();
  private filteredEndpoints=new Map<LimbName,Vector3>();
  private tickEndpoints=new Map<LimbName,Vector3>();
  private effectiveTracking:TrackingProfile=TRACKING_PROFILE_DEFAULT;
  setTransitionSmoothing(enabled:boolean):boolean{
    if(typeof enabled!=="boolean")throw Error("Expected boolean transition smoothing");
    if(this.smoothTransitions!==enabled){this.smoothTransitions=enabled;this.clearTransitionHistory();}
    return this.smoothTransitions;
  }
  getTransitionSmoothing():boolean{return this.smoothTransitions;}
  private clearTransitionHistory(){
    this.filteredAngles.clear();this.filteredEndpoints.clear();this.tickEndpoints.clear();
    this.effectiveTracking=this.tracking;
  }
  private smoothGoals(goals:Map<VisualProxyKey,WorldPose>,dt:number){
    if(!this.smoothTransitions)return;
    const B=this.B,hips=required(goals,"Hips"),alpha=1-Math.exp(-dt/.045);
    // Compare in the current hips frame, so host movement does not become
    // stored world-space lag. Bound residual angular/endpoint lag.
    for(const item of this.items){
      if(!item.link)continue;
      const goal=required(goals,item.key),raw=hips.q.conjugate().multiply(goal.q).normalize();
      const previous=this.filteredAngles.get(item.key);
      let q=previous?B.Quaternion.Slerp(previous,raw,alpha).normalize():raw;
      const error=2*Math.acos(clamp(Math.abs(B.Quaternion.Dot(q,raw)),0,1));
      if(error>Math.PI/12)q=B.Quaternion.Slerp(raw,q,(Math.PI/12)/error).normalize();
      this.filteredAngles.set(item.key,q);
      goals.set(item.key,{...goal,q:hips.q.multiply(q).normalize()});
    }
    for(const key of LIMB_NAMES){
      const raw=localVector(B,pos(required(this.rig.nodes,key)).subtract(hips.p),hips.q);
      const previous=this.filteredEndpoints.get(key);
      const candidate=previous?B.Vector3.Lerp(previous,raw,alpha):raw;
      const filtered=raw.add(limitLength(candidate.subtract(raw),.035));
      this.filteredEndpoints.set(key,filtered);
      this.tickEndpoints.set(key,hips.p.add(rotate(B,filtered,hips.q)));
    }
    const gain=(region:keyof TrackingProfile)=>this.effectiveTracking[region]+(this.tracking[region]-this.effectiveTracking[region])*alpha;
    this.effectiveTracking={torso:gain("torso"),arms:gain("arms"),legs:gain("legs")};
  }
  declare stiffness:number;
  declare damping:number;
  declare blend:number;
  declare neutralBlend:number;
  declare gravityScale:number;
  declare baseGravityFactor:number;
  declare handPositionWeight:number;
  declare footPositionWeight:number;
  declare handSlack:number;
  declare footSlack:number;
  declare endpointItems:Map<LimbName,NativeEndpointItem>;
  declare handItems:Map<LimbName,NativeVisualItem>;
  private readonly equipmentShapes=new Map<HandKey,SphereShape>();
  private compactShape:SphereShape|null=null;
  private headSkinNode:TransformNode|null=null;
  private skinVisual=false;
  declare contactCompliance:number;
  declare handContacts:Record<HandKey,number>;
  declare stats:VisualRagdollStats;
  declare beforeObserver:Observer<Scene>|null;
  declare afterObserver:Observer<Scene>|null;
  declare floor:PhysicsBody|null;
  declare floorShape:PhysicsShape|null;
  declare needsReset:boolean;
  declare measureStart:number;
  declare skinLinks:SkinLink[];

  constructor(B:NativeVisualEngine,scene:Scene,rig:NativeSourceRig,{visualNodes,physicsNodes,floorNode,skeletons=scene.skeletons,boneKeys=null,ownFloor=true,visualLayer=LAYERS.VISUAL,peerLayer=0,compactHead=false}:NativeVisualOptions={}){
    this.B=B;this.scene=scene;this.rig=rig;
    this.visual=new Map();this.proxies=new Map();this.entries=topological(rig);
    const neck=rig.nodes.get("Neck");
    this.headEntries=this.entries.filter(([,n])=>{for(let p:Node|null=n;p;p=p.parent)if(p===neck)return true;return false;});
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
      this.proxies.set(def.key,n as SerializedProxy);
    }
    this.skinLinks=[];
    for(const s of skeletons)for(const bone of s.bones){
      const key=boneKeys?boneKeys.get(bone):bone.name.replace(/^mixamorig/,"");
      if(isJoint(key)&&this.visual.has(key))this.skinLinks.push({bone,key,original:required(rig.nodes,key)});
    }
    if(compactHead){
      const shape=required(this.proxies,"Head").metadata.visualPhysics.shape;
      if(shape.kind!=="sphere")throw Error("Compact head requires calibrated sphere");
      this.compactShape=compactHeadShape(shape);
      this.headSkinNode=new B.TransformNode(required(rig.nodes,"Head").name+"_CompactSkin",scene);
      this.headSkinNode.rotationQuaternion=B.Quaternion.Identity();
      this.setSkinView(false);
    }
  }
  // An appearance-only skin link: animation nodes, collider anchors and
  // local bone lengths are unchanged. Skeleton children inherit this head
  // bone's uniform scale, including the face skin.
  syncSkinAppearance():void{
    if(!this.headSkinNode)return;
    const source=required(this.skinVisual?this.visual:this.rig.nodes,"Head");
    this.headSkinNode.parent=source.parent;
    copyLocal(this.B,source,this.headSkinNode);
    this.headSkinNode.scaling.scaleInPlace(COMPACT_HEAD_SCALE);
    this.headSkinNode.computeWorldMatrix(true);
  }
  setSkinView(visual:boolean):void{
    this.skinVisual=Boolean(visual);
    this.syncSkinAppearance();
    for(const x of this.skinLinks){
      const target=x.key==="Head"&&this.headSkinNode?this.headSkinNode:visual?required(this.visual,x.key):x.original;
      if(x.bone.getTransformNode()!==target)x.bone.linkTransformNode(target);
    }
  }
  get compactHeadEnabled(){return this.compactShape!==null;}

  enable({observers=true}={}){
    if(this.enabled)return;
    const B=this.B,scene=this.scene,pe=scene.getPhysicsEngine();
    if(!pe||pe.getPluginVersion()!==2)throw new Error("Havok Physics V2 must be enabled first.");
    let pendingBody:PhysicsBody|null=null,pendingShape:PhysicsShape|null=null,pendingConstraint:NativeVisualConstraint|null=null;
    try{
      if(this.ownFloor){
      const floorNode=this.floorNode;if(!floorNode)throw Error("Missing authored visual floor");
      // An independent STATIC visual floor: it can never push a gameplay body.
      this.floor=new B.PhysicsBody(floorNode,B.PhysicsMotionType.STATIC,false,scene);
      this.floorShape=new B.PhysicsShapeBox(B.Vector3.Zero(),B.Quaternion.Identity(),new B.Vector3(8,.15,8),scene);
      this.floorShape.filterMembershipMask=LAYERS.VISUAL_WORLD;this.floorShape.filterCollideMask=this.visualLayer|this.peerLayer;
      this.floorShape.material={friction:.5,restitution:.08};
      this.floor.shape=this.floorShape;
      }
      this.baseGravityFactor=clamp(9.81/Math.max(.001,pe.gravity.length()),0,1);
      const gravityFactor=this.baseGravityFactor*this.gravityScale;
      const byKey=new Map<VisualProxyKey,NativeVisualItem>();
      for(const def of SEGMENTS){
        const n=required(this.proxies,def.key),{mass}=n.metadata.visualPhysics,shape=this.visualShape(def.key);
        const follower=Boolean(def.follower);
        // Ignore an older serialized head link too, so no head mass/constraint
        // can pull on the torso. The head collider is an independent follower.
        const link=follower?null:n.metadata.visualPhysics.link;
        const target=pose(B,required(this.rig.nodes,def.key));
        n.position.copyFrom(target.p);jointRotation(n).copyFrom(target.q);
        n.computeWorldMatrix(true);
        const body=pendingBody=new B.PhysicsBody(n,link?B.PhysicsMotionType.DYNAMIC:B.PhysicsMotionType.ANIMATED,false,scene);
        let s:PhysicsShape;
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
        const item:NativeVisualItem={key:def.key,node:n,body,shape:s,link,follower,neutralQ:link?.neutralRotation?B.Quaternion.FromArray(link.neutralRotation).normalize():null,inertia:inertia.clone(),inertiaQ:props.inertiaOrientation?.clone()||B.Quaternion.Identity(),mass:props.mass||mass,com:props.centerOfMass?.clone()||B.Vector3.Zero()};
        this.items.push(item);pendingBody=pendingShape=null;byKey.set(def.key,item);
        if(isHand(def.key))this.handItems.set(def.key,item);
        if(def.key.endsWith("ForeArm")||def.key.endsWith("Leg")&&!def.key.endsWith("UpLeg")){
          const endpoint=def.key.replace(/ForeArm$/,"Hand").replace(/Leg$/,"Foot");
          if(!isLimb(endpoint)||shape.kind!=="capsule")throw Error("Invalid authored endpoint proxy "+def.key);
          const endpointItem:NativeEndpointItem=Object.assign(item,{endpoint,endLocal:endpointInBody(B,shape)});
          this.endpointItems.set(endpoint,endpointItem);
        }
        if(link){
          const parent=required(byKey,link.parent);
          const limits=nativeConstraintLimits(B,link);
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
      this.enabled=true;this.setSkinView(true);this.reset();
      if(observers){
        this.beforeObserver=scene.onBeforePhysicsObservable.add(()=>this.beforeStep());
        this.afterObserver=scene.onAfterPhysicsObservable.add(()=>this.afterStep());
      }
    }catch(error){
      pendingConstraint?.dispose();pendingBody?.dispose();pendingShape?.dispose();
      this.disable();throw error;
    }
  }
  // Equipment changes only the connected native hand shape. The authored
  // source metadata is never rewritten; no additional rigid bodies or links.
  visualShape(key:VisualProxyKey):VisualProxyShape{
    return (key==="Head"?this.compactShape:isHand(key)?this.equipmentShapes.get(key):undefined)??required(this.proxies,key).metadata.visualPhysics.shape;
  }
  hasBoxingGlove(key:HandKey):boolean{return this.equipmentShapes.has(key);}
  setBoxingGlove(key:HandKey,equipped:boolean):void{
    if(!isHand(key)||typeof equipped!=="boolean")throw Error("Invalid glove slot");
    if(equipped===this.hasBoxingGlove(key))return;
    const bare=required(this.proxies,key).metadata.visualPhysics.shape;
    if(bare.kind!=="capsule")throw Error("Glove requires a calibrated hand capsule");
    const fitted:VisualProxyShape=equipped?Object.freeze({kind:"sphere",center:Object.freeze(bare.a.map((v,i)=>(v+bare.b[i])*.5) as [number,number,number]),radius:BOXING_GLOVE_RADIUS}):bare;
    const item=this.handItems.get(key);
    if(item){
      const B=this.B,old=item.shape,next=fitted.kind==="sphere"?new B.PhysicsShapeSphere(B.Vector3.FromArray(fitted.center),fitted.radius,this.scene):new B.PhysicsShapeCapsule(B.Vector3.FromArray(fitted.a),B.Vector3.FromArray(fitted.b),fitted.radius,this.scene);
      try{
        next.filterMembershipMask=old.filterMembershipMask;
        next.filterCollideMask=old.filterCollideMask;
        next.material={friction:.42,restitution:.08};
        item.body.shape=next;
        // Recompute distribution for the new shape at the same hand mass.
        item.body.setMassProperties({mass:item.mass});
        const props=item.body.getMassProperties();
        item.inertia.copyFrom(props.inertia??new B.Vector3(item.mass*.02,item.mass*.02,item.mass*.02));
        item.inertiaQ.copyFrom(props.inertiaOrientation??B.Quaternion.Identity());
        item.com.copyFrom(props.centerOfMass??B.Vector3.Zero());
      }catch(error){
        item.body.shape=old;item.body.setMassProperties({mass:item.mass});next.dispose();throw error;
      }
      item.shape=next;old.dispose();
    }
    if(fitted.kind==="sphere")this.equipmentShapes.set(key,fitted);else this.equipmentShapes.delete(key);
    this.clearHandContacts();
  }
  reset(){
    if(!this.enabled)return;
    const B=this.B;
    this.needsReset=true;this.clearHandContacts();this.clearTransitionHistory();
    for(const item of this.items){
      const p=pose(B,required(this.rig.nodes,item.key));
      item.node.position.copyFrom(p.p);jointRotation(item.node).copyFrom(p.q);
      item.node.computeWorldMatrix(true);
      item.body.setLinearVelocity(B.Vector3.Zero());item.body.setAngularVelocity(B.Vector3.Zero());
      item.body.setPrestepType(B.PhysicsPrestepType.TELEPORT);
      item.previousEndTarget=null;
    }
    for(const [key,n] of this.entries)copyLocal(B,n,required(this.visual,key));
    this.syncSkinAppearance();
  }
  // Scale only dynamic cosmetic bodies; world/gameplay gravity never changes.
  setGravityScale(value:number){
    const scale=clamp(value,0,1);
    if(scale===this.gravityScale)return;
    this.gravityScale=scale;
    for(const item of this.items)if(item.link)item.body.setGravityFactor(this.baseGravityFactor*scale);
  }
  goalPoses():Map<VisualProxyKey,WorldPose>{
    const B=this.B,output=new Map<VisualProxyKey,WorldPose>(),reference=new Map<VisualProxyKey,WorldPose>(),blend=clamp(this.neutralBlend,0,1);
    for(const item of this.items){
      const target=pose(B,required(this.rig.nodes,item.key));reference.set(item.key,target);
      if(!item.link||!item.neutralQ||blend===0){output.set(item.key,target);continue;}
      const parentRef=required(reference,item.link.parent),parentGoal=required(output,item.link.parent);
      const refRelative=parentRef.q.conjugate().multiply(target.q).normalize();
      const side=item.key.startsWith("Left")?"Left":item.key.startsWith("Right")?"Right":"";
      const chain=item.key.endsWith("Arm")?side+"Hand":item.key.endsWith("Leg")?side+"Foot":"";
      const ik=isLimb(chain)?(this.rig.weights?.[chain]||0):0;
      const influence=blend*(1-.9*clamp(ik,0,1)*(1-blend));
      const relaxed=B.Quaternion.Slerp(refRelative,item.neutralQ,influence).normalize();
      output.set(item.key,{p:target.p,q:parentGoal.q.multiply(relaxed).normalize(),scale:target.scale});
    }
    return output;
  }
  clearHandContacts(){this.handContacts.LeftHand=0;this.handContacts.RightHand=0;}
  touchHand(key:string){
    const side=key.startsWith("Left")?"Left":key.startsWith("Right")?"Right":"";
    if(side&&(key.endsWith("Hand")||key.endsWith("Arm")))this.handContacts[`${side}Hand` as HandKey]=1;
  }
  handContact(key:LimbName){return clamp(this.contactCompliance,0,1)*(isHand(key)?this.handContacts[key]||0:0);}
  rawEndpoint(key:LimbName){
    // The true wrist joint is the origin of the independently simulated hand body.
    const hand=this.handItems.get(key);return hand?hand.node.position.clone():this.endpointPosition(required(this.endpointItems,key));
  }
  endpointWeight(key:LimbName){
    const base=key.endsWith("Hand")?this.handPositionWeight:this.footPositionWeight;
    // The full NBP 0g demonstration must retain the relaxed pose. In the
    // normal (15% bias) profile the requested weights apply in full.
    const relax=clamp((this.neutralBlend-NEUTRAL_PROFILE.defaultBlend)/(1-NEUTRAL_PROFILE.defaultBlend),0,1);
    return clamp(base,0,1)*(1-relax)*(1-.48*this.handContact(key));
  }
  setPeerContact(enabled:boolean){
    this.peerContact=Boolean(enabled)&&Boolean(this.peerLayer);
    if(!this.peerContact)this.clearHandContacts();
    for(const item of this.items)item.shape.filterCollideMask=LAYERS.VISUAL_WORLD|(this.peerContact?this.peerLayer:0);
  }
  endpointSlack(key:LimbName){return clamp(key.endsWith("Hand")?this.handSlack:this.footSlack,0,.1);}
  endpointPosition(item:NativeEndpointItem){
    return item.node.position.add(rotate(this.B,item.endLocal,jointRotation(item.node)));
  }
  // Apply a bounded Cartesian velocity servo at the real distal joint.
  // Effective mass includes the lever arm and inverse inertia so the impulse
  // will translate AND rotate the physical segment without teleporting it.
  driveEndpoint(item:NativeEndpointItem,dt:number){
    const B=this.B,w=this.endpointWeight(item.endpoint);
    const target=this.tickEndpoints.get(item.endpoint)??pos(required(this.rig.nodes,item.endpoint));
    const feed=item.previousEndTarget?limitLength(target.subtract(item.previousEndTarget).scale(1/Math.max(dt,1e-5)),8):B.Vector3.Zero();
    item.previousEndTarget=target;
    if(w<=0)return;
    const q=jointRotation(item.node),point=this.endpointPosition(item);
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
  // Presentation-only extension point: the target wrist and native bodies stay
  // untouched. The default uses the original simulated bend plane.
  protected visualElbowPole(_key:LimbName,_root:Vector3,_desired:Vector3,pole:Vector3):Vector3{return pole;}
  // Final render-only positional correction. The actual simulated bend plane
  // supplies the pole; only the endpoint is moved towards the reference.
  // The analytical solver preserves both bone lengths and clamps unreachable targets.
  correctVisualEndpoints(){
    const B=this.B;
    const sums={hand:0,foot:0,handRaw:0,footRaw:0};
    for(const key of LIMB_NAMES){
      const chain=CHAINS[key];
      const item=this.endpointItems.get(key);if(!item)continue;
      const contact=this.handContact(key)*clamp(this.blend,0,1),w=this.endpointWeight(key)*clamp(this.blend,0,1)*(1-.72*contact);
      const [a,b,c]=chain.map(k=>required(this.visual,k));
      const ref=required(this.rig.nodes,key),sourceTarget=worldPosition(ref);
      // The host may move the source root between native and presentation
      // phases; reconstruct the cached local goal in the current hips frame.
      const offset=this.filteredEndpoints.get(key);
      const hips=offset?pose(B,required(this.rig.nodes,"Hips")):null;
      const target=offset&&hips?hips.p.add(rotate(B,offset,hips.q)):sourceTarget;
      if(w>1e-5||contact>1e-5){
        const mid=worldPosition(b),end=worldPosition(c),root=worldPosition(a);
        // During actual peer contact use the measured physical wrist as a candidate.
        // Never translate bones: solve within their fixed reach and let IK regain
        // the recorded target smoothly after the contact fades.
        // Equipped round gloves use the native wrist pose more faithfully during
        // contact: matching the calibrated local sphere center requires both
        // wrist position and orientation. Preserve the existing bare-hand/foot
        // path and the decaying contact envelope; no physics state is changed.
        const gloveContact=isHand(key)&&this.hasBoxingGlove(key)?clamp(contact*1.25,0,1):0;
        const align=Math.max(contact*.85*clamp(this.blend,0,1),gloveContact);
        const natural=B.Vector3.Lerp(end,this.rawEndpoint(key),align);
        const desired=natural.add(outsideSlack(target.subtract(natural),this.endpointSlack(key)+.08*contact).scale(w*(1-gloveContact)));
        const direction=desired.subtract(root);
        let pole=mid;
        // A nearly straight chain has no reliable simulated bend plane.
        // Fall back to the original elbow/knee or authored pole in that case.
        if(direction.lengthSquared()>1e-6){
          const d=direction.normalize(),p=mid.subtract(root);
          if(p.subtract(d.scale(B.Vector3.Dot(p,d))).length()<.009){
            const referenceMid=worldPosition(required(this.rig.nodes,chain[1]));
            const control=this.rig.controls?.get(`${key}Pole` as ActorControlName);
            pole=control?worldPosition(control):referenceMid;
          }
        }
        pole=this.visualElbowPole(key,root,desired,pole);
        const limits=this.rig.limits?.[key]||{minFlex:1,maxFlex:key.endsWith("Foot")?145:155};
        solveTwoBone(B,a,b,c,desired,pole,{...limits,weight:1});
        // Use the measured hand orientation, then blend back toward the source.
        // Feet keep the original ankle orientation treatment.
        const src=pose(B,ref),current=pose(B,c),physical=this.handItems.get(key)?.node.rotationQuaternion||current.q;
        const orientation=B.Quaternion.Slerp(physical,src.q,w*(1-gloveContact)).normalize();
        setWorldRotation(B,c,src,orientation);c.computeWorldMatrix(true);
      }
      const type=key.endsWith("Hand")?"hand":"foot";
      sums[type]+=B.Vector3.Distance(worldPosition(c),sourceTarget);
      sums[type==="hand"?"handRaw":"footRaw"]+=B.Vector3.Distance(this.rawEndpoint(key),sourceTarget);
    }
    this.stats.handError=sums.hand/2;this.stats.footError=sums.foot/2;
    this.stats.handPhysicsError=sums.handRaw/2;this.stats.footPhysicsError=sums.footRaw/2;
  }
  beforeStep(dt=1/60){
    if(!this.enabled)return;
    this.measureStart=performance.now();
    for(const key of Object.keys(this.handContacts) as HandKey[])this.handContacts[key]*=Math.exp(-dt/.22);
    const B=this.B;
    if(this.needsReset)return;
    const goals=this.goalPoses();this.smoothGoals(goals,dt);
    for(const item of this.items){
      const target=required(goals,item.key);
      if(item.follower){
        // Follow the connected visual neck/head position, but use the current
        // source orientation. This body is kinematic and cannot pull on Spine2.
        item.body.setTargetTransform(pose(B,required(this.visual,item.key)).p,target.q);
        continue;
      }
      if(!item.link){item.body.setTargetTransform(target.p,target.q);continue;}
      // Quaternion position servo with physically applied angular impulses.
      // No direct writes to the source rig or gameplay bodies.
      const current=jointRotation(item.node);
      const err=target.q.multiply(current.conjugate()).normalize();
      if(err.w<0)err.scaleInPlace(-1);
      const vec=new B.Vector3(err.x,err.y,err.z),vlen=vec.length();
      const angle=2*Math.atan2(vlen,clamp(err.w,0,1));
      const endpoint=item.endpoint||(item.key.endsWith("Hand")?item.key:item.key.endsWith("Arm")?item.key.replace(/Arm$/,"Hand"):item.key.endsWith("UpLeg")?item.key.replace(/UpLeg$/,"Foot"):null);
      // Do not demand exact elbow/knee rotation while asking the wrist/ankle
      // to hit a different point. Give the point servo priority.
      const priority=isLimb(endpoint)?this.endpointWeight(endpoint):0;
      const angularFactor=(1-priority*(item.endpoint ? .45 : .22))*(1-.65*(isLimb(endpoint)?this.handContact(endpoint):0));
      const region=trackingRegion(item.key),gain=region?(this.smoothTransitions?this.effectiveTracking:this.tracking)[region]:1;
      const goal=vlen>1e-6?vec.scale(clamp(this.stiffness*gain*(item.link.servoScale||1)*angularFactor*angle,0,24)/vlen):B.Vector3.Zero();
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
    const items=new Map<ActorJointName,NativeVisualItem>(this.items.map(i=>[i.key,i]));
    let error=0,dynamicCount=0;
    for(const [key,ref] of this.entries){
      const target=required(this.visual,key);copyLocal(B,ref,target);
      const item=items.get(key),pinned=key==="Neck"||key==="Head";
      if(item||pinned){
        // Neck and head: compensate for the simulated parent's rotation so
        // absolute orientation is exactly the original animation / HeadLook.
        // Leave local positions and scale intact; this preserves neck continuity.
        const src=pose(B,ref),rot=pinned?src.q:jointRotation(item!.node);
        if(!finite(rot)||!pinned&&(!finite(item!.node.position)||B.Vector3.Distance(src.p,item!.node.position)>3)){this.reset();return;}
        const goal=pinned?src.q:B.Quaternion.Slerp(src.q,rot,this.blend).normalize();
        setWorldRotation(B,target,src,goal);
        if(item?.link){error+=2*Math.acos(clamp(Math.abs(B.Quaternion.Dot(src.q,rot)),0,1));dynamicCount++;}
      }
      target.computeWorldMatrix(true);
    }
    this.correctVisualEndpoints();
    this.syncSkinAppearance();
    const ms=performance.now()-this.measureStart;
    this.stats.stepMs=this.stats.steps?this.stats.stepMs*.93+ms*.07:ms;
    this.stats.peakMs=Math.max(this.stats.peakMs,ms);this.stats.steps++;
    this.stats.error=error/Math.max(1,dynamicCount)*180/Math.PI;
  }
  // The target rig may be evaluated between two physics steps (or after
  // physics in the native Editor lifecycle). Keep the head exact at render time.
  syncHead(){
    if(!this.enabled){this.syncSkinAppearance();return;}
    const B=this.B;
    for(const [key,ref] of this.headEntries){
      const target=required(this.visual,key);copyLocal(B,ref,target);
      if(key==="Neck"||key==="Head"){
        const src=pose(B,ref);setWorldRotation(B,target,src,src.q);
      }
      target.computeWorldMatrix(true);
    }
    this.syncSkinAppearance();
  }
  nudge(){
    if(!this.enabled)return;
    const B=this.B;
    const torso=this.items.find(x=>x.key==="Spine2");
    const hand=this.items.find(x=>x.key==="LeftForeArm");
    // Cartoon wobble test only, applied to the cosmetic bodies.
    for(const [item,axis] of [[torso,new B.Vector3(0,0,1)],[hand,new B.Vector3(1,0,0)]] as const){
      if(item)item.body.applyAngularImpulse(axis.scale(Math.max(item.inertia.x,item.inertia.y,item.inertia.z)*4));
    }
  }
  disable(){
    const scene=this.scene;
    if(this.beforeObserver)scene.onBeforePhysicsObservable.remove(this.beforeObserver);
    if(this.afterObserver)scene.onAfterPhysicsObservable.remove(this.afterObserver);
    this.beforeObserver=this.afterObserver=null;
    this.setSkinView(false);
    for(const link of this.links)link.dispose();
    for(const item of this.items){item.body.dispose();item.shape.dispose();}
    this.floor?.dispose();this.floorShape?.dispose();
    this.floor=null;this.floorShape=null;this.links=[];this.items=[];this.endpointItems.clear();this.handItems.clear();this.clearHandContacts();this.clearTransitionHistory();this.enabled=false;this.needsReset=false;
    this.stats.bodies=0;this.stats.constraints=0;
  }
  dispose(){this.disable();for(const x of this.skinLinks)x.bone.linkTransformNode(x.original);this.headSkinNode?.dispose(true);this.headSkinNode=null;}
}
