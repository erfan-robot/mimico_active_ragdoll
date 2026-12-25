# Supplied combat animation tracks — asset inventory

Source: owner-uploaded combat.zip (24.12.2026), 640,634 bytes.
SHA-256: `a047f530634a495acefa5cc7a5411caa7039dc396d5d207c310161330c57658a`.
The original is retained in the owner's Library; do not fetch alternative assets or assume redistribution rights. This inventory does not include raw FBX binaries in the repository.

## Compatibility inspection (Blender 4.3.2, offline)

All 12 files are binary FBX v7700, animation-only (zero mesh objects), with a single armature and one clip at 30 fps. Every source has 33 bones whose normalized Mixamo names match all 33 bones of `assets/character.glb`; all parent relationships match. Each action animates 28 target bones; the five unanimated terminal bones are HeadTop_End, LeftHandIndex4, RightHandIndex4, LeftToe_End and RightToe_End.

The bind-pose parent distances differ by up to about 2.62 cm in Blender world coordinates. Source armature object scale is 0.01; common names/hierarchy do **not** justify blindly copying local rotations or positions across FBX/glTF. Retarget/rebase using actual bind transforms, keep target Mimico local bone lengths, validate orientation/handedness and finite values. A working target conversion is not yet demonstrated.

| FBX | Duration (s) | Bone name match | Animated mapped bones | Max horizontal hips excursion from first frame (cm) |
| --- | ---: | ---: | ---: | ---: |
| Body Block.fbx | 3.43 | 33/33 | 28 | 11.0 |
| Hook Punch.fbx | 2.17 | 33/33 | 28 | 14.0 |
| Inward Block.fbx | 1.47 | 33/33 | 28 | 6.2 |
| Mutant Punch.fbx | 1.10 | 33/33 | 28 | 13.9 |
| Outward Block.fbx | 2.53 | 33/33 | 28 | 7.6 |
| Punching (1).fbx | 1.03 | 33/33 | 28 | 3.4 |
| Punching (2).fbx | 1.03 | 33/33 | 28 | 3.4 |
| Punching (3).fbx | 1.27 | 33/33 | 28 | 7.2 |
| Punching Bag.fbx | 3.23 | 33/33 | 28 | 4.2 |
| Punching.fbx | 1.00 | 33/33 | 28 | 6.0 |
| Receive Uppercut To The Face.fbx | 1.23 | 33/33 | 28 | 6.7 |
| Roundhouse Kick.fbx | 2.50 | 33/33 | 28 | 51.1 |

The files `Punching (1).fbx` and `Punching (2).fbx` have different binary hashes but identical sampled pose matrices across their 32 frames (rounded to 5 decimals); treat as a single motion candidate unless a later exact comparison finds meaningful differences. Retain the original archive unchanged.

## Usage and priorities

- For the OnHit preview, start with **Receive Uppercut To The Face.fbx** (1.23 s in source). It is a useful provided visual reaction clip, not hit detection or a gameplay event. Validate and retarget it onto Mimico's actual rig; use it for the short visual target/reaction layer alongside the bounded cosmetic impulse and recovery. Preserve head-lock default unless a separately reviewed profile explicitly permits a visual head reaction; other region reactions may still need authored additive pose profiles.
- PlayerBody remains authoritative. The source clips contain local hips movement; the maximum horizontal excursion is about 51.1 cm in the longest excursion clip. Root translation/orientation is not to be applied to PlayerBody automatically. Keep desired local pelvis motion visually separate or expose root-motion information for a host decision. Do not copy animated bone translations/scaling blindly or change skin weights.
- Prepare the other supplied motion clips once the reusable animation-source interface exists. Use a single conversion pipeline and retain provenance/checksum for each processed clip. Do not duplicate the matching Punching variants unnecessarily.
- Babylon runtime remains Deno-only. Offline FBX conversion/retargeting may be done once with Blender then produce a Deno-consumable animation-only asset or validated pose samples; the user does not need Blender installed to run the lab. Prefer reusable source animation input over the current hardcoded demonstration gestures.
- Do not introduce game rules, hit calculation, scoring, damage, input authority, or make the asset bundle public. Interactive visual quality must still be checked in the owner's browser.

## RAG-48 — Verified rotation-only conversion of two original clips

The owner-priority pair is now baked into assets/animations/combat-preview.json
using tools/sample-combat-fbx.py (offline Blender authoring, no runtime dependency)
and tools/retarget-combat-preview.mjs (Deno/Babylon). The artifact includes source
file and archive SHA-256 provenance, exact 30 fps samples, target joint order,
normalized local quaternions, and duration. Original FBX is retained in Library.

The bake uses source world rotation deltas from source rest, reorients those
deltas between the source and actual Babylon target skeleton frames, then
reconstructs target local rotations. Local target translations/scaling and
host root position/rotation are not imported. This intentionally omits animated
source hips translation in the initial preview; source motion is still
available for a future explicit host-controlled decision.

- Punching.fbx: 31 samples, 1.0 seconds; mean major-bone direction difference
  from the aligned source 3.19°, maximum 19.86° due to differing rest geometry.
