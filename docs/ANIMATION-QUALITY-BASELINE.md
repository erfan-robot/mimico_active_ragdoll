# RAG-14: fixed animation-quality baseline
The [fixed fixture](../tests/fixtures/animation-quality-v1.json) drives the
original scene's Bind pose, idle_02, Walk, running and punch groups and
then returns to Bind pose for recovery. Exactly 630 ticks at 60 Hz
(10.5 seconds of simulated time); two repeatable existing cosmetic
nudges, on punch and recovery. No source asset, actor tuning, gameplay
physics or visual controller changes. The test samples the actual native
clip clock, clamped to the clip duration. The host pose remains authoritative.

Run `deno task test:changed` after a relevant edit, then `deno task test`
before review. To check changes to just the fixture, the static JSON
import also makes it discoverable via `deno test --related` (see project
verification commands). The entire fixed witness is in
[animation-quality.test.ts](../tests/animation-quality.test.ts).

The [reference measurements](../tests/fixtures/animation-quality-observed-v1.json)
contain per-phase mean/peak hand/foot **visual** and **raw** endpoint
separation in metres, all 33 joints' world-space position and orientation
errors, source pose mutations, finite-frame checks, maximum physics body
offset, bone-length difference, and the first/last 30 recovery ticks'
mean dynamic-body rotation errors. Four local executions (focused, full,
warm focused and fixture-related) produced identical numeric metrics
on this pinned Linux/Deno/Babylon/Havok setup.

## Acceptance and interpretation
- Hard regression invariants are checked every run: zero source pose
  mutations and invalid frames; max body offset <1.6 m, max locked
  head/neck angle error <0.08°, max visual bone-length discrepancy
  <0.001 m. These preserve existing actor constraints and avoid
  overfitting to a single machine. Cleanup must release owned bodies.
- Observed baseline: max raw body offset 1.0163 m, head/neck orientation
  error ~0.0000064°, max bone-length difference ~0.00000048 m.
  Recovery mean dynamic-body error was 25.35° for first 30 ticks and
  14.26° for last 30. The late error is not zero; no claim of perfect
  recovery. Reported run visual hand mean 3.43 cm vs raw hand 10.14 cm;
  punch visual hand 4.41 cm vs raw 16.66 cm.
- The reference numbers are diagnostic, not cross-machine exact
  assertions; compare matched inputs and same pinned environment when
  tuning. Treat >1 cm change in mean endpoint error or >5° change in
  mean joint-angle error as review signals, not universal aesthetic
  quality gates. Any hard invariant failure is a regression.
- Native NullEngine measurements do not measure screen pixels, visual
  believability, clipping, silhouette, style, frame pacing or player
  perception. Visually review these clips on the actual lab separately.
  No public deployment or visual improvement claimed by this ticket.
