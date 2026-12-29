# RAG-9 — Minimal Babylon/Havok Actor API v1 (design)

The owner released the preview for cleanup while requesting a clearer
animation UI, full supplied clip library and local finished-replay import.
RAG-26 remains final visual acceptance. **This API is a design**, to be
implemented in small steps RAG-10/11/12 and RAG-46. Do not rewrite the
working OnHit, head-clearance or hand-contact behavior to satisfy names.
The actor is a visual component, not a game/player controller.

## Ownership and spaces

| Owner | Owns / may write |
|---|---|
| Host | scene and Havok V2 engine; fixed simulation clock and exactly one world step; authoritative PlayerBody and masks, root translation/rotation, entity lifetime, source animation/pose selection, explicit externally authored OnHit cues; camera, game rules and eventual networking |
| Source binding | explicit actor-local root, unique normalized joint namespace, ordered names/parent graph, controls, rest pose and per-instance animation sampling; host writes target/sample intentionally through binding, never as a result of cosmetic physics |
| Actor | actor-scoped VIS/PHY nodes, skin linkage while enabled, cosmetic bodies/constraints/masks, endpoint/torso/OnHit/head-clearance profiles, diagnostic snapshots and release of its own native resources |
| Demo host | A/B staging, authored sparring timing, manual host cues, optional host motion hold, visual debug meshes; no production game |

Use the Babylon scene's declared handedness; web lab currently RH. A
matching name is not a rest-axis match; validate the actual binding and
preserve calibrated native rest transforms and target local lengths.
World translations in meters, unit quaternions (x,y,z,w), fixed dt in
seconds, browser presentation separately from simulation time. Supplied
clip samples are local joint rotations and do not write root motion;
the host owns source local pose values/translation/scale and actor root.
Head position remains connected and kinematic; default head world
orientation pinned to reference. The optional bounded cosmetic
head-clearance profile may affect visual head orientation only.

## Candidate explicit binding

    type ActorBinding = {
      id: string;
      root: TransformNode;                   // host-owned transform
      joints: ReadonlyMap<string, TransformNode>;
      controls: ReadonlyMap<string, TransformNode>;
      meshes: readonly AbstractMesh[];
      skeletons: readonly Skeleton[];
      clips: ReadonlyMap<string, ValidatedClip>; // immutable source sample data
      visualNodes: ReadonlyMap<string, TransformNode>;
      physicsNodes: ReadonlyMap<string, TransformNode>;
      ownsVisualNodes: boolean;
    };
    type ActorEnvironment = {
      scene: Scene;
      visualMembership: number;
      peerMask: number;
      visualWorldMask: number;
      // host-provided/shared static visual floor, owned by host/scene context.
    };

RAG-10 extracts explicit binding / clone factory from CharacterRig and
createDuet. Reusable path must not use global scene-name lookups or
implicit scene.skeletons. The legacy lab fixture may locate original
asset nodes by name at its loader boundary. A/B must have separate
mutable transforms, controls, skin/skeleton links and editable materials;
only immutable geometry/texture/clip arrays may be shared. Validate
required joint names and topology before allocating native bodies;
fail with an actionable diagnostic on missing asset, mismatched pose
schema, incorrect physics engine or invalid finite values. Keep both
existing Character Lab and duet initialization paths working.

## Proposed minimal lifecycle (RAG-11/12)

    const actor = createVisualActor(BABYLON, environment, binding);
    actor.enable();                         // allocate only its own resources
    actor.applyHostPose(pose);               // explicitly host-provided source target
    actor.sampleHostClip(clipId, seconds);    // host call; local target only
    actor.setProfile(profile);               // bounded visual parameters
    actor.onHit({id, region, directionWorld, intensity}); // validated cue
    actor.beforeStep(1 / 60);                // no clock/scene step inside actor
    // host steps the shared native world exactly once
    actor.afterStep();                       // cosmetic skin + read-only diagnostics
    const snapshot = actor.diagnostics();    // immutable/read-only values
    actor.reset();                           // reset to current host/source target
    actor.disable();                         // release only actor-owned native allocations
    actor.dispose();                         // idempotent terminal cleanup