- Receive Uppercut To The Face.fbx: 38 samples, 1.23 seconds; mean difference
  3.19°, maximum 19.86°. Maximum target world orientation rebase discrepancy
  for both clips under 0.001° (numerical reconstruction, not visual quality).

Deno tests/combat-clips.test.mjs validated interpolation, rotation
normalization, independent target rigs, unchanged source local translations,
scale and host root transforms, nontrivial animated motion, and finite world
positions. Actual artist-facing browser quality is still to be reviewed.

## RAG-49 — punch clip catalog

The existing Punching/Receive pair remains byte-for-byte unchanged.
`assets/animations/combat-catalog.json` (v1) references that pair and five
new rotation-only shards, each carrying the original source filename and
SHA-256, target joint order and archive SHA-256. The catalog now contains
seven distinct motions from eight supplied files:

| Clip ID | Source | Frames at 30 Hz | Duration |
| --- | --- | ---: | ---: |
| hook-punch | Hook Punch.fbx | 66 | 2.167 s |
| mutant-punch | Mutant Punch.fbx | 34 | 1.100 s |
| punching-1 | Punching (1).fbx | 32 | 1.033 s |
| punching-3 | Punching (3).fbx | 39 | 1.267 s |
| punching-bag | Punching Bag.fbx | 98 | 3.233 s |

`punching-2` is an alias of `punching-1`: both complete offline sampled
source position/quaternion arrays were exactly identical, as were the
rounded target frames. Distinct FBX hashes are retained. The conversion
reconstruction discrepancy was <0.001° (max 0.000175° across new clips);
the mean aligned bone-direction difference was ~3.19° and max ~19.86°.
These are quantitative reconstruction checks, not artistic acceptance.
Every source file hash was matched to the original authorized archive.

Reproduce offline using the existing Blender/Deno pipeline with explicit
selection (`clipId=filename` parameters); bake to a temporary output rather
than overwriting the original pair. Then run
`deno run --allow-read --allow-write=assets/animations tools/add-combat-catalog.mjs <baked.json> punching-2=punching-1`
on a checkout without the added clips. The assembler refuses duplicate
IDs and verifies exact alias pose equality; use a clean tree to rebake.
No raw FBX or source samples are included in the static export.

`loadCombatCatalog(rig.names)` validates the merged catalog and exposes
independent motion IDs and alias provenance; `resolveCombatClip(catalog,id)`
resolves aliases. Hosts may select and sample each actor independently with
`sampleCombatClip` and `applyCombatRotations`. The default interaction
preview still uses its original pair; RAG-50 adds remaining block/kick
clips and RAG-68 will use the extended catalog in choreography. RAG-61/66
cover individual clip selection in the lab. No game rules or host motion.

## RAG-50 — complete supplied rotation catalog

All 12 source files are now represented by 11 distinct authored motion
clips and the explicit Punching (2) alias. Existing six shards containing seven motions
from RAG-48/49 remain byte-identical. Four remaining shards:

| Clip ID | Source | Samples at 30 Hz | Duration | Source pelvis horizontal / vertical excursion |
| --- | --- | ---: | ---: | ---: |
| body-block | Body Block.fbx | 104 | 3.433 s | 11.01 / 6.20 cm |
| inward-block | Inward Block.fbx | 45 | 1.467 s | 6.23 / 1.74 cm |
| outward-block | Outward Block.fbx | 77 | 2.533 s | 7.63 / 3.75 cm |
| roundhouse-kick | Roundhouse Kick.fbx | 76 | 2.500 s | 51.14 / 11.08 cm |

Each source SHA-256 matches the original archive. New clips use the
same 33-joint rotation-only bake with max reconstructed world orientation
error below 0.001°. Source/target mean major bone direction difference
~3.19° and maximum ~19.86° reflect unequal rest geometry.

For these four clips the bake also records `sourcePelvisExcursion`,
the maximum horizontal, absolute vertical and 3D displacement of the
sampled hips bone relative to its first Blender world-space sample
(Z-up, metres). This metadata is informational, **not** a motion track,
and explicitly marked `applied:false`. Roundhouse Kick has notably more
locomotion in the source; with target local translations fixed, its
visual stance and travel can differ from the original. This is an
intentional host-ownership constraint, not a root-motion bug: no source
hips translation, scaling or host root transform is imported. A future
host can supply separate movement intentionally; no game blocking,
hit calculation or damage is implemented here.

Reproduce via `tools/sample-combat-fbx.py` with the four explicit
clip IDs and source names above, `tools/retarget-combat-preview.mjs` with
a temporary output file, then `tools/add-combat-catalog.mjs` on a checkout
containing the seven initial motions. Runtime test samples all eleven
clips on both actual target rigs at 60 Hz and checks finite poses, fixed
local lengths/scales, untouched other actor and both root transforms.
Static export contains only the allowlisted runtime rotation shards and
catalog, no raw FBX data. RAG-68 will use the complete library in the
interaction scene; RAG-26 remains the owner's visual acceptance gate.
