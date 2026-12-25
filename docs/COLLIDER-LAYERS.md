# Three distinct collider channels — owner clarification 25.12.2026
Status: RAG-76–78 implemented; independent third debug overlay (RAG-79)
remains. Plantool RAG-75 and its children track completion.

The owner wants to inspect and test three independently controlled layers
in the actor interaction lab. RAG-52 already verified separation of the
authoritative PlayerBody capsule from decorative Havok proxy colliders;
RAG-39/41 already validate host-supplied regional visual cues and bounded
impulses. RAG-76–78 add body-body movement separation evidence, an
independent segmented **authoritative hit-query rig**, and the explicit
host query-to-visual-cue bridge. The reusable visual actor is still
game-agnostic: the lab supplies only a small scripted mock host adapter.
No health, scoring, real game attack rules, AI or networking.

| Channel | Owner | Purpose | Interacts with |
| --- | --- | --- | --- |
| PlayerBodyCollider | Host | One host-chosen movement shape/capsule per actor; keep movement bodies from entering each other | Host movement bodies and world per host policy; never a hit query or visual proxy |
| PlayerBodyHitboxCollider | Host | Multiple region/segment shapes following authoritative source/root; explicit query activation windows | Only the specifically enabled attack/target query; no physical forces, no gameplay movement responses |
| RagdollHitCollider / visual physics | Visual actor | Existing native cosmetic collision proxies and joints; visible physical reaction | Visual peer/world masks only; receives validated cosmetic impulse, never determines an authoritative hit |

A movement collider is not a hitbox. The current lab mock movement body
is engine-native animated and has a gameplay-world collision mask; merely
enabling contact between two animated shapes does not necessarily enforce
nonpenetration. RAG-76 verifies an explicitly host-owned movement policy
in the mock host. No feedback from the visual actor is allowed. The actual
game chooses its movement controller.

### RAG-76: grounded movement witness

Implemented a separate Fight Lab scene **PlayerBody · Bewegungscollider**.
Both 30 cm radius host capsules are commanded to cross, stop at their
60 cm center distance and retreat. An analytic horizontal relative sweep
of the grounded upright capsules prevents tunneling even when the
requested endpoints are disjoint on the opposite sides. The lab stops
both commands at first contact; it does not simulate sliding, jumping,
sweeping environment geometry or a general movement controller. Native
animated shape membership and world-only collision mask remain unchanged.
The scene uses the flat ground plane, keeps y=0, and a deterministic fixed
start for each playback sample so scrubbing is repeatable. Green capsule
visibility defaults on only in the two PlayerBody test scenes. Cosmetic
contact/visibility and cosmetic nudges cannot change the movement trace.
Other authored/replay scenes use their existing explicit host transforms.

The native proof steps the shared Havok world at 60 Hz with peer contact
and debug overlays on/off; the RAG-77 query rig is separate, and its
visibility verification belongs to RAG-79.

### RAG-77: source-only segmented hit-query rig

Implemented `src/player-hitboxes.mjs`: 17 explicit host-authored capsule
segments (head, four torso sections, upper arm/forearm/hand and thigh/
shin/foot on each side). Each has a stable ID and maps to the existing
six visual reaction regions. The profile uses host-chosen radii, not
Havok visual geometry. It borrows the explicit source joint bindings;
world-space endpoints are sampled on demand from the live source pose.
It validates unique joint bindings, actor IDs, ancestry, finite bounds
and calibrated local segment lengths. No meshes, native collision shapes,
bodies or observers are allocated.

The dedicated logical bit `PLAYER_HIT_QUERY=32` is never assigned to a
native physics shape. `querySphere` accepts only this channel, a different
requesting actor ID, finite bounded center and radius, and an explicitly
active target. It returns sorted immutable overlap candidates with actor,
segment, region and a point contained by both the supplied sphere and
target capsule. No push, no gameplay or visual collision callback, no
automatic hit or cue. No query geometry is cached between samples.

The mock host in `duet-rig.mjs` exposes
`playerHitboxSnapshots()`, `setPlayerHitboxActive(actorId, boolean)`
and `queryPlayerHitboxes(sourceId, targetId, {center, radius, layer})`.
It rejects unknown and self actors, defaults inactive, deactivates on
reset/preset change and disposes with the PlayerBody lifecycle. The
fixed-step test validates all source endpoints, native position/velocity
before and after each query, zero added native bodies/meshes and identical
host trajectories with activation on/off. RAG-78 connects explicit
activation windows and accepted cues in a separate preset; RAG-79 adds
the third debug overlay. Default Fight Lab behavior is unchanged.