applyHostPose is a deliberate host command, not physics writing
back. Validate exact ordered joints, finiteness, unit rotations and rest
coordinate assumptions before applying any target; invalid samples leave
current actor state unchanged. sampleHostClip samples one instance at
a chosen time independent of another actor, keeps authored rest bone
translations and scale, and does not own movement/root. In RAG-12
support explicit immutable rotation samples and validated local pose
keys; no game state. reset clears accepted/pending visual cue,
reaction and contact transients and rebinds/teleports native visual
state only to the current source pose; do not reset host body.
enable/disable are idempotent. Shared floor/context is not disposed
when one actor despawns. Remove actor observers, constraints, bodies,
shapes, and restore only its own skin linkage; preserve host-owned nodes.
Reject operations after dispose. No implicit scene observers by default:
the host owns call order; editor-specific observer adapter can remain
separate. No automatic world stepping or setTimeout animation state.

One possible two-actor host boundary (pseudocode, not implemented):

    const fixedDt = 1 / 60;
    const a = createVisualActor(B, environmentA, bindingA);
    const b = createVisualActor(B, environmentB, bindingB);
    a.enable(); b.enable();
    function step(tick: number) {
      // Mock or real game host controls both real body/root transforms.
      hostA.updateTarget(tick); hostB.updateTarget(tick);
      a.sampleHostClip("punch", tick * fixedDt);
      b.sampleHostClip("receive", tick * fixedDt - 0.35);
      // Only an explicit validated host event (or local replay test cue) enters
      // onHit, not a Havok overlap/contact callback.
      for (const actor of [a,b]) actor.beforeStep(fixedDt);
      host.stepNativeWorldOnce(fixedDt);
      for (const actor of [a,b]) actor.afterStep();
    }

No actual game behaviors implement this example. Native host transform
follows existing PlayerBody contract. The two actors share one
scene step, not two actor physics engines; host owns allocation of visual
layers and peer policies. Retain the current mask witness tests: visual and
gameplay layers are separate. Do not expose mutable native bodies to
gameplay via diagnostics. Debug overlay meshes are a presentation consumer
of immutable actor/host data, not collider owners.

## Preservation / ordered work

- RAG-10: explicit binding validation, independence and existing asset
  loading (small factory; do not change asset geometry).
- RAG-11: lifecycle wrapper without broad regeneration; one host clock,
  verify repeated enable/reset/disable/dispose with two instances.
- RAG-12: independent source clip/pose sample per instance; existing
  rotation-only Punching/Receive and existing pose replay, then catalog
  remaining clips RAG-49/50 and UI RAG-61. Preserve root and local rest.
- RAG-46: consolidate current lab-only OnHit and bounded head-clearance
  behavior into reusable actor, with explicit host cue validation,
  single bounded response, optional component controls, recovery and
  clear-on-reset. Preview reaction remains cosmetic, not game logic.
- RAG-63/64/65: validated prepared local interaction timeline/import;
  adapt existing actor pose replay as useful. Host chooses track source
  and performs one shared physics tick; no networking or arbitrary
  snapshot rollback. See INTERACTION-REPLAY-DESIGN.md.

Acceptance cases before implementation: an invalid binding fails before
native creation; two actors have independent node and skin/material state;
host/world collision witness remains identical with visual rig on/off;
repeated lifecycle cycles leave only host-owned bodies and observers;
one actor can sample a different animation and time without changing
other source/root; original contact, head-lock/optional clearance and
OnHit regression results remain valid; fixed tick, pause and replay reset
remain bounded; browser visual experience separately reviewed. The
existing 36-test Deno suite is the regression baseline (RAG-60).

## RAG-10 — explicit source binding implemented

`src/actor-binding.mjs` now exports `createActorBinding(B, scene, asset)`,
`validateActorBinding(scene, asset)` and
`cloneActorBinding(B, scene, source, id)`. An asset supplies:
`id`, host root, canonical joint and control maps, render meshes,
skeletons, explicit bone-object-to-canonical-key map, and actor-local
clip descriptors. The current native rig profile still requires the
existing 33 canonical joints and parent topology; actual scene object
names can be arbitrary. Invalid missing/foreign joints, invalid
parents, duplicate maps, unmapped bones or foreign animation targets
are rejected before linking bones or allocating native physics.
The host supplies controls as independent world-goal transforms.

`src/lab-actor-binding.mjs` is the only new legacy asset discovery
adapter. Both Solo and Duet now use it for the original saved scene;
the reusable binding never queries global names. It deliberately filters
legacy animation groups to mapped actor joint targets. The rig samples
channels by node identity rather than name, so clone names no longer
prevent native per-instance animation sampling.

