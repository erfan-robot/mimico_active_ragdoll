# Character Lab 0.2.6 import verification

**Date:** 2026-12-24. The uploaded full HandContactLab archive and Browser-Update archive were compared: all 10 overlapping source/browser update files are byte-identical; the additional `UPDATE.txt` is preserved. No handwritten game behavior, original model, editor assets, animations or replay data were changed during import.

The large `assets/character-lab.babylon` was stored losslessly as `assets/character-lab.babylon.gz` and restored with `deno task assets:restore`. A fresh restoration was compared byte-for-byte against the 19,402,551-byte uploaded scene; SHA-256 `474405a36d4b74fcd5a7e031e6913c5cb1df16c5a3189b14bb4897d5f0f0c6a2` matched. The restore refuses to overwrite a locally modified scene.

| Verification | Observed result |
| --- | --- |
| Deno 2.9.10 `deno task lab:test` | 14 passed, 0 failed |
| Deno `deno task lab:start` local HTTP server | index, duet page, restored Babylon scene and Havok WASM all returned successful responses |
| Plantool 0.1.3 `deno task plan validate` and `deno task plan check` | valid, no design warnings |

Tests used the exact existing pinned npm dependencies installed in the isolated test environment; Deno-only registry installation (`deno task lab:setup`) was not verified from a fresh dependency download. The tests used Babylon NullEngine and native Havok; a headless-device uniform-limit warning was emitted. No interactive browser rendering or native desktop editor play was performed. These limitations are not claims of a product defect.

## RAG-6 — Deno-only startup and Plantool fix (2026-12-24)

Reproduced the missing uncompressed scene condition from a Git-only checkout.
The old server's catch-all HTTP 500 and legacy npm start documentation did not
ensure restoration. The new Deno.serve entry point performs scene restoration
and file preflight. Existing edited scenes are not overwritten. The shared
Plantool CLI is now the unmodified, integrity-verified MIT-licensed 0.1.3
distribution under tools, so no separate npm package installation is required
for planning.

| Check | Result with Deno 2.9.10 (Linux) |
| --- | --- |
| Clean checkout, no node_modules, no uncompressed scene: deno task start | Deno installed 5 exact browser packages, restored and verified 19,402,551-byte scene, started server |
| HTTP requests | 200 for index, duet, scene, all five textures, Babylon, loaders, Havok JS and WASM; scene SHA-256 matched; HEAD valid; unlisted package.json returned 404 |
| Frozen Deno lock cold-start repeat | Passed with the same package hashes; editor setup installed pinned 4 packages |
| deno task test | 15 passed, 0 failed (14 existing tests and new scene restore/no-overwrite/bad-checksum regression) |
| deno task build:scene / assets:pack | Both completed in isolated checkout (regenerated output not committed) |
| deno task benchmark:ragdoll / benchmark:endpoints | Both completed |
| deno task editor:check / editor:smoke | Type check passed; Deno bundle and native script metadata/lifecycle/Havok LH smoke passed |
| Plantool clean checkout without node_modules or registry | version, tree, validate, check and local serve HTTP 200 succeeded |

Cloud direct Deno registry requests timed out. For clean installation tests,
the exact original public package archives were fetched through the cloud's
available HTTP connection, verified against the package-lock SHA-512 entries,
then served through a temporary loopback registry for Deno's installer.
The checked-in Deno lockfiles retain the package identities and integrity
hashes, not the test registry URL. No Node or npm CLI was invoked by the
project tasks. Deno's bundle downloaded its platform bundler in the test
environment. The external desktop Editor's installation and real interactive
browser rendering on Windows were not performed; the user should confirm
the visual startup. Existing Babylon/Havok versions, original model, browser
scene, and gameplay behavior are unchanged.

## RAG-35 — Expressive receiving torso preview (2026-12-24)

Owner priority: improve the two-actor visual lab before extracting a generic
actor interface. The optional lab-only response decorates the existing cosmetic
Servo target; it does not change the original actor animation, authored joints,
native editor, model, gameplay masks or root position. No new dependencies.

Deno 2.9.10, original source scene SHA-256 verified, Babylon NullEngine and
actual Havok WASM, same 420-step approach/hold/separation trace:

