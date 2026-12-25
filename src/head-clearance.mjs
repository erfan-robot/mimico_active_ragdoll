// Lab-only fit estimate from RAG-53 CPU-skinned head vertices. This is
// a virtual clearance signal, not a new physics shape or gameplay collider.
export const HEAD_CLEARANCE_PROFILE=Object.freeze({
  radius:.64,margin:.012,fullDeficit:.55,maxTorsoDegrees:35,maxHeadDegrees:45,
  attackSeconds:.12,releaseSeconds:.23
});
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const finite=v=>v.asArray().every(Number.isFinite);

// The authored shape centre is in calibrated world-length units, not scaled
// rig units. Use rotation + translation only, matching the native proxy.
export function headSphere(B,actor,visual=false){
  const node=visual?actor.ragdoll.visual.get("Head"):actor.rig.nodes.get("Head");
  const s=actor.ragdoll.proxies.get("Head").metadata.visualPhysics.shape;
  const p=B.Vector3.Zero(),q=B.Quaternion.Identity();
  node.computeWorldMatrix(true).decompose(undefined,q,p);
  const local=B.Vector3.FromArray(s.center),offset=B.Vector3.Zero();
  local.rotateByQuaternionToRef(q.normalize(),offset);
  return {center:p.add(offset),radius:s.radius};
}

// Root axis, never the head-to-head vector: even crossed head centres must
// send the two visual actors in opposite, host-relative directions.
export function clearanceMeasure(B,rootA,rootB,centerA,centerB,previousAxis=B.Axis.X){
  let axis=rootB.subtract(rootA);axis.y=0;
  if(!finite(axis)||axis.lengthSquared()<1e-6)axis=previousAxis.clone();
  if(!finite(axis)||axis.lengthSquared()<1e-6)axis=B.Axis.X.clone();
  axis.normalize();
  const delta=centerB.subtract(centerA),projection=B.Vector3.Dot(delta,axis);
  if(!finite(delta)||!Number.isFinite(projection))return {axis,projection:0,deficit:0,demand:0,distance:0};
  const radius=HEAD_CLEARANCE_PROFILE.radius*2+HEAD_CLEARANCE_PROFILE.margin;
  const perpendicularSq=Math.max(0,delta.lengthSquared()-projection*projection);
  // Different altitude or lateral face offsets can eliminate the need for
  // an away correction even if their signed root-axis interval is small.
  const required=Math.sqrt(Math.max(0,radius*radius-perpendicularSq));
  const deficit=perpendicularSq>=radius*radius?0:Math.max(0,required-projection);
  return {axis,projection,distance:delta.length(),deficit,demand:clamp(deficit/HEAD_CLEARANCE_PROFILE.fullDeficit,0,1)};
}
export function approachClearance(amount,target,dt=1/60){
  const t=target>amount?HEAD_CLEARANCE_PROFILE.attackSeconds:HEAD_CLEARANCE_PROFILE.releaseSeconds;
  const next=clamp(amount+(target-amount)*(1-Math.exp(-dt/t)),0,1);
  return next<1e-4?0:next;
}