Cloning creates independent root/joint/control transforms, skin meshes
sharing immutable geometry, skeletons and explicit links, material
objects (including face), and remapped cloned animation channels.
The blue/orange tint belongs to the Duet presentation, not the generic
binding. The original source asset is unchanged. The visual ragdoll
accepts the explicit skeleton list and optional bone-key map; its old
authoring/legacy constructor remains available. RAG-11/12 still own
standalone visual-component lifecycle, explicit native context and
rotation/pose sampling API. No new gameplay, networking or world step.

Focused tests exercise both native source/skin initialization and the
Solo native physics enable/disable path, clone with global name lookup
disabled and arbitrary actual node names, independent A/B poses,
materials, control edits, parents/skeleton links, and rejection of
missing/foreign joint and animation targets without allocation or
link mutation. Existing interaction previews and prior tests remain
unchanged. WebGL graphical acceptance is separate, RAG-26.

## RAG-11 — explicit fixed-step lifecycle implemented

`src/visual-actor.mjs` now exports
`createVisualActor(B, environment, binding)` and
`ACTOR_FIXED_DT` (1/60 s). The host supplies an already initialized
Havok V2 scene, source binding and cosmetic collision membership/peer
mask; no gameplay or self-collision bits are accepted. The shared
visual floor/world is host-owned (use `LAYERS.VISUAL_WORLD`, membership
8 with a mask of the chosen cosmetic memberships). The actor **never**
creates, steps, resets or removes host bodies/floor, and never installs
scene observers. The caller must pass the binding in its calibrated
rest pose when the actor authors its own native visual nodes. Alternatively
provide both complete preauthored `visualNodes` and `physicsNodes` maps;
these are borrowed and are not disposed by the actor.

```js
import {createVisualActor, ACTOR_FIXED_DT} from "./src/visual-actor.mjs";
const actorA = createVisualActor(BABYLON, {
  scene, visualMembership: 4, peerMask: 16
}, bindingA);
const actorB = createVisualActor(BABYLON, {
  scene, visualMembership: 16, peerMask: 4
}, bindingB);
actorA.enable(); actorB.enable();
// Host supplies source poses and roots before each fixed tick.
for (const actor of [actorA, actorB]) actor.beforeStep(ACTOR_FIXED_DT);
// Host performs ONE native world step at ACTOR_FIXED_DT.
hostStepWorld(ACTOR_FIXED_DT);
for (const actor of [actorA, actorB]) actor.afterStep();
// Reset/disable/re-enable independently; disposal is terminal.
actorA.reset(); actorA.disable(); actorA.enable();
actorA.dispose(); actorB.dispose();
// Host still owns and may independently remove the source bindings.
```

The pair of beforeStep/afterStep calls is explicit and checked (wrong
delta or duplicate/missing phase rejected). `enable`, `reset` (between
ticks), `disable` and `dispose` are idempotent. Disabled actors allocate
no native bodies or constraints; dispose releases only owned cosmetic
nodes, restores that actor's skin links and releases its binding
reservation. Other actors and host assets survive. A live duplicate
binding or overlapping cosmetic-node ownership is rejected. Read-only
`diagnostics()` reports lifecycle state/counters, not native handles.
The existing ragdoll enable failure path also releases a body, shape or
constraint that was allocated before registration. No changes were made
to existing solver profiles or preview orchestration.

Native tests: three repeated dual-actor spawn/reset/disable/re-enable/
dispose cycles, 75 host world ticks total, 99 constraints disposed
exactly once, no residual native bodies/observer registrations or actor
nodes, both source poses and roots untouched by cosmetic physics.
A host-owned static visual floor and dynamic gameplay body survive.
Separate test injects a native capsule constructor failure after earlier
native allocations; rollback returns to original body/constraint counts,
skin links and source pose. Re-enable succeeds; borrowed cosmetic nodes
remain host-owned. Legacy lab modes continue to use their existing
adapter until RAG-46 consolidation. RAG-12 adds the explicit host
pose/clip command API and RAG-46 the reusable cosmetic OnHit/clearance
integration; neither is implied by lifecycle completion.

## RAG-12 — explicit per-actor pose and clip commands implemented

