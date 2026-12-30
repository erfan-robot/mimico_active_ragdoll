# Native Babylon Editor compatibility audit (RAG-29)

## Existing authored baseline

The approved reusable Actor export (PR #40, Main `1b5c9f5`) does not change `editor/`.
The native Babylon Editor 5 project is a separate left-handed scene with 17
animation groups, 2 skeleton records, 15 mesh records and 85 transform-node
records. The existing `IK Controls` node (`nodes/1604.json`) has the authored
`characterController.ts` script and serialized Inspector values. Its existing
visual-ragdoll defaults are stiffness 13, damping 16, blend 1, neutral 0.15,
gravity 1, hand/foot position weights 0.9/0.97 and slack 2.5/1.5 cm. These are
**legacy editor settings**, not evidence of parity with the canonical Actor's
tracking profiles. No asset, controller or default is changed in this audit.

The native controller still imports local `editor/src/rig.ts` and
`editor/src/active-ragdoll.ts`, which are self-contained legacy sources.
The current browser/independent host uses `src/actor/index.ts` and explicit asset
maps. A verified native adapter must reconcile the left-handed authored scene,
ES-module Babylon Editor types and host physics lifecycle with that boundary.
It must not silently replace the existing authored scene or change accepted
browser defaults. The old editor smoke reads the authored records, applies
actual decorators and scripts, and tests native Havok LH with NullEngine;
it is not a test of the new canonical Actor or of the graphical Desktop Editor.

## Prevent unsafe regeneration

`tools/build-scene.mjs` historically copied the standalone `src/rig.mjs` and
`src/active-ragdoll.mjs` into the native editor's scripts after deleting and
rewriting its authored scene. Today these source modules import/re-export
`./actor/*`, which is not present under `editor/src/`; even the old class
replacement pattern no longer applies. Running the previous generator would
therefore overwrite a preserved scene and produce invalid native imports.
The preflight rejects the incompatible source layout before any dependency
setup or scene mutation, and the direct generator also calls that same guard
before creating the engine or writing files. No forced override is supplied.

The strict Deno preflight test exercises the actual `build:scene` task and
SHA-256 fingerprints of every existing `editor/assets/` and `editor/src/`
file, project descriptor and the protected source modules before/after.
It also tests representative legacy and split-source layouts.

```sh
deno test --no-lock --no-remote --allow-read --allow-run=deno tests/scene-generation-preflight.test.ts
```

This check deliberately does not execute the destructive generator.
Restore the existing saved browser scene with `deno task setup` as before.

## Native Play verification still open

Use a separate working copy with the authored native assets preserved. The
host (Editor Play) owns the scene, camera, Havok V2 world, animation and tick
clock; the Actor should only own its scoped cosmetic physics, presentation
and cleanup. The present legacy script starts on `IK Controls` and reuses the
Editor Havok V2 world, not a second WASM engine. On the desired native Editor
version and platform:

1. Run `deno task editor:setup`, `deno task editor:check`,
   `deno task editor:smoke`; save the actual versions, logs and exit statuses.
2. Import `editor/project.bjseditor`, open `Character Lab.scene`, confirm the
   authored body, face, skeletons, materials, animation groups, rigs and
   `IK Controls` script/Inspector are visible without missing dependencies.
3. Play the current scene; move one hand/foot target and inspect native
   animation, head tracking and visual ragdoll on/off. Stop and play again;
   verify no residual bodies/observers and no authored asset modification.
4. Separately verify a canonical Actor native adapter and selected profile
   mapping (root/pose isolation, lifecycle, explicit LH asset maps, fixed clock
   and preserved legacy defaults) before claiming RAG-29 completed.

Audit environment: Deno 2.9.10, isolated Linux cloud, no Desktop Babylon Editor
installed. The pinned `editor:setup` was started but root npm tarball retrieval
stalled and was interrupted; the fresh `editor:check` and `editor:smoke` were
not reached. Older documented NullEngine success is not a new verification.
The targeted preflight strict check and both Deno tests passed. No Desktop
Play, canonical native compatibility or new graphical claim is made. RAG-29
remains open; do not broaden to full native migration without separate proof.