### RAG-78: fixed host windows and visual OnHit bridge

Implemented `src/host-hit-windows.mjs` and the separate Fight Lab scene
**Hitbox · Trefferfenster**. The actor source samples the existing
authored Punching clip; the partner stays in guard independently of
whether an overlap is accepted. At fixed 60 Hz ticks 20–28 and 152–160
the mock host activates only the intended target's query rig. The
attack query sphere is the midpoint/radius of the attacking source
right-hand capsule (not its cosmetic hand). Each window can accept one
overlap for its specified target; no hit outside the window, on a miss,
self/foreign query or duplicate sample. The host can reset/scrub the
timeline; the original replay and manual OnHit paths remain unchanged.

On confirmed overlap the bridge validates and queues the existing actor
cue with region, monotonic recipient cue ID, normalized host direction
and bounded intensity. Optional immutable `contact` supplies source
actor, target actor, stable segment/window IDs, actual overlap point and
tick. The router rejects mismatched recipients. The visual impulse
selects the same mapped cosmetic proxy as before; contact can shift
its application point by at most 8 cm from the current proxy center
(pinned-head fallback stays the torso center). This keeps the visual
torque bounded even when the decorative rig lags far from the source.
It never uses source hit metadata to move a PlayerBody. Contact-metadata-free
manual/replay behavior retains its existing center application point.

The new scene shows query phase and confirmed hit count; select it and
play or pause. The normal interaction replay stays the default. Tests
verify two real source-hand/upper-arm overlaps at ticks 21/153, one bounded
impulse per target/window, recovery, immutable source/host state and
identical contact-on/off host trajectories. RAG-79 adds the independent
third debug overlay and contact visualization.

## Host event flow (implemented in the mock lab host)

1. The host sets each authoritative PlayerBody root and animation pose.
2. The host updates the separate segmented hit-query rig from that source
   pose (head, torso and distinct limb segments). These shapes are query
   only; no mass/force/simulation contact response. Segments carry stable
   IDs and a mapping to the existing visual reaction regions.
3. The host chooses specific activation windows in its scripted test
   animation, enabling hit queries only in that window. A host-supplied
   query shape can overlap a target's enabled regional shapes; outside
   the window there are no accepted query hits. Activation is an explicit
   host command, not a Ragdoll collision callback. Self, unrelated layers
   and identical activation/target duplicates are excluded.
4. A confirmed local test hit yields an explicit event with target actor
   ID, monotonically increasing cue ID, segment/hitbox ID, mapped region,
   hit point in world space, direction and bounded cosmetic intensity.
   Use actual query contact evidence, not the current visual rig position.
   The host chooses strength/direction; no injury or gameplay force model.
5. The host forwards one validated visual OnHit cue to the correct
   Ragdoll actor, mapping the region/point to an appropriate existing
   cosmetic body. RAG-46 makes that reusable cue path available; RAG-78
   adds the hitbox bridge and optional contact metadata while preserving
   existing explicit manual/replay cues. Visual impulse/slack/recovery
   affect only the cosmetic rig and follow the current host pose.
   Existing pinned-head behavior and bounded visual fallback remain.

Exactly one host-driven fixed world step; no additional physics steps for
individual actors. The three roles must remain disjoint even when the
shapes overlap. Collision/filter policy and hit query timing are
authoritative host data, not inferred from debug meshes or visual physics.

## Independent debug visibility (owner clarification 10:54)

In the existing collapsed Advanced/Debug panel expose three separate
show/hide controls, with distinct colors and legend:
- PlayerBody movement capsule (green, existing).
- PlayerBody segmented query hitboxes (distinct color; optional active
  window only, show segment/contact labels).
- Visual Ragdoll colliders (blue/orange, existing).

Any combination, including all or none, is valid. Debug visibility does
**not** enable or disable a collider, change masks, trigger a hit,
change query timing, change authoritative transforms or switch native
physics. A separate explicit host activation control may be used for
the mock query window. Keep the primary scene and play/speed/reset UI
uncluttered. Verify with actual native body counts, masks, repeated query
traces and source/host isolation before marking tickets complete.

## Work order

RAG-46 consolidates the reusable visual OnHit first; RAG-76 movement
isolation and RAG-77 segmented query rig follow, then RAG-78 bridge,
RAG-79 three debug controls and independent verification. Existing
RAG-52 and RAG-39/41 evidence remains valid and is reused. Final visual
acceptance remains with the owner (RAG-26).
