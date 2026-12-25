# Priority OnHit preview — host PlayerBody and cosmetic Active Ragdoll

Owner clarification 24.12.2026 23:14: demonstrate a working, stable actor interaction before general refactoring. The game eventually passes a hit event; this repository only renders the robot's short cosmetic reaction. A simple lab-local implementation is acceptable at first; consolidate after visual acceptance.

## Ownership contract

- **PlayerBody (host):** authoritative world position/rotation, movement, its own native gameplay collider and source pose/animation, game hit decision and optional consequence such as temporary inability to act. Never move or apply cosmetic force to it from the ragdoll. The test lab uses a mock host body. The player body may still move because the host chooses to move it.
- **Active Ragdoll (visual):** reads PlayerBody and current target pose; owns separate visual nodes, bodies, constraints, cosmetic animation/impulse, damping/slack and diagnostics. Collision isolation remains in force. Only changes the rendered robot; it does not calculate gameplay hits, damage, input lockout, scoring or match state.
- **Reacquire current pose:** a cue is not a request to snap back to an old world position. Recovery follows the latest host root and target animation, even if they changed during the reaction.

## Supplied animation source (owner upload 24.12.2026 23:22)

See [docs/COMBAT-ANIMATION-INVENTORY.md](docs/COMBAT-ANIMATION-INVENTORY.md). RAG-47 completed the FBX/target rig audit: 12 files, 33/33 bone names and matching hierarchy, 28 animated joints. Owner update 23:32: RAG-48 retargets both supplied Punching and Receive clips first. RAG-51 previews them together before RAG-38 continues the host/onHit integration. RAG-40 then reuses the verified Receive clip. Use original authored clip data where feasible, not arbitrary synthetic pose trajectories. Never apply the source root motion to the host PlayerBody automatically.

## Proposed laboratory cue (not a stable public game API yet)

The lab-local interface now routes `duet.onHit(actorId, { id, region, directionWorld, intensity })` for exactly one visual actor (RAG-39). `id` is a nonnegative safe integer increasing per actor per lab session, and repeated or older IDs are rejected in bounded O(1) state; `region` maps to existing robot visual rig regions (torso, left/right arm, left/right leg, head cue); `directionWorld` is a plain finite three-number vector, normalized on acceptance if nonzero, not a calibrated physical force; `intensity` is a bounded artistic value 0..1. Region routing is explicit; the actor never infers an authoritative game hit from its collision callbacks. Unknown region, non-finite or invalid data is a no-op. The pinned head remains the default; head cue has documented bounded upper-body cosmetic fallback, not an impulse applied to a kinematic head. No health or damage fields. No external actions on the PlayerBody. A valid cue occupies one pending slot for its selected actor; newer pending cues replace older ones instead of accumulating energy. The later visual reaction stage consumes it once. Status is queued/consumed/idle, with visualReactionActive false until that stage is implemented. Reset/dispose starts a new lab session and clears the pending IDs. Actual peer Havok callbacks never submit cues.

## PlayerBody collider separation (owner clarification 23:38)

RAG-52 is a strict priority gate: the PlayerBody's explicit host-owned collider is authoritative. The Active Ragdoll's proxies collide only within dedicated cosmetic layers and must not affect host body transforms, contacts or gameplay collision results. The lab displays the PlayerBody collider and the decorative visual collider layer independently. Visibility can later be set to OnHit-only in the preview UI; hiding visuals must never switch physics masks/bodies or other host behavior. Reuse existing layer separation (GAMEPLAY/GAMEPLAY_WORLD versus VISUAL and visual peer/world) and verify actual native Havok isolation. The host chooses real gameplay shapes, not this actor library.

## Reaction sequence (short, configurable visual timing)

1. Accept validated cue and select the short authored/procedural **region-specific additive visual pose animation**. The target animation/source is not overwritten.
2. Trigger once a bounded native Havok cosmetic impulse on the mapped existing dynamic visual proxy; animation and impulse are separate so they can be compared. Direction/strength are artistic settings, not physical gameplay mechanics.
3. Temporarily soften the selected visual tracking constraints/servo and hand/foot slack only as necessary to permit natural secondary movement. Retain finite and bounded state, original joint lengths, root ownership and separate gameplay layer.
4. Ease off additive pose, restore original tracking settings and smoothly reacquire **current** host root and animation. Use fixed-step dt. Rapid repeated cues are bounded/coalesced, not summed indefinitely. Reset/dispose cancel and clear reaction state. Expose `visualReactionActive`, current phase and normalized progress; the host decides independently whether it locks movement/controls. Initial example should be brief (roughly a fraction of a second, tunable), not a permanent state.

## Test harness and acceptance

Select robot A/B and named robot region, trigger explicit host onHit, select visual direction and intensity, pause/single-step/slow-motion; compare animation-only, impulse-only, combined, and contact off. Overlay PlayerBody/root, target and cosmetic body positions; inspect phase, cue and recovery. Let mock host body move during recovery and optionally demonstrate a host-owned control hold. No game implementation.

Tests verify each receiver and region, no effect on other actor, input validation, zero/duplicate cue, repeat/interrupt/reset/dispose, bounded state/recovery, bone lengths/head default, non-mutation of the host/source pose, no interaction with host gameplay physics, and real Havok response. Record real browser/taste review separately from headless tests.

## Priority order

- RAG-37 — priority host-driven OnHit preview
- RAG-38 — PlayerBody mock and read-only following (ready first)
- RAG-52 — authoritative PlayerBody collider isolation and independent debug views (after RAG-38, before RAG-39)
- RAG-39 — validate and route the visual cue
- RAG-47 — supplied-animation audit (done)
- RAG-48 — retarget and verify the supplied Receive reaction clip (after RAG-39, before RAG-40)
- RAG-40 — short region-specific cosmetic animations using the validated source clip and additive variants
- RAG-41 — bounded cosmetic Havok impulse
- RAG-42 — temporary slack, visual reaction, and smooth recovery to current host pose
- RAG-43 — OnHit lab UI and compare/step controls
- RAG-44 — fixed-step stress tests and evidence
- RAG-54 — compact live Actor A/B state, reaction diagnostics and collider visibility
- RAG-45 — owner visual acceptance **manual gate before RAG-9**
- RAG-49/RAG-50 — prepare remaining supplied punch/block/movement clips after M1 pose playback
- RAG-46 — consolidate verified preview later, after M1 extraction and asset catalog (before M2)

No general game systems, no Godot implementation, no asset recreation. Small direct fixes are preferred; preserve all invariants and test evidence despite deferred cleanup.

## Owner clarification — three collider channels (25.12.2026 10:54)

The existing two-layer collider isolation remains valid. RAG-75–79 add
the missing host-owned segmented query hitbox rig, explicit activation
windows and contact-to-visual cue bridge, plus independent show/hide
controls for all three layers. The mock host demonstrates authoritative
queries; the reusable visual actor still never decides game hits or
writes gameplay movement. See [COLLIDER-LAYERS.md](docs/COLLIDER-LAYERS.md).

## Reusable visual actor completion (RAG-46)

The same proven cue router and visual effect class are now shared by the
Duet host and standalone visual actor. The reusable `actor.onHit(cue)`
accepts the existing region/direction/intensity schema; actor-specific
options and immutable status, fixed-step consumption, reset and
coalescing remain the same. See [ACTOR-CONTRACT.md](docs/ACTOR-CONTRACT.md).
No automatic gameplay hit detection has been introduced; the explicit
host query adapter is separate work in RAG-75–79.
