# Reusable Actor: independent Babylon/Havok host

The consumer boundary is `src/actor/index.ts` (Deno TypeScript) or
`src/actor/index.mjs` (compiled browser ESM). The Replay Lab is already a
consumer of this exact entry point. The Actor is not a game.

From a checkout, with CI-pinned Deno 2.9.10:

```sh
deno task actor:example
deno task build:actor
```

The strictly typed example host receives a host-owned Babylon V2 plugin from
a minimal runtime loader and creates a real Babylon scene using the supplied prepared
`.babylon` fixture and a native Havok world, binds the original skeleton and
skin through explicit maps, enables optional glove equipment, samples a native
clip for 60 fixed host steps, issues one cosmetic cue, disposes the Actor and
checks the original skin and host resources survive. NullEngine is a
headless integration check, not a graphics/performance benchmark.

## Integrate without the Lab

Copy the generated `dist/actor/` folder to your host project, or take the
canonical `src/actor/` modules and corresponding import-map entries.
The export includes only the Actor's allowlisted TypeScript and matching
runtime ESM, a strict Deno import map, a typed example host, a small runtime
launcher (isolates the vendor WASM loader) and this guide.
It does **not** contain the source character, animations, Babylon/Havok
binaries, menus, debug overlays, lab controllers, gameplay, network
code or planning data. Supply your own licensed assets and matching
Babylon/Havok dependencies (tested Babylon 9.40.0, Havok 1.3.14).
For an exported package with its import map and your own prepared source
scene and Wasm file, run:

```sh
deno check examples/actor-host.ts
deno run --no-check --allow-read examples/actor-host-cli.mjs /path/to/scene.babylon /path/to/HavokPhysics.wasm
```

Or bundle/use the emitted browser ESM in an existing host, with its own
Babylon engine and Havok V2 instance. No automatic server or export upload.
Source files keep the same relative `.mjs` specifiers as the corresponding
browser modules; the supplied import map resolves to canonical TS for Deno.
If integrating in another Deno project, merge these actor-local import-map
entries using their actual relative location.

## Asset and rig contract

The host supplies an actor-local root, complete joint and control maps
(`ACTOR_JOINT_NAMES`, `ACTOR_CONTROL_NAMES`), its own render meshes,
skeletons, explicit bone-to-joint map and optional actor-local clip channels.
The calibrated profile currently supports 33 canonical joints, exact parent
topology and 10 world-goal controls; every provided skin skeleton maps all
33 joints. Actual source node names need not match canonical names. Bind
the calibrated rest pose before authoring cosmetics. The asset must have
finite transforms, nonzero scale, matching rest axes/lengths and distinct
mutable skeleton/joint/material state per actor. Other rigs require separate
calibration, not just renamed bones. The sample adapter maps the prepared
Mimico scene names outside the Actor. Host binding validation is explicit;
the reusable component never discovers a global scene by node name.

## Ownership and sequence

- Host: asset load, scene, camera, Havok V2, world/floor, authoritative
  collision layers, movement/root, target animation or validated pose, fixed
  clock and explicit cosmetic hit cues. The scene uses right-handed
  coordinates in the example and meters for world translations.
- Actor: scoped cosmetic skeleton/proxies, skin linkage, presentation-only
  reaction, optional glove equipment, readonly diagnostics and its own cleanup.
  A visual contact or hit cue is never authoritative gameplay damage.
- `createActorBinding` then `createVisualActor`; `enable()` at rest,
  `sampleHostClip` or `applyHostPose` plus host-owned root each tick.
  Run all actors' `beforeStep(ACTOR_FIXED_DT)`, exactly **one** host
  physics step, then all actors' `afterStep()`. The fixed step is 1/60 s.
  Disable Babylon's implicit physics stepping when manually stepping its
  world, as in the example. Rendering and game networking are independent.
- `reset()` between ticks, `disable()` to release native actor-owned
  physics, `dispose()` on despawn. The host can then dispose its own source,
  floor and scene. For optional equipment, pass `boxingGloves` and use
  `actor.gloves?.setEquipped(true)`. No equipment by default.

See the sample code for executable setup and disposal order. A real game
supplies a suitable engine, asset adapter and presentation clock; no promise
of bitwise-deterministic Havok, arbitrary rig compatibility or cross-platform
performance is made by this witness.
