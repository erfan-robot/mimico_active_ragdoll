import assert from "node:assert/strict";
import B from "babylonjs";
import {nativeConstraintLimits} from "../src/actor/visual-native-resources.mjs";
import {ActiveVisualRagdoll as canonical} from "../src/actor/active-visual-ragdoll.mjs";
import {ActiveVisualRagdoll as legacy} from "../src/active-ragdoll.mjs";

Deno.test("native visual constraint limits preserve calibrated axes and legacy API identity",()=>{
  assert.equal(legacy,canonical);
  const A=B.PhysicsConstraintAxis;
  const link={parent:"LeftArm",pivotA:[0,0,0],axisA:[1,0,0],axisB:[1,0,0],
    perpAxisA:[0,1,0],perpAxisB:[0,1,0],limit:2.2};
  const axes=[A.LINEAR_X,A.LINEAR_Y,A.LINEAR_Z,A.ANGULAR_X,A.ANGULAR_Y,A.ANGULAR_Z];
  assert.deepEqual(nativeConstraintLimits(B,link),axes.map((axis,i)=>({axis,minLimit:i<3?0:-2.2,maxLimit:i<3?0:2.2})));
  const calibrated={...link,angularLimits:[[-12,150],[-45,45],[-24,24]]};
  assert.deepEqual(nativeConstraintLimits(B,calibrated),axes.map((axis,i)=>({axis,
    minLimit:i<3?0:calibrated.angularLimits[i-3][0]*Math.PI/180,
    maxLimit:i<3?0:calibrated.angularLimits[i-3][1]*Math.PI/180})));
});