| Mode | Receiving torso contacts (ticks) | Peak visible torso deviation | Peak additional away displacement of neck relative to torso | Settled torso deviation |
| --- | ---: | ---: | ---: | ---: |
| 0% extra response, contact on | 97 | 8.38° | 0.45 cm | 1.04° |
| 100% response, contact on | 97 | 24.05° | 6.25 cm | 1.06° |
| 100% response, contact off | 0 | 8.33° | 0.46 cm | 1.04° |

The new regression checks measured difference, decay and reset/disable behavior,
finite positions, fixed bone lengths, original reference poses and roots,
locked neck/head world orientation and isolation from an overlapping host
gameplay test body. All 16 Deno tests passed. Exact locked public dependencies
were downloaded and integrity-verified from package-lock.json and unpacked
for the isolated Deno tests (no runtime Node/npm CLI). `deno task start` served
the updated duet.html, both JS modules, exact original scene and Havok WASM
with HTTP 200; new control/diagnostic IDs were checked. Interactive Browser
WebGL and Windows visual quality were not observed here; owner review remains
necessary. The headless angular/displacement results establish a measurable
effect, not a subjective guarantee about style.

## RAG-36 — Alternating visual sparring preview (2026-12-24)

Deno 2.9.10, original asset hash matched; actual Babylon NullEngine/Havok
fixed-step test on a 7.2 s, four-gesture scene trace (A-left, B-right,
A-right, B-left), followed by 90 separated settle steps:

| Mode | Peer callback count (not hits) | Receiver region callback counts A / B | Peak torso deviation A / B | Settled A / B |
| --- | ---: | ---: | ---: | ---: |
| 0% extra response, contact on | 114 | 58 / 56 | 20.80° / 20.95° | 1.58° / 1.54° |
| 100% response, contact on | 128 | 62 / 66 | 32.36° / 32.66° | 1.70° / 1.54° |
| 100% response, contact off | 0 | 0 / 0 | 20.91° / 20.87° | 1.56° / 1.53° |

Both actors receive real cosmetic hand-to-torso/hips contacts from both
hands across the sequence. Contact envelopes clear in the final rest;
target poses, local joint positions and host roots remain unchanged.
All **18 Deno tests passed**, including the new sequence and Havok contact
tests; original contact and torso response regressions still pass.
`deno task start` HTTP 200 on updated duo page, source modules, unchanged
scene and Havok WASM; option, response slider, speed and step controls
present. Interactive browser visual feel on Windows was not observed in
this environment. No assets, editor scripts, dependencies, game logic or
gameplay-physics layers changed.

## RAG-51 — Authored Punching + Receive actor showcase (2026-12-24)

The original two owner-supplied FBX clips are now sampled on both Mimico
reference rigs with alternating scripted roles. No imported root translation;
the simple host controls staging separately. Existing cosmetic Havok collision
masks, constraints, body counts and head-follow logic are unchanged. The
authored mode uses 75% visual physics mix to retain readability of the authored
animation. The actual PlayerBody collider work is a separate prioritized task.

Real Deno 2.9.10 Babylon NullEngine/Havok test, same full sequence and rest:

- 122 actual peer collision callback reports (not gameplay hits), both actors
  reached full cosmetic response; contact disabled = zero callbacks and
  zero response. The source animation trace was identical on/off.
- Both actors swapped authored punch/receive roles. All source poses, local
  joint positions and host roots remained unchanged through visual stepping.
- After separated rest, both response envelopes returned to zero and visible
  torso deviations matched the no-contact authored guard baseline (~15.54°).
  This baseline tracking offset remains a known limitation; do not claim exact
  visual pose reproduction. All scripted sparring and torso tests still pass.
- deno task start HTTP 200 on duet page, authored clip JSON, both source
  modules, exact original scene and Havok WASM; new selectable preview label
  present. Interactive Windows/WebGL visual quality not observed here.

Full suite: 20/20 Deno tests passed.

## RAG-38 — Explicit mock PlayerBody authority (2026-12-24)

Added a lab-only kinematic PlayerBody with its own native gameplay capsule
for each independent actor. The host writes body transforms; visual root
follows, not vice versa. Actual game movement and collision policy are
not implemented. The body membership mask is GAMEPLAY and mock collision
mask GAMEPLAY_WORLD; all cosmetic bodies remain isolated.

