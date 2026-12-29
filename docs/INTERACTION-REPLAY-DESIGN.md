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

## RAG-63 — versioned timeline data and validation

The Deno/TypeScript validator is [src/lab/interaction-timeline.ts](../src/lab/interaction-timeline.ts).
It is a Lab-only fixture format, not a component of the production Actor package.
The existing independent actor API supplies animation sampling and visual cues;
the Lab/test host owns the external roots and replay clock. The previously
prototyped validator from PR #10 has been reconciled against the current
TypeScript Actor and real catalog, with three local, directly authored examples:
[two-role sparring](../examples/interaction/sparring.json),
[cosmetic OnHit + recovery](../examples/interaction/recovery.json),
[separated movement without authored cues](../examples/interaction/separated.json).
This is data validation only. The examples and validator are deliberately not
included in the RAG-63 browser runtime; playback and bounded local
file picker remain RAG-64/65 and the three actual native scenarios RAG-23.

- `format: "mimico.actor-interaction/v1"`, `tickRate: 60`, a duration
  of 60–1800 ticks (1–30 seconds). Exactly tracks `A` and `B`.
- Each track has 2–200 explicit root keys `[tick,x,y,z,yaw]`, metres
  relative to the mock host scene, yaw radians in [-π,π], position
  components within ±10 m. Strictly ascending integer ticks from 0 to
  duration inclusive. The host chooses how to interpolate and apply these
  keys; the visual actor does not own its real root.
- Each actor has up to 100 non-overlapping half-open clip intervals
  `{startTick,endTick,clip,fromSeconds,toSeconds}`. Times must be finite,
  nondecreasing and within the approved catalog duration; intervals are
  bounded by the timeline and ascending. Empty clip tracks are allowed.
  References are local catalog IDs, never paths or URLs.
- At most 100 authored visual cues
  `{tick,actor,id,region,intensity,directionWorld,options?}`. A cue occurs
  before the final tick, with strictly ascending tick and globally
  ascending nonnegative safe integer ID (one cue per tick in v1).
  Validate using the existing visual cue validator, normalize direction,
  and allow only optional boolean animation/impulse/slack flags. No host
  contact-query evidence is accepted in this format.
- Validate a parsed plain JSON data value against a trusted local catalog
  supplied by the caller, reject unknown fields, accessors, sparse arrays,
  invalid bounds, unknown clips/actors, duplicate or out-of-order keys/cues.
  Copy and recursively freeze all accepted data before use. The importer
  must bound file size and parse JSON before calling this validator. It is
  not a sandbox for arbitrary JavaScript Proxy objects.
- Seek uses a future clean reset followed by bounded fixed ticks (both
  actors and one shared world). Neither validation nor fixture data writes
  to host transforms, runs physics, infers a hit, restores native Havok
  state, or implements networking. A fixture with no authored cues is
  not evidence of no actual native contact until replay is tested.

The earlier local model candidate was rejected by the frozen independent
checker. Only directly authored JSON fixtures are included; no generated
runtime code was run. RAG-63 left Actor source and public runtime unchanged.

## RAG-64 — standalone Replay Lab

`replay.html` is a separate workbench, linked from Fight Lab and the README.
It uses two instances of `createVisualActor`, a host-owned visual floor, a
fixed 60 Hz host clock, and explicit local fixture/catalog URLs. Existing
Fight Lab poses, gloves, head tuning and gameplay-query examples remain
unchanged. The standalone Replay Lab intentionally uses the bare reusable
Actor and original skin; no Fight-Lab-specific equipment or controllers are
implicitly imported.

`timeline-player.ts` samples linear root positions (shortest yaw interpolation)
and half-open clip intervals. Gaps use the explicit bind pose. Cues are cosmetic
and their optional flags default to true independently for each event. A native
reset can defer a tick-zero cue; if a subsequent cue would replace a still
pending cue, the replay fails closed rather than silently dropping it. Cursor N
represents N completed ticks, with the displayed sampled result from tick N−1
for N>0. Restart disables both actors, sets tick-zero host roots and clip targets,
then enables both clean native bodies. Seek always restarts the isolated Lab
and replays at most 1800 ticks, with exactly one shared solver step between
both actors' before/after calls. No live-world rewind or exact cross-platform
Havok determinism is claimed. Paused rendering does not step physics.

