// Build cosmetic transform/proxy nodes from the actual source bind pose.
// No physics bodies, constraints, or host pose writes occur here.
import type * as Babylon from "babylonjs";
import type {Node, Quaternion, Scene, TransformNode, Vector3} from "babylonjs";
import type {CharacterRig} from "./character-rig.mjs";
import type {ActorJointName} from "./rig-profile.mjs";
import type {RigMathEngine} from "./rig-math.mjs";
import {VIS_PREFIX, PHY_PREFIX, SEGMENTS, NEUTRAL_PROFILE,
  type BodyVector, type BodyQuaternion, type VisualProxyKey, type VisualProxyShape,
  type VisualPhysicsLink, type VisualPhysicsMetadata} from "./visual-physics-profile.mjs";
import {rad, rotate, pose, pos, localVector, copyLocal, topological, arc, perpendicular, alignFrame,
  type WorldPose} from "./visual-geometry.mjs";

export type VisualRigAuthorEngine = RigMathEngine & Pick<typeof Babylon, "TransformNode">;
type SourceRig = Pick<CharacterRig, "nodes">;
export interface AuthoredVisualJoint extends TransformNode {
  metadata: {visualJoint: ActorJointName};
}
export interface AuthoredPhysicsProxy extends TransformNode {
  metadata: {visualPhysics: VisualPhysicsMetadata};
}
export interface AuthoredFloor extends TransformNode {
  metadata: {visualFloor: true};
}
export interface VisualRigAuthorOptions {
  prefix?: string;
  createFloor?: boolean;
}
export interface AuthoredVisualRig {
  visualNodes: Map<ActorJointName, AuthoredVisualJoint>;
  physicsNodes: Map<VisualProxyKey, AuthoredPhysicsProxy>;
  floorNode: AuthoredFloor | null;
}

function required<K extends string,V>(map:ReadonlyMap<K,V>, key:K):V {
  const value=map.get(key);
  if(value===undefined)throw Error("Missing authored rig entry: "+key);
  return value;
}
const vec=(v:Vector3):BodyVector=>[v.x,v.y,v.z];
const quat=(q:Quaternion):BodyQuaternion=>[q.x,q.y,q.z,q.w];
function authoredLink(proxies:ReadonlyMap<VisualProxyKey,AuthoredPhysicsProxy>,key:VisualProxyKey):VisualPhysicsLink {
  const link=required(proxies,key).metadata.visualPhysics.link;
  if(!link)throw Error("Missing authored dynamic link: "+key);
  return link;
}

function authorNeutralProfile(B:RigMathEngine,rig:SourceRig,proxyPose:ReadonlyMap<VisualProxyKey,WorldPose>,
  proxies:ReadonlyMap<VisualProxyKey,AuthoredPhysicsProxy>):void {
  const joint=(k:ActorJointName)=>pos(required(rig.nodes,k));
  const up=joint("Neck").subtract(joint("Hips")).normalize();
  const side=perpendicular(B,joint("LeftArm").subtract(joint("RightArm")),up);
  const forward=B.Vector3.Cross(side,up).normalize();
  if(B.Vector3.Dot(forward,joint("LeftToeBase").subtract(joint("LeftFoot")))<0)forward.scaleInPlace(-1);
  const down=up.scale(-1),neutral=new Map<VisualProxyKey,Quaternion>([...proxyPose].map(([key,t])=>[key,t.q.clone()]));
  const P=NEUTRAL_PROFILE;
  const direction=(a:ActorJointName,b:ActorJointName)=>joint(b).subtract(joint(a)).normalize();
  function chain(upper:VisualProxyKey,lower:VisualProxyKey,end:ActorJointName,flex:number,spread:number,bend:number,toward:Vector3,sign:number){
    const u0=direction(upper,lower),l0=direction(lower,end);
    const bend0=perpendicular(B,toward,u0);
    const u=down.scale(Math.cos(rad(flex))*Math.cos(rad(spread)))
      .add(forward.scale(Math.sin(rad(flex))*Math.cos(rad(spread))))
      .add(side.scale(sign*Math.sin(rad(spread)))).normalize();
    const bend1=perpendicular(B,toward,u);
    const l=u.scale(Math.cos(rad(bend))).add(bend1.scale(Math.sin(rad(bend)))).normalize();
    const delta=alignFrame(B,u0,bend0,u,bend1);
    neutral.set(upper,delta.multiply(required(proxyPose,upper).q).normalize());
    const lowerDelta=arc(B,rotate(B,l0,delta),l);
    neutral.set(lower,lowerDelta.multiply(delta).multiply(required(proxyPose,lower).q).normalize());
    const parent=required(proxyPose,upper),child=required(proxyPose,lower);
    const hingeAxis=B.Vector3.Cross(u0,bend0).normalize();
    const link=authoredLink(proxies,lower);
    const calibration:Pick<VisualPhysicsLink,"axisA"|"axisB"|"perpAxisA"|"perpAxisB"|"angularLimits"|"jointType">={
      axisA:vec(localVector(B,hingeAxis,parent.q)),axisB:vec(localVector(B,hingeAxis,child.q)),
      perpAxisA:vec(localVector(B,u0,parent.q)),perpAxisB:vec(localVector(B,u0,child.q)),
      angularLimits:lower.endsWith("ForeArm")?[[-12,150],[-45,45],[-24,24]]:[[-10,145],[-24,24],[-20,20]],
      jointType:lower.endsWith("ForeArm")?"elbow":"knee"
    };
    Object.assign(link,calibration);
  }
  for(const [name,sign] of [["Left",1],["Right",-1]] as const){
    chain(`${name}Arm`,`${name}ForeArm`,`${name}Hand`,P.shoulderForward,P.shoulderAbduction,P.elbowFlex,forward,sign);
    chain(`${name}UpLeg`,`${name}Leg`,`${name}Foot`,P.hipFlex,P.hipAbduction,P.kneeFlex,forward.scale(-1),sign);
  }
  // Relax wrists with their forearms, not independently towards the world bind orientation.
  for(const side of ["Left","Right"] as const){
    const hand=`${side}Hand` as const,fore=`${side}ForeArm` as const;
    neutral.set(hand,required(neutral,fore).multiply(required(proxyPose,fore).q.conjugate().multiply(required(proxyPose,hand).q)).normalize());
  }
  for(const def of SEGMENTS){
    if(!def.parent)continue;
    const link=authoredLink(proxies,def.key);
    link.neutralRotation=quat(required(neutral,def.parent).conjugate().multiply(required(neutral,def.key)).normalize());
    link.servoScale=def.key==="Spine2"?1.12:def.key.endsWith("Hand")?1.15:def.key.endsWith("ForeArm")?.92:1;
    if(def.key.endsWith("Hand"))link.jointType="wrist";
    link.dampingScale=1;
  }
}