Deno 2.9.10, actual Havok fixed-step regression: 180 steps with cosmetic
peer contact on and another 180 off, each with independent position/
rotation traces and a cosmetic nudge. Host trajectories matched to 0.1 mm;
maximum host-target positional discrepancy 0.000000299 m, maximum host-to-root
discrepancy 0 m. Source local poses remained unchanged through visual
physics; native collider masks and two extra body lifecycle checked;
switching presets removes the bodies and disposal clears all bodies.
Deno task start served updated lab, host module, clip asset and original
scene HTTP 200. Actual Windows/browser appearance remains unverified.
RAG-52 will add separate overlay visibility and native host contact
comparison against actual gameplay world geometry.

Full suite: 21/21 Deno tests passed.

## RAG-52 — Native collider isolation and separate debug overlays (2026-12-24)

Mock host capsules are now also used by the authored sparring example.
Game-body and Ragdoll geometry render as independent green versus blue/orange
debug overlays. Each viewer mode can display both, either or neither; toggling
only render-only meshes does not add/remove physics bodies, change masks or
source poses, and changing lab modes disposes the host overlays/body objects.

Real Havok NullEngine test: host capsule A moved through a dynamic
gameplay-world witness along the same 180 fixed-step trajectory with all
cosmetic ragdoll bodies enabled and then disabled. Both runs emitted exactly
5 native gameplay contact callbacks (none from cosmetic bodies). The witness
displacement and final position [2.07920265, 0.83999997, ~0] m were identical;
maximum trajectory difference 0 m in this fixture. Cosmetic nudge and debug
visibility changes did not affect the gameplay result. This proves native
host collider isolation in the mock, not real Scriptfighter movement or
gameplay collision rules.

Independent render-only debug meshes verified: 2 host and 26 visual
colliders, all four visibility combinations, unchanged masks/body count/
source pose, and cleanup. Existing authored clip preview test still passes
with both host collider capsules present. HTTP 200 on updated duo page,
new debug source, host source, authored animation clip and exact original
scene; controls present. Interactive Windows visual overlay inspection
remains unverified. Only visibility changes are implemented; potential
OnHit-only visibility is a later presentation choice in RAG-43.

Full suite: 22/22 Deno tests passed.

## RAG-39 — Host-provided visual OnHit cue routing (2026-12-25)

Implemented a lab-local validated cue contract, with explicit actor and
region routing, monotonic per-actor IDs and one pending cue slot each.
Direction must be a finite nonzero three-number vector and is normalized;
intensity is validated 0..1. Unknown actor/region/invalid/non-finite fields
and duplicate/older IDs are no-ops. Head cue routes to a documented torso
visual fallback, preserving the existing kinematic head. No impulse,
animation, player input lock, or game hit detection was added in this step.
The later fixed-step visual reaction layer consumes the validated pending cue.

Three focused Deno tests passed: region mapping and validation; per-actor
deduplication/replacement/consume/reset; native Babylon/Havok lab integration
showed no mutation of PlayerBody, reference/visual poses, physics masks or
body counts when cues are accepted/rejected/consumed. A real cosmetic contact
trace without an explicit host cue left both cue statuses idle. The user
entry point served the new module, lab host module and authored clip data
with HTTP 200. No change in browser appearance yet.

Full suite: 25/25 Deno tests passed.

## RAG-40 — Authored, region-specific cosmetic animation sampling (2026-12-25)

The supplied Receive rotation samples are now used as an additive visual
reaction layer, rebased relative to the first clip sample with region masks
for torso, mirrored arms/legs and the pinned-head torso fallback. The
short preview timing is 0.72 s with eased zero-delta start and return,
bounded local artistic offsets (up to 40° on the servo target). A small
mirrored primary-region accent distinguishes the regional profiles.
No writes to source nodes, host transform, local position or bone scale.
Two focused Deno tests verify every supported region, finite normalized
quaternions, bounds, distinct region mapping, zero-intensity/endpoint
identity and nonmutating goal composition. This is a pure sampled visual
goal layer; impulse and fixed-step orchestration follow in RAG-41/42.

## RAG-41 — One-shot native cosmetic impulse (2026-12-25)

Per-actor visual impulse gate checks the validated host cue, native dynamic
proxy, cosmetic membership and mask, finite mass/position and monotonic cue
ID. Artistic normalized intensity is scaled with bounded magnitude; a
pinned head cue maps to the visual torso, never to the animated head or
PlayerBody. Zero/duplicate/invalid cues cannot stack impulses.

