// Runtime-only allowlist shared by local server and static export.
// Deno resolves these browser-compatible specifiers via deno.json imports;
// the two lab distribution paths emit the canonical TypeScript as JS.
export const ACTOR_BROWSER_MODULES=Object.freeze({
  "/src/actor/visual-hit-cue.mjs":"/src/actor/visual-hit-cue.ts",
  "/src/actor/rig-profile.mjs":"/src/actor/rig-profile.ts",
  "/src/actor/rig-math.mjs":"/src/actor/rig-math.ts",
  "/src/actor/character-rig.mjs":"/src/actor/character-rig.ts",
  "/src/actor/actor-binding.mjs":"/src/actor/actor-binding.ts",
  "/src/actor/rotation-catalog.mjs":"/src/actor/rotation-catalog.ts",
  "/src/actor/host-pose.mjs":"/src/actor/host-pose.ts",
  "/src/actor/visual-physics-profile.mjs":"/src/actor/visual-physics-profile.ts",
  "/src/actor/visual-geometry.mjs":"/src/actor/visual-geometry.ts",
  "/src/actor/head-clearance-profile.mjs":"/src/actor/head-clearance-profile.ts",
  "/src/actor/visual-hit-animation.mjs":"/src/actor/visual-hit-animation.ts",
  "/src/actor/visual-hit-impulse.mjs":"/src/actor/visual-hit-impulse.ts",
  "/src/actor/visual-rig-authoring.mjs":"/src/actor/visual-rig-authoring.ts",
  "/src/actor/visual-native-resources.mjs":"/src/actor/visual-native-resources.ts",
  "/src/actor/active-visual-ragdoll.mjs":"/src/actor/active-visual-ragdoll.ts",
  "/src/actor/expressive-visual-ragdoll.mjs":"/src/actor/expressive-visual-ragdoll.ts",
  "/src/actor/actor-api.mjs":"/src/actor/actor-api.ts",
  "/src/actor/visual-actor.mjs":"/src/actor/visual-actor.ts",
  "/src/actor/visual-contacts.mjs":"/src/actor/visual-contacts.ts",
  "/src/actor/boxing-gloves.mjs":"/src/actor/boxing-gloves.ts",
  "/src/actor/index.mjs":"/src/actor/index.ts"
});
export const LAB_BROWSER_MODULES=Object.freeze({
  "/src/lab/interaction-timeline.mjs":"/src/lab/interaction-timeline.ts",
  "/src/lab/timeline-player.mjs":"/src/lab/timeline-player.ts",
  "/src/lab/replay-import.mjs":"/src/lab/replay-import.ts",
  "/src/lab/replay-scene.mjs":"/src/lab/replay-scene.ts",
  "/src/lab/replay-contacts.mjs":"/src/lab/replay-contacts.ts",
  "/src/interaction-preview.mjs":"/src/interaction-preview.ts",

  "/src/lab-player-body.mjs":"/src/lab-player-body.ts",
  "/src/collider-debug.mjs":"/src/collider-debug.ts",

  "/src/player-hitboxes.mjs":"/src/player-hitboxes.ts",
  "/src/host-hit-windows.mjs":"/src/host-hit-windows.ts",

  "/src/build-stamp.mjs":"/src/lab/build-stamp.ts",
  "/src/lab-startup.mjs":"/src/lab/lab-startup.ts",
  "/src/actor-status.mjs":"/src/lab/actor-status.ts",
  "/src/fight-camera.mjs":"/src/lab/fight-camera.ts",
  "/src/physical-head-contact.mjs":"/src/physical-head-contact.ts",
});
export const BROWSER_MODULES=Object.freeze({...ACTOR_BROWSER_MODULES,...LAB_BROWSER_MODULES});
export const LAB_FILES = Object.freeze(["/index.html","/duet.html","/replay.html","/src/replay.mjs","/examples/interaction/sparring.json","/examples/interaction/recovery.json","/examples/interaction/separated.json","/duet.css","/src/duet.mjs","/src/duet-rig.mjs","/src/combat-clips.mjs","/src/visual-hit-cue.mjs",...Object.keys(BROWSER_MODULES),"/src/visual-hit-animation.mjs","/src/visual-hit-impulse.mjs","/src/head-clearance.mjs","/assets/animations/combat-preview.json","/assets/animations/combat-catalog.json","/assets/animations/combat-hook-punch.json","/assets/animations/combat-mutant-punch.json","/assets/animations/combat-punching-1.json","/assets/animations/combat-punching-3.json","/assets/animations/combat-punching-bag.json","/assets/animations/combat-body-block.json","/assets/animations/combat-inward-block.json","/assets/animations/combat-outward-block.json","/assets/animations/combat-roundhouse-kick.json","/src/hand-proxies.mjs","/src/hand-proxy-data.mjs","/style.css","/src/main.mjs","/src/rig.mjs","/src/actor-binding.mjs","/src/visual-actor.mjs","/src/actor-pose.mjs","/src/actor-reactions.mjs","/src/lab-actor-binding.mjs","/src/active-ragdoll.mjs","/node_modules/@babylonjs/havok/lib/esm/HavokPhysics_es.js","/node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm","/node_modules/babylonjs/babylon.js","/node_modules/babylonjs-loaders/babylonjs.loaders.min.js","/assets/character-lab.babylon",...["01","04","10","12","15"].map(x=>"/assets/"+x+".png")]);
