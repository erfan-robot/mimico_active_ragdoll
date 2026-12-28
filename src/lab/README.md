# Typed lab adapters

These adapters are display-only and are not part of the reusable actor API:

- `build-stamp.ts`: localized build timestamp independently of graphics startup.
- `lab-startup.ts`: common Solo/Fight startup and failure boundary.
- `actor-status.ts`: read-only actor/host/overlay HUD snapshot.

The Deno import map resolves the previous browser-facing `src/*.mjs` specifiers
to this TypeScript source. Local server and static exporter emit those same URLs
from the explicit `LAB_BROWSER_MODULES` allowlist; no handwritten duplicate JS
implementation is maintained. Actor physics and host simulation are unchanged.
`deno task actor:check` checks the lab contracts as well as actor source.

[Real migration tool trial and limitations](../../docs/evidence/rag97-migration-tool-trial-2026-12-28.json).