The independent lifecycle component now exposes
`sampleHostClip(id, seconds, {source})`, `applyHostPose(frame)`,
`setHostCatalog(catalog)`, and `hostClipIds()` in addition to its
lifecycle methods. The host can load the existing validated rotation-only
catalog once and give it to each actor (via `combatCatalog` environment
option or `setHostCatalog`). The component validates canonical joint order,
clip provenance, duration/quaternions and aliases, then copies and freezes
its own rotation samples. Neither sampling nor catalog mutation on one
actor changes another actor's source. No automatic animation clock exists.
Native clip channels from the actor binding are sampled by explicit
target identity; the shipped FBX catalog uses the validated quaternion
sampler. All samples retain the target rest positions and scale.
Native position/scale animation channels are deliberately not imported
by this API. Host root movement stays an independent host command.

```js
import {loadCombatCatalog} from "./src/combat-clips.mjs";
const catalog = await loadCombatCatalog(bindingA.rig.names);
actorA.setHostCatalog(catalog);
actorB.setHostCatalog(catalog);
actorA.sampleHostClip("Walk", 0.4, {source:"native"});
actorB.sampleHostClip("hook-punch", 0.7, {source:"combat"});
// Both namespaces may have "punch": source explicitly disambiguates.
// Auto selection uses combat if available, otherwise the native map.
// Times are finite seconds clamped to the particular clip duration.
// The host moves its own root/PlayerBody explicitly, not via a clip.
bindingA.root.position.x = -0.75;
actorA.applyHostPose({
  format: "mimico.actor-rotation-pose/v1",
  joints: bindingA.rig.names,
  rotations: chosenLocalQuaternions // one [x,y,z,w] tuple per joint
});
```

For host-owned full local key frames the companion
`mimico.actor-local-pose/v1` accepts `{format,joints,pose}` with one
10-number [local xyz, quaternion xyzw, local scale xyz] tuple per
canonical ordered joint. It validates every value and unit rotation
before writing anything: no NaN/Infinity, malformed or sparse tuples,
wrong ordering or material change in calibrated local bone offsets/scale.
The local Hips offset may explicitly vary by at most one calibrated leg
length (in asset-local units); non-hip local translations are limited to
1% of their rest length (minimum .001 local units) and scales to .1%
(minimum .0001), allowing numeric jitter without silently changing the
calibrated native asset. Larger translation belongs to the host root,
and a different rig scale needs its own calibration. The rotation-only
format always reconstructs the fixed rest lengths/scale. The existing
full replay importer is separate work in RAG-65; it can validate frames
against this contract or explicitly select rotation-only playback, but
this ticket does not silently reinterpret arbitrary replay data.

Invalid inputs leave previous source pose and source selection intact.
Host commands are allowed while disabled to prepare a target, but not
between beforeStep/afterStep or after disposal. Reset clears visual
state against the **current** source and does not revert clip, pose,
root or another actor. Diagnostics report the latest explicit target
source, clip/time and canonical alias ID; the host retains the timeline.

Native test: two independent actual bindings, different native and
supplied clips, explicit local/rotation frames, immutable source/alias
data, invalid-frame and pending-step rejection, independent root movement,
and identical 120-tick host source traces across two restarts with a
mid-run reset. Havok source pose/root writeback is checked at every tick;
this demonstrates deterministic host inputs, not deterministic native
physics. RAG-61 will expose independent clip selection in the lab;
the existing public default interaction preview is unchanged.

## RAG-46 — shared reusable cosmetic OnHit response

The lab's previously localized native visual effects are now in
`src/actor/expressive-visual-ragdoll.ts` (forwarded by `src/actor-reactions.mjs`): `ExpressiveVisualRagdoll` is the same
native component used by both the legacy Duet consuming host and the
standalone `createVisualActor` lifecycle. The shared per-actor
`createActorHitController` owns the existing validated single-pending
cue/router, fixed-step consumption after reset, coalescing, options and
read-only status. The native response uses the unchanged authored
Receive clip, regional additive animation, bounded proxy impulse,
temporary slack/recovery and bounded torso/head visual behavior.
The lab continues to own pair contact diagnostics, the optional
two-actor clearance measurement and its preview transport; these do
not become a gameplay response or host-root writes.

The standalone host can now call:

```js
actor.setHostCatalog(catalog); // optional Receive target animation
actor.setVisualHitOptions({animation:true, impulse:true, slack:true});
const accepted = actor.onHit({
  id: 1, region: "torso", directionWorld: [1, 0, 0], intensity: 0.8
});
// Independent host step as before. Cue is consumed only once the
// native reset step has finished, before the next visual physics step.
const state = actor.visualHitStatus(); // immutable queued/reaction/recovery state
```

