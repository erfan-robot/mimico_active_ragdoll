# RAG-105 — Reusable boxing glove contact architecture

Two independently equipped hand slots per Actor. The padded capsule uses the
authored hand axis and increases its radius from 0.065 to 0.125 m. The
existing dynamic wrist body, mass, forearm constraint, membership and peer
contact masks remain in place. The authored asset metadata is unchanged.
The procedural glove skin follows the visual wrist in a unit-scale world
frame, with matching local capsule geometry and inset cuff. A real native
contact can deflect the visual wrist through the existing bounded response.
The visible skin and native body are still distinct; exact mesh
non-intersection is not guaranteed.

The small equipment adapter exposes `setEquipped(hand, bool)`, `setBoth`,
`snapshot`, view synchronization and disposal. A snapshot provides
actor/hand identity, radius, calibrated local tip, host-source tip and center,
rendered tip/center and native physical tip/center. Its observational contact
log distinguishes glove-clash and glove-body, records point, native normal
(if present), impulse and fixed tick. Counts are callbacks, not distinct
punches. Evidence is bounded and read-only; it is not authoritative hit
validation. Host attack windows still own acceptance and deduplication.
The optional equipped Lab host hit query uses the source glove's center and
radius (sphere approximation), never the cosmetically deflected hand.
No health, ranking, network protocol or game damage logic.

Only original procedural glove meshes are included. No reference project
archive, external animation or supplied glove model was incorporated.

## Reproduction

- `deno task test`: all strict checks, native and web regressions.
- `deno task build:web`: browser runtime allowlist.
- Fight Lab → Technik & Einstellungen → Weitere technische Tests → Boxing
  glove clash (German label "Boxhandschuhe · Faust an Faust").
- Toggle the two equipped Actors or native peer contact independently and
  observe glove-specific counts and contact point. Toggle Ragdoll colliders
  to inspect the actual replacement shape.

Native 360-tick on/off/on test: 557, 0, 557 glove-clash callbacks; peak
impulse 0.248, 0, 0.248; mean visible wrist separation in the final 39 ticks
0.2352 m / 0.0184 m / 0.2352 m. Native wrist gap 0.2505 m / 0.0244 m /
0.2505 m. No extra physics bodies or wrist links, no source metadata,
pose or root writes. A separate torso-contact fixture reports glove-body;
explicit equipped host windows produce exactly two deduplicated visual
cues when cosmetic contacts are disabled. The original interaction/head
and bare-hand regression suite remain independently tested.

These are fixed synthetic contacts and a browser demonstration, not
evidence of game balance or owner approval of fighting feel.
