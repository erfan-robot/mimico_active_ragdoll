import {LAYERS} from "./active-ragdoll.mjs";

// Lab-only example of host authority. These primitive dimensions are a
// mock host choice, not a shape derived from the visual ragdoll or game rules.
export const LAB_PLAYER_CAPSULE=Object.freeze({
  a:Object.freeze([0,.30,0]),b:Object.freeze([0,1.35,0]),radius:.30
});

export class LabPlayerBody {
  constructor(B,scene,id,position,rotation){
    this.B=B;
    this.node=new B.TransformNode("PLAYER_BODY_"+id,scene);
    this.node.position.copyFrom(position);
    this.node.rotationQuaternion=rotation.clone();
    this.targetPosition=position.clone();this.targetRotation=rotation.clone().normalize();
    this.shape=new B.PhysicsShapeCapsule(
      B.Vector3.FromArray(LAB_PLAYER_CAPSULE.a),
      B.Vector3.FromArray(LAB_PLAYER_CAPSULE.b),LAB_PLAYER_CAPSULE.radius,scene);
    // Example host policy: interact with gameplay world only.
    // The host game decides its real shape and collision/query policy.
    this.shape.filterMembershipMask=LAYERS.GAMEPLAY;
    this.shape.filterCollideMask=LAYERS.GAMEPLAY_WORLD;
    this.body=new B.PhysicsBody(this.node,B.PhysicsMotionType.ANIMATED,false,scene);
    this.body.shape=this.shape;
    this.body.setGravityFactor(0);
    this.disposed=false;
  }
  setTransform(position,rotation){
    if(this.disposed)throw Error("PlayerBody disposed");
    if(!position?.asArray().every(Number.isFinite)||!rotation?.asArray().every(Number.isFinite)||rotation.lengthSquared()<1e-8)throw Error("Invalid host transform");
    // Only the mock host calls this. The visual actor never writes back.
    this.targetPosition.copyFrom(position);this.targetRotation.copyFrom(rotation).normalize();
    this.node.position.copyFrom(this.targetPosition);
    this.node.rotationQuaternion.copyFrom(this.targetRotation);
    this.holdTarget();
  }
  holdTarget(){
    if(this.disposed)return;
    // Animated Havok bodies retain velocity from the last target command.
    // Reassert the last host-owned target each step, even with no new input,
    // so a paused/stationary mock PlayerBody cannot drift after a move/reset.
    this.body.setTargetTransform(this.targetPosition,this.targetRotation);
  }
  follow(root){
    root.position.copyFrom(this.node.position);
    root.rotationQuaternion.copyFrom(this.node.rotationQuaternion);
    root.computeWorldMatrix(true);
  }
  snapshot(){return {position:this.node.position.clone(),rotation:this.node.rotationQuaternion.clone()};}
  dispose(){
    if(this.disposed)return;
    this.disposed=true;this.body.dispose();this.shape.dispose();this.node.dispose();
  }
}
