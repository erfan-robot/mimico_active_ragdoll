# RAG-109 — Smaller PlayerBody head or visual head alignment?

Owner observation: the visible heads intersect during Fight Replay, especially
in the second movement pair. The PlayerBody could have a smaller additional head
sphere, with slightly larger gloves if necessary. We evaluated the idea on
the actual 1,560-tick full Fight Replay (60 Hz), with the compact head of radius
0.512 m and persistent gloves of radius 0.19 m.

## Result

| Variant (radius in metres) | Peak visible head overlap | Second movement pair peak | Ticks > 1 cm (all) | Glove-body / glove-glove observations | Maximum host correction per actor |
| --- | ---: | ---: | ---: | ---: | ---: |
| Existing behavior | 20.2 cm | 13.2 cm | 327 | 25 / 194 | 0 |
| Fixed head sphere 0.34–0.42 | 20.2 cm | 13.2 cm | 327 | 25 / 194 | 0 |
| Animated head guard 0.30 + gloves 0.21 | 14.7 cm | 13.1 cm | 294 | 26 / 191 | 18.4 cm |
| Animated head guard 0.34 + gloves 0.23 | 14.7 cm | 13.1 cm | 266 | 24 / 211 | 22.4 cm |
| **Physical-head visual alignment (67 ms smoothing)** | **9.8 cm** | **3.6 cm** | **182** | **25 / 194** | **0** |

The fixed sphere is centered at the standing authored head height (about
1.878 m). It never intersects the other fixed head sphere in this authored
replay: the animation leans the visible/source heads forward even while the
host roots are far apart. Moreover, ordinary lab PlayerBodies are animated,
host-owned bodies; a native compound sphere would not automatically resolve
the requested transforms. We therefore tested the geometry with an explicit
host-owned pair projection, not a claimed native compound-body collision test.
A guard following the source animation reduces some intersections but shifts
the actor roots and changes contact counts; slightly larger gloves restore
some glove reach, but not the second movement pair's peak separation.

The actual native cosmetic head spheres already separate (measured maximum
overlap about 0.007 mm). The remaining discrepancy is presentation: the
connected visible head is rotated only indirectly via the previous clearance
envelope. A bounded rotation toward the native sphere center with a 67 ms
smoothing time constant and a maximum 60° deviation from the authored head
orientation works better in the measured fixture. It changes no host
transforms, shape masks, body count, glove slots, native contacts, source
poses, hit query, or bone lengths. It is not a guarantee of zero arbitrary
mesh intersections and it may look more exaggerated than the prior head lock.

## Compare in the Fight Lab

Open **Technik & Einstellungen → Ragdoll-Abstimmung → Sichtbaren Kopf an physische
Kugel angleichen (Vergleich)**. This independent option is off by default and
is available only while the existing dynamic cosmetic head contact is enabled.
It ramps toward the actual sphere direction and returns to the ordinary
presentation after release; disabling it restores the prior visual path.
The head is still connected, the PlayerBody and existing glove/hitbox radii
remain unchanged. The feature is a presentation comparison, not a new game
collision policy.

See [machine evidence](evidence/rag109-head-guard-evaluation-2026-12-29.json).
The native regression `tests/head-presentation.test.ts` replays the full
catalog twice and compares the native/contact/source/host/glove state on every
tick. Browser comparison uses the actual exported game, checkbox and
identical fixed steps. The earlier guard-size and glove-size trials were
disposable local variants, not released runtime modifications. Owner visual
acceptance remains separate.
