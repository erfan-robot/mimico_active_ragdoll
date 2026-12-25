# Active Ragdoll Actor v1 roadmap

Owner clarification (24.12.2026): **the product is the reusable visual actor, not Scriptfighter itself**. Start with Babylon.js / Havok and the existing 0.2.6 Character Lab. The host owns gameplay, root transform, target pose/clip selection, fixed simulation clock, and authoritative collision/state. The actor owns its cosmetic visual bodies, constraints, response profiles and diagnostics. Keep visual contacts separate from gameplay; never compute hits, health, energy, controls, bots, scoring or networking here. Preserve Deno-only workflow, the native editor baseline and existing behavior until explicitly changed.

| Milestone | Tickets | Exit condition |
| --- | --- | --- |
| M0 Baseline | RAG-1 to RAG-6 | Scope, imported baseline and Deno/Plantool verification complete |
| Interaction preview (priority) | RAG-35–RAG-36 | Visible upper-body reaction, then a short contact/recovery showcase |
| OnHit and PlayerBody preview (new priority) | RAG-37: RAG-48/51 first, then RAG-38/52, RAG-39–RAG-44, RAG-54, RAG-45 + RAG-47 | Host-owned PlayerBody, region-specific cue/animation, cosmetic impulse, slack, recovery and owner acceptance |
| M1 Reusable foundation | RAG-8: RAG-9–RAG-12 | Two independent host-driven actor instances with clean lifecycle, then RAG-49/50 supplied clip ingestion and RAG-46 delayed cleanup of the verified OnHit preview |
| M2 Animation tracking | RAG-13: RAG-14–RAG-16 | Stable tracking, measured baseline and smooth pose/recovery transitions |
| M3 Visual contacts | RAG-17: RAG-18–RAG-21 + RAG-53 | Receiving body visibly reacts; grounded/playful profiles; isolated bounded contacts |
| M4 Visual showcase | RAG-22: RAG-23–RAG-26 | Actor-only demo and owner review of animation quality |
| M5 Integratable release | RAG-27: RAG-28–RAG-31 | Reusable Babylon entry point, example, editor checks, multi-instance evidence and docs |
| Future Godot | RAG-32: RAG-33–RAG-34 | Later separate engine-native project; design/owner gate only |

Each child is a small independently testable deliverable with acceptance criteria and explicit dependencies. Work in order via `deno task plan next`; keep parents open until all children and milestone criteria are met. Owner priority update: RAG-35 and RAG-36 are complete. RAG-37 now has highest priority, starting with RAG-48 and RAG-51 then RAG-38; the owner's RAG-45 visual review (after RAG-44 stress verification and RAG-54 live status HUD) is required before RAG-9. Read [ON-HIT-PREVIEW.md](ON-HIT-PREVIEW.md) for scope and acceptance. The supplied 12 FBX clips are audited in RAG-47; RAG-48 retargets the two supplied punch/reaction clips first, RAG-51 previews them together immediately, then RAG-38 continues the PlayerBody/OnHit system; RAG-52 explicitly verifies the separate authoritative collider and visual layer/debug views before RAG-39, and RAG-49/50 prepare the remaining actor source clips. RAG-53 is a later bounded head-clearance investigation, not a change to the default pinned head or authoritative collider. Later M1 cleanup RAG-46 and M3 reuse the verified preview rather than generalizing before it works. The preview is still actor-only, not a game. The subjective animation style is not complete until RAG-26, an explicit owner-review gate. Do not treat plan entries as authorization for auto-running an agent or creating another repository.

## Owner priority update — cleanup, full supplied clips and replay (25.12.2026)

Owner released cleanup after the publicly deployed actor preview, while
requesting clearer UI and missing authored animations. RAG-45 is the
cleanup release checkpoint only; no claim that final visuals are accepted.
RAG-26 remains the final visual review.

1. RAG-60 first: simplify the existing lab interface and clarify the
   current authored versus procedural modes. RAG-9 defines the actor/host
   API; RAG-10/11/12 extract asset binding, lifecycle and playback in small
   steps. Preserve tested OnHit/head clearance/PlayerBody behavior.
2. RAG-49/50: finish the supplied motion catalog (12 FBX files, one sampled
   duplicate, currently two converted). RAG-61 exposes individual clip
   selection/playback on A/B. Original FBX archives stay out of public Git;
   only the needed animation-only runtime samples, no inherited root motion.
3. RAG-46: consolidate the existing localized preview into the reusable
   actor after playback/catalog prerequisites. Continue M2/M3 in order.
4. RAG-62 reviews the Lira replay architecture, RAG-63 specifies small
   validated actor-only local timeline fixtures, RAG-64 previews them with
   one fixed scene clock. No network rollback, game code or new dependency.

The public Pages demo auto-deploys runtime/build changes after Deno tests;
documentation and Plantool-only pushes do not trigger another deployment.

## Verification

Run the existing Deno tests and small focused additions. Use real browser observation for appearance; distinguish headless metrics from visual review. Compare identical host input traces with contact enabled/disabled and presets. Test no target-pose mutation, no gameplay-layer interactions, no bone-length/root drift, bounded recovery and cleanup. Performance is measured, not promised. Godot can later share behavioral contracts and fixtures, but may need different engine-specific implementation and constraints.

## Owner priority update — interaction environment first (25.12.2026)

The owner confirmed the independent integratable two-actor example as a
concrete v1 acceptance criterion. Current isolated gestures do not convey
the visual feel of a lively fictional sparring exchange. RAG-67 is now
the first urgent leaf: a repeatable, host-staged interaction scenario
with moving roots, alternating authored clip roles and explicit cosmetic
OnHit/recovery cues. No game rules, hit detection, AI or networking.
RAG-49/50 asset-only retarget conversion follows, then RAG-68 expands
the scenario with more varied supplied motions. Preserve existing
test modes, PlayerBody authority and head stability. The independent
Actor API cleanup RAG-10/11/12/46 and validated replay import RAG-63/64/65
continue after useful visual preview evidence.

## Three collider channels — owner clarification (25.12.2026 10:54)

RAG-75 (high priority) adds the complete movement / segmented host hitbox /
cosmetic Ragdoll separation. RAG-52 implements the previous two-layer
baseline, RAG-39/41 validate and consume explicit visual cues. RAG-46
consolidates those cues in the component; RAG-76/77 then verify movement
body separation and build the query-only hitbox rig; RAG-78 bridges
host-triggered active-window queries to the actor's visual OnHit,
RAG-79 exposes all three overlays independently in collapsed Debug.
The actual fighting game remains outside this repository.
See [COLLIDER-LAYERS.md](docs/COLLIDER-LAYERS.md).

## Owner priority update — TypeScript Actor (25.12.2026 13:14)

The owner asked to make the reusable Actor TypeScript-first and to prioritize
that work before local replay import. RAG-81 (urgent) incrementally separates
its canonical sources under [src/actor/](src/actor/); keep the mock host and
Lab UI separate. RAG-82 establishes Deno-only JavaScript emission and a typed
OnHit contract, then RAG-83/84 binding, rig math, clips and pose sources,
RAG-85 native visual physics/reactions, and RAG-86 the typed public entrypoint.
Preserve existing behavior and browser paths throughout, with no checked-in
duplicate generated implementation. RAG-63/64/65 follow the migration;
RAG-28 still provides the final standalone integration example.
