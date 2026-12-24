// The same IK/FK and fixed-tick clip evaluator used by the standalone lab.
// Attached to the "IK Controls" TransformNode in the authored editor scene.
import { Axis, Quaternion, Vector3, GizmoManager, PointerEventTypes } from "@babylonjs/core";
import type { TransformNode, Scene } from "@babylonjs/core";
import { visibleAsNumber, visibleAsString, visibleAsBoolean } from "babylonjs-editor-tools";
import { CharacterRig, GODOT_STATES, clamp } from "./rig";
import * as B from "@babylonjs/core";
import { ActiveVisualRagdoll } from "./active-ragdoll";

export default class CharacterController {
  @visibleAsString("Base clip / Godot state")
  public baseClip = "Bind pose";
  @visibleAsNumber("Clip speed", {min:0,max:2,step:.05}) public speed = 1;
  @visibleAsNumber("Left hand IK", {min:0,max:1,step:.01}) public leftHand = 1;
  @visibleAsNumber("Right hand IK", {min:0,max:1,step:.01}) public rightHand = 1;
  @visibleAsNumber("Left foot IK", {min:0,max:1,step:.01}) public leftFoot = 1;
  @visibleAsNumber("Right foot IK", {min:0,max:1,step:.01}) public rightFoot = 1;
  @visibleAsNumber("Head look IK", {min:0,max:1,step:.01}) public headLook = 0;
  @visibleAsNumber("Hips IK", {min:0,max:1,step:.01}) public hips = 0;
  @visibleAsBoolean("Active Ragdoll · visual only") public ragdollEnabled = true;
  @visibleAsNumber("Ragdoll pose tracking", {min:4,max:30,step:1}) public ragdollStiffness = 13;
  @visibleAsNumber("Ragdoll damping", {min:4,max:28,step:1}) public ragdollDamping = 16;
  @visibleAsNumber("Ragdoll visual mix", {min:0,max:1,step:.05}) public ragdollBlend = 1;
  @visibleAsNumber("Neutral posture bias (NASA inspired)", {min:0,max:1,step:.05}) public ragdollNeutral = .15;
  @visibleAsNumber("Visual gravity scale", {min:0,max:1,step:.05}) public ragdollGravity = 1;
  @visibleAsNumber("Hand position priority", {min:0,max:1,step:.01}) public ragdollHandPosition = .9;
  @visibleAsNumber("Foot position priority", {min:0,max:1,step:.01}) public ragdollFootPosition = .97;
  @visibleAsNumber("Hand tolerance (cm)", {min:0,max:10,step:.5}) public ragdollHandSlackCm = 2.5;
  @visibleAsNumber("Foot tolerance (cm)", {min:0,max:10,step:.5}) public ragdollFootSlackCm = 1.5;
  private activeRagdoll?: any;
  private warnedPhysics = false;
  private scene: Scene;
  private rig?: CharacterRig;
  private gizmo?: GizmoManager;
  private pointerObserver?: any;
  private ticks = 0;
  public constructor(public readonly object: TransformNode) { this.scene = object.getScene(); }
  public onStart(): void {
    // All the stage objects, meshes, animations and IK targets are authored in the scene.
    this.rig = new CharacterRig({Axis, Quaternion, Vector3}, this.scene);
    for (const skeleton of this.scene.skeletons) {
      for (const bone of skeleton.bones) {
        const joint = this.scene.getTransformNodeByName(bone.name);
        if (joint && !bone.getTransformNode()) bone.linkTransformNode(joint);
      }
    }
    const rig = this.rig;
    this.gizmo = new GizmoManager(this.scene);
    this.gizmo.positionGizmoEnabled = true;
    this.gizmo.usePointerToAttachGizmos = false;
    this.pointerObserver = this.scene.onPointerObservable.add((event) => {
      if (event.type !== PointerEventTypes.POINTERPICK) return;
      const mesh = event.pickInfo?.pickedMesh;
      if (mesh?.name.startsWith("CTRL_")) this.gizmo?.attachToMesh(mesh);
    });
    this.gizmo.attachToMesh(rig.controls.get("LeftHand")!);
    // Editor 5 Play creates a Havok V2 world. Reuse it, rather than load another WASM engine.
    this.updateVisualRagdoll();
  }
  private updateVisualRagdoll():void {
    if(!this.ragdollEnabled){this.activeRagdoll?.disable();return;}
    if(!this.scene.getPhysicsEngine() || this.scene.getPhysicsEngine()!.getPluginVersion()!==2){
      if(!this.warnedPhysics){console.warn("Scriptfighter: Visual ragdoll requires Havok V2. Original animation remains active.");this.warnedPhysics=true;}
      return;
    }
    try{
      this.activeRagdoll??=new ActiveVisualRagdoll(B,this.scene,this.rig);
      this.activeRagdoll.stiffness=clamp(this.ragdollStiffness,4,30);
      this.activeRagdoll.damping=clamp(this.ragdollDamping,4,28);
      this.activeRagdoll.blend=clamp(this.ragdollBlend,0,1);
      this.activeRagdoll.neutralBlend=clamp(this.ragdollNeutral,0,1);
      this.activeRagdoll.setGravityScale(clamp(this.ragdollGravity,0,1));
      this.activeRagdoll.handPositionWeight=clamp(this.ragdollHandPosition,0,1);
      this.activeRagdoll.footPositionWeight=clamp(this.ragdollFootPosition,0,1);
      this.activeRagdoll.handSlack=clamp(this.ragdollHandSlackCm,0,10)/100;
      this.activeRagdoll.footSlack=clamp(this.ragdollFootSlackCm,0,10)/100;
      this.activeRagdoll.enable();
    }catch(error){this.ragdollEnabled=false;this.activeRagdoll?.disable();console.warn("Scriptfighter: Active ragdoll disabled",error);}
  }
  public onUpdate(): void {
    const rig = this.rig;
    if(!rig)return;
    const clip = GODOT_STATES[this.baseClip as keyof typeof GODOT_STATES] ?? this.baseClip;
    this.ticks += Math.min(.25, this.scene.getEngine().getDeltaTime()/1000)*60*this.speed;
    const duration = rig.duration(clip);
    rig.weights.LeftHand = clamp(this.leftHand,0,1);
    rig.weights.RightHand = clamp(this.rightHand,0,1);
    rig.weights.LeftFoot = clamp(this.leftFoot,0,1);
    rig.weights.RightFoot = clamp(this.rightFoot,0,1);
    rig.headWeight=clamp(this.headLook,0,1);
    rig.hipsWeight=clamp(this.hips,0,1);
    rig.evaluate(clip, duration ? (Math.floor(this.ticks)/60)%duration : 0);
    this.updateVisualRagdoll();
    this.activeRagdoll?.syncHead();
  }
  public onStop(): void {
    this.activeRagdoll?.dispose();
    if (this.pointerObserver) this.scene.onPointerObservable.remove(this.pointerObserver);
    this.gizmo?.dispose();
  }
}