Cue ID uniqueness is per actor per enable/reset session, including
coalescing of newer cues during an active response; no native impulse
backlog. A disabled actor rejects cues. An unfinished before/after step
rejects submission, and operations after dispose are rejected.
Reset/disable/dispose clear pending/admitted IDs, visual reactions and
clearance. Options remain actor-specific. With no supplied catalog the
actor can still use the bounded impulse/slack response; the optional
Receive visual animation requires a validated catalog. A host may
supply an explicit bounded cosmetic clearance envelope through
`setHeadClearance(amount, directionWorld)` (0..1, horizontal direction);
the host owns any two-actor clearance measurement. This does not move
the source, root, PlayerBody or target pose.

The standalone native test verifies both actors' independent options,
duplicate/invalid/pending-step rejection, coalesced cues, recovery and
reset/re-enable/disposal while the host moves roots and samples different
source clips. Legacy OnHit, sparring, contact, head-clearance and
interaction tests use the shared modules without changing their expected
metrics. The three-channel collider design in
[COLLIDER-LAYERS.md](COLLIDER-LAYERS.md) now has its reusable OnHit
destination; RAG-76–79 add the separate scripted host movement/hit-query
bridge and independent debug visibility, never game hit decisions in the
visual actor.

### Cosmetic peer-contact lifecycle (RAG-18)

`createVisualContactLifecycle(actorA, actorB)` is an engine-independent,
typed helper. The duet adapter only admits native callbacks between the two
registered visual proxy sets. Each fixed step coalesces callbacks by segment
pair, keeping the maximum observed impulse without summing it. Each actor's
read-only status identifies its own segment, peer ID/segment, tick, first
observed tick and start/update/end phase. A pair ends on the first step with
no observation; reset, contact toggle and disposal clear the history. The
reported native point/normal may be absent and have the callback adapter's
orientation, not a directional force contract. End observations are retained
for one tick only. The set is bounded by the fixed proxy-pair vocabulary.
The existing glove and physical-head diagnostics remain independent.
The native duet sends only one visual compliance observation per pair and
step to the existing bounded response; no gameplay hit, damage, root or
host collider is written. Sustained-contact release tuning is RAG-20.

### Local shoulder compliance (RAG-19)

The expressive actor shares the existing bounded torso response, with
independent left/right shoulder envelopes for validated native peer arm,
forearm and hand observations. The duet consumes only coalesced RAG-18
visual contacts. The strongest recent observation sets a normalized
horizontal away vector and non-accumulating amount; the amount decays on
fixed ticks (0.28 s time constant). A maximum 22-degree additive cosmetic
shoulder servo target uses the ordinary constraint/servo and endpoint
reconstruction paths. The current upper-body response slider scales both
torso and shoulder envelopes; 0 disables the optional response, not the
native collision. Reset, disable and peer-contact off clear both envelopes.
No new physics bodies, changes to host collision/position or gameplay
events. The existing public host-provided OnHit path remains separate.

[Measured native and real browser evidence](evidence/rag19-upper-body-2026-12-29.json):
the isolated receiving forearm contact shows a small, measurable shoulder
deviation (peak 1.23 degrees vs the same contact with response disabled),
identical source/host roots and comparable settled pose. This is intentionally
bounded, not a claim that the full fight is visually convincing yet.

### Optional visual reaction style (RAG-21)

Hosts may choose a presentation-only style per actor with
`actor.setReactionStyle("grounded" | "playful")`; `getReactionStyle()`
returns the chosen name. The exported `VISUAL_REACTION_STYLES` constants
document the bounds. Changes are accepted between fixed steps only, and the
profile transition ramps over eight fixed ticks (approximately 133 ms).
Reset preserves the selected style.

- **grounded** (default): unchanged native and rendered behavior, zero added
  elbow sweep.
- **playful**: up to 45° added bend-plane rotation for either displayed arm,
  weighted by the existing local shoulder/contact or explicit OnHit slack
  envelope. The wrist goal and orientation, fixed bone lengths, native servo
  and head/foot pose are not changed. The result is a more expressive arm
  silhouette, not stronger gameplay hits or physical forces.

The visual-only pole rotation is applied before the existing two-bone endpoint
solver. The analytical reach/flex constraints and glove alignment still apply.
No contacts accumulate extra impulses; no source or host state is written.
The Fight Lab exposes both under Technik & Einstellungen → Ragdoll-Abstimmung
→ Reaktionsstil. Independent arms and actors recover with the existing envelope.
This is a stylistic option, not proof that the whole Fight Replay is more
convincing. Owner visual acceptance remains a separate requirement.
