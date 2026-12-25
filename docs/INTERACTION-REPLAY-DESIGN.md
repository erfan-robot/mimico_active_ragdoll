# RAG-62 — Local actor interaction replay, design review

Reviewed multiplayer_lira_core main
`4148200b0fa60bef563ac325f76fa22be2953c5f` (tree
`36f27b6156dac031738f735b7d64fa51bbed1ec2`), and the existing Actor Lab
source. No changes were made to the multiplayer project.

## What to reuse conceptually

- [ReplayCoordinator](https://github.com/erfan-robot/multiplayer_lira_core/blob/4148200b0fa60bef563ac325f76fa22be2953c5f/core/replay_coordinator.lira)
  plans ordered fixed-tick input replay, admits newer authority ticks and
  nondecreasing ACKs, and moves its frontier after successful steps.
- [TypeScript ReplaySession](https://github.com/erfan-robot/multiplayer_lira_core/blob/4148200b0fa60bef563ac325f76fa22be2953c5f/adapters/typescript/replay_session.ts)
  separates policy from native engine restore/simulateTick, requires
  ascending unique immutable input payloads, and does not commit a
  failed native operation.
- [Input ports](https://github.com/erfan-robot/multiplayer_lira_core/blob/4148200b0fa60bef563ac325f76fa22be2953c5f/adapters/typescript/input_ports.ts)
  retain validated payloads separately from numeric scheduling; the
  network layer owns ACK, replay history and resync.
- [Architecture](https://github.com/erfan-robot/multiplayer_lira_core/blob/4148200b0fa60bef563ac325f76fa22be2953c5f/ARCHITECTURE.md)
  explicitly warns against stepping an entire live world per entity or
  assuming position/velocity can restore arbitrary dynamic contacts.

The useful design pattern is **host-owned fixed tick + explicit input
history + independent native effect**. Do not copy a networking library
or generated Lira code into the visual actor. In particular ACKs, packet
schema, prediction, reconciliation, lag compensation, game actions and
native gameplay checkpoints are not requirements for authored interactions.

## Existing local replay and recommended direction

The actor repository already has single-character pose-key replay:
`src/main.mjs` exports/imports scriptfighter.pose-replay/v1 at 60 ticks/s,
with named joints and baked poses; `src/rig.mjs` validates and interpolates
keys. Keep that feature and distinguish it from a two-actor scenario.
The duet already has one shared 1/60 s fixed-step transport, two independent
source rigs, authored clip sampler, mock-host PlayerBodies and validated
external visual OnHit cue router. Use those instead of copying simulation
or making Havok checkpoints a new dependency.

Proposed local scenario format (to specify and test in RAG-63):
- version, tick rate (60), finite bounded length, list of named A/B tracks;
- each track contains explicit mock-host relative root transform keys and
  curated clip ID/start tick/playback time or pose keys. Every clip must
  be in the actual catalog; metadata and source root movement are not
  automatically applied to the host;
- explicitly supplied visual cue events by tick/actor/ID/region/intensity/
  direction and optional component flags (not a collision-based hit rule);
- immutable validated data, ascending ticks, duplicate event policy,
  length/count limits and finite transforms. No dynamic code or external URL;
- one clean lab reset, step both actors/one scene in lockstep. Seek/replay
  by reset then bounded stepping to target tick; avoid promising a general
  arbitrary dynamic-state restore. Check measured visual tolerances, not
  identical floating-point Havok state across devices.

First fixtures: a two-actor punch/receive visual rehearsal and a host
cue plus recovery with separately displayed authoritative roots.
The UI should display event markers, a timeline, preview/step/restart and
diagnostic visibility. Preserve independent source animation, host position
and cosmetic effects. RAG-63 defines fixtures and validation after RAG-12
and RAG-61; RAG-64 consumes them after RAG-46 cleanup. RAG-26 remains final
visual review. No networking, game simulation, protected source archives
or paid services are required.

Owner clarification: the priority is **import and playback of finished local
replay files**, not a network model or interactive game. RAG-65 adds a
bounded local JSON file picker, with a compatibility adapter for existing
single-actor scriptfighter.pose-replay/v1 keys assigned to A or B. Two-actor
scenario files may refer to supplied clips or explicit validated pose keys.
Reject invalid data before replacing the current scenario. No external URL
fetch, executable code or live-world rollback.
