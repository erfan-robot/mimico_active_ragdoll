// Reusable actor-only lifecycle. Native world, source rig/root, gameplay
// bodies, shared floor and fixed tick orchestration belong to the host.
import type {Node,Scene,TransformNode,Vector3,Quaternion} from "babylonjs";
import {validateActorBinding,type ActorBinding} from "./actor-binding.mjs";
import type {ActorJointName} from "./rig-profile.mjs";
import type {HostClipOptions,HostPoseInput} from "./host-pose.mjs";
import type {RotationCatalog} from "./rotation-catalog.mjs";
import type {VisualActor,ActorGloveEquipment} from "./actor-api.mjs";
import {createBoxingGloves,type BoxingGloveEngine} from "./boxing-gloves.mjs";
import type {VisualHitCueInput,WorldVector} from "./visual-hit-cue.mjs";
import type {NativeVisualEngine} from "./visual-native-resources.mjs";
import {createHostPoseSource} from "./host-pose.mjs";
import {authorVisualRig,type VisualRigAuthorEngine} from "./visual-rig-authoring.mjs";
import {SEGMENTS,LAYERS,type TrackingProfile,type VisualMembershipLayer,type VisualProxyKey} from "./visual-physics-profile.mjs";
import {ExpressiveVisualRagdoll,createActorHitController,type VisualReactionOptions,type VisualReactionStyle} from "./expressive-visual-ragdoll.mjs";
export type VisualActorEngine = NativeVisualEngine & VisualRigAuthorEngine;
interface CosmeticMaps {
  readonly visualNodes: ReadonlyMap<ActorJointName,TransformNode>;
  readonly physicsNodes: ReadonlyMap<VisualProxyKey,TransformNode>;
}
export interface ActorEnvironment {
  readonly scene:Scene;
  readonly visualMembership:VisualMembershipLayer;
  readonly peerMask?:VisualMembershipLayer|0;
  readonly visualWorldMask?:typeof LAYERS.VISUAL_WORLD;
  readonly visualNodes?:CosmeticMaps["visualNodes"];
  readonly physicsNodes?:CosmeticMaps["physicsNodes"];
  readonly combatCatalog?:RotationCatalog|null;
  readonly boxingGloves?:Readonly<{engine:BoxingGloveEngine;color:string}>;
}
export const ACTOR_FIXED_DT=1/60;
const claimed=new WeakSet<object>(); // prevent cross-linking the same live host asset
const reserved=LAYERS.GAMEPLAY|LAYERS.GAMEPLAY_WORLD|LAYERS.VISUAL_WORLD;
const mask=(x:number)=>Number.isSafeInteger(x)&&x>=0&&x<=0x7fffffff;
function verifyLayer(visual:number,peer:number){
  if(!mask(visual)||visual===0||(visual&(visual-1))!==0||(visual&reserved)!==0||
     !mask(peer)||(peer&(reserved|visual))!==0)throw Error("Invalid cosmetic actor collision layers");
}
function getPhysics(scene:Scene){
  const pe=scene?.getPhysicsEngine?.();
  if(!pe||pe.getPluginVersion()!==2)throw Error("Host must enable Havok Physics V2");
  return pe;
}
const finiteVec=(x:Vector3|Quaternion|null|undefined)=>x?.asArray().every(Number.isFinite);
function verifyNodes(scene:Scene,binding:ActorBinding,visualNodes:CosmeticMaps["visualNodes"],physicsNodes:CosmeticMaps["physicsNodes"]){
  if(!(visualNodes instanceof Map)||!(physicsNodes instanceof Map)||
     visualNodes.size!==binding.joints.size||physicsNodes.size!==SEGMENTS.length)
    throw Error("Expected complete explicit visual and physics node maps");
  const source=new Set<Node>([binding.root,...binding.joints.values(),...binding.controls.values(),...binding.meshes]);
  const nodes=[...visualNodes.values(),...physicsNodes.values()];
  if(new Set(nodes).size!==nodes.length)throw Error("Duplicate cosmetic node");
  for(const n of nodes){
    if(!n||source.has(n)||n.getScene?.()!==scene||n.isDisposed?.()||n.physicsBody||
       !finiteVec(n.position)||!finiteVec(n.scaling)||
       !(n.rotationQuaternion?finiteVec(n.rotationQuaternion):finiteVec(n.rotation)))
      throw Error("Invalid or already attached cosmetic node");
  }
  const keyBySource=new Map<Node,ActorJointName>([...binding.joints].map(([key,node])=>[node,key]));
  for(const [key,ref] of binding.joints){
    const n=visualNodes.get(key),parentKey=ref.parent ? keyBySource.get(ref.parent) : undefined;
    if(!n||n.parent!==(parentKey?visualNodes.get(parentKey):ref.parent))throw Error("Invalid visual joint hierarchy "+key);
  }
  for(const def of SEGMENTS){
    const n=physicsNodes.get(def.key),meta=n?.metadata?.visualPhysics;
    if(!n||n.parent||meta?.joint!==def.key||!meta.shape||
       !Number.isFinite(meta.mass)||meta.mass<=0)throw Error("Invalid explicit physics proxy "+def.key);
    if(!Number.isFinite(meta.shape.radius)||meta.shape.radius<=0)throw Error("Invalid proxy radius "+def.key);
    const vector=(x:unknown)=>Array.isArray(x)&&x.length===3&&x.every(Number.isFinite);
    if(meta.shape.kind==="sphere"? !vector(meta.shape.center):
       meta.shape.kind!=="capsule"||!vector(meta.shape.a)||!vector(meta.shape.b))throw Error("Invalid proxy shape "+def.key);
    if(def.parent&&meta.link?.parent!==def.parent)throw Error("Invalid proxy parent "+def.key);
  }
  return nodes;
}
export function createVisualActor(B:VisualActorEngine,environment:ActorEnvironment,binding:ActorBinding):VisualActor{
  const {scene,visualMembership,peerMask=0,visualWorldMask=LAYERS.VISUAL_WORLD,visualNodes,physicsNodes,combatCatalog=null,boxingGloves}=environment??{} as ActorEnvironment;
  verifyLayer(visualMembership,peerMask);
  if(boxingGloves&&!/^#[0-9a-f]{6}$/i.test(boxingGloves.color))throw Error("Invalid glove color");
  if(visualWorldMask!==LAYERS.VISUAL_WORLD)throw Error("Current actor profile requires VISUAL_WORLD layer");
  getPhysics(scene);validateActorBinding(scene,binding);
  if(binding.rig?.scene!==scene||binding.rig.nodes!==binding.joints)throw Error("Expected an explicit actor binding with its rig");
  const target=createHostPoseSource(B,binding,combatCatalog);
  const source=[binding.root,...binding.joints.values(),...binding.controls.values(),...binding.meshes,...binding.skeletons,...binding.boneKeys.keys()];
  if(source.some(x=>claimed.has(x)))throw Error("Actor source binding already in use");
  const ownsNodes=visualNodes===undefined&&physicsNodes===undefined;
  if(!ownsNodes&&(!(visualNodes instanceof Map)||!(physicsNodes instanceof Map)))throw Error("Provide both cosmetic node maps or neither");
  let maps:CosmeticMaps,rag:ExpressiveVisualRagdoll,nodes:TransformNode[]=[],reservedNodes:object[]=[];
  const releaseOwned=()=>{
    if(ownsNodes&&maps){
      // Never recursively dispose host-owned parents, skins or attachments.
      for(const node of [...maps.physicsNodes.values(),...maps.visualNodes.values()].reverse())node.dispose(true);
    }
  };
  try{
    maps=ownsNodes?authorVisualRig(B,scene,binding.rig,{prefix:binding.id+"_",createFloor:false}):{visualNodes:visualNodes!,physicsNodes:physicsNodes!};
    nodes=verifyNodes(scene,binding,maps.visualNodes,maps.physicsNodes);
    if(nodes.some(x=>claimed.has(x)))throw Error("Actor cosmetic nodes already in use");
    reservedNodes=[...source,...nodes];
    for(const n of reservedNodes)claimed.add(n);
    rag=new ExpressiveVisualRagdoll(B,scene,binding.rig,{
      visualNodes:maps.visualNodes,physicsNodes:maps.physicsNodes,
      ownFloor:false,skeletons:binding.skeletons,boneKeys:binding.boneKeys,
      visualLayer:visualMembership,peerLayer:peerMask
    });
  }catch(error){releaseOwned();for(const n of reservedNodes)claimed.delete(n);throw error;}
  const hit=createActorHitController(binding.id,rag,target.receiveClip);
  const gloves=boxingGloves?createBoxingGloves(boxingGloves.engine,scene,binding.id,rag,boxingGloves.color):undefined;
  let disposed=false,pending=false,completedSteps=0,glovesVisible=true;
  const alive=()=>{if(disposed)throw Error("Actor disposed");};
  const enabled=()=>{alive();if(!rag.enabled)throw Error("Actor not enabled");};
  const betweenTicks=()=>{alive();if(pending)throw Error("Cannot change host pose during an unfinished fixed step");};
  const equipmentView=()=>gloves?.setView(rag.enabled&&glovesVisible?"ragdoll":"colliders");
  const gloveEquipment:ActorGloveEquipment|undefined=gloves?Object.freeze({
    setEquipped(value:boolean){betweenTicks();if(typeof value!=="boolean")throw Error("Invalid glove equipment state");gloves.setBoth(value);equipmentView();},
    setVisible(value:boolean){betweenTicks();if(typeof value!=="boolean")throw Error("Invalid glove visibility");if(glovesVisible===value)return;glovesVisible=value;equipmentView();},
    slots(){alive();return gloves.snapshot();}
  }):undefined;
  const api:VisualActor=Object.freeze({
    id:binding.id,
    ...(gloveEquipment?{gloves:gloveEquipment}:{}),
    enable(){
      alive();if(!rag.enabled){
        getPhysics(scene);
        // A host may have attached a body to a previously disabled borrowed
        // proxy. Reject before allocating or overwriting that body.
        verifyNodes(scene,binding,maps.visualNodes,maps.physicsNodes);
        rag.enable({observers:false});equipmentView();
      }
      return api;
    },
    reset(){
      alive();if(pending)throw Error("Cannot reset during an unfinished fixed step");
      hit.reset();if(rag.enabled)rag.reset();gloves?.sync();return api;
    },
    setHostCatalog(catalog:RotationCatalog){betweenTicks();target.setCatalog(catalog);return api;},
    applyHostPose(pose:HostPoseInput){betweenTicks();target.applyPose(pose);return api;},
    sampleHostClip(id:string,seconds:number,options?:HostClipOptions){betweenTicks();target.sampleClip(id,seconds,options);return api;},
    hostClipIds(){alive();return target.clipIds();},
    onHit(cue:VisualHitCueInput){
      alive();if(pending)return Object.freeze({ok:false,reason:"step-in-progress"});
      return hit.submit(cue);
    },
    setVisualHitOptions(options?:Partial<VisualReactionOptions>|null){betweenTicks();return hit.setOptions(options);},
    getVisualHitOptions(){alive();return hit.getOptions();},
    setReactionStyle(style:VisualReactionStyle){betweenTicks();return rag.setReactionStyle(style);},
    getReactionStyle(){alive();return rag.getReactionStyle();},
    setTrackingProfile(profile:TrackingProfile){betweenTicks();return rag.setTrackingProfile(profile);},
    getTrackingProfile(){alive();return rag.getTrackingProfile();},
    setTransitionSmoothing(enabled:boolean){betweenTicks();return rag.setTransitionSmoothing(enabled);},
    getTransitionSmoothing(){alive();return rag.getTransitionSmoothing();},
    visualHitStatus(){return hit.status();},
    // Host may supply a bounded cosmetic pair-clearance command; it never
    // moves a host root or decides gameplay collision/hit results.
    setHeadClearance(amount:number,directionWorld:WorldVector){
      betweenTicks();
      if(!Number.isFinite(amount)||amount<0||amount>1||
        !Array.isArray(directionWorld)||directionWorld.length!==3||!Array.from(directionWorld).every(Number.isFinite))
        throw Error("Invalid cosmetic head clearance");
      const away=B.Vector3.FromArray(directionWorld);away.y=0;
      if(amount>0&&away.lengthSquared()<1e-8)throw Error("Invalid cosmetic clearance direction");
      if(amount===0)rag.clearHeadClearance();else rag.setHeadClearance(amount,away.normalize());
      rag.syncHead();return api;
    },
    beforeStep(dt=ACTOR_FIXED_DT){
      enabled();
      if(!Number.isFinite(dt)||Math.abs(dt-ACTOR_FIXED_DT)>1e-9)throw Error("Actor requires fixed 1/60 s step");
      if(pending)throw Error("Actor beforeStep called twice without afterStep");
      hit.consume();rag.beforeStep(dt);pending=true;
    },
    afterStep(){
      enabled();if(!pending)throw Error("Actor afterStep requires beforeStep");
      try{rag.afterStep();gloves?.sync();completedSteps++;}finally{pending=false;}
    },
    disable(){
      if(disposed)return api;
      if(rag.enabled)rag.disable();equipmentView();
      hit.reset();pending=false;return api;
    },
    dispose(){
      if(disposed)return;
      try{api.disable();gloves?.dispose();}finally{
        disposed=true;releaseOwned();for(const n of reservedNodes)claimed.delete(n);
      }
    },
    diagnostics(){
      return Object.freeze({id:binding.id,enabled:rag.enabled,disposed,pendingStep:pending,
        completedSteps,bodies:rag.stats.bodies,constraints:rag.stats.constraints,
        visualNodes:disposed&&ownsNodes?0:maps.visualNodes.size,proxyNodes:disposed&&ownsNodes?0:maps.physicsNodes.size,
        ownsVisualNodes:ownsNodes,stepMs:rag.stats.stepMs,error:rag.stats.error,source:target.diagnostics(),reaction:hit.status()});
    }
  });
  return api;
}
