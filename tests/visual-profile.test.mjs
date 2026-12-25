import assert from "node:assert/strict";
import B from "babylonjs";
import * as legacy from "../src/active-ragdoll.mjs";
import {LAYERS,VIS_PREFIX,PHY_PREFIX,SEGMENTS,NEUTRAL_PROFILE,ENDPOINT_PROFILE} from "../src/actor/visual-physics-profile.mjs";
import {outsideSlack,limitLength,endpointInBody,pose,copyLocal,setWorldRotation,arc,perpendicular,topological} from "../src/actor/visual-geometry.mjs";

Deno.test("typed visual profile retains all calibrated values, ordering and public identities",()=>{
  assert.deepEqual(LAYERS,{GAMEPLAY:1,GAMEPLAY_WORLD:2,VISUAL:4,VISUAL_WORLD:8,VISUAL_PARTNER:16});
  assert.equal(VIS_PREFIX,"VIS_");assert.equal(PHY_PREFIX,"PHY_");
  assert.deepEqual(NEUTRAL_PROFILE,{elbowFlex:58,hipFlex:52,kneeFlex:47,shoulderForward:36,shoulderAbduction:15,hipAbduction:8,headPitch:0,defaultBlend:.15});
  assert.deepEqual(ENDPOINT_PROFILE,{hands:.9,feet:.97,handSlack:.025,footSlack:.015});
  assert.equal(SEGMENTS.length,13);
  assert.deepEqual(SEGMENTS.map(s=>[s.key,s.parent,s.from,s.to,s.radius,s.mass,s.limit,!!s.sphere,!!s.follower]),[
    ["Hips",null,"Hips","Spine",.125,4,0,false,false],
    ["Spine2","Hips","Spine1","Neck",.135,3,.65,false,false],
    ["Head",null,"Head","HeadTop_End",.40,2.6,0,true,true],
    ...["Left","Right"].flatMap(side=>[
      [side+"Arm","Spine2",side+"Arm",side+"ForeArm",.065,.65,2.2,false,false],
      [side+"ForeArm",side+"Arm",side+"ForeArm",side+"Hand",.055,.48,2.2,false,false],
      [side+"Hand",side+"ForeArm",side+"Hand",side+"HandIndex4",.065,.18,.85,false,false],
      [side+"UpLeg","Hips",side+"UpLeg",side+"Leg",.095,1.25,1.75,false,false],
      [side+"Leg",side+"UpLeg",side+"Leg",side+"Foot",.075,.9,2.2,false,false],
    ]),
  ]);
  assert.equal(legacy.LAYERS,LAYERS);assert.equal(legacy.SEGMENTS,SEGMENTS);
  assert.equal(legacy.NEUTRAL_PROFILE,NEUTRAL_PROFILE);assert.equal(legacy.ENDPOINT_PROFILE,ENDPOINT_PROFILE);
  assert.equal(legacy.outsideSlack,outsideSlack);assert.equal(legacy.setWorldRotation,setWorldRotation);
});
Deno.test("typed geometry preserves calibrated slack, capsule endpoint and parent-relative rotation",()=>{
  const delta=new B.Vector3(.03,.04,0),outside=outsideSlack(delta,.025);
  assert.ok(Math.abs(outside.length()-.025)<1e-8);assert.ok(Math.abs(delta.length()-.05)<1e-8);
  assert.equal(limitLength(delta,.025),delta);assert.ok(Math.abs(delta.length()-.025)<1e-8);
  const end=endpointInBody(B,{kind:"capsule",a:[0,0,0],b:[0,0,.4],radius:.065});
  assert.ok(end.equalsWithEpsilon(new B.Vector3(0,0,.44225),1e-7));
  const antipodal=arc(B,B.Axis.X,B.Axis.X.scale(-1)),v=B.Vector3.Zero();
  B.Axis.X.rotateByQuaternionToRef(antipodal,v);
  assert.ok(v.equalsWithEpsilon(B.Axis.X.scale(-1),1e-6));
  const ortho=perpendicular(B,B.Axis.Y,B.Axis.Y);
  assert.ok(Math.abs(B.Vector3.Dot(ortho,B.Axis.Y))<1e-8 && Math.abs(ortho.length()-1)<1e-8);
  const engine=new B.NullEngine(),scene=new B.Scene(engine);
  try{
    const root=new B.TransformNode("parent",scene);
    root.position.set(1,2,3);root.rotationQuaternion=B.Quaternion.RotationAxis(B.Axis.Y,.5);root.scaling.setAll(1.7);
    const source=new B.TransformNode("source",scene),visual=new B.TransformNode("visual",scene),child=new B.TransformNode("child",scene);
    source.parent=root;visual.parent=root;child.parent=source;
    source.position.set(.1,.8,0);source.rotationQuaternion=B.Quaternion.RotationAxis(B.Axis.X,.2);
    copyLocal(B,source,visual);const baseline=pose(B,source);
    const goal=B.Quaternion.RotationAxis(B.Axis.Z,.7);
    setWorldRotation(B,visual,baseline,goal);
    const actual=pose(B,visual);
    assert.ok(1-Math.abs(B.Quaternion.Dot(actual.q,goal))<1e-6);
    assert.ok(actual.p.equalsWithEpsilon(baseline.p,1e-6));
    assert.deepEqual(topological({nodes:new Map([["Spine",child],["Hips",source]])}).map(([key])=>key),["Hips","Spine"]);
  }finally{engine.dispose();}
});