Actual Havok focused test: applying a supplied visual arm cue changed
only its selected visual native velocity; source pose, both host bodies
and other actor velocities were unchanged immediately. Duplicate and
zero cues left selected velocity unchanged, the pinned head remained
ANIMATED when torso fallback responded and reset cleared the gate.
Ninety subsequent native fixed steps retained finite body velocities;
dispose removed all physics bodies. Integration with the visual animation
envelope follows in RAG-42. This is a cosmetic effect, not a game hit or
a real-world physical force model.

## RAG-42 — Integrated fixed-step visual reaction/recovery (2026-12-25)

The host-supplied cue router now feeds the cosmetic rig at the start of
its fixed physics step. One 0.72-second visual reaction window composes
the supplied Receive-based regional additive animation, one bounded native
visual impulse and a temporary region-dependent tracking/slack envelope.
Each component can be enabled separately on the next cue. A newer cue
while the window is active is coalesced without re-injecting an impulse,
extending the timer or accumulating an event backlog. Only the host
decides actual control state. Reset/disable clear the window.

Actual Havok focused integration test: five modes (none, animation only,
impulse only, slack only, combined), moving and rotating the host body
during recovery. Combined changed visual servo goal by ~11.5° in the
left-arm fixture. Endpoint weight reduced from .90 to ~.315 and slack
expanded from .025 m to ~.070 m during the envelope, then both returned
to the original values. Repeated cue was coalesced once per mode;
masked head/neck orientation, bone lengths, source poses, other actor's
reaction status and host/root authority preserved. The combined final
wrist position and torso orientation returned to the no-reaction
moving-host baseline within the asserted tolerances. The UI for manually
triggering the host cue follows in RAG-43.

RAG-42 follow-up integrated test also covers simultaneous independent cues,
zero-intensity cues, and preset-change interruption. During these tests
we found that a mock native animated PlayerBody could retain velocity
when no new host target was supplied. The lab now reasserts the last
host-controlled target on every fixed tick without any visual-to-host
writeback; a two-second stationary-host regression after motion passes.
Cue consumption waits until the native reset/teleport step completes.
Recovery, PlayerBody authority and the previous exact gameplay-witness
collision isolation tests all passed again with that fix.

## RAG-43 — Interactive OnHit lab (2026-12-25)

Added the interactive host cue controls, per-actor reaction phase/region
and progress, independent visual components, optional mock host motion
hold, and active-reaction-only cosmetic collider overlay. The lab's
transport advances physics manually in fixed 1/60 s steps, scaling
the accumulated simulation time for slow motion without changing the
solver step. Pause and a single fixed tick remain available.

The new native Havok test triggers an A-arm and B-leg cue in turn, observes
the selected actor's active reaction and its one-shot visual impulse,
then completes recovery. Two green host capsules and 13 selected visual
proxies are shown during each reaction, 0 visual proxies when inactive;
physics masks/body counts and parked PlayerBody positions remain unchanged.
Preset switch and disposal verified. Full Deno suite: 30 passed, 0 failed.
Deno HTTP server returned 200 for the lab HTML, all six relevant modules,
authored combat clip and exact scene (SHA-256 verified); OnHit form IDs
checked in served HTML. The browser's actual visual feel and interactive
rendering still require owner review; no Windows visual acceptance claimed.

## RAG-44 — OnHit native stress regression (2026-12-25)

Reproduce: `deno task test` (includes `tests/onhit-stress.test.mjs`).
The regression compares six region pairs (each region on both actors) against
a no-cue native Havok reference. Each reference/response fixture begins
with a 60-tick warm-up on the initial source pose, then 180 fixed ticks.
A/B change position, yaw and authored source rotations during the visual
window. Four additional cues per actor are accepted and coalesced; the
0.72 s reaction consistently finishes on tick 68 after starting at 25,
not extended. The warm-up is deliberate: an initial cold-body comparison
without equal settling had a 14.8 cm baseline difference; this is not a
claim that cold starts converge identically under arbitrary animation.

