# Reusable Visual Actor — TypeScript source

RAG-81: the reusable actor TypeScript migration is verified and complete.
The Lab is a separate development/test harness; it is not part of the production Actor package.

- [visual-hit-cue.ts](visual-hit-cue.ts): canonical typed host-to-visual
  OnHit contract and router (RAG-82). No Babylon/UI/host dependency.
- [rig-profile.ts](rig-profile.ts): typed 33-joint hierarchy, limb chains and control keys.
- [rig-math.ts](rig-math.ts): shortest-arc rotation and two-bone IK.
- [character-rig.ts](character-rig.ts): explicit source rig, typed local pose and clip channels.
- [actor-binding.ts](actor-binding.ts): explicit asset/instance contracts and isolated cloning (RAG-83).
  Babylon types come from the pinned dependency; the runtime engine is injected.
  The legacy scene-discovery and replay adapter remains in `src/rig.mjs`.
- [rotation-catalog.ts](rotation-catalog.ts): rotation clip validation, immutable
  catalog and alias provenance, sampling with injected Babylon. Lab file
  fetching and clip picker remain in `src/combat-clips.mjs`.
- [host-pose.ts](host-pose.ts): explicit typed local/rotation pose input,
  independent native/combat sampling and immutable diagnostics (RAG-84).
- [visual-physics-profile.ts](visual-physics-profile.ts): immutable calibrated
  segment definitions, collision layers and typed proxy geometry/link metadata.
- [visual-geometry.ts](visual-geometry.ts): reusable calibrated vector and
  parent-relative quaternion helpers with injected Babylon (RAG-87).
- [visual-hit-animation.ts](visual-hit-animation.ts),
  [visual-hit-impulse.ts](visual-hit-impulse.ts),
  [head-clearance-profile.ts](head-clearance-profile.ts): typed regional
  reaction, bounded visual impulse and clearance constants (RAG-91).
- [visual-rig-authoring.ts](visual-rig-authoring.ts): typed visual joint/proxy and optional floor builder with original bind-pose neutral calibration (RAG-88).
- [visual-native-resources.ts](visual-native-resources.ts): typed owned resources, native engine and calibrated constraint limits (RAG-89).
- [active-visual-ragdoll.ts](active-visual-ragdoll.ts): typed core lifecycle, goal/endpoint tracking and step methods (RAG-89/90). The old `src/active-ragdoll.mjs` forwards the canonical class.
- [expressive-visual-ragdoll.ts](expressive-visual-ragdoll.ts): typed expressive reaction controller and per-actor hit router (RAG-92). The legacy `src/actor-reactions.mjs` forwards the canonical visual-only class.
- [index.ts](index.ts), [visual-actor.ts](visual-actor.ts), [actor-api.ts](actor-api.ts):
  canonical typed public lifecycle, environment and input/diagnostic contracts (RAG-95).
  The previous `src/visual-actor.mjs` import is a compatibility forwarder.
  RAG-86 completed with verified public Pages integration.
- RAG-28: [independent host example and actor-only export](../../docs/ACTOR-HOST.md).

The host/UI remain outside this folder. Source modules use browser-compatible
relative `.mjs` specifiers; Deno resolves migrated modules through the
explicit `imports` entries in `deno.json`. Deno transpiles these allowlisted
TypeScript files to matching `.mjs` paths when starting the local lab or
exporting for Pages. Existing `src/visual-hit-cue.mjs`, `src/actor-binding.mjs` and `src/actor-pose.mjs` are
forwarding entries, not other implementations. Generated files live under
ignored `dist/`; they are not checked into Git. Restart the local Deno server after
a TypeScript edit to emit a fresh browser module. No Node/npm CLI needed.

With Deno 2.9.10 (pinned CI version):

```sh
deno task actor:check   # strict actor and compile-time API checks
deno task test
deno task start
deno task build:web
```

The existing Babylon/Havok behavior, source pose authority and single host
clock are unchanged by this migration. See [Actor contract](../../docs/ACTOR-CONTRACT.md)
and [roadmap](../../ROADMAP.md).
