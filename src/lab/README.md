# Typed lab adapters

These adapters and local test fixtures are not part of the reusable actor API:

- `build-stamp.ts`: localized build timestamp independently of graphics startup.
- `lab-startup.ts`: common Solo/Fight/Replay startup and failure boundary.
- `actor-status.ts`: read-only actor/host/overlay HUD snapshot.
- `interaction-timeline.ts`: bounded local replay fixture validator; explicitly exposed only in the Lab browser allowlist.
- `timeline-player.ts`: fixed-tick host sequencing, cue submission and clean restart/seek.
- `replay-scene.ts`: two public Actor instances with a host-owned visual floor and shared clock.
- `replay-contacts.ts`: read-only peer callback counters for real arm/body/head contact notifications; no game-hit inference. The separate Replay Lab uses the bare Actor, not the Fight Lab equipment/controller.

The Deno import map resolves the previous browser-facing `src/*.mjs` specifiers
to this TypeScript source. Local server and static exporter emit those same URLs
from the explicit `LAB_BROWSER_MODULES` allowlist; no handwritten duplicate JS
implementation is maintained. Actor physics and host simulation are unchanged.
`deno task actor:check` checks the lab contracts as well as actor source.

[Real migration tool trial and limitations](../../docs/evidence/rag97-migration-tool-trial-2026-12-28.json).