The three fixture selectors, step, play/pause, seek and restart were exercised
through the actual browser UI. Cue markers are authored data, not inferred
contacts. Real cross-actor contact/no-contact evidence and full Fight Lab
scenario unification remain RAG-23; arbitrary local files remain RAG-65.

### Related glove-rebound comparison

The owner asked whether native Ragdoll colliders would make gloves repel.
They already inherit the actor's cosmetic membership and peer collision mask.
The isolated test in `tools/evaluate-glove-rebound.mjs` measures the existing
Fight Lab glove-clash sequence with six runs (baseline repeated, restitution
0.35/0.65, compliance 0.5/1.0; one variable at a time). The native spheres
separate in every run (<1 µm sampled overlap). Baseline visible overlap is
0.099 mm; decreasing compliance to 0.5 produces 84.8 mm. Increasing restitution
has virtually no effect on peak impulse or maximum per-tick glove release
movement in this hold/release fixture. No default, game collision or Actor
source change is justified. See [measured evidence](evidence/rag64-replay-glove-evaluation-2026-12-29.json).

## RAG-23 — measured peer contacts in external scenarios

Retained the neutral initial/final root positions, original target clips and
explicit visual OnHit cues; only interior approach root X coordinates for
sparring/recovery were tightened. The separated movement fixture is unchanged.
The reusable Actor API and original Fight Lab runtime are unchanged.
`replay-contacts.ts` observes actual native callbacks from A's 13 bodies to B's
13 bodies; unrelated floor/gameplay/self pairs are not counted. Arm-arm means
both segments are arms/forearms/hands; body means an arm/forearm/hand contacts
hips/spine; head notifications are separately reported. These are native
notification counts, not unique collisions or game hits.

Two real native playback runs per fixture observed sparring 70/68 peer
notifications (17/17 arm-to-body), recovery 16/18 all arm-arm, separated 0/0.
The repeated sampled visual joint deviation stayed below 1.2 cm. Browser
full seeks observed 68/14/0 respectively; source skeleton and visible skin
switches did not advance tick or change contact counts. Restart clears counts.
See [reproducible evidence](evidence/rag23-native-peer-scenarios-2026-12-29.json).
No owner visual acceptance or guarantee of precise mesh overlap is inferred.

## RAG-65 — Lokaler Replay-Import

The independent Replay Lab accepts a local JSON file without fetching or
uploading that file, storing it in Git, or executing data as code. The
existing public fixture selectors and original Fight Lab remain unchanged.
The 12 MiB file limit is checked before reading, and again before JSON
parsing. All content is validated before selecting/resetting a scene.
The parsed immutable result replaces the current timeline only after
validation succeeds. Superseded asynchronous file reads are ignored.

Two supported formats:

- **mimico.actor-interaction/v1**: the existing versioned two-actor
  scenario schema, 60 Hz and 60–1800 ticks, with known clip IDs, explicitly
  bounded roots, sorted non-overlapping clip ranges and ordered unique
  cue ticks/IDs. Unknown fields/URLs are rejected by the same validator
  as built-in scenarios.
- **scriptfighter.pose-replay/v1**: the existing named-joint local pose
  keys (60 Hz, exact ordered canonical 33 joints, 1–1800 frames, strictly
  increasing integer ticks 0–1799). Choose A or B explicitly. Each key
  is checked against that exact Actor's calibrated rest offsets, allowed
  pelvis translation, scale and unit rotations using the same pure
  validator as applyHostPose. This preserves valid local translation,
  rotation and scale rather than dropping the pelvis animation.
  Between keys, translation and scale are linearly interpolated and
  quaternions use normalized shortest-arc slerp as in the older Solo
  replay sampler. Before/after key extent, hold the endpoint. Host
  positions are a fixed separated pair, the other actor remains in bind
  pose, no authored cues are inferred and no game state is accepted.
  The duration includes the final key (last tick + 1 in the existing
  completed-tick cursor convention). Older longer or uncalibrated
  files are rejected here rather than silently altered; Solo remains
  independent.