Measured warm fixture: 29 native bodies (26 visual proxies, two host
capsules, one visual floor) and 22 ragdoll constraints; masks unchanged
throughout, all pose/velocities finite, local bone translations and
source pose unchanged. Maximum skin/source distance 22.08 cm (asserted
<35 cm); maximum post-settle difference between the combined and control
world joint positions 0.149 mm (asserted <20 mm). Host position error
<0.0003 mm and host-to-actor-root offset zero. A second 600-tick authored
preview with peer contact enabled accepted 20 cues and observed 523
native cosmetic contact events, maximum skin/source distance 31.68 cm,
unchanged host/root and layer masks. Reset and dispose during a reaction
clear the cue; disposal leaves zero bodies. RAG-42 independently compares
each animation/impulse/slack mode, RAG-52 verifies gameplay probe trajectory.

These are deterministic fixture measurements, not general guarantees for
all motion, hardware, scenes or frame rates. Actual Windows/browser
rendering and convincing visual feel remain the owner's RAG-45 check.

Full Deno suite after adding the regression: **31 passed, 0 failed**.

## RAG-54 — Live read-only actor HUD (2026-12-25)

The new compact collapsible HUD reads the actual source profile, per-actor
current/queued host cue, active region/progress and active options, applied
impulse and available Receive clip, host position and root offset, debug
mesh visibility counts and actual simulated fixed-tick time. Changing the
next-cue form options does not change the active status snapshot. An
inactive actor does not display stale region, cue or profile from previous
reactions. Non-host presets explicitly display the absence of PlayerBody.

The focused native Havok regression in `tests/actor-status.test.mjs`
verified queued/reaction/recovery/idle transitions, two independent actors,
changed next-cue options, pause/slow values, 2 host/13 active visual debug
meshes, recovery/reset/preset changes, and unchanged snapshots before/after
read. All native bodies disposed. Browser visual review remains RAG-45.

Full Deno suite: **32 passed, 0 failed**. Startup HTTP smoke initially
found the new module missing from the explicit server allowlist; added
only `/src/actor-status.mjs`, then confirmed 200 for HUD HTML (all 16
control/diagnostic IDs), stylesheet, four modules, combat clip and exact
SHA-256 scene. No broader server file access was enabled.

## RAG-55 — Static web export (2026-12-25)

Deno `task build:web` exported 29 allowlisted runtime files (32,030,538
bytes including unchanged scene, textures, Babylon and Havok-WASM) into
ignored `dist/web/`. Shared manifest with the original Deno server.
HTML navigation/scripts and module-relative asset/WASM paths now resolve
under both origin root and arbitrary repository subpaths. The regression
test verifies exact file inventory, source/export scene digest, URL
resolution, repeat build, and refusal to overwrite an unrelated directory.
A plain static HTTP server served all 29 runtime files at root and nested
`/web/` path with HTTP 200; WASM content type and scene SHA-256 confirmed.
No external site, GitHub Pages configuration, or repository visibility
was changed. Browser rendering on real devices, Pages-specific hosting
headers and availability of private/public Pages remain unverified.

Full Deno suite: **33 passed, 0 failed**; original `deno task start` HTTP entrypoint still responds.

## RAG-56 — Pages deployment workflow (2026-12-25)

Prepared `.github/workflows/pages.yml` for explicitly requested public
demo publication, from the private source repository. Validated YAML
structure, manual-only trigger with explicit publish flag, source
repository/main guards, minimal build/deploy permissions, no secrets and
upload limited to `dist/web`. Re-ran `deno task build:web`: 29 files,
32,030,538 bytes. Did not dispatch a workflow or authenticate with
repository administration. The GitHub connector cannot set/read Pages
configuration; user must enable the Pages Actions source if the existing
organization plan permits it. RAG-57 remains open until actual public
URL/deployment verification; do not make private source public or upgrade
the GitHub plan automatically.

## RAG-57 — GitHub Pages deployment verified (2026-12-25)

Owner manually selected public repository visibility, enabled Pages and
triggered the opt-in manual publication workflow. No assistant visibility
change or plan upgrade. The original source-privacy assumption changed
due to this explicit action; repository API now reports public.
Actions run 51700851368 (head eeb23f8d1ff4f96c4b1bc5c9c4c362c89f6ec25c):
both build (including Deno build and upload) and deploy (Publish Pages
artifact) completed successfully.
Public unauthenticated GETs on Mac:
- duet.html: 200, text/html with Actor HUD ID present.
- src/duet.mjs and src/actor-status.mjs: 200, text/javascript.
- assets/animations/combat-preview.json: 200, application/json (84,192 bytes).
- HavokPhysics.wasm: 200, application/wasm (2,094,563 bytes).
- assets/character-lab.babylon: 200, application/octet-stream (19,402,551 bytes).
Verified URL delivered to owner. This is HTTP/deployment verification,
not real-device interactive rendering or subjective RAG-45 acceptance.

