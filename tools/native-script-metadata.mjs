// Serialized values for the @visibleAs* properties in editor/src/characterController.ts.
// Babylon.js Editor's applyDecorators requires this object to exist.
export const CONTROLLER_DEFAULTS=Object.freeze({
  baseClip: {type:"string",value:"Bind pose"},
  speed: {type:"number",value:1},
  leftHand: {type:"number",value:1},
  rightHand: {type:"number",value:1},
  leftFoot: {type:"number",value:1},
  rightFoot: {type:"number",value:1},
  headLook: {type:"number",value:0},
  hips: {type:"number",value:0},
  ragdollEnabled: {type:"boolean",value:true},
  ragdollStiffness: {type:"number",value:13},
  ragdollDamping: {type:"number",value:16},
  ragdollBlend: {type:"number",value:1},
  ragdollNeutral: {type:"number",value:.15},
  ragdollGravity: {type:"number",value:1},
  ragdollHandPosition: {type:"number",value:.9},
  ragdollFootPosition: {type:"number",value:.97},
  ragdollHandSlackCm: {type:"number",value:2.5},
  ragdollFootSlackCm: {type:"number",value:1.5}
});
export function createControllerScript(){
  return {enabled:true,key:"characterController.ts",values:structuredClone(CONTROLLER_DEFAULTS)};
}
