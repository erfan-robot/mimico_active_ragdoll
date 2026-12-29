# RAG-106 — Permanent round gloves and compact head

The web lab appearance uses the same slot structure in Solo and Fight Lab.
The equipment choice is separate from the current clip, and remains when
changing Fight Lab presets. Both gloves are initially equipped. The new
placeholder spheres have a radius of 0.19 m (previous pad radius 0.125 m);
the round native hand shape, displayed sphere and calibrated contact point
share the same hand-local center. Existing native wrist body identity,
forearm constraint and collision layer are preserved. In Solo the source
attachments exist before Havok is loaded. Each anchor is an actual
TransformNode parented to the selected source or cosmetic hand node and
counter-scales the imported rig units; children can be replaced without
changing the slot or collision geometry. This is the project's
BoneAttachment-style adapter (the rig already links its Babylon bones to
explicit source/visual TransformNodes).

The compact head appearance uses an independent linked skin transform
with uniform scale 0.8 around the existing Head joint. Both skeletons
(body and face) use this skin link, including the Head descendants.
Neither source animation nodes nor host root/PlayerBody are scaled;
source captures, local joint translations and physics authority remain
unchanged. Lower-level callers that do not opt into compact appearance
retain their original head profile.

The original 0.64 m measured head clearance fit becomes a 0.512 m
radius. The original calibrated center offsets are multiplied by 0.8
about the same head pivot. This exact sphere profile drives the compact
cosmetic animated follower, isolated dynamic head-to-head collision,
and logical host source head hit query. Debug overlays render each
actual shape; a source hit query never reads the displaced cosmetic head.
The old head capsule remains available only for legacy lower-level
bindings. The spherical fit is an approximation, not a triangle
collision guarantee.

## Local native verification

CPU-skinned head vertex sampling selected 1,673 vertices (body + face,
head/descendant influence > 0.7). 1,467 fully weighted vertices scaled
about the Head pivot with maximum position error 7.86e-8 m. The fitted
sphere's measured maximum 0.509762 m and 95th percentile 0.496279 m in
the bind pose fit inside the 0.512 m sphere.

In the native 720-tick compact fight trial, PlayerBody/root delta was
zero; 481 head-to-head contact callbacks, the physical sphere radius
and host query radius equal 0.512 m. Both skin and source poses remain
independent. The Solo tests sampled 24 selectable clips including the
technical bind pose at three points each (72 samples); both gloves
remained parented to the matching hand with finite exact source/display
centers. All Fight Lab presets preserve equipment. The round glove
on/off/on native test measured 298/0/298 clash callbacks and a visible
wrist gap of 0.362 m / 0.018 m / 0.362 m during the final 39 ticks.

No source animation, private reference assets or game rules are changed.
User visual acceptance remains separate.
