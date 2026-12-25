# RAG-53 — Cosmetic head clearance investigation

The current head proxy has radius 0.40 m and is an animated visual follower,
not a dynamic mass/joint. Two animated head shapes cannot push one another
apart. In addition, the visible head is much larger: in the authored
bind/initial pose the CPU-skinned body/face vertices with >0.7 Head weight
(1,673 selected) have distances to the authored sphere center up to 0.637 m
(95th percentile 0.620 m). Their approximate AABB is 0.810 × 1.069 × 1.011 m.
This is a coarse proxy fit, not a triangle penetration solver. A larger
approximately 0.64 m **virtual clearance radius** is suitable as a signal;
do not enlarge the existing Havok collider just to solve appearance,
since this could interfere with other cosmetic contacts.

## Reproducible diagnostic

```bash
deno task setup
deno run --no-check --no-lock --allow-read --allow-env --allow-sys tools/measure-head-clearance.mjs
```

Actual Babylon+Havok NullEngine, two actors with shared authored
Punching/Receive preview, native contact enabled and 384 fixed ticks per
variant; metrics over ticks 30–323. Solver body/skin bone lengths,
source pose and PlayerBody/root separation checked. The standalone
diagnostic temporarily overrides instance goals and visual head orientation,
not production runtime. Head centre is evaluated using world position plus
rotated calibrated shape offset (not the skeleton's scaled matrix).

| Maximum added torso/head tilt | Minimum signed separation (m) | Mean directional overlap, 0.64 m fit (m) | Mean existing sphere overlap (m) | Contact events / hand-contact ticks |
|---|---:|---:|---:|---:|
| 0° / 0°, current | -0.133 | 1.055 | 0.461 | 81 / 40 |
| 25° / 0°, pinned head | 0.002 | 0.963 | 0.420 | 51 / 28 |
| 25° / 35° | 0.528 | 0.479 | 0.046 | 51 / 28 |
| 35° / 45° | 0.745 | 0.294 | 0.0014 | 49 / 29 |

Signed separation is the projection along the horizontal host-root axis;
negative means the head centers crossed. Directional overlap is a
conservative clearance deficit, not actual mesh intersection volume.
The diagnostic proves that a bounded head orientation correction can make
the head shapes almost stop overlapping in this fixture while maintaining
some real hand contacts. The approximate fit still intersects and actual
visual feel has not been judged.

A wider staged host spacing also reduces overlap, but adding 0.5 m between
the host roots in an exploratory torso-tilt trial removed all measured
hand contacts. Changing host spacing solely because visuals overlap is
not the reusable actor's responsibility, and the normal gameplay collider
must remain authoritative. If the true root positions are impossibly close
(e.g. a smaller gameplay capsule than the head), even a bounded cosmetic
correction cannot guarantee zero overlap.

## Proposed optional lab profile

Keep the original pinned head behavior for default actor callers.
Add an optional bounded cosmetic profile to the existing duet lab:
- detect clearance using calibrated virtual head-radius estimate and
  source head positions, horizontally oriented by actual host roots to
  avoid inverted response when heads cross; attenuate for differing
  elevations/sideways offsets; do not generate gameplay cues;
- smooth and limit secondary torso target toward away direction, plus
  smoothly limited world head rotation relative to the source as an
  opt-in visual effect (35° torso / 45° head absolute caps);
- retain original neck/head links, positions and scale; the head is still
  kinematic and follows the corrected connected skin position/orientation.
  Do not add a dynamic head, joint, impulse, collision-mask change or host
  root/camera movement; existing pinned mode remains available;
- expose a comparison toggle and measurable state/clearance in the lab.
  Recovery toward unlocked source on separation is time-smoothed, reset
  and disable clear state. Profile is a lab-only experiment; no reusable
  actor architectural changes until owner review.

Acceptance for implementation: reproducible comparative test with
measurably reduced overlap, no inverted away direction when heads cross,
finite transforms, fixed local lengths, unchanged source head and
native host transforms/masks/body counts, kinematic head, capped visual
rotation, no accumulated drift and recovery after separation, toggle
comparison. Stress very-close roots and preserve existing OnHit behaviors;
actual owner evaluates visual quality. This is not a gameplay collision fix.

## RAG-58 integrated opt-in lab profile

The production preview uses the same bounded 35° torso / 45° cosmetic
head target caps plus a 45° cap on the combined secondary torso goal.
The source-based signal uses projected separation along the host-root
axis, attenuated for lateral/vertical separation. It smooths on fixed
steps (0.12 s attack, 0.23 s release), never swaps away directions when
the visible centers cross, and applies no gameplay or native head impulse.
The animated head proxy tracks the corrected visual head orientation
and connected position without changing its shape, mask or motion type.
The control is on by default for the authored sparring **lab UI only**;
API/default pinned behavior is unchanged. Disable/contact-off/reset clear
the clearance signal. Strength is adjustable.

Actual integrated native regression over the authored sequence
(ticks 30–323): mean existing-sphere overlap **0.461397 → 0.001442 m**;
mean virtual clearance deficit **1.034974 → 0.278046 m**; minimum signed
separation **-0.133321 → 0.743838 m**. Head orientation correction at most
45.000004° measured (floating precision), current default pinned deviation
~0.000016°. Hand-contact ticks 40 → 30; real visual contact remains.
Source pose, local translations, host body/root positions, physics
masks, animated head motion and body counts verified. Coincident-root,
vertical separation, crossed head centers, release after wide separation,
toggle/reset/dispose tests pass. No claim of true triangle separation,
actual browser appearance or universally possible clearance.