// Used by the scene-authoring tool and by standalone actors at allocation.
// The original source hierarchy is borrowed; only newly allocated nodes mutate.
export function authorVisualRig(B:VisualRigAuthorEngine,scene:Scene,rig:SourceRig,
  {prefix="",createFloor=true}:VisualRigAuthorOptions={}):AuthoredVisualRig {
  const copies=new Map<ActorJointName,AuthoredVisualJoint>(),bySource=new Map<Node,AuthoredVisualJoint>(),
    proxies=new Map<VisualProxyKey,AuthoredPhysicsProxy>();
  for(const [key,n] of topological(rig)){
    const copy=new B.TransformNode(prefix+VIS_PREFIX+key,scene);
    copy.parent=n.parent?(bySource.get(n.parent)||n.parent):null;
    copyLocal(B,n,copy);
    const authored:AuthoredVisualJoint=Object.assign(copy,{metadata:{visualJoint:key}});
    copies.set(key,authored);bySource.set(n,authored);
  }
  const proxyPose=new Map<VisualProxyKey,WorldPose>();
  for(const def of SEGMENTS){
    const t=pose(B,required(rig.nodes,def.key)),node=new B.TransformNode(prefix+PHY_PREFIX+def.key,scene);
    node.position.copyFrom(t.p);node.rotationQuaternion=t.q.clone();
    const p0=pos(required(rig.nodes,def.from)),p1=pos(required(rig.nodes,def.to));
    const a=localVector(B,p0.subtract(t.p),t.q),b=localVector(B,p1.subtract(t.p),t.q);
    const delta=b.subtract(a),len=delta.length();
    const inset=Math.min(def.radius*.65,len*.24);
    const dir=delta.normalize();
    const shape:VisualProxyShape=def.sphere?{kind:"sphere",center:vec(a.add(delta.scale(.46))),radius:def.radius}
      :{kind:"capsule",a:vec(a.add(dir.scale(inset))),b:vec(b.subtract(dir.scale(inset))),radius:def.radius};
    const parent=def.parent?required(proxyPose,def.parent):null;
    const link:VisualPhysicsLink|null=parent&&def.parent?{
      parent:def.parent,
      pivotA:vec(localVector(B,t.p.subtract(parent.p),parent.q)),
      // A and B have coincident axes in the bind pose, in each body's local space.
      axisA:vec(localVector(B,B.Axis.X,parent.q)),axisB:vec(localVector(B,B.Axis.X,t.q)),
      perpAxisA:vec(localVector(B,B.Axis.Y,parent.q)),perpAxisB:vec(localVector(B,B.Axis.Y,t.q)),
      limit:def.limit
    }:null;
    const visualPhysics:VisualPhysicsMetadata={joint:def.key,shape,link,mass:def.mass,motion:def.follower?"visualFollower":link?"dynamic":"animated"};
    const proxy:AuthoredPhysicsProxy=Object.assign(node,{metadata:{visualPhysics}});
    proxyPose.set(def.key,t);proxies.set(def.key,proxy);
  }
  authorNeutralProfile(B,rig,proxyPose,proxies);
  const floor=createFloor?new B.TransformNode(prefix+PHY_PREFIX+"Floor",scene):null;
  let floorNode:AuthoredFloor|null=null;
  if(floor){
    floor.position.set(0,-.075,0);floor.rotationQuaternion=B.Quaternion.Identity();
    floorNode=Object.assign(floor,{metadata:{visualFloor:true as const}});
  }
  return {visualNodes:copies,physicsNodes:proxies,floorNode};
}
