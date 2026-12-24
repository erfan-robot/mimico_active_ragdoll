import {HAND_PROXY_DATA} from "./hand-proxy-data.mjs";
// Do not overwrite an existing authored scene node or edit the original rig.
// This compatibility path is only for the same Mimico RH browser scene in 0.2.5.
export function ensureHandProxies(B,scene){
  if(!scene.useRightHandedSystem)return 0;
  let created=0;
  for(const d of HAND_PROXY_DATA){
    if(scene.getTransformNodeByName(d.name))continue;
    const node=new B.TransformNode(d.name,scene);
    node.position.copyFromFloats(...d.position);
    node.rotationQuaternion=B.Quaternion.FromArray(d.rotationQuaternion);
    node.metadata=structuredClone(d.metadata);
    created++;
  }
  return created;
}
