// Legacy public compatibility entry; canonical implementation and calibrated
// profile live in the reusable typed actor package.
export {ActiveVisualRagdoll} from "./actor/active-visual-ragdoll.mjs";
export {authorVisualRig} from "./actor/visual-rig-authoring.mjs";
export {LAYERS,VIS_PREFIX,PHY_PREFIX,SEGMENTS,NEUTRAL_PROFILE,ENDPOINT_PROFILE} from "./actor/visual-physics-profile.mjs";
export {outsideSlack,setWorldRotation} from "./actor/visual-geometry.mjs";