No arbitrary URLs, networking, upload, new gameplay, or hardware-specific
bitwise replay promise. The same two reusable actors and single host fixed
clock handle pause/play/step/seek/restart. Import selection is lab-only.

Proof: actual existing 63-frame walk.replay.json with both A/B assignments
and a synthetic sparse-key version, real native NullEngine/Havok, current
pose/bind-pose independence, identical source pose at repeated seek,
native world step count, bounded release of actor-owned bodies and
prevalidation failure with active replay state untouched. Full Deno suite
98 tests. Actual Chrome static browser import/reject/seek/play/pause/reset,
stale read cancellation, no extra HTTP request during imports, 54 local
startup HTTP requests, zero external requests, HTTP failures/page errors.
Optional reproducible browser test:
python tools/replay-import-smoke.py --browser /path/to/chrome-headless-shell
after deno task build:web (Playwright 1.62 tested; browser tooling only).
See [machine evidence](evidence/rag65-local-replay-import-2026-12-29.json).


## RAG-24 — Profilvergleich

Das Replay Lab bietet Standard/Bodenständig (bestehender Default), Verspielt
(bestehender sichtbarer Ellenbogenstil) und Bodenständig mit weicheren Armen
(bestehendes Tracking-Profil). Profil und wechselseitiger visueller
Peer-Kontakt werden als Lab-Einstellungen auf dieselbe Eingabesequenz
angewendet; beim Wechsel wird pausiert und vom Anfang bis zum gleichen
Tick erneut simuliert. Boden-Kollisionen bleiben aktiv. Es wird keine
zweite Simulationslogik und kein Spielzustand erzeugt. Die beiden Actors,
Zielanimationen, Host-Positionen und vorbereiteten Cues bleiben unverändert.

Zeitlupe ½×/¼× skaliert nur das Wiedergabetempo, nicht den 60-Hz-Physiktakt.
Die Handgelenk-Overlays zeigen Ziel→native Havok-Gelenkposition (hellblau)
und Ziel→sichtbares Hautgelenk (mint). Die Diagnose pro Actor zeigt den
aktuellen Reaktionsbereich, Phase/Fortschritt, maximale Abstände beider
Handgelenke und die gemessene Schrittzeit. Anzeige allein ändert keine
Physik, Positionen oder Eingabedaten. Die Lab-Profile sind kein Nachweis
eines besseren Kampfgefühls; die visuelle Bewertung bleibt separat.


## RAG-110 — Gemeinsame Handschuh-Ausrüstung

Das Replay Lab stattet beide Actors standardmäßig mit den optionalen
vorhandenen runden Boxhandschuhen aus; per Checkbox lässt sich exakt
derselbe Eingabeablauf am gleichen Tick ohne Handschuhe wiederholen.
Der wiederverwendbare Actor bleibt ohne explizite Ausrüstungskonfiguration
unverändert. Seine optionale Glove-Schnittstelle delegiert an die bereits
getestete `createBoxingGloves`-Implementierung, nicht an eine Kopie.

Ein Babylon-`TransformNode` hängt direkt am sichtbaren Handgelenk (das
Skin-Bone ist mit dem TransformNode verlinkt); das Handschuh-Mesh ist ein
separates, austauschbares Kind des Ankers. Die importierte Skelettskalierung
wird am Anker kompensiert. Das native Kugelvolumen (Radius 0,19 m) ersetzt
die bisherige Handkapsel auf demselben Ragdoll-Body und derselben visuellen
Kollisionsschicht. Es gibt keine zusätzlichen Bodies oder Spieltreffer;
die Host-Zielpose und der PlayerBody bleiben unberührt.