## RAG-58 — Bounded head clearance preview (2026-12-25)

Integrated an optional, smoothly damped cosmetic torso/head orientation
profile in the two-actor lab. RAG-53 calibrated the clearance signal
against CPU-skinned head geometry; the existing smaller native collider
stays unchanged. Default pinned actor behavior preserved, authored
sparring UI enables the optional preview. See HEAD-CLEARANCE.md for
measured native-sphere overlap and conservative virtual deficit.

Focused tests: two new head-clearance tests plus prior torso-response
and OnHit recovery tests pass. The original source, host/root transforms,
local bone lengths, native animated head, masks and body counts preserved;
crossed and coincident roots remain finite, and separated/reset/toggle
recover. The full static web export now contains 30 runtime files,
including head-clearance.mjs; nested static HTTP 200 verified for module,
HTML controls, clip, scene and WASM. Actual browser visuals still require
owner review. Existing public Pages site is not automatically redeployed.

Full Deno suite after RAG-58: **35 passed, 0 failed**.

## RAG-59 — Automatic Pages deploy verified (2026-12-25)

The owner authorized automatic Pages deployment on main pushes that change
runtime/build files. Workflow path cases, push/manual guard, test gate,
least permissions and static artifact boundary were checked locally.
Actual **push** run 51703230465 on commit
a1cc969dae04bb6668178c7e9ae0b1c1abbb7f53 completed build, Verify lab
tests, Deno export, artifact upload and deployment successfully.
Public HTTP GET rechecked the new head-clearance control in duet.html
and head-clearance.mjs (200 JavaScript). Current live version includes
RAG-58. The manual option remains, while plan/docs-only pushes are excluded.
No real-device visual acceptance was inferred.

## RAG-60 — UI cleanup and animation discoverability (2026-12-25)

Reorganized mode navigation, timeline-adjacent transport, collapsible
Inspector and compact live HUD. Authored mode opens by default if the
verified catalog loads; respects the browser's reduced-motion preference.
The UI shows the actual loaded source names, durations and count (2 of
12 supplied FBX files); no claim that remaining clips are integrated.
All 92 preexisting HTML control IDs retained, 95 total unique IDs and
balanced details groups. Responsive CSS and semantic buttons/labels/
details added; no native physics changes. Static nested HTTP smoke passed
for new controls and modules/assets; the full Deno suite **36 passed,
0 failed** (includes semantic UI contract test). Real browser layout,
animation feel and mobile rendering remain owner visual review.

## RAG-69/70 — Repeatable authored interaction rehearsal (2026-12-25)

Added the validated 720-tick local fixture: smooth two-actor mock-host
root track, changing yaw, independent authored Punching/Receive tracks and
four explicit cosmetic OnHit markers. Pure fixture tests check every tick,
loop boundary, clip blending, monotonic markers and validation failures.
The lab uses one shared native world clock; the cue router consumes each
marker once per loop, even if the same tick is requested twice. The
existing PlayerBody and visual layers are unchanged.

Actual Havok two-loop regression: each 720-tick loop admitted four explicit
cues to the intended actors/regions and recorded 35 native cosmetic
contact events; max host position error 0.000000359 m; zero actor-root
writeback within asserted tolerance. Source pose, local bone translations,
collision masks, body counts and finite visual body transforms/velocities
verified per tick. Both actors independently sample Punching and Receive;
reset and mode change clear marker history. This does not claim subjective
animation quality or deterministic native state across different engines.

Static export: 31 allowlisted runtime files; nested HTTP 200 for new
interaction mode controls/module and original scene/clip/WASM. Browser
timeline scrub is a target-pose preview, not full checkpoint restore; future
local replay import tracked separately. Manual owner visual review remains.

Full Deno regression: **39 passed, 0 failed**.

## RAG-25 — scripted contact and owner review preparation (2026-12-29)

See [Contact and animation review](docs/CONTACT-REVIEW.md) for the exact
baseline, reproducible full Deno and rendered Chromium results, fixture
metrics, known device limitations and visual review checklist. No runtime
or default changes. RAG-26 remains a manual owner acceptance gate.
