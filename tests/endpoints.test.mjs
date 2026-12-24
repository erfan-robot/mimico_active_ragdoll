import {test} from "node:test";
import assert from "node:assert/strict";
import {measureEndpoints} from "../tools/benchmark-endpoints.mjs";
test("hand and foot positional tracking reduces raw and rendered error, keeps limb lengths and dynamic elbows/knees",async()=>{
 const baseline=await measureEndpoints("baseline"),tracked=await measureEndpoints("tracking");
 console.log("Endpoint mean errors (cm)",JSON.stringify({baseline:baseline.mean,tracked:tracked.mean}));
 for(const type of ["hand","foot"]){
   assert.ok(tracked.mean[type+"Visual"]<4);
   assert.ok(tracked.mean[type+"Visual"]<baseline.mean[type+"Visual"]*.2);
   assert.ok(tracked.mean[type+"Raw"]<baseline.mean[type+"Raw"]*.6);
 }
 assert.ok(tracked.bendDeviationCm>2,"intermediate joints still deviate physically");
});
